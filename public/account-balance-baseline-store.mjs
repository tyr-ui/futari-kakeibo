import {planBaselineChange} from './account-balance-baseline.mjs';
import {validDate} from './core.mjs';
function checkIdentity(uid,scope,isCurrent){
 if(typeof uid!=='string'||!uid||uid.includes('/')||!['personal','shared'].includes(scope)||typeof isCurrent!=='function'||!isCurrent())throw Error('context-changed');
}
const basePath=(uid,scope)=>scope==='personal'?'personalSettings/'+uid+'/accountBalances/current':'accountBalances/shared';
export async function readBalanceBaseline(api,db,uid,scope,isCurrent){
 checkIdentity(uid,scope,isCurrent);
 const snap=await api.getDocFromServer(api.doc(db,basePath(uid,scope)));
 checkIdentity(uid,scope,isCurrent);
 if(snap.metadata.fromCache!==false||snap.metadata.hasPendingWrites!==false)throw Error('incomplete-history');
 if(!snap.exists())return null;
 const d=snap.data();
 if(d.scope!==scope||(scope==='personal'?d.ownerUid!==uid:Object.hasOwn(d,'ownerUid'))||!Number.isSafeInteger(d.revision)||d.revision<1||!validDate(d.date)||!Number.isSafeInteger(d.balance))throw Error('invalid-baseline');
 return {date:d.date,balance:d.balance,revision:d.revision};
}
export async function saveBalanceBaseline(api,db,actorUid,scope,change,isCurrent){
 checkIdentity(actorUid,scope,isCurrent);
 const {doc,runTransaction,serverTimestamp}=api;
 if(typeof actorUid!=='string'||!actorUid||actorUid.includes('/')||!['personal','shared'].includes(scope))throw Error('invalid-scope');
 const base=doc(db,scope==='personal'?'personalSettings/'+actorUid+'/accountBalances/current':'accountBalances/shared');
 return runTransaction(db,async tx=>{
  checkIdentity(actorUid,scope,isCurrent);
  const snap=await tx.get(base);
  checkIdentity(actorUid,scope,isCurrent);
  let current=null;
  if(snap.exists()){
   const {historyId,updatedAt,...stored}=snap.data();current=stored;
  }
  const plan=planBaselineChange({...change,scope,actorUid,current});
  if(!plan.changed)return plan;
  const historyId='r'+plan.next.revision;
  const history=doc(base,'history',historyId);
  if((await tx.get(history)).exists())throw Error('history-conflict');
  checkIdentity(actorUid,scope,isCurrent);
  tx.set(base,{...plan.next,historyId,updatedAt:serverTimestamp()});
  tx.set(history,{...plan.history,createdAt:serverTimestamp()});
  return plan;
 });
}
