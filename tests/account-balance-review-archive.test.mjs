import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBalanceReviewArchive} from '../experiments/account-balance-archive-read.mjs';
import {parseBalanceReviewArchive,previewBalanceReviewRecovery,createBalanceReviewArchive} from '../experiments/account-balance-review-archive.mjs';
import {planBaselineChange} from '../public/account-balance-baseline.mjs';
function fixture(scope='personal'){
 const uid='a',observedToday='2026-12-10';
 const first=planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next:{date:'2026-12-01',balance:100000},observedToday,operation:'initialize'});
 const next=planBaselineChange({scope,actorUid:uid,current:first.next,expectedRevision:1,next:{date:'2026-12-07',balance:105000},observedToday,operation:'reconcile'});
 const base=scope==='personal'?'personalSettings/a/accountBalances/current':'accountBalances/shared';
 const meta={fromCache:false,hasPendingWrites:false},record={...next.next,historyId:'r2',updatedAt:1};
 const review=(baselineRevision,date)=>({scope,...(scope==='personal'?{ownerUid:uid}:{}),baselineRevision,reviewRevision:1,snapshot:{date,amount:5000,status:'confirmed',kind:'income',paymentMethod:'bank',store:'架空入金',source:'manual'},impact:'in',reviewedBy:uid,reviewedAt:{seconds:1796800000,nanoseconds:0}});
 const records=[{id:'older',value:review(1,'2026-12-03')},{id:'current',value:review(2,'2026-12-08')}];
 const state={reads:[],first:records,second:records,reviewReads:0,meta};
 const api={doc:(_db,p)=>p,collection:(p,name)=>p+'/'+name,getDocFromServer:async p=>{state.reads.push(p);return {metadata:meta,exists:()=>true,data:()=>record}},getDocsFromServer:async p=>{
  state.reads.push(p);
  if(p.endsWith('/history'))return {metadata:meta,docs:[first.history,next.history].map(e=>({id:'r'+e.revision,data:()=>({...e,createdAt:1})}))};
  return {metadata:state.meta,docs:(state.reviewReads++===0?state.first:state.second).map(d=>({id:d.id,data:()=>d.value}))};
 }};
 return {state,base,run:()=>loadBalanceReviewArchive(api,{}, {scope,uid,isCurrent:()=>true}),scope};
}
test('現行・旧基準の最終照合記録を本人別に区別して保全する',async()=>{
 for(const scope of ['personal','shared']){
  const {state,base,run}=fixture(scope);
  const a=parseBalanceReviewArchive(await run(),scope,'a');
  assert.equal(a.baselineArchive.baseline.revision,2);
  assert.deepEqual(a.reviews.map(r=>[r.id,r.baselineRevision]),[['current',2],['older',1]]);
  assert.deepEqual(state.reads,[base,base+'/history',base+'/reviews',base+'/reviews',base]);
 }
});
test('読取中の照合変更・キャッシュ・欠損を拒否する',async()=>{
 for(const mutate of [s=>{s.second=s.first.slice(1)},s=>{s.second=s.first.map(r=>({...r,value:{...r.value,reviewRevision:2}}))},s=>{s.meta={fromCache:true,hasPendingWrites:false}}]){
  const {state,run}=fixture();mutate(state);await assert.rejects(run);
 }
});
test('誤った本人・基準・日時・方向・重複ID・カード利用の出金を拒否する',async()=>{
 const {run}=fixture(),text=await run();
 assert.throws(()=>parseBalanceReviewArchive(text,'personal','b'));
 for(const mutate of [
  a=>{a.reviews[0].ownerUid='b'},a=>{a.reviews[0].baselineRevision=3},
  a=>{a.reviews[0].snapshot.date='2026-12-07'},a=>{a.reviews[0].impact='out'},
  a=>{a.reviews[0].reviewedAt.nanoseconds=1e9},a=>{a.reviews.push(a.reviews[0])},
  a=>{Object.assign(a.reviews[0].snapshot,{kind:'expense',paymentMethod:'card'});a.reviews[0].impact='out'}
 ]){const a=JSON.parse(text);mutate(a);assert.throws(()=>parseBalanceReviewArchive(JSON.stringify(a),'personal','a'))}
});

test('v2復旧候補は空の宛先だけ許可し、履歴・照合記録は復元しない',async()=>{
 for(const scope of ['personal','shared']){
  const {run}=fixture(scope),source=await run(),uid='a',observedToday='2026-12-10';
  const a=parseBalanceReviewArchive(source,scope,uid);
  const empty=createBalanceReviewArchive(JSON.stringify({...a.baselineArchive,baseline:null,history:[]}),[],scope,uid);
  const options={scope,uid,destinationText:empty,observedToday};
  const p=previewBalanceReviewRecovery(source,options);
  assert.equal(p.canInitialize,true);
  assert.deepEqual(p.next,{date:'2026-12-07',balance:105000});
  assert.equal(p.requiresExplicitConfirmation,true);
  assert.equal(p.requiresSourceConfirmation,true);
  assert.equal(p.historyRestored,false);
  assert.equal(p.reviewsRestored,false);
  assert.equal(p.archivedHistoryCount,2);
  assert.equal(p.archivedReviewCount,2);
  assert.equal(previewBalanceReviewRecovery(source,{...options,destinationText:source}).canInitialize,false);
  assert.equal(previewBalanceReviewRecovery(empty,options).canInitialize,false);
  assert.throws(()=>previewBalanceReviewRecovery(source,{...options,destinationText:undefined}));
  assert.throws(()=>previewBalanceReviewRecovery(source,{...options,observedToday:'2026-12-07'}),/baseline-day-not-completed/);
  const orphan=JSON.parse(empty);orphan.reviews=a.reviews;
  assert.throws(()=>previewBalanceReviewRecovery(source,{...options,destinationText:JSON.stringify(orphan)}));
  const broken=JSON.parse(source);broken.reviews[0].baselineRevision=999;
  assert.throws(()=>previewBalanceReviewRecovery(JSON.stringify(broken),options));
  if(scope==='personal')assert.throws(()=>previewBalanceReviewRecovery(source,{...options,uid:'b'}));
 }
});
