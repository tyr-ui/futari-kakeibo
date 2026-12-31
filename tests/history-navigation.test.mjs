import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeNavState,parseNavState,sameNavState} from '../public/history-navigation.mjs';

test('主要画面のスナップショットを往復できる',()=>{
 const state=makeNavState({mode:'personal',tab:'add',edit:'row-1',fixedEdit:null,month:'2026-12',entryReturn:'review',fixedReturn:'home'});
 assert.deepEqual(parseNavState(state),state);
 assert.equal(sameNavState(state,parseNavState({...state})),true);
});

test('画面と合わない編集対象は落とす',()=>{
 const state=makeNavState({mode:'shared',tab:'list',edit:'row-1',fixedEdit:'fixed-1',month:'2026-12',entryReturn:'list',fixedReturn:'review'});
 assert.equal(state.edit,null);
 assert.equal(state.fixedEdit,null);
 const fixed=makeNavState({mode:'shared',tab:'fixed',edit:'row-1',fixedEdit:'new',month:'2026-12',entryReturn:'list',fixedReturn:'review'});
 assert.equal(fixed.edit,null);
 assert.equal(fixed.fixedEdit,'new');
});

test('不正な値は安全な既定へ倒す',()=>{
 const state=makeNavState({mode:'bogus',tab:'bogus',edit:42,fixedEdit:{},month:'2026-13',entryReturn:'add',fixedReturn:'list'});
 assert.deepEqual(state,{kakeiboNav:1,mode:'shared',tab:'home',edit:null,fixedEdit:null,month:null,entryReturn:'list',fixedReturn:'review'});
});

test('自分以外の履歴エントリは対象外',()=>{
 assert.equal(parseNavState(null),null);
 assert.equal(parseNavState(undefined),null);
 assert.equal(parseNavState('home'),null);
 assert.equal(parseNavState({}),null);
 assert.equal(parseNavState({kakeiboNav:2,tab:'list'}),null);
});

test('差分判定は月と戻り先も見る',()=>{
 const base=makeNavState({mode:'shared',tab:'list',month:'2026-12',entryReturn:'list',fixedReturn:'review'});
 assert.equal(sameNavState(base,{...base,month:'2026-11'}),false);
 assert.equal(sameNavState(base,{...base,entryReturn:'home'}),false);
 assert.equal(sameNavState(base,null),false);
});
