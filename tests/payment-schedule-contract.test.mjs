import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePaymentSchedule,confirmSchedulePayment,schedulePaymentState} from '../public/payment-schedule-contract.mjs';
import {balanceReviewFingerprint} from '../public/account-balance-ledger-adapter.mjs';
const ctx={scope:'shared',uid:'viewer',accountId:'confirmed-account',baselineRevision:2},day='2026-12-27';
const record={version:1,id:'bill',scope:'shared',accountId:ctx.accountId,revision:1,kind:'cardStatement',label:'架空カード請求',due:day,amount:32000,status:'scheduled'};
const row={id:'bank-settlement',date:day,store:'架空カード精算',amount:32000,kind:'settlement',paymentMethod:'bank',status:'confirmed',source:'manual'};
const review={id:row.id,scope:ctx.scope,viewerUid:ctx.uid,accountId:ctx.accountId,baselineRevision:2,impact:'out',fingerprint:balanceReviewFingerprint(row)};
const evidence={complete:true,fromCache:false,hasPendingWrites:false,rows:[row],reviews:[review],unresolvedDuplicateIds:[]};
const confirm=(e=evidence,records=[record],extra={})=>confirmSchedulePayment(records,ctx,{id:record.id,expectedRevision:1,transactionId:row.id,asOf:day,evidence:e,...extra});
test('confirmed bank settlement is linked once without changing ledger or amount',()=>{
 const paid=confirm()[0];assert.equal(paid.status,'paid');assert.equal(paid.revision,2);
 assert.equal(schedulePaymentState(paid,ctx,evidence,day),'paid-confirmed');
 assert.equal(record.status,'scheduled');assert.equal(row.amount,32000);
 assert.throws(()=>confirm(evidence,[paid]));
 assert.throws(()=>confirm(evidence,[record,{...paid,id:'other',label:'別請求'}]));
 assert.throws(()=>confirm(evidence,[record],{expectedRevision:2}));
});
test('pending, card purchase, stale attribution, duplicate and cache cannot mark paid',()=>{
 for(const changed of [{...row,status:'pending'},{...row,kind:'expense',paymentMethod:'card'},{...row,amount:31999},{...row,date:'2026-12-26'},{...row,ownerUid:'other'}]){
  assert.throws(()=>confirm({...evidence,rows:[changed],reviews:[{...review,fingerprint:balanceReviewFingerprint(changed)}]}));
 }
 for(const e of [{...evidence,fromCache:true},{...evidence,hasPendingWrites:true},{...evidence,complete:false},{...evidence,unresolvedDuplicateIds:[row.id]},{...evidence,reviews:[{...review,accountId:'other'}]},{...evidence,reviews:[{...review,baselineRevision:1}]}])assert.throws(()=>confirm(e));
});
test('scope and duplicate bill guard; stale paid records need review, not automatic deduction',()=>{
 assert.throws(()=>validatePaymentSchedule([{...record,ownerUid:'viewer'}],ctx));
 assert.throws(()=>validatePaymentSchedule([{...record,accountId:'other'}],ctx));
 assert.throws(()=>validatePaymentSchedule([record,{...record,id:'other'}],ctx));
 const personal={...ctx,scope:'personal'},own={...record,scope:'personal',ownerUid:'viewer'};
 assert.equal(validatePaymentSchedule([own],personal).length,1);
 assert.throws(()=>validatePaymentSchedule([{...own,ownerUid:'other'}],personal));
 const paid=confirm()[0];
 assert.equal(schedulePaymentState(paid,{...ctx,baselineRevision:3},evidence,day),'payment-review');
 assert.equal(schedulePaymentState(paid,ctx,{...evidence,rows:[]},day),'payment-review');
 assert.equal(schedulePaymentState(record,ctx,evidence,'2026-12-28'),'overdue-review');
});
