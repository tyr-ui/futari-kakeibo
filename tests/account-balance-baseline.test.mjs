import test from 'node:test';
import assert from 'node:assert/strict';
import {planBaselineChange} from '../experiments/account-balance-baseline.mjs';
const uid='demo-owner';
const params={scope:'personal',actorUid:uid,current:null,expectedRevision:0,next:{date:'2026-12-01',balance:100000},observedToday:'2026-12-08',operation:'initialize'};
const initial=planBaselineChange(params);
const update=(next,extra={})=>planBaselineChange({...params,current:initial.next,expectedRevision:1,operation:'correct',next,...extra});
test('基準残高未登録から初回登録し、ゼロ円・負残高を区別',()=>{
 assert.equal(initial.next.revision,1);assert.equal(initial.history.previous,null);assert.equal(initial.history.next.balance,100000);
 assert.equal(planBaselineChange({...params,next:{date:'2026-12-01',balance:0}}).next.balance,0);
 assert.equal(planBaselineChange({...params,next:{date:'2026-12-01',balance:-1000}}).next.balance,-1000);
 for(const balance of [null,NaN,1.5,'1000',Number.MAX_SAFE_INTEGER+1])assert.throws(()=>planBaselineChange({...params,next:{date:'2026-12-01',balance}}),/invalid-baseline/);
});
test('修正履歴に変更前後を残し、取引としては作成しない',()=>{
 const old=Object.freeze({...initial.next});
 const result=update({date:'2026-12-01',balance:90000},{current:old});
 assert.equal(result.next.revision,2);assert.equal(result.expectedRevision,1);
 assert.deepEqual(result.history.previous,{date:'2026-12-01',balance:100000});
 assert.deepEqual(result.history.next,{date:'2026-12-01',balance:90000});assert.equal(old.balance,100000);
 assert.equal(Object.hasOwn(result.history,'transaction'),false);
 assert.equal(update({date:old.date,balance:old.balance}).changed,false);
});
test('再照合は後の日付、過去への変更は明示修正のみ',()=>{
 const next={date:'2026-12-07',balance:80000};
 assert.equal(update(next,{operation:'reconcile'}).history.operation,'reconcile');
 for(const date of ['2026-12-01','2026-11-30'])assert.throws(()=>update({date,balance:1},{operation:'reconcile'}),/reconcile-date-must-advance/);
 assert.equal(update({date:'2026-11-30',balance:1}).history.operation,'correct');
 assert.throws(()=>update({date:'2026-12-09',balance:1}),/invalid-baseline/);
});
test('同時編集で古いrevisionや未取得の状態から保存しない',()=>{
 const next={date:'2026-12-01',balance:70000};
 assert.throws(()=>update(next,{expectedRevision:0}),/revision-conflict/);
 assert.throws(()=>update(next,{current:undefined}),/invalid-revision/);
 const latest=update(next).next;
 assert.throws(()=>update({date:next.date,balance:60000},{current:latest}),/revision-conflict/);
});
test('個人の別ユーザー・別家計を拒否し、共用履歴を個人に混ぜない',()=>{
 assert.throws(()=>update(params.next,{actorUid:'demo-partner'}),/invalid-current/);
 assert.throws(()=>update(params.next,{scope:'shared'}),/invalid-current/);
 const shared=planBaselineChange({...params,scope:'shared'});
 assert.equal(Object.hasOwn(shared.next,'ownerUid'),false);
 const other=update({date:'2026-12-07',balance:50000},{current:shared.next,scope:'shared',actorUid:'demo-partner',operation:'reconcile'});
 assert.equal(other.history.actorUid,'demo-partner');assert.equal(other.next.scope,'shared');
});

import {lastCompletedBalanceDay} from '../public/account-balance-baseline.mjs';
test('当日途中の基準残高を拒否し、前日終了時点のみ許容する',()=>{
 assert.equal(lastCompletedBalanceDay('2027-01-01'),'2026-12-31');
 assert.equal(lastCompletedBalanceDay('2028-03-01'),'2028-02-29');
 assert.equal(lastCompletedBalanceDay('2000-01-01'),null);
 assert.equal(lastCompletedBalanceDay('2027-02-30'),null);
 assert.throws(()=>planBaselineChange({...params,next:{date:params.observedToday,balance:100000}}),/baseline-day-not-completed/);
 assert.throws(()=>update({date:params.observedToday,balance:100000}),/baseline-day-not-completed/);
 assert.throws(()=>update({date:params.observedToday,balance:100000},{operation:'reconcile'}),/baseline-day-not-completed/);
 assert.equal(planBaselineChange({...params,next:{date:'2026-12-07',balance:100000}}).next.date,'2026-12-07');
});
