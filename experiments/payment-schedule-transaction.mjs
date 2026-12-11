// Emulator trial ONLY. Do not import from the live UI or deploy experimental Rules.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {validatePaymentSchedule} from '../public/payment-schedule-contract.mjs';
const check=fn=>{if(typeof fn!=='function'||!fn())throw Error('context-changed')};
export async function saveTrialSchedule(db,ctx,{record,expectedRevision,operation,isCurrent}){
 check(isCurrent);
 if(!['create','cancel'].includes(operation)||ctx.accountId!==(ctx.scope==='personal'?'personal-current':'shared-current'))throw Error('invalid-context');
 validatePaymentSchedule([record],ctx);
 if(record.status!=='scheduled'||record.revision!==(operation==='create'?1:expectedRevision)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||(operation==='create'?expectedRevision!==0:expectedRevision<1))throw Error('invalid-operation');
 const base=doc(db,ctx.scope==='personal'?'personalSettings/'+ctx.uid+'/accountBalances/current':'accountBalances/shared');
 const target=doc(base,'paymentScheduleTrial',record.id);
 return runTransaction(db,async tx=>{
  check(isCurrent);
  const b=await tx.get(base),old=await tx.get(target);
  check(isCurrent);
  const baseline=b.data();
  if(!baseline||baseline.revision!==ctx.baselineRevision||baseline.scope!==ctx.scope||(ctx.scope==='personal'?baseline.ownerUid!==ctx.uid:Object.hasOwn(baseline,'ownerUid')))throw Error('baseline-changed');
  let next;
  if(operation==='create'){
   if(old.exists())throw Error('schedule-changed');
   next=record;
  }else{
   if(!old.exists())throw Error('schedule-changed');
   const current=old.data().record;
   validatePaymentSchedule([current],ctx);
   if(current.status!=='scheduled'||current.revision!==expectedRevision||Object.keys(record).some(k=>record[k]!==current[k]))throw Error('schedule-changed');
   next={...current,revision:current.revision+1,status:'cancelled'};
  }
  validatePaymentSchedule([next],ctx);
  tx.set(target,{record:next,baselineRevision:ctx.baselineRevision,actorUid:ctx.uid,updatedAt:serverTimestamp()});
  return next;
 });
}
