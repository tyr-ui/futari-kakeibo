import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthEndScenario} from '../public/account-balance-month-end-scenario.mjs';
const input={summary:{status:'partial',estimatedBalance:140000},asOf:'2026-12-10',income:10000,outflow:5000,confirmed:true};
test('manual scenario is separate from automatic deductions',()=>{
 assert.deepEqual(monthEndScenario(input),{end:'2026-12-31',after:145000,partial:true});
 assert.equal(monthEndScenario({...input,income:0,outflow:200000}).after,-60000);
 assert.equal(monthEndScenario({...input,summary:{status:'estimated',estimatedBalance:10},income:0,outflow:0}).partial,false);
});
test('requires explicit amounts, confirmation, remaining days and valid baseline',()=>{
 for(const patch of [{income:NaN},{outflow:-1},{income:1.5},{outflow:100000001},{confirmed:false},{asOf:'2026-12-31'},{asOf:'2026-02-30'},{summary:{status:'unavailable'}},{summary:{status:'partial',estimatedBalance:Number.MAX_SAFE_INTEGER}}]){
  assert.equal(monthEndScenario({...input,...patch}),null,JSON.stringify(patch));
 }
 assert.equal(monthEndScenario({...input,asOf:'2028-02-28'}).end,'2028-02-29');
});
