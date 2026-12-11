// Pure storage/settlement contract. Not wired to production reads or writes.
// An account ID is an opaque confirmed association, never a bank login or number.
import {validDate,transactionType} from './core.mjs';
import {balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const day=v=>typeof v==='string'&&validDate(v);
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=100000000;
const revision=v=>Number.isSafeInteger(v)&&v>0;
const keys=(o,allowed)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k));
const fail=()=>{throw Error('支払予定の形式・対象口座・照合状態を確認してください。')};
function context(ctx){
 if(!ctx||!['shared','personal'].includes(ctx.scope)||!id(ctx.uid)||!id(ctx.accountId)||!revision(ctx.baselineRevision))fail();
}
function belongs(r,ctx){return r.scope===ctx.scope&&(ctx.scope==='personal'?r.ownerUid===ctx.uid:!Object.hasOwn(r,'ownerUid'))&&r.accountId===ctx.accountId}
export function validatePaymentSchedule(records,ctx){
 context(ctx);
 if(!Array.isArray(records)||records.length>5000)fail();
 const seen=new Set(),links=new Set(),bills=new Set();
 for(const r of records){
  if(!keys(r,['version','id','scope','ownerUid','accountId','revision','kind','label','due','amount','status','settlement'])||r.version!==1||!belongs(r,ctx)||!id(r.id)||seen.has(r.id)||!revision(r.revision)||r.kind!=='cardStatement'||typeof r.label!=='string'||!r.label.trim()||r.label!==r.label.trim()||r.label.length>80||!day(r.due)||!amount(r.amount)||!['scheduled','cancelled','paid'].includes(r.status))fail();
  seen.add(r.id);
  const bill=JSON.stringify([r.label.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),r.due,r.amount]);
  if(r.status!=='cancelled'){if(bills.has(bill))fail();bills.add(bill)}
  if(r.status==='paid'){
   const s=r.settlement;
   if(!keys(s,['transactionId','fingerprint','baselineRevision'])||!id(s.transactionId)||typeof s.fingerprint!=='string'||!s.fingerprint||s.fingerprint.length>2000||!revision(s.baselineRevision)||links.has(s.transactionId))fail();
   links.add(s.transactionId);
  }else if(Object.hasOwn(r,'settlement'))fail();
 }
 return records;
}
// Match only a reviewed, current bank settlement of exactly the confirmed amount.
// Same date is deliberately required; shifted withdrawals stay unresolved.
function matches(row,r,ctx,review,asOf){
 return row&&id(row.id)&&day(asOf)&&day(row.date)&&row.date===r.due&&row.date<=asOf&&row.status==='confirmed'&&transactionType(row)==='settlement'&&row.paymentMethod==='bank'&&row.amount===r.amount&&
 (ctx.scope==='personal'?row.ownerUid===ctx.uid:!Object.hasOwn(row,'ownerUid'))&&
 review?.scope===ctx.scope&&review.viewerUid===ctx.uid&&review.id===row.id&&review.baselineRevision===ctx.baselineRevision&&review.accountId===ctx.accountId&&review.impact==='out'&&review.fingerprint===balanceReviewFingerprint(row);
}
// The caller must establish complete server evidence and duplicate review independently.
function verifiedEvidence(e){
 return e?.complete===true&&e.fromCache===false&&e.hasPendingWrites===false&&Array.isArray(e.rows)&&Array.isArray(e.reviews)&&Array.isArray(e.unresolvedDuplicateIds)&&e.rows.every(r=>r&&id(r.id))&&new Set(e.rows.map(r=>r.id)).size===e.rows.length;
}
function checkedMatch(r,ctx,e,asOf,transactionId){
 if(!verifiedEvidence(e)||e.unresolvedDuplicateIds.includes(transactionId))return null;
 const row=e.rows.find(x=>x.id===transactionId),reviews=e.reviews.filter(x=>x?.id===transactionId);
 return reviews.length===1&&matches(row,r,ctx,reviews[0],asOf)?row:null;
}
export function confirmSchedulePayment(records,ctx,{id:recordId,expectedRevision,transactionId,asOf,evidence}){
 validatePaymentSchedule(records,ctx);
 const record=records.find(r=>r.id===recordId);
 if(!record||record.status!=='scheduled'||record.revision!==expectedRevision||!revision(record.revision+1))fail();
 const row=checkedMatch(record,ctx,evidence,asOf,transactionId);
 if(!row||records.some(r=>r.settlement?.transactionId===transactionId))fail();
 const next=records.map(r=>r===record?{...r,revision:r.revision+1,status:'paid',settlement:{transactionId,fingerprint:balanceReviewFingerprint(row),baselineRevision:ctx.baselineRevision}}:r);
 return validatePaymentSchedule(next,ctx);
}
// Stale paid references are review-needed, never automatically scheduled or paid.
// No result implies a balance change: the ledger alone supplies posted cash flow.
export function schedulePaymentState(record,ctx,evidence,asOf){
 validatePaymentSchedule([record],ctx);
 if(!day(asOf))fail();
 if(record.status==='cancelled')return 'cancelled';
 if(record.status==='scheduled')return record.due<asOf?'overdue-review':'scheduled';
 const s=record.settlement;
 const row=s.baselineRevision===ctx.baselineRevision?checkedMatch(record,ctx,evidence,asOf,s.transactionId):null;
 return row&&balanceReviewFingerprint(row)===s.fingerprint?'paid-confirmed':'payment-review';
}
