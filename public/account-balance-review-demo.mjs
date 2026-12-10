// Demo-only source; no Firebase reads or writes. Use the real pure calculation.
import {balanceHistoryWindow,balanceReviewFingerprint,estimateFromLedgerSnapshot} from './account-balance-ledger-adapter.mjs';
import {singleParts,emptyParts} from './core.mjs';
const shift=(date,days)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
export function createBalanceDemo(asOf){
 const data={};
 for(const scope of ['shared','personal']){
  const personal=scope==='personal',ownerUid='demo',baseline={date:shift(asOf,-7),balance:personal?90000:120000};
  const entries=[
   ['in',-5,'架空の入金',personal?150000:80000,personal?'income':'contribution','bank','confirmed','in'],
   ['out',-3,'架空の口座引落',personal?35000:60000,'expense','bank','confirmed','out'],
   ['card',-2,'架空のカード利用',8000,'expense','card','confirmed',null],
   ['pending',-1,'架空の未確定通知',2400,'expense','card','pending',null],
   ['unknown',-1,'架空の未照合出金',3200,'expense','bank','confirmed',null]
  ];
  const rows=entries.map(([id,offset,store,amount,kind,paymentMethod,status])=>({id:'balance-demo-'+scope+'-'+id,date:shift(asOf,offset),store,amount,kind,paymentMethod,status,source:'manual',note:'架空データ',parts:kind==='expense'?singleParts('unknown',amount):emptyParts(),...(personal?{ownerUid,visibility:'private'}:{})}));
  const reviews=entries.flatMap((entry,index)=>entry[7]?[{id:rows[index].id,scope,viewerUid:ownerUid,fingerprint:balanceReviewFingerprint(rows[index]),impact:entry[7]}]:[]);
  data[scope]={baseline,rows,reviews,ownerUid};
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
