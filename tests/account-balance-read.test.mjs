import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBalanceEstimate,sharedBalanceReadLimit} from '../public/account-balance-read.mjs';
import {unreflectedBalanceDetails} from '../public/account-balance-unreflected.mjs';
const metadata={fromCache:false,hasPendingWrites:false},baseline={scope:'shared',date:'2026-12-31',balance:100000,revision:1};
function fixture({transactions=[],reviews=[],stale=false,change=false}={}){
 const reads=[];let baseReads=0;
 const api={doc:(_db,path)=>path,collection:(_db,path)=>path,query:(path,...constraints)=>({path,constraints}),where:(...args)=>args,orderBy:(...args)=>args,limit:n=>['limit',n],getDocFromServer:async path=>{reads.push(path);baseReads++;return {metadata,exists:()=>true,data:()=>({...baseline,revision:change&&baseReads>1?2:1})}},getDocsFromServer:async q=>{reads.push(q);return {metadata:{...metadata,fromCache:stale},docs:q.path==='transactions'?transactions:reviews}}};
 return {reads,load:()=>loadBalanceEstimate(api,{}, {scope:'shared',uid:'a',asOf:'2028-02-29',isCurrent:()=>true})};
}
test('明示取得は必要期間のみ・上限+1・基準再確認を使用する',async()=>{
 const f=fixture(),loaded=await f.load();
 assert.equal(loaded.result.estimatedBalance,100000);
 assert.deepEqual(f.reads,['accountBalances/shared',{path:'transactions',constraints:[['date','>=','2026-12-30'],['date','<','2028-03-03'],['date','desc'],['limit',sharedBalanceReadLimit+1]]},{path:'reviews',constraints:[['baselineRevision','==',1],['limit',sharedBalanceReadLimit+1]]},'accountBalances/shared']);
});
test('明細・照合記録のいずれかが上限超過なら部分集計を拒否する',async()=>{
 for(const option of ['transactions','reviews']){
  const f=fixture({[option]:Array(sharedBalanceReadLimit+1).fill(null)}),loaded=await f.load();
  assert.equal(loaded.result.reason,'shared-history-limit');
  assert.equal(loaded.result.estimatedBalance,null);
  assert.equal(loaded.context,null);
  assert.equal(f.reads.length,3);
 }
});
test('キャッシュと取得中の基準変更は複数年の取得でも拒否する',async()=>{
 for(const [options,reason] of [[{stale:true},'incomplete-history'],[{change:true},'baseline-changed']]){
  const loaded=await fixture(options).load();assert.equal(loaded.result.reason,reason);assert.equal(loaded.result.estimatedBalance,null);
 }
});

test('通常版の取得結果に未反映の理由と明細を含め、追加読取を行わない',async()=>{
 const row=(id,date,store,amount,status,paymentMethod)=>({id,data:()=>({date,store,amount,status,paymentMethod,kind:'expense',source:'manual'})});
 const transactions=[
  row('pending','2027-01-01','架空の未確定通知',1200,'pending','card'),
  row('unmatched','2027-01-03','架空の未照合出金',3500,'confirmed','bank'),
  row('card','2027-01-05','架空の確定カード利用',2400,'confirmed','card'),
  row('excluded','2027-01-07','架空の除外明細',900,'excluded','bank')
 ];
 const f=fixture({transactions}),loaded=await f.load();
 assert.equal(loaded.result.status,'partial');
 assert.equal(loaded.result.estimatedBalance,100000);
 assert.equal(loaded.result.pending,1);
 assert.equal(loaded.result.unresolved,1);
 assert.deepEqual(loaded.result.unreflected,[{id:'pending',reason:'pending'},{id:'unmatched',reason:'unmatched'}]);
 assert.deepEqual(unreflectedBalanceDetails(loaded),[
  {id:'pending',name:'架空の未確定通知',date:'2027-01-01',amount:1200,reason:'未確定'},
  {id:'unmatched',name:'架空の未照合出金',date:'2027-01-03',amount:3500,reason:'口座未照合・保留'}
 ]);
 assert.equal(f.reads.length,4);
 const empty=await fixture().load();
 assert.deepEqual(empty.result.unreflected,[]);
 assert.deepEqual(unreflectedBalanceDetails(empty),[]);
});
