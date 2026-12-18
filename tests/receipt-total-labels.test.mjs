import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptText,receiptTextReview} from '../public/core.mjs';
import {receiptItems} from '../public/receipt-items.mjs';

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


test('明示された支払額の税込価格・内税・コロン・分割されたラベルを認識する',()=>{
 for(const raw of [
  'お支払合計 税込 1,280円',
  'お支払合計（税込価格）1,280円',
  'お支払合計（内税）1,280円',
  'お支払合計：税込 1,280円',
  'お支払い 合計 金額（税込）1,280円',
  'お支払合計\n（税込）¥1,280',
  'お支払合計 1,280円（税込価格）',
  'お支払合計 1,280円（内税）',
  'お支払合計：税込価格\n￥1,280',
 ])assert.equal(receiptText(raw).amount,1280,raw);
 for(const raw of [
  '合計（税込価格）1,280円',
  'お買上合計（税込）1,280円',
  '総合計（税込）1,280円',
  '合計 1,280円（税込）',
  'お支払合計（税抜）1,280円',
  'お支払合計（税込10%）1,280円',
  'お支払合計 税込価格\n1280',
  'お支払合計\n内税 116円',
  'お支払合計\n（内税）116円', 
  'お支払合計（税込価格）1,280円\nお支払金額 1,480円',
  'お支払合計（税込価格）0円\nお支払金額 1,280円',
 ])assert.equal(receiptText(raw).amount,null,raw);
});


test('明示した支払額と同じ行の括弧なし税込・内税末尾を認識する',()=>{
 for(const raw of [
  'お支払合計 900円 税込',
  'お支払い金額 ￥９００税込価格',
  'お支払合計 900円 内税',
 ])assert.equal(receiptText(raw).amount,900,raw);
 for(const raw of [
  '合計 900円 税込',
  'お買上合計 900円 内税',
  'お支払合計 900円 税抜',
  'お支払合計 900円 税込10%',
  'お支払合計 900円 税込\nお支払金額 980円',
  'お支払合計 0円 内税\nお支払金額 900円',
 ])assert.equal(receiptText(raw).amount,null,raw);
});

test('別行の内税は税額内訳の可能性があるため支払額として採用しない',()=>{
 for(const raw of [
  'お支払合計\n（内税）¥116',
  'お支払合計\n内税 116円',
  'お支払合計\n116円 内税',
  'お支払合計\n900円 税込',
 ])assert.equal(receiptText(raw).amount,null,raw);
 assert.equal(receiptText('お支払合計 900円\n（内税）¥116').amount,900);
});

test('長い数字の途中を利用日と誤認せず、日付と時刻の区切りは保つ',()=>{
 for(const label of ['伝票番号 12026/12/14','日時 2026/12/140','2026/12/1405','番号 １２０２６／１２／１４']){
  assert.deepEqual(receiptText(label+'\n合計 900円'),{date:'',amount:900},label);
 }
 for(const label of ['利用日:2026/12/14 10:00','2026年12月14日10:00','2026-12-14T15:30','２０２６／１２／１４']){
  assert.deepEqual(receiptText(label+'\n合計 900円'),{date:'2026-12-14',amount:900},label);
 }
 assert.deepEqual(receiptText('2026/12/14、2026/12/15\n合計 900円'),{date:'',amount:900});
});

test('明示された支払総額を読み、小計や矛盾する合計は採用しない',()=>{
 for(const label of ['支払総額 ¥900','お支払い総額（税込）：￥９００','お支払 総額\n900円','支払い総額 900円 税込']){
  assert.equal(receiptText('商品小計 1,000円\n'+label).amount,900,label);
 }
 for(const label of ['支払総額\n900','支払総額（税抜）900円','支払総額 900円\n合計 980円','支払総額\n（内税）¥82','支払総額の内訳 ¥900']){
  assert.equal(receiptText(label).amount,null,label);
 }
});

test('支払金額・支払合計は「お」がなくても明示的な支払額として扱う',()=>{
 for(const raw of [
  '支払金額 ¥1,280',
  '支払い 金額（税込）：￥１，２８０',
  '支払合計金額：\n1,280円',
  '支払 合計（税込価格）1,280円',
 ])assert.equal(receiptText('商品小計 1,480円\n'+raw).amount,1280,raw);
 for(const raw of [
  '支払合計金額\n1280',
  '支払金額の内訳 ¥1,280',
  '支払金額（税抜）1,280円',
  '支払金額\n（内税）¥116',
  '支払金額 1,280円\nお支払合計 1,480円',
  '現金支払金額 1,280円',
 ])assert.equal(receiptText(raw).amount,null,raw);
});
test('明示的な支払額行を商品候補に入れない',()=>{
 const raw='牛乳 ¥215\n支払金額 ¥215';
 assert.deepEqual(receiptItems(raw).map(x=>x.name),['牛乳']);
});

test('短い支払額表記を認識し、別行の番号や矛盾する総額は採用しない',()=>{
 for(const raw of [
  '支払額 ¥1,280',
  'お支払い額（税込）：￥１，２８０',
  '支払合計額：\n1,280円',
  '支払 合計 額 1,280円',
 ])assert.equal(receiptText(raw).amount,1280,raw);
 for(const raw of [
  '支払額\n1280',
  '支払額の内訳 ¥1,280',
  '支払額（税抜）1,280円',
  '支払額\n（内税）¥116',
  '支払額 1,280円\n支払合計額 1,480円',
  '現金支払額 1,280円',
 ])assert.equal(receiptText(raw).amount,null,raw);
});
test('支払額の内訳・明細行を商品候補に混ぜない',()=>{
 for(const line of [
  '支払額 ¥215',
  '支払金額の内訳 ¥215',
  '支払い総額 内訳：￥２１５',
  '支払額の明細 215円',
  '支払合計額 ¥215',
 ])assert.deepEqual(receiptItems('牛乳 ¥215\n'+line).map(x=>x.name),['牛乳'],line);
 assert.deepEqual(receiptItems('支払金額表示機 ¥215').map(x=>x.name),['支払金額表示機']);
});
