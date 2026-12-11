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
test('不正なscope・actorUid・引数省略を拒否する',()=>{
 assert.throws(()=>planBaselineChange(),/invalid-scope/);
 for(const scope of [undefined,null,'','household',123]){
  assert.throws(()=>planBaselineChange({...params,scope}),/invalid-scope/);
 }
 for(const actorUid of [undefined,null,'','   ','\t\n',123]){
  assert.throws(()=>planBaselineChange({...params,actorUid}),/invalid-scope/);
 }
});
test('不正なexpectedRevision・初回revision不一致・revision上限を検査する',()=>{
 for(const expectedRevision of [undefined,null,-1,1.5,'0',NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(()=>planBaselineChange({...params,expectedRevision}),/invalid-revision/);
 }
 assert.throws(()=>planBaselineChange({...params,expectedRevision:1}),/revision-conflict/);
 const maxRevCurrent={...initial.next,revision:Number.MAX_SAFE_INTEGER};
 assert.throws(()=>update({date:'2026-12-01',balance:99999},{current:maxRevCurrent,expectedRevision:Number.MAX_SAFE_INTEGER}),/revision-overflow/);
 const noOpAtMax=update({date:initial.next.date,balance:initial.next.balance},{current:maxRevCurrent,expectedRevision:Number.MAX_SAFE_INTEGER});
 assert.equal(noOpAtMax.changed,false);
 assert.equal(noOpAtMax.history,null);
 assert.equal(noOpAtMax.expectedRevision,Number.MAX_SAFE_INTEGER);
});
test('operationとcurrent有無の組み合わせ不正と同値更新の挙動を検証する',()=>{
 for(const operation of ['reconcile','correct','delete',undefined,null]){
  assert.throws(()=>planBaselineChange({...params,operation}),/invalid-operation/);
 }
 for(const operation of ['initialize','delete',undefined,null]){
  assert.throws(()=>update(params.next,{operation}),/invalid-operation/);
 }
 assert.throws(()=>update({date:initial.next.date,balance:initial.next.balance},{operation:'reconcile'}),/reconcile-date-must-advance/);
 const noOp=update({date:initial.next.date,balance:initial.next.balance});
 assert.equal(noOp.changed,false);
 assert.equal(noOp.expectedRevision,1);
 assert.equal(noOp.history,null);
 assert.notEqual(noOp.next,initial.next);
 assert.deepEqual(noOp.next,initial.next);
});
test('nextとcurrentの構造不正・余分なキー・共用レコードのownerUid混入を拒否する',()=>{
 for(const next of [null,undefined,'2026-12-01',['2026-12-01',100000],{date:'2026-12-01'},{balance:100000},{date:'2026-12-01',balance:100000,extra:1},{date:20261201,balance:100000},{date:'2026-02-30',balance:100000},{date:'1999-12-31',balance:100000},{date:'2026-12-01',balance:Number.MIN_SAFE_INTEGER-1},{date:'2026-12-01',balance:Infinity}]){
  assert.throws(()=>planBaselineChange({...params,next}),/invalid-baseline/);
 }
 assert.equal(planBaselineChange({...params,next:{date:'2026-12-01',balance:Number.MAX_SAFE_INTEGER}}).next.balance,Number.MAX_SAFE_INTEGER);
 assert.equal(planBaselineChange({...params,next:{date:'2026-12-01',balance:Number.MIN_SAFE_INTEGER}}).next.balance,Number.MIN_SAFE_INTEGER);
 const {updatedBy:_dropped,...missingUpdatedBy}=initial.next;
 const {ownerUid:_droppedOwner,...missingOwnerUid}=initial.next;
 for(const current of ['invalid',123,[],{...initial.next,extra:1},missingUpdatedBy,missingOwnerUid,{...initial.next,revision:0},{...initial.next,revision:-1},{...initial.next,revision:'1'},{...initial.next,revision:1.5},{...initial.next,updatedBy:''},{...initial.next,updatedBy:'   '},{...initial.next,updatedBy:null},{...initial.next,updatedBy:'demo-partner'},{...initial.next,date:'2026-02-30'},{...initial.next,balance:'100000'}]){
  assert.throws(()=>update(params.next,{current}),/invalid-current/);
 }
 const shared=planBaselineChange({...params,scope:'shared'});
 assert.throws(()=>update({date:'2026-12-07',balance:50000},{scope:'shared',current:{...shared.next,ownerUid:uid}}),/invalid-current/);
 assert.throws(()=>update({date:'2026-12-07',balance:50000},{scope:'shared',current:{scope:'shared',ownerUid:uid,revision:1,date:'2026-12-01',balance:100000}}),/invalid-current/);
});
test('lastCompletedBalanceDayとobservedTodayの不正な型・境界入力を検証する',()=>{
 for(const input of [undefined,null,123,{},[],new Date('2026-12-08T00:00:00Z'),'','2026/12/08','2026-12-8','2026-12-08T00:00:00Z','1999-12-31','2100-01-01']){
  assert.equal(lastCompletedBalanceDay(input),null);
 }
 assert.equal(lastCompletedBalanceDay('2000-01-02'),'2000-01-01');
 assert.equal(lastCompletedBalanceDay('2099-12-31'),'2099-12-30');
 for(const observedToday of [undefined,null,123,'2000-01-01','2026/12/08','2100-01-01']){
  assert.throws(()=>planBaselineChange({...params,observedToday}),/invalid-baseline/);
 }
});
