// Synthetic SDK for normal-screen balance tests. Never contacts Firebase.
let clock=1;
const stamp=()=>({n:clock++,seconds:1796800000,nanoseconds:clock,isEqual(other){return this.n===other?.n}});
const baseline=(scope,balance)=>({scope,...(scope==='personal'?{ownerUid:'a'}:{}),revision:1,date:'2026-12-07',balance,updatedBy:'a',historyId:'r1',updatedAt:stamp()});
const row=(store,amount,scope)=>({date:'2026-12-08',store,amount,kind:'income',paymentMethod:'bank',source:'manual',status:'confirmed',parts:{},note:'',...(scope==='personal'?{ownerUid:'a'}:{})});
const shared=row('架空共用入金',5000,'shared'),personal=row('架空本人入金',3000,'personal');
const review=(r,scope)=>({scope,...(scope==='personal'?{ownerUid:'a'}:{}),baselineRevision:1,reviewRevision:1,snapshot:Object.fromEntries(['date','amount','status','kind','paymentMethod','store','source'].map(k=>[k,r[k]])),impact:'in',reviewedBy:'a',reviewedAt:stamp()});
const docs=new Map([
 ['members/a',{enabled:true}],['settings/budget',{amount:0,housingSupport:0}],['personalSettings/a',{amount:0,housingSupport:0}],
 ['transactions/shared-income',shared],['personalTransactions/private-income',personal],
 ['accountBalances/shared',baseline('shared',100000)],['personalSettings/a/accountBalances/current',baseline('personal',200000)],
 ['accountBalances/shared/reviews/shared-income',review(shared,'shared')],['personalSettings/a/accountBalances/current/reviews/private-income',review(personal,'personal')]
]);
for(const [path,scope,balance] of [['accountBalances/shared','shared',100000],['personalSettings/a/accountBalances/current','personal',200000]]){
 docs.set(path+'/history/r1',{scope,...(scope==='personal'?{ownerUid:'a'}:{}),revision:1,operation:'initialize',actorUid:'a',previous:null,next:{date:'2026-12-07',balance},createdAt:stamp()});
}
// Annual data shares the same synthetic DB as balance records.
const annual=(name,amount)=>({name,amount,day:1,category:'other',active:true,cycle:'annual',paymentMonth:12,createdBy:'a',updatedBy:'a',createdAt:stamp(),updatedAt:stamp()});
docs.set('annualFixedCosts/shared-fee',annual('架空共用年会費',12000));
docs.set('personalSettings/a/annualFixedCosts/private-fee',annual('架空本人年会費',6000));
const metadata={fromCache:false,hasPendingWrites:false},auth={currentUser:{uid:'a'}};
const control={writes:[],reads:[],failWrite:false,changeOnTransaction:false,changeReview(scope){const path=scope==='personal'?'personalSettings/a/accountBalances/current/reviews/private-income':'accountBalances/shared/reviews/shared-income';const old=docs.get(path);docs.set(path,{...old,reviewRevision:old.reviewRevision+1});},record(path){return JSON.parse(JSON.stringify(docs.get(path)))}};
control.clearBalance=scope=>{const base=scope==='personal'?'personalSettings/a/accountBalances/current':'accountBalances/shared';for(const key of docs.keys())if(key===base||key.startsWith(base+'/'))docs.delete(key)};
control.addReviewRows=()=>{for(let i=0;i<21;i++){const id='extra-'+i,r=row('架空追加照合'+i,10000+i*100,'shared');docs.set('transactions/'+id,r);docs.set('accountBalances/shared/reviews/'+id,review(r,'shared'))}for(let i=0;i<21;i++){const id='unreviewed-'+i,r=row('架空未照合'+i,30000+i*100,'shared');docs.set('transactions/'+id,r)}const debit={...row('架空デビット入金',80000,'shared'),paymentMethod:'debit'};docs.set('transactions/extra-debit',debit)};
control.addSharedPendingRow=()=>{docs.set('transactions/pending-shared',{date:'2026-12-08',store:'架空未確定出金',amount:1200,kind:'expense',paymentMethod:'bank',source:'manual',status:'pending',parts:{food:1200},note:''});for(const listener of listeners){if(listener.ref.path==='transactions'&&listener.ref.kind==='collection')listener.emit()}};
control.addBankNotice=()=>{const id='bank_'+'a'.repeat(64);docs.set('bankCandidates/'+id,{scope:'shared',kind:'incoming',date:'2026-12-08',amount:7777,review:'unreviewed'});return id};
control.setSharedBaselineDate=date=>{const p='accountBalances/shared';docs.set(p,{...docs.get(p),date})};
control.addSharedOverflow=()=>{for(let i=0;i<3001;i++)docs.set('transactions/overflow-'+i,row('架空上限確認'+i,100000+i,'shared'))};
control.balanceQueries=[];
const listeners=new Set();
control.changeLedgerRow=(path,patch)=>{docs.set(path,{...docs.get(path),...patch});for(const listener of listeners){if(path.startsWith(listener.ref.path+'/')&&listener.ref.kind==='collection')listener.emit()}};
window.balanceTest=control;
const ref=(kind,...segments)=>({kind,path:segments.map(s=>typeof s==='string'?s:s.path).join('/')});
const snap=p=>{const data=docs.get(p);return {id:p.split('/').at(-1),exists:()=>data!==undefined,data:()=>data,metadata}};
const read=r=>{
 if(r.kind==='doc')return snap(r.path);
 let rows=[...docs.keys()].filter(k=>k.startsWith(r.path+'/')&&k.split('/').length===r.path.split('/').length+1).map(snap);
 // The shared ledger is subscribed for a window around the display year;
 // honour its
 // date range so other years' rows really are absent until the year switches.
 if(r.path==='transactions'){for(const c of r.constraints??[]){if(c?.type==='where'&&c.field==='date'){rows=rows.filter(d=>{const v=d.data().date;return c.op==='>='?v>=c.value:c.op==='<'?v<c.value:true})}}}
 // Exercise the bounded balance queries faithfully, leaving other fixture queries unchanged.
 if(r.constraints?.some(c=>c?.type==='limit'&&c.count===3001)){
  control.balanceQueries.push({path:r.path,constraints:r.constraints});
  for(const c of r.constraints){if(c?.type==='where'){rows=rows.filter(d=>{const v=d.data()[c.field];return c.op==='=='?v===c.value:c.op==='>='?v>=c.value:c.op==='<'?v<c.value:false})}}
  const cap=r.constraints.find(c=>c?.type==='limit');rows=rows.slice(0,cap.count);
 }
 return {metadata,docs:rows};
};
const firestore={
 doc:(_db,...p)=>ref('doc',...(_db?.path?[_db,...p]:p)),collection:(_db,...p)=>ref('collection',...(_db?.path?[_db,...p]:p)),
 query:(r,...constraints)=>({...r,constraints}),where:(field,op,value)=>({type:'where',field,op,value}),orderBy:()=>null,limit:count=>({type:'limit',count}),
 initializeFirestore:()=>({}),memoryLocalCache:()=>({}),
 getDocFromServer:async r=>{control.reads.push(r.path);return read(r)},
 getDocsFromServer:async r=>{control.reads.push(r.path);return read(r)},
 onSnapshot:(r,_opts,cb)=>{let active=true;const listener={ref:r,emit:()=>{if(active)cb(read(r))}};listeners.add(listener);queueMicrotask(listener.emit);return()=>{active=false;listeners.delete(listener)}},
 serverTimestamp:stamp,
 runTransaction:async(_db,callback)=>{
  if(control.failWrite){control.failWrite=false;throw Error('synthetic write failure')}
  if(control.changeOnTransaction){control.changeOnTransaction=false;control.changeReview('shared')}
  const staged=[];
  const result=await callback({get:async r=>read(r),set:(r,d)=>staged.push([r.path,d]),update:(r,d)=>staged.push([r.path,{...docs.get(r.path),...d}]),delete:r=>staged.push([r.path,null])});
  for(const [path,value] of staged){control.writes.push(path);if(value===null)docs.delete(path);else docs.set(path,value)}
  return result;
 }
};
export async function loadFirebaseSdk(){return [{initializeApp:()=>({})},{getAuth:()=>auth,setPersistence:async()=>{},browserSessionPersistence:{},getRedirectResult:async()=>null,onAuthStateChanged:(_auth,cb)=>queueMicrotask(()=>cb(auth.currentUser)),signOut:async()=>{}},firestore]}
