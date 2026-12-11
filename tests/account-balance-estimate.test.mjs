import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateAccountBalance} from '../experiments/account-balance-estimate.mjs';

const config={baseline:{date:'2026-12-31',balance:100000},asOf:'2027-01-03',coverage:{from:'2026-12-31',through:'2027-01-03',complete:true},scope:'personal',ownerUid:'demo-owner',duplicateReviewComplete:true,unresolvedDuplicateIds:[]};
const row=(id,kind,amount,extra={})=>({id,kind,amount,date:'2027-01-02',status:'confirmed',scope:'personal',ownerUid:'demo-owner',paymentMethod:'bank',accountMatch:true,...extra});
const run=(rows,overrides={})=>estimateAccountBalance({...config,rows,...overrides});

test('残高未設定とゼロ円の基準を区別し、基準日以前と未来日を除外',()=>{
  assert.equal(run([],{baseline:null}).reason,'baseline-unset');
  const r=run([row('old','income',900,{date:'2026-12-31'}),row('future','income',400,{date:'2027-01-04'}),row('new','income',250)],{baseline:{date:'2026-12-31',balance:0}});
  assert.equal(r.estimatedBalance,250);
});
test('銀行・デビットの確定入出金と返金、カード利用と引落を二重計上しない',()=>{
  const r=run([row('income','income',20000),row('debit','expense',3000,{paymentMethod:'debit'}),row('refund','refund',-1000),row('card','expense',8000,{paymentMethod:'card'}),row('card-refund','refund',-500,{paymentMethod:'card'}),row('settle','settlement',8000)]);
  assert.deepEqual(r,{status:'estimated',estimatedBalance:110000,net:10000,applied:4,pending:0,unresolved:0,nonAccount:2});
});
test('未確定・除外・未知の支払方法・振替の方向不明・未照合重複を自動加減算しない',()=>{
  const r=run([row('pending','expense',300,{status:'pending'}),row('excluded','expense',400,{status:'excluded'}),row('cash','expense',500,{paymentMethod:'cash'}),row('transfer','transfer',600),row('duplicate','expense',700),row('invalid-sign','refund',100),row('forced-card','expense',100,{paymentMethod:'card',accountImpact:'out'})],{unresolvedDuplicateIds:['duplicate']});
  assert.equal(r.estimatedBalance,100000);assert.equal(r.status,'partial');assert.equal(r.pending,1);assert.equal(r.unresolved,5);
});
test('明示された入出金方向と口座対象外のみを反映し、相手と共用を混ぜない',()=>{
  const r=run([row('transfer','transfer',3000,{accountImpact:'in'}),row('contribution','contribution',1000,{accountImpact:'out'}),row('other','expense',500,{accountImpact:'none',accountMatch:false}),row('partner','income',9000,{ownerUid:'demo-partner'}),row('shared','income',4000,{scope:'shared'})]);
  assert.equal(r.estimatedBalance,102000);assert.equal(r.applied,2);assert.equal(r.nonAccount,1);
  assert.equal(run([row('mine','income',9000),row('shared','income',4000,{scope:'shared'})],{scope:'shared'}).estimatedBalance,104000);
});
test('取得期間不足、未照合履歴、同じID、所属不明では残高を断定しない',()=>{
  assert.equal(run([],{coverage:{...config.coverage,complete:false}}).estimatedBalance,null);
  assert.equal(run([],{coverage:{...config.coverage,from:'2027-01-01'}}).reason,'incomplete-history');
  assert.equal(run([],{duplicateReviewComplete:false}).reason,'unreviewed-history');
  assert.equal(run([row('same','income',1),row('same','income',1)]).reason,'duplicate-or-missing-id');
  assert.equal(run([row('bad','income',1,{scope:undefined})]).reason,'unattributed-scope');
  assert.equal(run([row('bad','income',1,{ownerUid:undefined})]).reason,'unattributed-owner');
});
test('取引の編集・削除・除外復帰は基準残高から再計算し、入力を変更しない',()=>{
  const a=Object.freeze(row('edit','expense',100));const rows=Object.freeze([a]);
  assert.equal(run(rows).estimatedBalance,99900);
  assert.equal(run([{...a,amount:500}]).estimatedBalance,99500);
  assert.equal(run([]).estimatedBalance,100000);
  assert.equal(run([{...a,status:'excluded'}]).estimatedBalance,100000);
  assert.equal(run(rows).estimatedBalance,99900);
});

