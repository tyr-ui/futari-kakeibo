// Separate experimental archive. Not a complete ledger backup, not a migration.
import {backupMaxBytes} from '../public/ledger-backup.mjs';
import {planBaselineChange} from './account-balance-baseline.mjs';
const format='futari-balance-archive-v1';
const exact=(v,ks)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const ensure=(v)=>{if(!v)throw Error('invalid-balance-archive');};
const sameValue=(a,b)=>a===null||b===null?a===b:a.date===b.date&&a.balance===b.balance;
const identity=(scope,uid)=>scope==='personal'?{scope,ownerUid:uid}:{scope};
const identityMatches=(record,scope,uid)=>record.scope===scope&&(scope==='personal'?record.ownerUid===uid:!Object.hasOwn(record,'ownerUid'));
function validateArchive(a,scope,uid){
 ensure(['personal','shared'].includes(scope)&&typeof uid==='string'&&uid.trim().length>0);
 const id=identity(scope,uid),keys=Object.keys(id);
 ensure(exact(a,['format',...keys,'baseline','history'])&&a.format===format&&identityMatches(a,scope,uid)&&Array.isArray(a.history));
 if(a.baseline===null){ensure(a.history.length===0);return a;}
 ensure(exact(a.baseline,[...keys,'revision','date','balance','updatedBy'])&&identityMatches(a.baseline,scope,uid)&&a.history.length>0&&a.baseline.revision===a.history.length);
 let current=null;
 for(const event of a.history){
  ensure(exact(event,[...keys,'revision','operation','actorUid','previous','next'])&&identityMatches(event,scope,uid));
  ensure(event.previous===null||exact(event.previous,['date','balance']));
  ensure(sameValue(event.previous,current?{date:current.date,balance:current.balance}:null));
  ensure(scope!=='personal'||event.actorUid===uid);
  const plan=planBaselineChange({scope,actorUid:event.actorUid,current,expectedRevision:current?.revision??0,next:event.next,observedToday:'2099-12-31',operation:event.operation});
  ensure(plan.changed&&plan.next.revision===event.revision);
  current=plan.next;
 }
 ensure(current.revision===a.baseline.revision&&current.date===a.baseline.date&&current.balance===a.baseline.balance&&current.updatedBy===a.baseline.updatedBy);
 return a;
}
export function parseBalanceArchive(text,scope,uid){
 ensure(typeof text==='string'&&new TextEncoder().encode(text).length<=backupMaxBytes);
 let a;try{a=JSON.parse(text)}catch{throw Error('invalid-balance-archive');}
 return validateArchive(a,scope,uid);
}
// Only export after the complete server snapshot AND its history have been obtained.
// The caller must obtain consistent records; the chain verification also rejects gaps.
export function createBalanceArchive({scope,uid,baseline,history,complete,fromCache,hasPendingWrites}={}){
 ensure(complete===true&&fromCache===false&&hasPendingWrites===false&&baseline!==undefined&&Array.isArray(history));
 const text=JSON.stringify({format,...identity(scope,uid),baseline,history});
 parseBalanceArchive(text,scope,uid);return text;
}
// Conservative recovery preview: don't replay historical actors or overwrite an
// existing baseline. Keep the exported archive as evidence. A separately approved
// initialize operation may recover its latest value, NOT restore the audit trail.
export function previewBalanceRecovery(text,{scope,uid,current,observedToday}={}){
 const archive=parseBalanceArchive(text,scope,uid);
 ensure(current!==undefined);
 if(current!==null){
  ensure(exact(current,[...Object.keys(identity(scope,uid)),'revision','date','balance','updatedBy'])&&identityMatches(current,scope,uid));
  return {status:'existing-baseline',canInitialize:false,archiveRevision:archive.baseline?.revision??0};
 }
 if(archive.baseline===null)return {status:'empty-archive',canInitialize:false,archiveRevision:0};
 const next={date:archive.baseline.date,balance:archive.baseline.balance};
 planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next,observedToday,operation:'initialize'});
 return {status:'confirm-initialize',canInitialize:true,archiveRevision:archive.baseline.revision,historyRestored:false,requiresExplicitConfirmation:true,next};
}
