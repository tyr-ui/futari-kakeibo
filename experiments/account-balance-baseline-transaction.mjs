// Firestore trial, called only by emulator tests. Never import into public UI.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {planBaselineChange} from './account-balance-baseline.mjs';
export const balanceExperimentProject='demo-kakeibo-balance';
export async function saveBalanceBaselineExperiment(db,actorUid,scope,change){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 if(typeof actorUid!=='string'||!actorUid||actorUid.includes('/')||!['personal','shared'].includes(scope))throw Error('invalid-scope');
 const base=doc(db,scope==='personal'?'personalSettings/'+actorUid+'/accountBalances/current':'accountBalances/shared');
 return runTransaction(db,async tx=>{
  const snap=await tx.get(base);
  let current=null;
  if(snap.exists()){
   const {historyId,updatedAt,...stored}=snap.data();current=stored;
  }
  const plan=planBaselineChange({...change,scope,actorUid,current});
  if(!plan.changed)return plan;
  const historyId='r'+plan.next.revision;
  const history=doc(base,'history',historyId);
  if((await tx.get(history)).exists())throw Error('history-conflict');
  tx.set(base,{...plan.next,historyId,updatedAt:serverTimestamp()});
  tx.set(history,{...plan.history,createdAt:serverTimestamp()});
  return plan;
 });
}
