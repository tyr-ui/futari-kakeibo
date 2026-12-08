// Emulator-only persistence for explicitly confirmed reviews, not production UI.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {transactionType} from '../public/core.mjs';
import {balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';
import {confirmBalanceBatch,confirmIndividualBalanceReview,balanceBatchLimit} from './account-balance-batch-review.mjs';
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
 const changes=preview?.type==='individual'?confirmIndividualBalanceReview(context,preview,{confirmed}):confirmBalanceBatch(context,preview,{confirmed});
 // Conservative batch size: each Rules write checks the baseline and source.
 if(changes.length>balanceBatchLimit||changes.some(c=>!c.id||c.id.includes('/')))throw Error('batch-limit');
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
   writes.push({ref,data:{scope,...(scope==='personal'?{ownerUid:uid}:{}),baselineRevision:expectedRevision,reviewRevision:(existing?.reviewRevision??0)+1,snapshot:reviewedSnapshot(current),impact:change.impact,reviewedBy:uid,reviewedAt:serverTimestamp()}});
  }
  // A newly arriving duplicate is checked again by the calculator on its next
  // complete snapshot; a client transaction cannot lock an entire query.
  for(const w of writes)tx.set(w.ref,w.data);
  return changes.length;
 });
}

// Explicit correction of a previously confirmed attribution. The source row,
// baseline and review version must still match what the user reviewed.
export async function correctBalanceReviewExperiment(db,{scope,uid,id,expectedRevision,expectedReviewRevision,expectedFingerprint,impact,confirmed}={}){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 if(confirmed!==true||!['personal','shared'].includes(scope)||typeof uid!=='string'||!uid||uid.includes('/')||typeof id!=='string'||!id||id.includes('/')||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||!Number.isSafeInteger(expectedReviewRevision)||expectedReviewRevision<1||typeof expectedFingerprint!=='string'||!['in','out','none'].includes(impact))throw Error('invalid-correction');
 const base=doc(db,scope==='personal'?'personalSettings/'+uid+'/accountBalances/current':'accountBalances/shared');
 const source=doc(db,scope==='personal'?'personalTransactions':'transactions',id),ref=doc(base,'reviews',id);
 return runTransaction(db,async tx=>{
  const b=(await tx.get(base)).data(),current=(await tx.get(source)).data(),existing=(await tx.get(ref)).data();
  if(!b||b.revision!==expectedRevision)throw Error('baseline-changed');
  if(!current||current.status!=='confirmed'||current.date<=b.date||balanceReviewFingerprint(current)!==expectedFingerprint||(scope==='personal'?current.ownerUid!==uid:Object.hasOwn(current,'ownerUid')))throw Error('transaction-changed');
  const old=readBalanceReview(existing,id,scope,uid,expectedRevision);
  if(!old||old.fingerprint!==expectedFingerprint||existing.reviewRevision!==expectedReviewRevision)throw Error('review-changed');
  if(old.impact===impact)return false;
  const kind=transactionType(current);
  if(impact!=='none'&&((['expense','refund'].includes(kind)&&current.paymentMethod==='card')||(!['transfer','contribution'].includes(kind)&&impact!==(['income','refund'].includes(kind)?'in':'out'))))throw Error('invalid-impact');
  tx.set(ref,{...existing,impact,reviewRevision:expectedReviewRevision+1,reviewedBy:uid,reviewedAt:serverTimestamp()});
  return true;
 });
}
