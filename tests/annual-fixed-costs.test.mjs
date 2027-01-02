import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRecurringFixedCost, recurringFixedSummary, recurringCycleImpact } from '../public/annual-fixed-costs.mjs';

const basePlan = {
  name: '架空マンション家賃',
  amount: 80000,
  day: 27,
  category: 'housing',
  active: true,
};

test('cycleとpaymentMonthの組み合わせ（省略・monthly・annual・1/12月境界・不正値）を検証する', () => {
  assert.doesNotThrow(() => validateRecurringFixedCost({ ...basePlan }));
  assert.doesNotThrow(() => validateRecurringFixedCost({ ...basePlan, cycle: 'monthly' }));
  assert.doesNotThrow(() => validateRecurringFixedCost({ ...basePlan, cycle: 'annual', paymentMonth: 1 }));
  assert.doesNotThrow(() => validateRecurringFixedCost({ ...basePlan, cycle: 'annual', paymentMonth: 12 }));

  const invalidPlans = [
    { ...basePlan, cycle: 'monthly', paymentMonth: 1 },
    { ...basePlan, paymentMonth: 3 },
    { ...basePlan, cycle: 'annual' },
    { ...basePlan, cycle: 'annual', paymentMonth: 0 },
    { ...basePlan, cycle: 'annual', paymentMonth: 13 },
    { ...basePlan, cycle: 'annual', paymentMonth: 1.5 },
    { ...basePlan, cycle: 'quarterly', paymentMonth: 3 },
  ];

  for (const plan of invalidPlans) {
    assert.throws(() => validateRecurringFixedCost(plan), /固定費の支払周期・支払月を確認してください/);
  }
});

test('月払いのみ・年払いのみ・混在の合計と月平均の丸めを計算する', () => {
  const monthlyOnly = recurringFixedSummary(
    [
      { ...basePlan, name: '架空家賃', amount: 75000, cycle: 'monthly' },
      { ...basePlan, name: '架空通信費', amount: 4500, category: 'communication' },
    ],
    [],
    '2026-05',
  );
  assert.deepEqual(
    {
      monthlyTotal: monthlyOnly.monthlyTotal,
      annualFees: monthlyOnly.annualFees,
      annualTotal: monthlyOnly.annualTotal,
      monthlyAverage: monthlyOnly.monthlyAverage,
    },
    { monthlyTotal: 79500, annualFees: 0, annualTotal: 954000, monthlyAverage: 79500 },
  );

  // 1000 / 12 = 83.33... -> 83, 12006 / 12 = 1000.5 -> 1001
  const annualRoundDown = recurringFixedSummary(
    [{ ...basePlan, name: '架空ドメイン費', amount: 1000, category: 'communication', cycle: 'annual', paymentMonth: 5 }],
    [],
    '2026-05',
  );
  assert.equal(annualRoundDown.monthlyTotal, 0);
  assert.equal(annualRoundDown.annualFees, 1000);
  assert.equal(annualRoundDown.annualTotal, 1000);
  assert.equal(annualRoundDown.monthlyAverage, 83);

  const mixed = recurringFixedSummary(
    [
      { ...basePlan, name: '架空家賃', amount: 50000, cycle: 'monthly' },
      { ...basePlan, name: '架空更新料', amount: 12006, category: 'other', cycle: 'annual', paymentMonth: 5 },
    ],
    [],
    '2026-05',
  );
  assert.equal(mixed.monthlyTotal, 50000);
  assert.equal(mixed.annualFees, 12006);
  assert.equal(mixed.annualTotal, 612006);
  assert.equal(mixed.monthlyAverage, 51001);
});

