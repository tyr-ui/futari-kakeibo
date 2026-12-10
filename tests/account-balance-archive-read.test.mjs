import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBaselineArchive} from '../experiments/account-balance-archive-read.mjs';
import {parseBalanceArchive} from '../experiments/account-balance-archive.mjs';
import {planBaselineChange} from '../public/account-balance-baseline.mjs';
function fixture(scope='shared'){
 const uid='a',observedToday='2026-12-10',initial=planBaselineChange({scope,actorUid:uid,current:null,expectedRevision:0,next:{date:'2026-12-07',balance:100000},observedToday,operation:'initialize'}),next=planBaselineChange({scope,actorUid:uid,current:initial.next,expectedRevision:1,next:{date:'2026-12-08',balance:110000},observedToday,operation:'reconcile'});
 const base=scope==='personal'?'personalSettings/a/accountBalances/current':'accountBalances/shared';
 const fresh={fromCache:false,hasPendingWrites:false},stored={...next.next,historyId:'r2',updatedAt:1};
 const state={current:true,reads:[],start:stored,end:stored,history:[next.history,initial.history].map(event=>({id:'r'+event.revision,data:()=>({...event,createdAt:1})})),metadata:fresh,historyMetadata:fresh};
 const api={doc:(_db,p)=>p,collection:(p,name)=>p+'/'+name,getDocFromServer:async p=>{state.reads.push(p);const v=state.reads.length===1?state.start:state.end;return {metadata:state.metadata,exists:()=>v!==null,data:()=>v}},getDocsFromServer:async p=>{state.reads.push(p);return {metadata:state.historyMetadata,docs:state.history}}};
 return {state,base,next,run:()=>loadBaselineArchive(api,{}, {scope,uid,isCurrent:()=>state.current}),scope};
}
test('基準と全履歴をサーバーから一度取得し、基準を再確認して本人別に出力する',async()=>{
 for(const scope of ['shared','personal']){
  const {state,base,next,run}=fixture(scope);
  const archive=parseBalanceArchive(await run(),scope,'a');
  assert.deepEqual(archive.baseline,next.next);assert.deepEqual(archive.history.map(e=>e.revision),[1,2]);
  assert.deepEqual(state.reads,[base,base+'/history',base]);
 }
});
test('変更・キャッシュ・欠損・誤ったID・異なる本人の記録を拒否する',async()=>{
 for(const mutate of [
  s=>{s.end={...s.end,balance:1};},
  s=>{s.metadata={fromCache:true,hasPendingWrites:false};},
  s=>{s.historyMetadata={fromCache:false,hasPendingWrites:true};},
  s=>{s.history.pop();},
  s=>{s.history[0].id='r3';},
  s=>{s.start=s.end={...s.start,ownerUid:'b'};},
  s=>{s.current=false;}
 ]){const {state,run}=fixture('personal');mutate(state);await assert.rejects(run);}
});
test('未設定は履歴も空の場合だけ出力できる',async()=>{
 const {state,run}=fixture();state.start=state.end=null;
 await assert.rejects(run);
 state.reads=[];state.history=[];
 assert.equal(parseBalanceArchive(await run(),'shared','a').baseline,null);
});
