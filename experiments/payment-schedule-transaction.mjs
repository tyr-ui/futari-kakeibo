// Emulator trial ONLY. Do not import from the live UI or deploy experimental Rules.
import {collection,doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {validatePaymentSchedule} from '../public/payment-schedule-contract.mjs';
const check=fn=>{if(typeof fn!=='function'||!fn())throw Error('context-changed')};
// Explicit synthetic card identities; real card enrollment remains a separate step.
export function trialStatementId(cardKey,due){
 if(!['card-a','card-b'].includes(cardKey)||typeof due!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])-\d{2}$/.test(due))throw Error('invalid-card-period');
 return cardKey+'_'+due.slice(0,7);
}
export async function saveTrialSchedule(db,ctx,{record,cardKey,expectedRevision,operation,isCurrent}){
 check(isCurrent);
 if(!['create','cancel'].includes(operation)||ctx.accountId!==(ctx.scope==='personal'?'personal-current':'shared-current'))throw Error('invalid-context');
 validatePaymentSchedule([record],ctx);
 if(record.id!==trialStatementId(cardKey,record.due))throw Error('statement-id-mismatch');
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
   if(old.data().cardKey!==cardKey)throw Error('schedule-changed');
   const current=old.data().record;
   validatePaymentSchedule([current],ctx);
   if(current.status!=='scheduled'||current.revision!==expectedRevision||Object.keys(record).some(k=>record[k]!==current[k]))throw Error('schedule-changed');
   next={...current,revision:current.revision+1,status:'cancelled'};
  }
  validatePaymentSchedule([next],ctx);
  tx.set(target,{record:next,cardKey,baselineRevision:ctx.baselineRevision,actorUid:ctx.uid,updatedAt:serverTimestamp()});
  return next;
 });
}

export async function claimTrialSettlement(db,ctx,{record,cardKey,transactionId,expectedRevision,isCurrent}){
 check(isCurrent);
 validatePaymentSchedule([record],ctx);
 if(record.status!=='scheduled'||record.revision!==expectedRevision||record.id!==trialStatementId(cardKey,record.due)||ctx.accountId!==(ctx.scope==='personal'?'personal-current':'shared-current')||typeof transactionId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(transactionId))throw Error('invalid-claim');
 const base=doc(db,ctx.scope==='personal'?'personalSettings/'+ctx.uid+'/accountBalances/current':'accountBalances/shared');
 const target=doc(base,'paymentScheduleTrial',record.id),claim=doc(base,'settlementClaimsTrial',transactionId),reverse=doc(base,'statementClaimsTrial',record.id);
 const ledger=doc(db,ctx.scope==='personal'?'personalTransactions':'transactions',transactionId),review=doc(base,'reviews',transactionId);
 const claimId=doc(collection(base,'claimReleaseHistoryTrial')).id;
 return runTransaction(db,async tx=>{
  check(isCurrent);
  const [b,s,t,r,k,v]=await Promise.all([base,target,ledger,review,claim,reverse].map(ref=>tx.get(ref)));
  check(isCurrent);
  const current=s.data()?.record,row=t.data(),attribution=r.data();
  if(b.data()?.revision!==ctx.baselineRevision||!current||current.status!=='scheduled'||current.revision!==expectedRevision||s.data().cardKey!==cardKey||Object.keys(record).some(key=>record[key]!==current[key])||k.exists()||v.exists())throw Error('claim-changed');
  if(!row||row.status!=='confirmed'||row.kind!=='settlement'||row.paymentMethod!=='bank'||row.amount!==record.amount||row.date!==record.due||row.date<=b.data().date||!attribution||attribution.impact!=='out'||attribution.baselineRevision!==ctx.baselineRevision||(ctx.scope==='personal'?row.ownerUid!==ctx.uid:Object.hasOwn(row,'ownerUid')))throw Error('settlement-mismatch');
  const snapshot={date:row.date,amount:row.amount,status:row.status,kind:row.kind,paymentMethod:row.paymentMethod,store:row.store,source:row.source};
  if(Object.keys(snapshot).some(key=>snapshot[key]!==attribution.snapshot?.[key]))throw Error('settlement-mismatch');
  const value={claimId,statementId:record.id,transactionId,baselineRevision:ctx.baselineRevision,statementRevision:expectedRevision,reviewRevision:attribution.reviewRevision,actorUid:ctx.uid,createdAt:serverTimestamp()};
  tx.set(claim,value);tx.set(reverse,value);
  return {statementId:record.id,transactionId};
 });
}

// Release only a matching pair in the emulator. A stale view must not release a newer claim.
export async function releaseTrialSettlement(db,ctx,{expected,isCurrent}){
 check(isCurrent);
 const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
 if(!expected||typeof expected.claimId!=='string'||!/^[a-zA-Z0-9]{20}$/.test(expected.claimId)||!validId(expected.statementId)||!validId(expected.transactionId)||!expected.createdAt||typeof expected.createdAt.isEqual!=='function'||!['shared','personal'].includes(ctx.scope)||ctx.accountId!==(ctx.scope==='personal'?'personal-current':'shared-current'))throw Error('invalid-release');
 const base=doc(db,ctx.scope==='personal'?'personalSettings/'+ctx.uid+'/accountBalances/current':'accountBalances/shared');
 const claim=doc(base,'settlementClaimsTrial',expected.transactionId),reverse=doc(base,'statementClaimsTrial',expected.statementId);
 const history=doc(base,'claimReleaseHistoryTrial',expected.claimId);
 const matches=value=>value&&['claimId','statementId','transactionId','baselineRevision','statementRevision','reviewRevision','actorUid'].every(k=>value[k]===expected[k])&&value.createdAt?.isEqual(expected.createdAt);
 return runTransaction(db,async tx=>{
  check(isCurrent);
  const [a,b,h]=await Promise.all([tx.get(claim),tx.get(reverse),tx.get(history)]);
  check(isCurrent);
  if(h.exists()||!matches(a.data())||!matches(b.data()))throw Error('claim-changed');
  tx.set(history,{claim:a.data(),releasedBy:ctx.uid,releasedAt:serverTimestamp()});
  tx.delete(claim);tx.delete(reverse);
  return {statementId:expected.statementId,transactionId:expected.transactionId};
 });
}
