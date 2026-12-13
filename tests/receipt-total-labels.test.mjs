import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptText,receiptTextReview} from '../public/core.mjs';

test('レシートの「お支払合計」は通貨付き別行も読み、税・預り・お釣りと区別する',()=>{
 for(const text of [
  'お支払合計 ¥1,280\n消費税合計 116円\nお預り 2,000円\nお釣り 720円',
  'お支払い合計：\n￥１，２８０',
  'お支払い合計金額 1,280円\nお支払金額 1,280円',
 ])assert.equal(receiptText(text).amount,1280,text);
 for(const text of [
  'お支払合計\n1280',
  'お支払合計 1,280円\nお支払金額 980円',
  'お支払合計 12.80円',
  '税込合計 1,280円\n消費税合計 116円\nお預り 2,000円\nお釣り 720円',
 ])assert.equal(receiptText(text).amount,null,text);
});

test('支払額ラベルの税込注記や間に入った空白で金額を見落とさない',()=>{
 for(const text of [
  'お支払 合計（税込）：￥１，２８０',
  'お支払い合計金額（税込）\n1,280円',
  'お支払合計 1,280円（税込）',
  'お支払い金額：\n¥1,280（税込）',
  '税込合計 1,480円\n値引き 200円\nお支払合計（税込） 1,280円\n消費税合計 116円'
 ])assert.equal(receiptText(text).amount,1280,text);
});
test('税込注記があっても別行の番号や複数の支払総額は採用しない',()=>{
 for(const text of [
  'お支払合計（税込）\n1280',
  'お支払合計 1,280円（税込）\nお支払金額 1,480円',
  '合計（税込） 1,280円\nお預り 2,000円',
  'お支払 合計（税込） 12.80円',
  'お支払合計（税込） 1,280円（税抜）',
  'お支払合計（税込）\nお預り 2,000円'
 ])assert.equal(receiptText(text).amount,null,text);
});


test('合計候補の診断は重複を数えず、抽出結果の互換性を維持する',()=>{
 for(const [raw,count,amount,hasInvalidAmount=false] of [['牛乳 215円',0,null],['合計 0円',0,null,true],['合計 100000001円',0,null,true],['合計 0円\\nお支払金額 900円',1,null,true],['合計 100000001円\\nお支払金額 900円',1,null,true],['合計 1,280円\\nお支払金額 1,280円',1,1280],['合計 1,280円\\nお支払金額 980円',2,null]]){
  const text=raw.replaceAll('\\n','\n');
  assert.deepEqual(receiptTextReview(text),{date:'',amount,amountCandidateCount:count,hasInvalidAmount});
  assert.deepEqual(receiptText(text),{date:'',amount});
 }
});
