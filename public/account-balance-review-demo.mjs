// Demo-only source; no Firebase reads or writes. Use the real pure calculation.
import {balanceHistoryWindow,balanceReviewFingerprint,estimateFromLedgerSnapshot} from './account-balance-ledger-adapter.mjs';
import {singleParts,emptyParts,validDate} from './core.mjs';
import {recurringFixedSummary} from './annual-fixed-costs.mjs';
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
  // Fictional confirmed card statements only; never infer a bill from spending or bank notices.
  const accountId='demo-account-'+scope;
  const debits=[
   {id:'demo-statement-'+scope+'-'+asOf.slice(0,7),scope,ownerUid:personal?ownerUid:undefined,kind:'cardStatement',accountId,date:asOf.slice(0,7)+'-27',amount:personal?18600:32000,status:'scheduled',label:personal?'架空の個人カード請求':'架空の共用カード請求'},
   {id:'demo-paid-'+scope+'-'+asOf.slice(0,7),scope,ownerUid:personal?ownerUid:undefined,kind:'cardStatement',accountId,date:asOf.slice(0,7)+'-01',amount:personal?9000:12000,status:'paid',label:'架空の支払済み請求'},
  ];
  data[scope]={baseline,rows,reviews,ownerUid,accountId,fixed,debits,budget:{amount:personal?80000:160000,housingSupport:0}};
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
 return {context,result:estimateFromLedgerSnapshot({...context,includeUnreflected:true})};
}

// Review-only candidates, not verified account obligations or a balance forecast.
export function remainingDemoFixed(plans,rows,asOf){
 if(!validDate(asOf))throw Error('集計日が不正です');
 const fixed=recurringFixedSummary(plans,rows,asOf.slice(0,7));
 const items=[];let reviewCount=0,pastCount=0,total=0;
 for(const p of fixed.dueItems){
  // Even a unique confirmed exact match is only a candidate, not proof of payment.
  if(p.matches.length||p.references.length||p.sharedCandidates){reviewCount++;continue;}
  if(p.due<asOf){pastCount++;continue;}
  items.push({name:p.name,due:p.due,amount:p.amount});total+=p.amount;
 }
 if(!Number.isSafeInteger(total))throw Error('固定費候補の合計が計算可能な範囲を超えています');
 return {items,total,reviewCount,pastCount};
}

// Demo fixture schedule only. Card billing amounts are not derived from ledger charges.
export function scheduledDemoDebits(records,scope,uid,asOf){
 if(!validDate(asOf)||!['shared','personal'].includes(scope)||!uid||!Array.isArray(records))throw Error('支払予定の集計条件が不正です');
 const ids=new Set(),items=[];let total=0,pastCount=0;
 for(const row of records){
  if(!row||row.scope!==scope||(scope==='personal'?row.ownerUid!==uid:row.ownerUid!==undefined))continue;
  if(typeof row.id!=='string'||!row.id||ids.has(row.id)||row.kind!=='cardStatement'||!validDate(row.date)||!Number.isSafeInteger(row.amount)||row.amount<=0||row.amount>100000000||!['scheduled','paid','cancelled'].includes(row.status)||typeof row.label!=='string'||!row.label.trim())throw Error('支払予定の形式または重複を確認してください');
  ids.add(row.id);
  if(row.status!=='scheduled'||!row.date.startsWith(asOf.slice(0,7)))continue;
  if(row.date<asOf){pastCount++;continue;}
  items.push({id:row.id,date:row.date,label:row.label,amount:row.amount});total+=row.amount;
 }
 if(!Number.isSafeInteger(total))throw Error('支払予定の合計が計算可能な範囲を超えています');
 return {items:items.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)),total,pastCount};
}

