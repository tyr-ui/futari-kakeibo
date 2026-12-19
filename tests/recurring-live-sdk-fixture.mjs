// Loaded only through a Playwright route. No external network or real credentials.
import {singleParts} from './core.mjs';
let clock=1;
const timestamp=(n=clock++)=>({n,isEqual(other){return this.n===other?.n}});
const plan=(name,amount,extra={})=>({name,amount,day:31,category:'other',active:true,createdBy:'a',updatedBy:'a',createdAt:timestamp(),updatedAt:timestamp(),...extra});
const docs=new Map([
 ['members/a',{enabled:true}],
 ['settings/budget',{amount:0,housingSupport:0}],
 ['personalSettings/a',{amount:0,housingSupport:0}],
 ['fixedCosts/rent',plan('架空月払い',1000)],
 ['annualFixedCosts/fee',plan('架空共用年会費',12000,{cycle:'annual',paymentMonth:6})],
 ['personalSettings/a/annualFixedCosts/private',plan('架空個人年会費',6000,{cycle:'annual',paymentMonth:7})],
]);
if(new URLSearchParams(location.search).has('fixedDetails')){
 docs.set('fixedCosts/stopped',plan('架空停止月払い',500,{active:false,day:10}));
 docs.set('annualFixedCosts/stopped-annual',plan('架空停止年払い',2400,{active:false,cycle:'annual',paymentMonth:2,day:28}));
}
if(new URLSearchParams(location.search).has('backupRoundtrip')){
 const expense=(store,amount)=>({date:'2026-01-01',store,amount,kind:'expense',paymentMethod:'cash',housingSupport:false,parts:singleParts('food',amount),source:'manual',status:'confirmed',note:'架空の往復検証',createdBy:'a',updatedBy:'a',createdAt:timestamp(),updatedAt:timestamp()});
 docs.set('transactions/shared-expense',expense('架空共用明細',4321));
 docs.set('personalTransactions/own-expense',{...expense('架空本人明細',1234),ownerUid:'a',visibility:'private'});
 docs.set('settings/budget',{amount:45000,housingSupport:0});
 docs.set('personalSettings/a',{amount:23000,housingSupport:0});
}
const metadata={fromCache:false,hasPendingWrites:false};
const auth={currentUser:{uid:'a'}};
const control={failAnnual:true,holdAnnual:false,release:null,reads:[],writes:[],changeOnSecondRead:false};
window.recurringTest=control;
control.setMalformedAnnual=value=>{const key='annualFixedCosts/malformed-fixture';if(value)docs.set(key,plan('架空不整合レコード',999999,{cycle:'annual',paymentMonth:8,ownerUid:'fixture-sensitive-value'}));else docs.delete(key)};
control.setSync=value=>{if(value===null)docs.delete('sync/status');else docs.set('sync/status',value)};
const ref=(kind,...segments)=>({kind,path:segments.join('/')});
const snap=p=>({id:p.split('/').at(-1),exists:()=>docs.has(p),data:()=>docs.get(p),metadata});
const querySnap=p=>({metadata,docs:[...docs.keys()].filter(k=>k.startsWith(p+'/')&&k.split('/').length===p.split('/').length+1).map(snap)});
const read=r=>r.kind==='doc'?snap(r.path):querySnap(r.path);
const firestore={
 doc:(_db,...p)=>ref('doc',...p),collection:(_db,...p)=>ref('collection',...p),
 query:r=>r,where:()=>null,orderBy:()=>null,
 initializeFirestore:()=>({}),memoryLocalCache:()=>({}),
 getDocFromServer:async r=>{
  if(r.path==='sync/status'){
   control.reads.push(r.path);
   if(control.failSync)throw Error('synthetic sync read failure');
   if(control.holdSync)await new Promise(resolve=>{control.releaseSync=resolve});
   if(control.syncCache)return {...read(r),metadata:{fromCache:true,hasPendingWrites:false}};
  }
  return read(r);
 },
 getDocsFromServer:async r=>{
  control.reads.push(r.path);
  if(control.changeOnSecondRead&&r.path==='personalSettings/a/annualFixedCosts'&&control.reads.filter(p=>p===r.path).length===2){const key=r.path+'/private';docs.set(key,{...docs.get(key),updatedAt:timestamp()});control.changeOnSecondRead=false}
  if(r.path==='annualFixedCosts'){
   if(control.failAnnual)throw Object.assign(Error('synthetic read failure'),{code:control.annualFailureCode||'permission-denied'});
   if(control.holdAnnual)await new Promise(resolve=>{control.release=resolve});
  }
  return read(r);
 },
 onSnapshot:(r,_opts,cb)=>{let active=true;queueMicrotask(()=>{if(active)cb(read(r))});return()=>{active=false}},
 serverTimestamp:()=>timestamp(),
 runTransaction:async(_db,callback)=>{
  const staged=[];
  const result=await callback({get:async r=>read(r),set:(r,d)=>staged.push([r.path,d]),delete:r=>staged.push([r.path,null])});
  for(const [path,value] of staged){control.writes.push(path);if(value===null)docs.delete(path);else docs.set(path,value)}
  return result;
 },
};
export async function loadFirebaseSdk(){
 return [{initializeApp:()=>({})},{getAuth:()=>auth,setPersistence:async()=>{},browserSessionPersistence:{},getRedirectResult:async()=>null,onAuthStateChanged:(_auth,cb)=>queueMicrotask(()=>cb(auth.currentUser)),signOut:async()=>{}},firestore];
}
