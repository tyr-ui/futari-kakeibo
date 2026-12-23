import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyParts,singleParts,totals} from '../public/core.mjs';
import {planQuickReview} from '../public/quick-review-demo.mjs';
const row={id:'fiction',date:'2026-12-01',store:'架空店',amount:500,parts:singleParts('unknown',500),source:'mail',status:'pending',note:'保持'};
test('確認済化は状態だけ変え、金額・費目・メモと集計を保持する',()=>{
 const confirmed=planQuickReview(row,'confirm');
 assert.deepEqual(confirmed,{...row,status:'confirmed'});
 assert.equal(totals([confirmed]).sum,totals([row]).sum);
 assert.equal(totals([confirmed]).pending,0);
});
test('非支出の未確定も確認済化でき、区分別集計は変わらない',()=>{
 for(const kind of ['income','transfer','contribution','settlement']){
  const movement={...row,kind,parts:emptyParts()};
  const confirmed=planQuickReview(movement,'confirm');
  assert.deepEqual(confirmed,{...movement,status:'confirmed'});
  const before=totals([movement]),after=totals([confirmed]);
  assert.equal(after[kind],before[kind]);
  assert.equal(after.sum,before.sum);
  assert.equal(after.pending,0);
  // 費目変更と除外は支出明細だけのまま
  assert.throws(()=>planQuickReview(movement,'category','food'));
  assert.throws(()=>planQuickReview(movement,'exclude'));
 }
 const refund={...row,kind:'refund',amount:-500,parts:singleParts('food',-500)};
 assert.equal(planQuickReview(refund,'confirm').status,'confirmed');
});
test('確認済・除外済みは確認済化の対象外',()=>{
 assert.throws(()=>planQuickReview({...row,status:'confirmed'},'confirm'));
 assert.throws(()=>planQuickReview({...row,status:'excluded'},'confirm'));
 assert.throws(()=>planQuickReview({...row,kind:'income',parts:emptyParts(),status:'confirmed'},'confirm'));
});
test('除外済みは区分を問わず未確定に戻せ、除外済み以外は対象外',()=>{
 const excluded={...row,status:'excluded'};
 assert.deepEqual(planQuickReview(excluded,'restore'),{...row,status:'pending'});
 const movement={...row,kind:'income',parts:emptyParts(),status:'excluded'};
 assert.equal(planQuickReview(movement,'restore').status,'pending');
 assert.throws(()=>planQuickReview(row,'restore'));
 assert.throws(()=>planQuickReview({...row,status:'confirmed'},'restore'));
});
