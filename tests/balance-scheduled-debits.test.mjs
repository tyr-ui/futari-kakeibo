import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBalanceDemo,scheduledDemoDebits} from '../public/account-balance-review-demo.mjs';
const day='2026-12-10';
const data=createBalanceDemo(day);
const shared=data.shared.debits[0];
const personal=data.personal.debits[0];
test('scope-specific fictional confirmed statements only, not ledger charges or bank notices',()=>{
 const records=[...data.shared.debits,...data.personal.debits,{...shared,id:'past',date:'2026-12-09'},{...shared,id:'future',date:'2027-01-01'},{...shared,id:'today',date:day,amount:500},{...shared,id:'cancel',status:'cancelled'},{...personal,id:'other-user',ownerUid:'other'}];
 const result=scheduledDemoDebits(records,'shared','demo',day);
 assert.equal(result.total,32500);assert.equal(result.pastCount,1);assert.deepEqual(result.items.map(r=>r.id),['today',shared.id]);
 assert.equal(scheduledDemoDebits(records,'personal','demo',day).total,18600);
 assert.equal(scheduledDemoDebits(records,'personal','other',day).total,18600);
 assert.equal(scheduledDemoDebits(data.shared.debits,'shared','demo','2026-12-28').total,0);
});
test('duplicate or malformed schedule fails closed instead of reporting a misleading total',()=>{
 assert.throws(()=>scheduledDemoDebits([shared,shared],'shared','demo',day));
 assert.throws(()=>scheduledDemoDebits([{...shared,amount:-1}],'shared','demo',day));
 assert.throws(()=>scheduledDemoDebits([{...shared,kind:'debitPlanned'}],'shared','demo',day));
 assert.throws(()=>scheduledDemoDebits([shared],'shared','demo','2026-02-30'));
});
