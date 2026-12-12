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

test('不正な型・破損JSON・余分なキー混入・共用データへのownerUid混入を拒否する',()=>{
 for(const bad of [null,undefined,123,'{broken']){
  assert.throws(()=>read(bad),/invalid-balance-archive/);
 }
 assert.throws(()=>parseBalanceArchive(text,'other',uid),/invalid-balance-archive/);
 assert.throws(()=>parseBalanceArchive(text,scope,'   '),/invalid-balance-archive/);
 for(const mutate of [
  a=>{a.extra=1;},
  a=>{a.baseline.extra=1;},
  a=>{a.history[0].extra=1;},
  a=>{a.history[1].previous.extra=1;}
 ]){
  const a=JSON.parse(text);mutate(a);
  assert.throws(()=>read(JSON.stringify(a)),/invalid-balance-archive/);
 }
 assert.throws(()=>previewBalanceRecovery(text,{scope,uid,current:{...change.next,extra:1},observedToday}),/invalid-balance-archive/);
 const initial=planBaselineChange({scope:'shared',actorUid:'a',current:null,expectedRevision:0,next:{date:'2026-12-01',balance:0},observedToday,operation:'initialize'});
 const sharedText=createBalanceArchive({...cfg,scope:'shared',baseline:initial.next,history:[initial.history]});
 const sharedObj=JSON.parse(sharedText);
 sharedObj.ownerUid='a';
 assert.throws(()=>parseBalanceArchive(JSON.stringify(sharedObj),'shared','a'),/invalid-balance-archive/);
});

test('空のアーカイブは復旧プレビューでempty-archiveを返し、baselineとhistoryの不整合を拒否する',()=>{
 const emptyText=createBalanceArchive({...cfg,baseline:null,history:[]});
 assert.deepEqual(previewBalanceRecovery(emptyText,{scope,uid,current:null,observedToday}),{status:'empty-archive',canInitialize:false,archiveRevision:0});
 assert.throws(()=>createBalanceArchive({...cfg,baseline:null,history:[init.history]}),/invalid-balance-archive/);
 assert.throws(()=>createBalanceArchive({...cfg,baseline:change.next,history:[]}),/invalid-balance-archive/);
});

test('サイズ上限超過の入力を拒否し、うるう日・年越し日付のアーカイブと復旧プレビューを正しく扱う',()=>{
 const tooLarge='x'.repeat(8*1024*1024+1);
 assert.throws(()=>read(tooLarge),/invalid-balance-archive/);
 const yearEnd=planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next:{date:'2026-12-31',balance:50000},observedToday:'2027-01-01',operation:'initialize'});
 const leapDay=planBaselineChange({scope,actorUid:uid,current:yearEnd.next,expectedRevision:1,next:{date:'2028-02-29',balance:75000},observedToday:'2028-03-01',operation:'reconcile'});
 const leapArchive=createBalanceArchive({scope,uid,baseline:leapDay.next,history:[yearEnd.history,leapDay.history],complete:true,fromCache:false,hasPendingWrites:false});
 assert.deepEqual(read(leapArchive).baseline.date,'2028-02-29');
 assert.throws(()=>previewBalanceRecovery(leapArchive,{scope,uid,current:null,observedToday:'2028-02-29'}),/baseline-day-not-completed/);
 const preview=previewBalanceRecovery(leapArchive,{scope,uid,current:null,observedToday:'2028-03-01'});
 assert.deepEqual(preview,{status:'confirm-initialize',canInitialize:true,archiveRevision:2,historyRestored:false,requiresExplicitConfirmation:true,next:{date:'2028-02-29',balance:75000}});
});
