// Trial baseline update plan for #144. The caller must enforce membership,
// verify the authoritative revision in a transaction, and atomically write the
// next baseline and an immutable history event. This does not access a DB.
import {validDate} from './core.mjs';
const dateValid=d=>typeof d==='string'&&validDate(d);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const validValue=v=>v&&dateValid(v.date)&&Number.isSafeInteger(v.balance);
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const hasExactKeys=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const identity=(scope,uid)=>scope==='personal'?{scope,ownerUid:uid}:{scope};
function sameScope(record,scope,uid){
 return record?.scope===scope&&(scope==='personal'?record.ownerUid===uid:!Object.hasOwn(record,'ownerUid'));
}
export function lastCompletedBalanceDay(observedToday){
 if(!dateValid(observedToday))return null;
 const previous=new Date(Date.parse(observedToday)-86400000).toISOString().slice(0,10);
 return dateValid(previous)?previous:null;
}
export function planBaselineChange({scope,actorUid,current,expectedRevision,next,observedToday,operation}={}){
 if(!['personal','shared'].includes(scope)||!nonempty(actorUid))throw Error('invalid-scope');
 if(!validRevision(expectedRevision)||current===undefined)throw Error('invalid-revision');
 const latest=lastCompletedBalanceDay(observedToday);
 if(!latest||!hasExactKeys(next,['date','balance'])||!validValue(next)||next.date>observedToday)throw Error('invalid-baseline');
 if(next.date>latest)throw Error('baseline-day-not-completed');
 const id=identity(scope,actorUid);
 if(current!==null){
  const keys=[...Object.keys(id),'revision','date','balance','updatedBy'];
  if(!hasExactKeys(current,keys)||!sameScope(current,scope,actorUid)||!validValue(current)||!nonempty(current.updatedBy)||!validRevision(current.revision)||current.revision===0||
   (scope==='personal'&&current.updatedBy!==actorUid))throw Error('invalid-current');
 }
 const revision=current?.revision??0;
 if(expectedRevision!==revision)throw Error('revision-conflict');
 if(current===null?operation!=='initialize':!['reconcile','correct'].includes(operation))throw Error('invalid-operation');
 if(current&&operation==='reconcile'&&next.date<=current.date)throw Error('reconcile-date-must-advance');
 if(current&&next.date===current.date&&next.balance===current.balance)return {changed:false,expectedRevision:revision,next:{...current},history:null};
 if(!Number.isSafeInteger(revision+1))throw Error('revision-overflow');
 const previous=current?{date:current.date,balance:current.balance}:null;
 const updated={...id,revision:revision+1,date:next.date,balance:next.balance,updatedBy:actorUid};
 // Do not infer spending from the difference between balances on different days.
 // The two values are evidence for later reconciliation, not a ledger transaction.
 const history={...id,revision:updated.revision,operation,actorUid,previous,next:{date:next.date,balance:next.balance}};
 return {changed:true,expectedRevision:revision,next:updated,history};
}