test('同一の個人・共用範囲でも口座を特定できない銀行明細を加減算しない',()=>{
  const r=run([row('unknown-account','income',20000,{accountMatch:undefined}),row('other-account','expense',3000,{accountMatch:false}),row('known-account','expense',1000),row('conflicting','income',8000,{accountMatch:false,accountImpact:'in'}),row('invalid','income',9000,{accountMatch:'true'}),row('explicit','income',4000,{accountMatch:undefined,accountImpact:'in'})]);
  assert.deepEqual(r,{status:'partial',estimatedBalance:103000,net:3000,applied:2,pending:0,unresolved:3,nonAccount:1});
});

test('前日終了時点の基準から当日の確定出金を反映し翌日も再計算する',()=>{
 const baseline={date:'2027-01-01',balance:100000};
 const rows=[row('same-day','expense',5000)];
 assert.equal(run(rows,{baseline,asOf:'2027-01-02'}).estimatedBalance,95000);
 assert.equal(run(rows,{baseline,asOf:'2027-01-03'}).estimatedBalance,95000);
});

test('金額の境界値（0円・負数・上限1億円・安全整数超過）を検証する',()=>{
 const r=run([
  row('zero','income',0),
  row('neg-expense','expense',-100),
  row('over-max','income',100000001),
  row('at-max','income',100000000),
  row('refund-min','refund',-100000000),
  row('refund-over','refund',-100000001)
 ],{baseline:{date:'2026-12-31',balance:0}});
 assert.deepEqual(r,{status:'partial',estimatedBalance:200000000,net:200000000,applied:2,pending:0,unresolved:4,nonAccount:0});
 const overflow=run([row('plus-one','income',1)],{baseline:{date:'2026-12-31',balance:Number.MAX_SAFE_INTEGER}});
 assert.deepEqual(overflow,{status:'unavailable',reason:'unsafe-total',estimatedBalance:null});
});

test('不正な日付・対応年境界・うるう日と不正な引数入力を拒否する',()=>{
 assert.equal(estimateAccountBalance().reason,'baseline-unset');
 assert.equal(run([],{baseline:{date:'2026-02-29',balance:0}}).reason,'invalid-baseline-or-date');
 assert.equal(run([],{baseline:{date:'1999-12-31',balance:0}}).reason,'invalid-baseline-or-date');
 assert.equal(run([],{baseline:{date:'2026-12-31',balance:1.5}}).reason,'invalid-baseline-or-date');
 assert.equal(run([],{asOf:'2026-12-30'}).reason,'invalid-baseline-or-date');
 assert.equal(run([],{scope:'other'}).reason,'invalid-scope');
 assert.equal(run([],{ownerUid:''}).reason,'invalid-scope');
 assert.equal(run([],{scope:'shared',ownerUid:''}).estimatedBalance,100000);
 assert.equal(run([row('bad-date','income',100,{date:'2027-02-29'})]).reason,'invalid-row-date');
 assert.equal(run([row('out-of-year','income',100,{date:'2100-01-01'})]).reason,'invalid-row-date');
 const leap=run([row('leap','income',500,{date:'2028-02-29'}),row('edge','expense',200,{date:'2099-12-31'})],{
  baseline:{date:'2000-01-01',balance:1000},
  asOf:'2099-12-31',
  coverage:{from:'2000-01-01',through:'2099-12-31',complete:true}
 });
 assert.deepEqual(leap,{status:'estimated',estimatedBalance:1300,net:300,applied:2,pending:0,unresolved:0,nonAccount:0});
});

test('includeUnreflected指定時の未反映理由と不正なID・未確認リストを検証する',()=>{
 const r=run([
  row('p','expense',100,{status:'pending'}),
  row('d','expense',200),
  row('inv','income',0),
  row('unm','income',300,{accountMatch:true,accountImpact:'none'}),
  row('non','expense',400,{accountMatch:false})
 ],{unresolvedDuplicateIds:['d'],includeUnreflected:true});
 assert.equal(r.status,'partial');
 assert.equal(r.nonAccount,1);
 assert.deepEqual(r.unreflected,[
  {id:'p',reason:'pending'},
  {id:'d',reason:'duplicate'},
  {id:'inv',reason:'invalid'},
  {id:'unm',reason:'unmatched'}
 ]);
 assert.equal(run([],{unresolvedDuplicateIds:['']}).reason,'unreviewed-history');
 assert.equal(run([row('','income',100)]).reason,'duplicate-or-missing-id');
});
