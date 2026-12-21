import test from 'node:test';
import assert from 'node:assert/strict';
import {singleParts,totals} from '../public/core.mjs';
import {quickCategory,planQuickReview,replaceQuickReview} from '../public/quick-review-demo.mjs';
const row={id:'fiction',date:'2026-12-01',store:'架空店',amount:500,parts:singleParts('unknown',500),source:'mail',status:'pending',note:'保持'};
test('費目だけ変え未確定・金額・メモを保持する',()=>{
 assert.equal(quickCategory(row),'unknown');
 const changed=planQuickReview(row,'category','food');
 assert.deepEqual(changed,{...row,parts:singleParts('food',500)});
 assert.equal(totals([changed]).sum,totals([row]).sum);
 assert.equal(totals([changed]).pending,1);
 assert.equal(planQuickReview(changed,'category','food'),changed);
});
test('除外と取消は対象の版のみ、同一内容の再作成も拒否する',()=>{
 const next=planQuickReview(row,'exclude');
 assert.deepEqual(next,{...row,status:'excluded'});
 const other={...row,id:'other'};
 const rows=replaceQuickReview([row,other],row,next);
 assert.equal(totals(rows).sum,500);
 assert.deepEqual(replaceQuickReview(rows,next,row),[row,other]);
 assert.throws(()=>replaceQuickReview([{...next},other],next,row));
 assert.throws(()=>replaceQuickReview([other],next,row));
 assert.throws(()=>replaceQuickReview([next,next],next,row));
});
test('分割費目・収入・除外済みを一括分類しない',()=>{
 const split={...row,parts:{...singleParts('food',200),unknown:300}};
 assert.equal(quickCategory(split),null);
 assert.throws(()=>planQuickReview(split,'category','daily'));
 assert.throws(()=>planQuickReview({...row,status:'excluded'},'category','food'));
 assert.throws(()=>planQuickReview({...row,kind:'income'},'exclude'));
 assert.throws(()=>planQuickReview(row,'category','not-a-category'));
});