test('dueTotalとdueItemsが支払月にのみ年払いを含み、月末日丸めと明細照合を維持する', () => {
  const plans = [
    { ...basePlan, name: '架空光熱費', amount: 12000, day: 10, category: 'utilities', cycle: 'monthly' },
    { ...basePlan, name: '架空年払保険', amount: 36000, day: 31, category: 'other', cycle: 'annual', paymentMonth: 2 },
  ];
  const rows = [
    {
      id: 'row-1',
      date: '2026-02-28',
      store: '架空年払保険',
      amount: 36000,
      status: 'confirmed',
      kind: 'expense',
    },
  ];

  const inPaymentMonth = recurringFixedSummary(plans, rows, '2026-02');
  assert.equal(inPaymentMonth.dueTotal, 48000);
  assert.equal(inPaymentMonth.dueItems.length, 2);
  assert.equal(inPaymentMonth.dueItems[1].due, '2026-02-28');
  assert.equal(inPaymentMonth.dueItems[1].matches.length, 1);
  assert.equal(inPaymentMonth.dueItems[1].matches[0].id, 'row-1');

  const outsidePaymentMonth = recurringFixedSummary(plans, rows, '2026-03');
  assert.equal(outsidePaymentMonth.dueTotal, 12000);
  assert.equal(outsidePaymentMonth.dueItems.length, 1);
  assert.equal(outsidePaymentMonth.dueItems[0].name, '架空光熱費');
  assert.equal(outsidePaymentMonth.annualFees, 36000);
  assert.equal(outsidePaymentMonth.annualTotal, 180000);
});

test('inactiveな固定費を除外しつつバリデーションは実行し、不正なmonthでエラーを投げる', () => {
  const summary = recurringFixedSummary(
    [
      { ...basePlan, name: '架空有効費', amount: 10000, cycle: 'monthly', active: true },
      { ...basePlan, name: '架空停止月払', amount: 20000, cycle: 'monthly', active: false },
      { ...basePlan, name: '架空停止年払', amount: 24000, cycle: 'annual', paymentMonth: 5, active: false },
    ],
    [],
    '2026-05',
  );
  assert.deepEqual(
    {
      monthlyTotal: summary.monthlyTotal,
      annualFees: summary.annualFees,
      annualTotal: summary.annualTotal,
      monthlyAverage: summary.monthlyAverage,
      dueTotal: summary.dueTotal,
      dueCount: summary.dueItems.length,
    },
    { monthlyTotal: 10000, annualFees: 0, annualTotal: 120000, monthlyAverage: 10000, dueTotal: 10000, dueCount: 1 },
  );

  assert.throws(
    () => recurringFixedSummary([{ ...basePlan, active: false, cycle: 'annual', paymentMonth: 99 }], [], '2026-05'),
    /固定費の支払周期・支払月を確認してください/,
  );

  for (const badMonth of ['1999-12', '2026-00', '2026-13', '2026/05', '']) {
    assert.throws(() => recurringFixedSummary([], [], badMonth), /対象月または支払日が不正です/);
  }
});

test('周期変更の年換算プレビューは自動換算せず、無効な入力や同周期を扱う',()=>{
 const annual={...basePlan,cycle:'annual',paymentMonth:1,amount:3600};
 const monthly={...basePlan,amount:300};
 const before=structuredClone(annual);
 assert.deepEqual(recurringCycleImpact(annual,'monthly',3600),{before:3600,after:43200});
 assert.deepEqual(recurringCycleImpact(annual,'monthly',300),{before:3600,after:3600});
 assert.deepEqual(recurringCycleImpact(monthly,'annual',300),{before:3600,after:300});
 assert.deepEqual(recurringCycleImpact(annual,'monthly',0),{before:3600,after:null});
 for(const n of [NaN,1.5,-1,100000001])assert.deepEqual(recurringCycleImpact(annual,'monthly',n),{before:3600,after:null});
 assert.equal(recurringCycleImpact(annual,'annual',4000),null);
 assert.equal(recurringCycleImpact(undefined,'monthly',100),null);
 assert.equal(recurringCycleImpact(monthly,'unknown',100),null);
 assert.deepEqual(annual,before);
});
