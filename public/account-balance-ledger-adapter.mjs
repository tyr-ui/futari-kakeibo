// Pure account-balance adapter. No network or persistence.
import {validDate,ledgerYearWindow,candidateIndex,transactionType,paymentMethods,transactionTypes} from './core.mjs';
import {estimateAccountBalance} from './account-balance-estimate.mjs';

const dateValid=v=>typeof v==='string'&&validDate(v);
const str=v=>typeof v==='string'&&v.length>0;
const unavailable=reason=>({status:'unavailable',reason,estimatedBalance:null});
// Include the +/-2-day duplicate horizon around (baseline.date, asOf].
export function balanceHistoryWindow(baselineDay,asOf){
 if(!dateValid(baselineDay)||!dateValid(asOf)||baselineDay>asOf)return null;
 const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
 const start=shift(baselineDay,-1),end=shift(asOf,3);
 return {start:start<'2000-01-01'?'2000-01-01':start,end:end>'2100-01-01'?'2100-01-01':end};
}
// An attribution is valid only for the exact financial fields reviewed.
// A changed date, amount, status, kind or payment method requires review again.
export function balanceReviewFingerprint(row){
 return JSON.stringify([row.date,row.amount,row.status,transactionType(row),row.paymentMethod??'unknown',row.store,row.source]);
}
export function estimateFromLedgerSnapshot({baseline,asOf,scope,ownerUid,snapshot,reviews=[],includeUnreflected=false}={}){
 if(!baseline)return unavailable('baseline-unset');
 if(!dateValid(baseline.date)||!Number.isSafeInteger(baseline.balance)||!dateValid(asOf)||asOf<baseline.date)return unavailable('invalid-baseline-or-date');
 if(!['personal','shared'].includes(scope)||!str(ownerUid))return unavailable('invalid-scope');
 // Callers must pass evidence about the exact query and server snapshot, not UI ready alone.
 if(!snapshot||snapshot.scope!==scope||snapshot.viewerUid!==ownerUid||snapshot.fromCache!==false||snapshot.hasPendingWrites!==false||snapshot.complete!==true||!Array.isArray(snapshot.rows))return unavailable('incomplete-history');
 let range;
 if(scope==='shared'){
  if(Object.hasOwn(snapshot,'range')){
   const expected=balanceHistoryWindow(baseline.date,asOf);
   if(snapshot.range?.start!==expected.start||snapshot.range?.end!==expected.end)return unavailable('incomplete-history');
   range=expected;
  }else{
   // Legacy year-window contexts used by existing callers and tests.
   if(typeof snapshot.year!=='string'||!/^20\d{2}$/.test(snapshot.year))return unavailable('incomplete-history');
   range=ledgerYearWindow(snapshot.year+'-01');
  }
 }else{
  if(snapshot.ownerUid!==ownerUid||snapshot.allOwnerTransactions!==true)return unavailable('incomplete-history');
  range={start:'2000-01-01',end:'2100-01-01'};
 }
 // Query end is exclusive. Include the existing ±2 day candidate horizon around
 // the balance period so that a potential duplicate near a boundary is not missed.
 const required=balanceHistoryWindow(baseline.date,asOf);
 if(range.start>required.start||range.end<required.end)return unavailable('incomplete-history');
 if(!Array.isArray(reviews))return unavailable('invalid-reviews');
 const reviewMap=new Map();
 for(const review of reviews){
  if(!review||review.scope!==scope||review.viewerUid!==ownerUid||!str(review.id)||reviewMap.has(review.id)||!str(review.fingerprint)||!['in','out','none'].includes(review.impact))return unavailable('invalid-reviews');
  reviewMap.set(review.id,review);
 }
 const ids=new Set(),rows=[];
 for(const row of snapshot.rows){
  if(!row||!str(row.id)||ids.has(row.id)||!dateValid(row.date)||row.date<range.start||row.date>=range.end||!str(row.store)||!['mail','manual'].includes(row.source)||!['pending','confirmed','excluded'].includes(row.status)||!Object.hasOwn(transactionTypes,transactionType(row))||!Object.hasOwn(paymentMethods,row.paymentMethod??'unknown')||!Number.isSafeInteger(row.amount)||row.amount===0)return unavailable('invalid-snapshot');
  if(scope==='personal'?row.ownerUid!==ownerUid:Object.hasOwn(row,'ownerUid'))return unavailable('scope-mismatch');
  ids.add(row.id);
  // Never trust attribution fields from a ledger row. Only the separately
  // reviewed, current fingerprint may supply an account direction.
  const {accountMatch,accountImpact,...data}=row;
  const current=reviewMap.get(row.id);
  rows.push({...data,scope,...(current?.fingerprint===balanceReviewFingerprint(row)?{accountImpact:current.impact}:{})});
 }
 const match=candidateIndex(rows),duplicates=new Set();
 // Potential duplicates are not silently deduplicated, even if they are both confirmed.
 for(const row of rows){
  if(row.status==='excluded'||row.date<=baseline.date||row.date>asOf)continue;
  if(match(row).some(other=>other.status!=='excluded'))duplicates.add(row.id);
 }
 return estimateAccountBalance({baseline,asOf,scope,ownerUid,rows,coverage:{from:baseline.date,through:asOf,complete:true},duplicateReviewComplete:true,unresolvedDuplicateIds:[...duplicates],includeUnreflected});
}

export function readBalanceReview(record,id,scope,viewerUid,baselineRevision){
 if(!record||record.scope!==scope||record.baselineRevision!==baselineRevision||(scope==='personal'?record.ownerUid!==viewerUid:Object.hasOwn(record,'ownerUid')))return null;
 return {scope,viewerUid,id,fingerprint:balanceReviewFingerprint(record.snapshot),impact:record.impact};
}
