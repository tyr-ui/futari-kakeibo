import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBalanceDemo,demoDebitScenario} from '../public/account-balance-review-demo.mjs';
const day='2026-12-10',data=createBalanceDemo(day),shared=data.shared.debits[0];
const args={summary:{status:'partial',estimatedBalance:140000},records:data.shared.debits,scope:'shared',uid:'demo',accountId:data.shared.accountId,asOf:day};
test('conditional result uses only future bills linked to exactly the same account',()=>{
 const r=demoDebitScenario({...args,records:[...args.records,...data.personal.debits,{...shared,id:'today',date:day,amount:5000},{...shared,id:'unknown',accountId:undefined},{...shared,id:'other',accountId:'other-account'}]});
 assert.deepEqual(r,{after:108000,deduction:32000,linkedCount:1,sameDayCount:1,unlinkedCount:1,otherAccountCount:1,partial:true});
 assert.equal(demoDebitScenario({...args,scope:'personal',accountId:data.personal.accountId,records:data.personal.debits,summary:{status:'partial',estimatedBalance:205000}}).after,186400);
});
test('unavailable balance, no future account-linked bill, and missing account do not show a number',()=>{
 assert.equal(demoDebitScenario({...args,summary:{status:'unavailable',estimatedBalance:null}}),null);
 assert.equal(demoDebitScenario({...args,asOf:'2026-12-27'}),null);
 assert.equal(demoDebitScenario({...args,accountId:undefined}),null);
 assert.equal(demoDebitScenario({...args,records:[{...shared,accountId:undefined}]}),null);
 assert.throws(()=>demoDebitScenario({...args,records:[shared,shared]}));
});
test('negative result remains negative; no assumed minimum or other cash flow',()=>{
 assert.equal(demoDebitScenario({...args,summary:{status:'estimated',estimatedBalance:1000}}).after,-31000);
});
