import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptText} from '../public/core.mjs';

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
