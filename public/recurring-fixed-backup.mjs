// Reuse the strict v1 parser without silently dropping annual plans.
// for transactions, scope, budget and the common fixed-cost fields.
import {backupMaxBytes,parseLedgerBackup,createLedgerBackup} from './ledger-backup.mjs';
import {validateRecurringFixedCost} from './annual-fixed-costs.mjs';
const format='futari-ledger-recurring-backup-v2';
const baseKeys=['id','name','amount','day','category','active'];
const exactKeys=(row,fields)=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===fields.length&&fields.every(k=>Object.hasOwn(row,k));
const check=ok=>{if(!ok)throw Error('年払い対応バックアップの形式を確認してください。')};
const common=row=>Object.fromEntries(baseKeys.map(k=>[k,row[k]]));
export function parseRecurringBackup(text){
 check(typeof text==='string'&&new TextEncoder().encode(text).length<=backupMaxBytes);
 let value;try{value=JSON.parse(text)}catch{throw Error('JSONの書式を確認してください。')}
 if(value?.format==='futari-ledger-backup-v1')return parseLedgerBackup(text);
 check(exactKeys(value,['format','scope','transactions','fixedCosts','budget'])&&value.format===format&&Array.isArray(value.fixedCosts));
 for(const row of value.fixedCosts){
  const fields=[...(row?.cycle==='annual'?[...baseKeys,'cycle','paymentMonth']:Object.hasOwn(row??{},'cycle')?[...baseKeys,'cycle']:baseKeys),...(Object.hasOwn(row??{},'activePeriods')?['activePeriods']:[])];
  check(exactKeys(row,fields));validateRecurringFixedCost(row);
 }
 parseLedgerBackup(JSON.stringify({...value,format:'futari-ledger-backup-v1',fixedCosts:value.fixedCosts.map(common)}));
 return value;
}
export function createRecurringBackup(scope,rows,fixed,budget,uid){
 check(Array.isArray(fixed));
 const plans=fixed.map(row=>{
  validateRecurringFixedCost(row);
  return {...common(row),...(Object.hasOwn(row,'cycle')?{cycle:row.cycle}:{}),...(Object.hasOwn(row,'paymentMonth')?{paymentMonth:row.paymentMonth}:{}),...(Object.hasOwn(row,'activePeriods')?{activePeriods:row.activePeriods}:{})};
 });
 const legacy=createLedgerBackup(scope,rows,fixed.map(common),budget,uid);
 const text=JSON.stringify({...JSON.parse(legacy),format,fixedCosts:plans});
 parseRecurringBackup(text);return text;
}
