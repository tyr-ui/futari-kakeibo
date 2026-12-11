import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unreflectedBalanceDetails} from '../public/account-balance-unreflected.mjs';
import {createBalanceDemo,readDemoBalance,demoUnreflectedDetails} from '../public/account-balance-review-demo.mjs';

test('未反映明細は取得済み計算結果と同じscopeの行だけから生成する',()=>{
 const day='2026-12-11',data=createBalanceDemo(day);
 for(const scope of ['shared','personal']){
  const loaded=readDemoBalance(data,scope,data[scope].rows,day);
  const detail=unreflectedBalanceDetails(loaded);
  assert.deepEqual(detail,demoUnreflectedDetails(loaded));
  assert.equal(detail.length,loaded.result.pending+loaded.result.unresolved);
  assert.ok(detail.every(row=>row.id.startsWith('balance-demo-'+scope+'-')));
  assert.ok(detail.some(row=>row.reason==='未確定'));
  assert.ok(detail.some(row=>row.reason==='口座未照合・保留'));
  assert.ok(!detail.some(row=>row.id.endsWith('-card')));
  assert.equal(unreflectedBalanceDetails({...loaded,result:{...loaded.result,pending:99}}),null);
  assert.equal(unreflectedBalanceDetails({...loaded,context:{...loaded.context,snapshot:{...loaded.context.snapshot,rows:[]}}}),null);
 }
});
test('空・不完全な取得情報を未反映0件と混同しない',()=>{
 assert.equal(unreflectedBalanceDetails(null),null);
 assert.equal(unreflectedBalanceDetails({result:{status:'unavailable'}}),null);
 assert.equal(unreflectedBalanceDetails({result:{status:'estimated',pending:0,unresolved:0,unreflected:[]},context:{snapshot:{}}}),null);
 assert.deepEqual(unreflectedBalanceDetails({result:{status:'estimated',pending:0,unresolved:0,unreflected:[]},context:{snapshot:{rows:[]}}}),[]);
});
