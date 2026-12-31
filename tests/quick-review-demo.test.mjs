import test from 'node:test';
import assert from 'node:assert/strict';
import {singleParts,totals} from '../public/core.mjs';
import {quickCategory,planQuickReview,replaceQuickReview,planExclusionUndo,quickReviewWritePayload} from '../public/quick-review-demo.mjs';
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

test('除外の取り消しは除外前の確認状態だけ戻し、他の現在の値を保持する',()=>{
 const excluded={...row,status:'excluded',amount:700,parts:singleParts('food',700),note:'除外と同時に編集したメモ'};
 assert.deepEqual(planExclusionUndo(excluded,'confirmed'),{...excluded,status:'confirmed'});
 assert.deepEqual(planExclusionUndo(excluded,'pending'),{...excluded,status:'pending'});
 // Personal visibility is carried through unchanged, never widened.
 const personal={...excluded,ownerUid:'fiction-owner',visibility:'private'};
 assert.equal(quickReviewWritePayload(planExclusionUndo(personal,'pending'),'personal','fiction-owner').visibility,'private');
});
test('除外の取り消しは最新明細が除外済みでない場合と除外前状態不明の場合に拒否する',()=>{
 assert.throws(()=>planExclusionUndo(row,'pending'));
 assert.throws(()=>planExclusionUndo(null,'pending'));
 assert.throws(()=>planExclusionUndo({...row,status:'excluded'},'excluded'));
 assert.throws(()=>planExclusionUndo({...row,status:'excluded'},null));
});
