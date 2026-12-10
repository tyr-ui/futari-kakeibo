import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeBalanceFromArchive} from '../public/account-balance-recovery.mjs';
import {planBaselineChange} from '../public/account-balance-baseline.mjs';
import {createBalanceArchive} from '../public/account-balance-archive.mjs';
import {createBalanceReviewArchive} from '../public/account-balance-review-archive.mjs';

function fixture(scope='personal'){
 const uid='a',day='2026-12-10',next={date:'2026-12-07',balance:105000};
 const plan=planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next,observedToday:day,operation:'initialize'});
 const sourceText=createBalanceReviewArchive(createBalanceArchive({scope,uid,baseline:plan.next,history:[plan.history],complete:true,fromCache:false,hasPendingWrites:false}),[],scope,uid);
 const base=scope==='personal'?'personalSettings/a/accountBalances/current':'accountBalances/shared';
 const docs=new Map(),writes=[],reads=[];
 const control={valid:true,cache:false,conflict:false,orphan:false,failWrite:false};
 const snap=p=>({exists:()=>docs.has(p),data:()=>docs.get(p),metadata:{fromCache:control.cache,hasPendingWrites:false}});
 const api={doc:(_db,...p)=>[...(_db===null?[]:[_db]),...p].join('/'),collection:(p,n)=>p+'/'+n,
  getDocFromServer:async p=>{reads.push(p);return snap(p)},
  getDocsFromServer:async p=>{reads.push(p);return {metadata:{fromCache:control.cache,hasPendingWrites:false},docs:[...docs.keys()].filter(k=>k.startsWith(p+'/')).map(k=>({id:k.split('/').at(-1),data:()=>docs.get(k)}))}},
  serverTimestamp:()=>1,
  runTransaction:async(_db,fn)=>{
   if(control.conflict)docs.set(base,{...plan.next,historyId:'r1',updatedAt:1});
   if(control.failWrite)throw Error('write failed');
   const staged=[];
   const result=await fn({get:async p=>snap(p),set:(p,d)=>staged.push([p,d])});
   for(const [p,d] of staged){docs.set(p,d);writes.push(p)}
   return result;
  }
 };
 const opts={sourceText,scope,uid,approvedNext:next,sourceConfirmed:true,observedToday:()=>day,isCurrent:()=>control.valid};
 return {base,docs,writes,reads,control,plan,opts,run:(over={})=>initializeBalanceFromArchive(api,null,{...opts,...over})};
}
test('明示承認した基準残高のみを空の本人・共用口座へ原子的に設定する',async()=>{
 for(const scope of ['personal','shared']){
  const f=fixture(scope),result=await f.run();
  assert.equal(result.next.revision,1);assert.equal(result.next.balance,105000);
  assert.equal(result.historyRestored,false);assert.equal(result.reviewsRestored,false);
  assert.deepEqual(f.writes,[f.base,f.base+'/history/r1']);
  assert.deepEqual(f.reads,[f.base,f.base+'/history',f.base+'/reviews',f.base+'/reviews',f.base]);
  assert.equal(f.docs.get(f.base+'/history/r1').operation,'initialize');
  await assert.rejects(f.run());assert.equal(f.writes.length,2);
 }
});
test('未確認・変更された候補・本人違い・通信失敗・孤立履歴・競合を拒否する',async()=>{
 for(const mutate of [
  f=>({sourceConfirmed:false}),f=>({approvedNext:{date:'2026-12-07',balance:1}}),f=>({uid:'b'}),f=>({observedToday:()=> '2026-12-07'}),
  f=>{f.control.valid=false;return {}},f=>{f.control.cache=true;return {}},
  f=>{f.control.conflict=true;return {}},f=>{f.control.failWrite=true;return {}},
  f=>{f.docs.set(f.base+'/history/r1',{...f.plan.history,createdAt:1});return {}}
 ]){
  const f=fixture();await assert.rejects(f.run(mutate(f)));assert.deepEqual(f.writes,[]);
 }
});
