// Experimental v2 evidence archive, not a ledger backup or automatic recovery.
// Each review is the latest stored revision for its transaction, not an audit log.
import {backupMaxBytes} from './ledger-backup.mjs';
import {validDate,transactionTypes,paymentMethods} from './core.mjs';
import {parseBalanceArchive,previewBalanceRecovery} from './account-balance-archive.mjs';
const exact=(v,ks)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const check=ok=>{if(!ok)throw Error('invalid-balance-review-archive')};
const str=s=>typeof s==='string'&&s.trim().length>0;
const revision=n=>Number.isSafeInteger(n)&&n>0;
const idValid=s=>str(s)&&s.length<=1500&&!s.includes('/');
const timestamp=t=>exact(t,['seconds','nanoseconds'])&&Number.isSafeInteger(t.seconds)&&t.seconds>=-62135596800&&t.seconds<=253402300799&&Number.isInteger(t.nanoseconds)&&t.nanoseconds>=0&&t.nanoseconds<1e9;
export function parseBalanceReviewArchive(text,scope,uid){
 check(typeof text==='string'&&new TextEncoder().encode(text).length<=backupMaxBytes);
 let a;try{a=JSON.parse(text)}catch{throw Error('invalid-balance-review-archive')}
 check(exact(a,['format','baselineArchive','reviews'])&&a.format==='futari-balance-archive-v2'&&Array.isArray(a.reviews));
 const base=parseBalanceArchive(JSON.stringify(a.baselineArchive),scope,uid);
 const seen=new Set(),byRevision=new Map(base.history.map(e=>[e.revision,e.next.date]));
 for(const review of a.reviews){
  check(exact(review,['id','scope',...(scope==='personal'?['ownerUid']:[]),'baselineRevision','reviewRevision','snapshot','impact','reviewedBy','reviewedAt']));
  check(idValid(review.id)&&!seen.has(review.id)&&review.scope===scope&&(scope!=='personal'||review.ownerUid===uid&&review.reviewedBy===uid)&&str(review.reviewedBy)&&timestamp(review.reviewedAt)&&revision(review.baselineRevision)&&byRevision.has(review.baselineRevision)&&revision(review.reviewRevision));
  const s=review.snapshot;
  check(exact(s,['date','amount','status','kind','paymentMethod','store','source'])&&typeof s.date==='string'&&validDate(s.date)&&s.date>byRevision.get(review.baselineRevision)&&s.status==='confirmed'&&typeof s.kind==='string'&&Object.hasOwn(transactionTypes,s.kind)&&typeof s.paymentMethod==='string'&&Object.hasOwn(paymentMethods,s.paymentMethod)&&str(s.store)&&s.store.length<=120&&Number.isSafeInteger(s.amount)&&Math.abs(s.amount)<=100000000&&(s.kind==='refund'?s.amount<0:s.kind==='advance'?s.amount!==0:s.amount>0)&&['manual','mail'].includes(s.source));
  check(['in','out','none'].includes(review.impact)&&(review.impact==='none'||(!(['expense','refund'].includes(s.kind)&&s.paymentMethod==='card')&&(['transfer','contribution'].includes(s.kind)||review.impact===(['income','refund'].includes(s.kind)||(s.kind==='advance'&&s.amount<0)?'in':'out')))));
  seen.add(review.id);
 }
 return a;
}
export function createBalanceReviewArchive(baselineText,reviews,scope,uid){
 const baselineArchive=parseBalanceArchive(baselineText,scope,uid);
 const text=JSON.stringify({format:'futari-balance-archive-v2',baselineArchive,reviews});
 parseBalanceReviewArchive(text,scope,uid);return text;
}

// Read-only recovery candidate. The destination must be a fresh, complete v2
// archive from loadBalanceReviewArchive, not a locally fabricated empty value.
// A separate transaction must recheck absence before any future initialization.
// Shared archives do not carry a household ID: provenance must be confirmed.
export function previewBalanceReviewRecovery(sourceText,{scope,uid,destinationText,observedToday}={}){
 const source=parseBalanceReviewArchive(sourceText,scope,uid);
 const destination=parseBalanceReviewArchive(destinationText,scope,uid);
 const preview=previewBalanceRecovery(JSON.stringify(source.baselineArchive),{
  scope,uid,current:destination.baselineArchive.baseline,observedToday
 });
 return {...preview,historyRestored:false,reviewsRestored:false,
  archivedHistoryCount:source.baselineArchive.history.length,
  archivedReviewCount:source.reviews.length,
  requiresSourceConfirmation:true};
}
