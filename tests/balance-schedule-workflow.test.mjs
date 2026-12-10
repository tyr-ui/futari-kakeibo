import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBalanceDemo,remainingDemoFixed,addDemoDebit,cancelDemoDebit,demoDebitScenario} from '../public/account-balance-review-demo.mjs';
const day='2026-12-10',data=createBalanceDemo(day),shared=data.shared;
const args={scope:'shared',uid:'demo',accountId:shared.accountId,asOf:day,id:'new',label:'架空追加請求',date:'2026-12-29',amount:5000,linked:true};
test('annual fixed costs are included only in their payment month',()=>{
 const plan={id:'annual',name:'架空年会費',amount:12000,day:28,active:true,category:'unknown',cycle:'annual',paymentMonth:12};
 assert.equal(remainingDemoFixed([plan],[],day).total,12000);
 assert.equal(remainingDemoFixed([plan],[],'2027-01-10').total,0);
});
test('explicit addition, duplicate guard, cancellation and scope isolation',()=>{
 const records=addDemoDebit(shared.debits,args);
 assert.equal(records.length,3);assert.equal(shared.debits.length,2);
 const scenario=records=>demoDebitScenario({summary:{status:'partial',estimatedBalance:140000},records,scope:'shared',uid:'demo',accountId:shared.accountId,asOf:day});
 assert.equal(scenario(records).after,103000);
 assert.throws(()=>addDemoDebit(records,{...args,id:'other'}),/すでにあります/);
 assert.throws(()=>addDemoDebit(records,{...args,id:'other',date:'2027-01-01'}));
 assert.throws(()=>cancelDemoDebit(records,{scope:'personal',uid:'demo',asOf:day,id:'new'}));
 assert.equal(scenario(cancelDemoDebit(records,{scope:'shared',uid:'demo',asOf:day,id:'new'})).after,108000);
 assert.equal(scenario(addDemoDebit(shared.debits,{...args,linked:false})).after,108000);
});
