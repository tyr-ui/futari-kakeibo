// Experimental read-only export. No restoration or automatic reads.
import {createBalanceArchive} from './account-balance-archive.mjs';
import {createBalanceReviewArchive} from './account-balance-review-archive.mjs';
const fresh=s=>s?.metadata?.fromCache===false&&s.metadata.hasPendingWrites===false;
const check=ok=>{if(!ok)throw Error('incomplete-balance-archive')};
export function loadBaselineArchive(api,db,options){return loadArchive(api,db,options,false)}
export function loadBalanceReviewArchive(api,db,options){return loadArchive(api,db,options,true)}
async function loadArchive(api,db,{scope,uid,isCurrent}={},includeReviews){
 const current=()=>{if(typeof isCurrent!=='function'||!isCurrent())throw Error('context-changed')};
 current();
 check(['shared','personal'].includes(scope)&&typeof uid==='string'&&uid.trim()===uid&&uid.length>0&&!uid.includes('/'));
 const {doc,collection,getDocFromServer,getDocsFromServer}=api;
 const ref=doc(db,scope==='personal'?'personalSettings/'+uid+'/accountBalances/current':'accountBalances/shared');
 function baseline(snap){
  check(fresh(snap));
  if(!snap.exists())return null;
  const {historyId,updatedAt,...value}=snap.data();
  check(historyId==='r'+value.revision&&updatedAt!=null);
  return value;
 }
 const start=baseline(await getDocFromServer(ref));current();
 const snapshot=await getDocsFromServer(collection(ref,'history'));current();check(fresh(snapshot));
 const history=snapshot.docs.map(d=>{
  const {createdAt,...event}=d.data();
  check(d.id==='r'+event.revision&&createdAt!=null);
  return event;
 }).sort((a,b)=>a.revision-b.revision);
 // Two review reads detect changed, added or removed records during export.
 // This is a consistency check, not a transaction spanning collections.
 async function reviews(){
  const snap=await getDocsFromServer(collection(ref,'reviews'));current();check(fresh(snap));
  return snap.docs.map(d=>{
   const {reviewedAt,...value}=d.data();
   check(reviewedAt!=null&&!Object.hasOwn(value,'id'));
   return {id:d.id,...value,reviewedAt:{seconds:reviewedAt.seconds,nanoseconds:reviewedAt.nanoseconds}};
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 }
 const first=includeReviews?await reviews():null;
 if(includeReviews)check(JSON.stringify(first)===JSON.stringify(await reviews()));
 const end=baseline(await getDocFromServer(ref));current();
 check(JSON.stringify(start)===JSON.stringify(end));
 const text=createBalanceArchive({scope,uid,baseline:start,history,complete:true,fromCache:false,hasPendingWrites:false});
 return includeReviews?createBalanceReviewArchive(text,first,scope,uid):text;
}