// A conditional example, not a month-end forecast. Same-day debits may already
// be included in the as-of balance; only strictly future, account-linked bills
// can be deducted. Unknown account links must never be inferred from scope.
export function demoDebitScenario({summary,records,scope,uid,accountId,asOf}){
 if(!summary||!['partial','estimated'].includes(summary.status)||!Number.isSafeInteger(summary.estimatedBalance)||typeof accountId!=='string'||!accountId)return null;
 const planned=scheduledDemoDebits(records,scope,uid,asOf);
 const byId=new Map(records.filter(r=>r?.scope===scope&&(scope==='personal'?r.ownerUid===uid:r.ownerUid===undefined)).map(r=>[r.id,r]));
 let deduction=0,linkedCount=0,sameDayCount=0,unlinkedCount=0,otherAccountCount=0;
 for(const item of planned.items){
  if(item.date===asOf){sameDayCount++;continue;}
  const account=byId.get(item.id)?.accountId;
  if(typeof account!=='string'||!account){unlinkedCount++;continue;}
  if(account!==accountId){otherAccountCount++;continue;}
  deduction+=item.amount;linkedCount++;
 }
 const after=summary.estimatedBalance-deduction;
 if(!linkedCount||!Number.isSafeInteger(deduction)||!Number.isSafeInteger(after))return null;
 return {after,deduction,linkedCount,sameDayCount,unlinkedCount,otherAccountCount,partial:summary.status==='partial'};
}

// Explicit fictional inputs only. Nothing is inferred from bank or card history.
export function addDemoDebit(records,{scope,uid,accountId,asOf,id,label,date,amount,linked}){
 scheduledDemoDebits(records,scope,uid,asOf);
 const title=typeof label==='string'?label.trim():'';
 if(!title||title.length>80||typeof id!=='string'||!id||records.some(r=>r.id===id)||!validDate(date)||date<asOf||date.slice(0,7)!==asOf.slice(0,7)||!Number.isSafeInteger(amount)||amount<=0||amount>100000000||typeof linked!=='boolean'||(linked&&(typeof accountId!=='string'||!accountId)))throw Error('今月の引落日・請求名・金額・口座を確認してください。');
 const owned=r=>r.scope===scope&&(scope==='personal'?r.ownerUid===uid:r.ownerUid===undefined);
 if(records.some(r=>owned(r)&&r.status==='scheduled'&&r.date===date&&r.amount===amount&&r.label===title))throw Error('同じ請求の引落予定がすでにあります。');
 return [...records,{id,scope,ownerUid:scope==='personal'?uid:undefined,kind:'cardStatement',date,amount,status:'scheduled',label:title,...(linked?{accountId}:{})}];
}
export function cancelDemoDebit(records,{scope,uid,asOf,id}){
 scheduledDemoDebits(records,scope,uid,asOf);
 const matches=records.filter(r=>r.id===id&&r.scope===scope&&(scope==='personal'?r.ownerUid===uid:r.ownerUid===undefined)&&r.status==='scheduled');
 if(matches.length!==1)throw Error('対象の予定を確認してください。');
 return records.map(r=>r===matches[0]?{...r,status:'cancelled'}:r);
}

// Resolve only calculator-classified rows from the same validated demo snapshot.
export function demoUnreflectedDetails(loaded){
 const s=loaded?.result,ctx=loaded?.context;
 if(!ctx||!['partial','estimated'].includes(s?.status)||!Array.isArray(s.unreflected)||s.unreflected.length!==s.pending+s.unresolved)return null;
 const rows=new Map(ctx.snapshot.rows.map(r=>[r.id,r]));const seen=new Set(),details=[];
 const labels={pending:'未確定',duplicate:'重複の可能性',invalid:'取引内容を確認',unmatched:'口座未照合・保留'};
 for(const item of s.unreflected){const row=rows.get(item.id);if(!row||seen.has(item.id)||!Object.hasOwn(labels,item.reason))return null;seen.add(item.id);details.push({id:row.id,name:row.store,date:row.date,amount:row.amount,reason:labels[item.reason]});}
 return details;
}
