// Demo-only source; no Firebase reads or writes. Use the real pure calculation.
import {balanceHistoryWindow,balanceReviewFingerprint,estimateFromLedgerSnapshot} from './account-balance-ledger-adapter.mjs';
import {singleParts,emptyParts,fixedSummary,validDate} from './core.mjs';
const shift=(date,days)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
export function createBalanceDemo(asOf){
 const data={};
 for(const scope of ['shared','personal']){
  const personal=scope==='personal',ownerUid='demo',baseline={date:shift(asOf,-7),balance:personal?90000:120000};
  const entries=[
   ['in',-5,personal?'架空の給与入金':'架空の共用口座への拠出',personal?150000:80000,personal?'income':'contribution','bank','confirmed','in'],
   ['out',-3,personal?'架空の個人固定費':'架空の共用家賃',personal?35000:60000,'expense','bank','confirmed','out'],
   ['card',-2,personal?'架空の個人カード利用':'架空の共用カード利用',personal?7600:8000,'expense','card','confirmed',null],
   ['pending',-1,personal?'架空の個人未確定通知':'架空の共用未確定通知',personal?2600:2400,'expense','card','pending',null],
   ['unknown',-1,personal?'架空の個人未照合出金':'架空の共用未照合出金',personal?3400:3200,'expense','bank','confirmed',null]
  ];
  const rows=entries.map(([id,offset,store,amount,kind,paymentMethod,status])=>({id:'balance-demo-'+scope+'-'+id,date:shift(asOf,offset),store,amount,kind,paymentMethod,status,source:'manual',note:'架空データ',parts:kind==='expense'?singleParts(id==='out'?(personal?'unknown':'housing'):'unknown',amount):emptyParts(),...(personal?{ownerUid,visibility:'private'}:{})}));
  const reviews=entries.flatMap((entry,index)=>entry[7]?[{id:rows[index].id,scope,viewerUid:ownerUid,fingerprint:balanceReviewFingerprint(rows[index]),impact:entry[7]}]:[]);
  const out=rows.find(r=>r.id.endsWith('-out'));
  const fixed=[{id:'demo-fixed-'+scope+'-matched',name:out.store,amount:out.amount,day:Number(out.date.slice(8)),category:personal?'unknown':'housing',active:true},{id:'demo-fixed-'+scope+'-planned',name:personal?'架空の個人サービス':'架空の通信費',amount:personal?1200:4800,day:25,category:'unknown',active:true}];
  data[scope]={baseline,rows,reviews,ownerUid,fixed,budget:{amount:personal?80000:160000,housingSupport:0}};
 }
 return data;
}
export function readDemoBalance(data,scope,rows,asOf){
 const demo=data?.[scope];
 if(!demo||!['shared','personal'].includes(scope))return {result:{status:'unavailable',reason:'invalid-scope'}};
 const {baseline,ownerUid,reviews}=demo,range=balanceHistoryWindow(baseline.date,asOf);
 if(!range)return {result:{status:'unavailable',reason:'invalid-date'}};
 const personal=scope==='personal';
 const context={baseline,asOf,scope,ownerUid,reviews,snapshot:{scope,viewerUid:ownerUid,ownerUid:personal?ownerUid:undefined,allOwnerTransactions:personal,range,complete:true,fromCache:false,hasPendingWrites:false,rows:personal?rows:rows.filter(row=>row.date>=range.start&&row.date<range.end)}};
 return {context,result:estimateFromLedgerSnapshot(context)};
}

// Review-only candidates, not verified account obligations or a balance forecast.
export function remainingDemoFixed(plans,rows,asOf){
 if(!validDate(asOf))throw Error('集計日が不正です');
 const fixed=fixedSummary(plans,rows,asOf.slice(0,7));
 const items=[];let reviewCount=0,pastCount=0,total=0;
 for(const p of fixed.items){
  // Even a unique confirmed exact match is only a candidate, not proof of payment.
  if(p.matches.length||p.references.length||p.sharedCandidates){reviewCount++;continue;}
  if(p.due<asOf){pastCount++;continue;}
  items.push({name:p.name,due:p.due,amount:p.amount});total+=p.amount;
 }
 if(!Number.isSafeInteger(total))throw Error('固定費候補の合計が計算可能な範囲を超えています');
 return {items,total,reviewCount,pastCount};
}
