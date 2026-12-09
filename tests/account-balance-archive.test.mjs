import test from 'node:test';
import assert from 'node:assert/strict';
import {createBalanceArchive,parseBalanceArchive,previewBalanceRecovery} from '../experiments/account-balance-archive.mjs';
import {planBaselineChange} from '../experiments/account-balance-baseline.mjs';
import {parseLedgerBackup} from '../public/ledger-backup.mjs';
const uid='a',scope='personal',observedToday='2026-12-08',completedDay='2026-12-07';
const init=planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next:{date:'2026-12-01',balance:100000},observedToday,operation:'initialize'});
const change=planBaselineChange({scope,actorUid:uid,current:init.next,expectedRevision:1,next:{date:completedDay,balance:90000},observedToday,operation:'reconcile'});
const cfg={scope,uid,baseline:change.next,history:[init.history,change.history],complete:true,fromCache:false,hasPendingWrites:false};
const text=createBalanceArchive(cfg);
const read=t=>parseBalanceArchive(t,scope,uid);
test('基準残高と完全な変更履歴を別形式で保全し、旧家計簿形式と混同しない',()=>{
 const a=read(text);assert.deepEqual(a.baseline,change.next);assert.deepEqual(a.history,cfg.history);
 assert.throws(()=>parseLedgerBackup(text));
 assert.equal(read(createBalanceArchive({...cfg,baseline:null,history:[]})).baseline,null);
});
test('取得不完全・キャッシュ・未確定書込・履歴欠損では出力しない',()=>{
 for(const extra of [{complete:false},{fromCache:true},{hasPendingWrites:true},{history:[change.history]},{history:[init.history]},{baseline:undefined}])assert.throws(()=>createBalanceArchive({...cfg,...extra}));
});
test('異なる本人や家計、改変された履歴や最終残高を拒否',()=>{
 assert.throws(()=>parseBalanceArchive(text,scope,'b'));assert.throws(()=>parseBalanceArchive(text,'shared',uid));
 for(const mutate of [
  a=>{a.history[1].previous.balance=1;},a=>{a.history[1].revision=3;},a=>{a.history[1].actorUid='b';},a=>{a.baseline.balance=1;},a=>{a.history[1].next.balance=1;},a=>{a.history.reverse();}
 ]){const a=JSON.parse(text);mutate(a);assert.throws(()=>read(JSON.stringify(a)));}
});
test('復旧は既存残高を上書きせず、未登録でも明示確認と履歴非復元を示す',()=>{
 const options={scope,uid,current:null,observedToday};
 const p=previewBalanceRecovery(text,options);assert.deepEqual(p.next,{date:completedDay,balance:90000});
 assert.equal(p.requiresExplicitConfirmation,true);assert.equal(p.historyRestored,false);
 assert.equal(previewBalanceRecovery(text,{...options,current:change.next}).canInitialize,false);
 assert.throws(()=>previewBalanceRecovery(text,{...options,current:undefined}));
 assert.throws(()=>previewBalanceRecovery(text,{...options,observedToday:completedDay}),/baseline-day-not-completed/);
});
test('共用の履歴は別の許可済みメンバーの操作を保持する',()=>{
 const initial=planBaselineChange({scope:'shared',actorUid:'a',current:null,expectedRevision:0,next:{date:'2026-12-01',balance:0},observedToday,operation:'initialize'});
 const latest=planBaselineChange({scope:'shared',actorUid:'b',current:initial.next,expectedRevision:1,next:{date:completedDay,balance:2000},observedToday,operation:'reconcile'});
 const shared=createBalanceArchive({...cfg,scope:'shared',baseline:latest.next,history:[initial.history,latest.history]});
 assert.equal(parseBalanceArchive(shared,'shared','b').history[0].actorUid,'a');
 assert.throws(()=>parseBalanceArchive(shared,'personal','b'));
});

test('旧方式の当日基準日を含むバックアップは読み取れるが、当日の復旧は許容しない',()=>{
 // Build the legacy format directly: its history predates the new save constraint.
 const old=JSON.parse(text);
 old.history[1].next.date=observedToday;
 old.baseline.date=observedToday;
 const legacy=JSON.stringify(old);
 assert.equal(read(legacy).baseline.date,observedToday);
 assert.throws(()=>previewBalanceRecovery(legacy,{scope,uid,current:null,observedToday}),/baseline-day-not-completed/);
 const next=previewBalanceRecovery(legacy,{scope,uid,current:null,observedToday:'2026-12-09'});
 assert.deepEqual(next.next,{date:observedToday,balance:90000});
 assert.equal(next.historyRestored,false);
});
