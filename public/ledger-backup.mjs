import {validate,validateFixedCost,validateBudget,transactionType} from './core.mjs';
export const backupMaxBytes=8*1024*1024;
const keys=(x,list)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===list.length&&list.every(k=>Object.hasOwn(x,k));
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=1500&&!id.includes('/');
const requireFormat=ok=>{if(!ok)throw Error('家計簿バックアップの形式・範囲・内容を確認してください。')};
const commonKeys=['id','date','store','amount','kind','paymentMethod','housingSupport','parts','source','status','note'];
export function parseLedgerBackup(text){
 requireFormat(typeof text==='string');
 if(new TextEncoder().encode(text).length>backupMaxBytes)throw Error('JSONは8 MiBまで確認できます。');
 let value;try{value=JSON.parse(text)}catch{throw Error('JSONの書式を確認してください。')}
 requireFormat(keys(value,['format','scope','transactions','fixedCosts','budget'])&&value.format==='futari-ledger-backup-v1'&&['shared','personal'].includes(value.scope)&&Array.isArray(value.transactions)&&Array.isArray(value.fixedCosts)&&keys(value.budget,['amount','housingSupport']));
 validateBudget(value.budget);
 const personal=value.scope==='personal',ids=new Set();
 for(const row of value.transactions){
  requireFormat(keys(row,personal?[...commonKeys,'visibility']:Object.hasOwn(row,'contributorUid')?[...commonKeys,'contributorUid']:commonKeys)&&validId(row.id)&&!ids.has(row.id)&&typeof row.store==='string'&&typeof row.date==='string'&&typeof row.note==='string'&&row.parts&&typeof row.parts==='object'&&!Array.isArray(row.parts)&&typeof row.kind==='string'&&typeof row.paymentMethod==='string'&&typeof row.housingSupport==='boolean'&&['pending','confirmed','excluded'].includes(row.status)&&(['manual','mail'].includes(row.source)&&(!personal||['private','shared'].includes(row.visibility))));
  validate(row);ids.add(row.id);
 }
 ids.clear();
 for(const row of value.fixedCosts){
  requireFormat(keys(row,['id','name','amount','day','category','active'])&&validId(row.id)&&!ids.has(row.id));
  validateFixedCost(row);ids.add(row.id);
 }
 return value;
}
export function createLedgerBackup(scope,rows,fixed,budget,uid){
 requireFormat(['shared','personal'].includes(scope)&&Array.isArray(rows)&&Array.isArray(fixed));
 const personal=scope==='personal';
 const transactions=rows.map(row=>{
  requireFormat(personal?typeof uid==='string'&&uid.length>0&&row.ownerUid===uid:!Object.hasOwn(row,'ownerUid')&&!Object.hasOwn(row,'visibility'));
  const {id,date,store,amount,parts,source,status,note}=row;
  return {id,date,store,amount,kind:transactionType(row),paymentMethod:row.paymentMethod??'unknown',housingSupport:row.housingSupport??false,parts,source,status,note,...(personal?{visibility:row.visibility}:row.contributorUid?{contributorUid:row.contributorUid}:{})};
 });
 const text=JSON.stringify({format:'futari-ledger-backup-v1',scope,transactions,fixedCosts:fixed.map(({id,name,amount,day,category,active})=>({id,name,amount,day,category,active})),budget:{amount:budget.amount,housingSupport:budget.housingSupport}});
 parseLedgerBackup(text);return text;
}

// Called only after the strict v1/v2 backup parser has validated the file.
// Read-only: no ledger state, storage access, or file contents are persisted.
export function summarizeBackupContents(backup){
 const counts={confirmed:0,pending:0,excluded:0};
 let first=null,last=null;
 for(const row of backup.transactions){
  counts[row.status]++;
  if(first===null||row.date<first)first=row.date;
  if(last===null||row.date>last)last=row.date;
 }
 return {counts,first,last,budget:{amount:backup.budget.amount,housingSupport:backup.budget.housingSupport}};
}
