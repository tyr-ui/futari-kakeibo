// Emulator-only persistence for explicitly confirmed reviews, not production UI.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {transactionType} from '../public/core.mjs';
import {balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';
import {confirmBalanceBatch} from './account-balance-batch-review.mjs';
import {balanceExperimentProject} from './account-balance-baseline-transaction.mjs';
const reviewedSnapshot=r=>({date:r.date,amount:r.amount,status:r.status,kind:transactionType(r),paymentMethod:r.paymentMethod??'unknown',store:r.store,source:r.source});
// Both shared members read the same persisted attribution; personal paths remain private.
export function readBalanceReview(record,id,scope,viewerUid,baselineRevision){
 if(!record||record.scope!==scope||record.baselineRevision!==baselineRevision||(scope==='personal'?record.ownerUid!==viewerUid:Object.hasOwn(record,'ownerUid')))return null;
 return {scope,viewerUid,id,fingerprint:balanceReviewFingerprint(record.snapshot),impact:record.impact};
}
export async function saveBalanceReviewsExperiment(db,context,preview,{confirmed,expectedRevision}={}){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 const {scope,ownerUid:uid}=context;
 if(typeof uid!=='string'||!uid||uid.includes('/')||!['personal','shared'].includes(scope)||!Number.isSafeInteger(expectedRevision)||expectedRevision<=0)throw Error('invalid-scope');
 const changes=confirmBalanceBatch(context,preview,{confirmed});
 // Conservative batch size: each Rules write checks the baseline and source.
 if(changes.length>5||changes.some(c=>!c.id||c.id.includes('/')))throw Error('batch-limit');
 const base=doc(db,scope==='personal'?'personalSettings/'+uid+'/accountBalances/current':'accountBalances/shared');
 return runTransaction(db,async tx=>{
  const b=(await tx.get(base)).data();
  if(!b||b.revision!==expectedRevision||b.date!==preview.baseline.date||b.balance!==preview.baseline.balance)throw Error('baseline-changed');
  const writes=[];
  for(const change of changes){
   const source=doc(db,scope==='personal'?'personalTransactions':'transactions',change.id);
   const ref=doc(base,'reviews',change.id);
   const current=(await tx.get(source)).data(),existing=(await tx.get(ref)).data();
   if(!current||balanceReviewFingerprint(current)!==change.fingerprint||(scope==='personal'?current.ownerUid!==uid:Object.hasOwn(current,'ownerUid')))throw Error('transaction-changed');
   if(readBalanceReview(existing,change.id,scope,uid,expectedRevision)?.fingerprint===change.fingerprint)throw Error('review-changed');
   writes.push({ref,data:{scope,...(scope==='personal'?{ownerUid:uid}:{}),baselineRevision:expectedRevision,snapshot:reviewedSnapshot(current),impact:change.impact,reviewedBy:uid,reviewedAt:serverTimestamp()}});
  }
  // A newly arriving duplicate is checked again by the calculator on its next
  // complete snapshot; a client transaction cannot lock an entire query.
  for(const w of writes)tx.set(w.ref,w.data);
  return changes.length;
 });
}
