// Experimental format only; no Firestore reads, restore or production UI.
import {backupMaxBytes,parseLedgerBackup} from '../public/ledger-backup.mjs';
import {transferLinkKey,inspectTransferLink} from './ledger-transfer-v2.mjs';
const format='futari-ledger-linked-backup-experiment-v2';
const keys=(x,list)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===list.length&&list.every(k=>Object.hasOwn(x,k));
const requireValid=ok=>{if(!ok)throw Error('会計連携バックアップの形式・参照・重複を確認してください。')};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(id);
export function parseLinkedBackup(text){
 requireValid(typeof text==='string'&&new TextEncoder().encode(text).length<=backupMaxBytes);
 let value;try{value=JSON.parse(text)}catch{throw Error('会計連携バックアップのJSON形式を確認してください。')}
 requireValid(keys(value,['format','ledger','links','locks'])&&value.format===format&&Array.isArray(value.links)&&Array.isArray(value.locks));
 const ledger=parseLedgerBackup(JSON.stringify(value.ledger));
 requireValid(ledger.scope==='shared'&&value.links.length===value.locks.length&&value.links.length<=ledger.transactions.length);
 const rows=new Map(ledger.transactions.map(row=>[row.id,row]));
 const links=new Map(),used=new Set(),locks=new Map(),review=[];
 for(const link of value.links){
  requireValid(keys(link,Object.hasOwn(link??{},'reviewHold')?['id','transactionId','receipt','reviewHold']:['id','transactionId','receipt'])&&validId(link.transactionId)&&rows.has(link.transactionId)&&!used.has(link.transactionId)&&!links.has(link.id));
  requireValid(link.id===transferLinkKey(link.receipt)&&link.receipt.store===link.receipt.store.trim());
  if(Object.hasOwn(link,'reviewHold')){
   const hold=link.reviewHold;
   requireValid(keys(hold,['reason','at'])&&['wrong-receipt','wrong-transaction','changed-receipt','other'].includes(hold.reason)&&typeof hold.at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(hold.at)&&Number.isFinite(Date.parse(hold.at))&&new Date(hold.at).toISOString()===hold.at);
  }
  links.set(link.id,link);used.add(link.transactionId);
  // Preserve historical associations even if a transaction was later corrected or excluded.
  if(Object.hasOwn(link,'reviewHold')||inspectTransferLink(link.receipt,link,rows.get(link.transactionId))!=='linked')review.push(link.id);
 }
 for(const lock of value.locks){
  requireValid(keys(lock,['id','linkId'])&&validId(lock.id)&&!locks.has(lock.id)&&links.has(lock.linkId)&&links.get(lock.linkId).transactionId===lock.id);
  locks.set(lock.id,lock);
 }
 for(const link of links.values())requireValid(locks.get(link.transactionId)?.linkId===link.id);
 return {backup:value,reviewLinkIds:review};
}
// Callers must supply an explicitly complete shared ledger snapshot and both projected
// link collections. Audit identities/timestamps are deliberately not accepted.
export function createLinkedBackup(ledgerV1Text,links,locks){
 const ledger=parseLedgerBackup(ledgerV1Text);
 const text=JSON.stringify({format,ledger,links,locks});
 parseLinkedBackup(text);
 return text;
}
