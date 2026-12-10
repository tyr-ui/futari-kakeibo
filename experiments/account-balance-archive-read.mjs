// Experimental read-only export of baseline and immutable history. Does not export
// transaction attribution reviews or permit restoration. No automatic reads.
import {createBalanceArchive} from './account-balance-archive.mjs';
const fresh=s=>s?.metadata?.fromCache===false&&s.metadata.hasPendingWrites===false;
const check=ok=>{if(!ok)throw Error('incomplete-balance-archive')};
export async function loadBaselineArchive(api,db,{scope,uid,isCurrent}={}){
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
 const end=baseline(await getDocFromServer(ref));current();
 check(JSON.stringify(start)===JSON.stringify(end));
 return createBalanceArchive({scope,uid,baseline:start,history,complete:true,fromCache:false,hasPendingWrites:false});
}
