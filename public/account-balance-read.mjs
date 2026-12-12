// Explicit refresh only. SDK and scope guard supplied by authenticated caller.
import {validDate} from './core.mjs';
import {balanceHistoryWindow,estimateFromLedgerSnapshot,readBalanceReview} from './account-balance-ledger-adapter.mjs';

const unavailable=reason=>({result:{status:'unavailable',reason,estimatedBalance:null},context:null,revision:null});
const fresh=s=>s.metadata.fromCache===false&&s.metadata.hasPendingWrites===false;
// Bound explicit shared reads; never calculate from truncated results.
export const sharedBalanceReadLimit=3000;
export async function loadBalanceEstimate(api,db,{scope,uid,asOf,isCurrent}={}){
 const {doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer}=api;
 if(typeof isCurrent!=='function'||!isCurrent())return unavailable('context-changed');
 if(!['personal','shared'].includes(scope)||typeof uid!=='string'||!uid||uid.includes('/')||typeof asOf!=='string'||!validDate(asOf))return unavailable('invalid-scope-or-date');
 const personal=scope==='personal',base=doc(db,personal?'personalSettings/'+uid+'/accountBalances/current':'accountBalances/shared');
 try{
  const start=await getDocFromServer(base);
  if(!isCurrent())return unavailable('context-changed');
  if(!fresh(start))return unavailable('incomplete-history');
  if(!start.exists())return unavailable('baseline-unset');
  const b=start.data(),baseline={date:b.date,balance:b.balance};
  if(b.scope!==scope||(personal?b.ownerUid!==uid:Object.hasOwn(b,'ownerUid'))||!Number.isSafeInteger(b.revision)||b.revision<=0||typeof b.date!=='string'||!validDate(b.date)||!Number.isSafeInteger(b.balance)||b.date>asOf)return unavailable('invalid-baseline');
  const range=balanceHistoryWindow(b.date,asOf);
  const ledger=personal?query(collection(db,'personalTransactions'),where('ownerUid','==',uid)):query(collection(db,'transactions'),where('date','>=',range.start),where('date','<',range.end),orderBy('date','desc'),limit(sharedBalanceReadLimit+1));
  const reviewQuery=query(collection(base,'reviews'),where('baselineRevision','==',b.revision),...(personal?[]:[limit(sharedBalanceReadLimit+1)]));
  const [txs,reviewDocs]=await Promise.all([getDocsFromServer(ledger),getDocsFromServer(reviewQuery)]);
  if(!isCurrent())return unavailable('context-changed');
  if(!fresh(txs)||!fresh(reviewDocs))return unavailable('incomplete-history');
  if(!personal&&(txs.docs.length>sharedBalanceReadLimit||reviewDocs.docs.length>sharedBalanceReadLimit))return unavailable('shared-history-limit');
  const reviews=reviewDocs.docs.map(d=>{const data=d.data(),review=readBalanceReview(data,d.id,scope,uid,b.revision);return review&&Number.isSafeInteger(data.reviewRevision)&&data.reviewRevision>0?{...review,reviewRevision:data.reviewRevision}:null});
  if(reviews.some(r=>!r))return unavailable('invalid-reviews');
  // Separate queries are not an atomic snapshot. A baseline change is detected;
  // transaction changes are fingerprint-checked by the calculator and on save.
  const end=await getDocFromServer(base);
  if(!isCurrent())return unavailable('context-changed');
  if(!fresh(end)||!end.exists()||end.data().revision!==b.revision||end.data().date!==b.date||end.data().balance!==b.balance)return unavailable('baseline-changed');
  const context={scope,ownerUid:uid,baseline,asOf,reviews,snapshot:{scope,viewerUid:uid,ownerUid:personal?uid:undefined,allOwnerTransactions:personal,...(personal?{}:{range}),complete:true,fromCache:false,hasPendingWrites:false,rows:txs.docs.map(d=>({...d.data(),id:d.id}))}};
  // Include the same classified detail IDs used by the normal balance screen; no extra reads.
  const result=estimateFromLedgerSnapshot({...context,includeUnreflected:true});
  return result.status==='unavailable'?unavailable(result.reason):{result,context,revision:b.revision};
 }catch{return unavailable('read-failed');}
}
