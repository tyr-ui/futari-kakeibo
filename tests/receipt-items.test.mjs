import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyParts } from '../public/core.mjs';
import { allocateReceiptItems, receiptCategory, receiptItems } from '../public/receipt-items.mjs';

test('receiptCategoryは食料品・日用品・両方該当・非該当をそれぞれ分類する', () => {
  assert.equal(receiptCategory('特売牛乳1000ml'), 'food');
  assert.equal(receiptCategory('液体洗濯洗剤'), 'daily');
  assert.equal(receiptCategory('牛乳石鹸'), 'unknown');
  assert.equal(receiptCategory('架空ノート'), 'unknown');
});

test('receiptItemsは多様な金額表記を抽出し、除外行と単価・個数表記を除外する', () => {
  const text = [
    '架空ストア',
    '合計 ¥2,848',
    '外税10% ¥258',
    '送料 ¥500',
    '手数料(税込) ¥330',
    '会員割引 -¥100',
    'ＮＦＫＣ牛乳　¥218',
    '洗濯洗剤￥1,280',
    '架空弁当 1,050円',
    '食パン 　￥300円',
    '豆腐3個¥300',
    'ABC 500円',
    '牛乳 2 ¥200',
  ].join('\n');

  assert.deepEqual(receiptItems(text), [
    { name: 'NFKC牛乳', amount: 218, category: 'food' },
    { name: '洗濯洗剤', amount: 1280, category: 'daily' },
    { name: '架空弁当', amount: 1050, category: 'unknown' },
    { name: '食パン', amount: 300, category: 'food' },
  ]);
});

test('receiptItemsはテキスト長・行長・金額・件数の境界を検証する', () => {
  const exactLine160 = `${'架'.repeat(155)} ¥100`;
  assert.equal(exactLine160.length, 160);
  const overLine161 = `${'空'.repeat(156)} ¥100`;
  assert.equal(overLine161.length, 161);

  assert.deepEqual(receiptItems(`${exactLine160}\n${overLine161}\n架空ゼロ ¥0\n架空最大 ¥100000000\n架空超過 ¥100000001`), [
    { name: '架'.repeat(155), amount: 100, category: 'unknown' },
    { name: '架空最大', amount: 100000000, category: 'unknown' },
  ]);

  const exact20000 = '牛乳 ¥100'.padEnd(20000, ' ');
  assert.equal(receiptItems(exact20000).length, 1);
  assert.throws(() => receiptItems('あ'.repeat(20001)), { message: '認識テキストは20000文字以内です。' });

  const items80 = Array.from({ length: 80 }, (_, i) => `架空品${i} ¥100`).join('\n');
  assert.equal(receiptItems(items80).length, 80);

  const items81 = Array.from({ length: 81 }, (_, i) => `架空品${i} ¥100`).join('\n');
  assert.throws(() => receiptItems(items81), { message: '商品候補が80件を超えました。手入力で内訳を確認してください。' });
});

test('allocateReceiptItemsは支払総額・既存内訳状態・配分合計の境界を検証する', () => {
  const selected = [
    { amount: 218, category: 'food' },
    { amount: 300, category: 'daily' },
  ];

  const partialAllocated = allocateReceiptItems(selected, 600, emptyParts());
  assert.deepEqual(partialAllocated, {
    ...emptyParts(),
    food: 218,
    daily: 300,
    unknown: 82,
  });

  const fullUnknownExisting = { ...emptyParts(), unknown: 518 };
  const exactAllocated = allocateReceiptItems(selected, 518, fullUnknownExisting);
  assert.deepEqual(exactAllocated, {
    ...emptyParts(),
    food: 218,
    daily: 300,
    unknown: 0,
  });

  assert.throws(
    () => allocateReceiptItems(selected, 600, { ...emptyParts(), food: 100 }),
    { message: '分類済み内訳があります。既存の内訳は手動で修正してください。' },
  );
  assert.throws(
    () => allocateReceiptItems(selected, 600, { ...emptyParts(), unknown: 500 }),
    { message: '分類済み内訳があります。既存の内訳は手動で修正してください。' },
  );
  assert.throws(
    () => allocateReceiptItems(selected, 500, emptyParts()),
    { message: '商品の合計が支払総額を超えています。税・値引き・数量を確認してください。' },
  );
  assert.throws(
    () => allocateReceiptItems([], 500, emptyParts()),
    { message: '確認した商品候補を選んでください。' },
  );
  assert.throws(
    () => allocateReceiptItems([{ amount: 100, category: 'invalid' }], 500, emptyParts()),
    { message: '商品金額または費目を確認してください。' },
  );
  assert.throws(
    () => allocateReceiptItems(selected, 0, emptyParts()),
    { message: '正しい支払総額を入力してください。' },
  );
});
