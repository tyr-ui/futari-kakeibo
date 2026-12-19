import test from 'node:test';
import assert from 'node:assert/strict';
import { previewFixedCostRestore, recheckFixedCostRestore } from '../public/fixed-cost-restore-preview.mjs';

const basePlan = (id, overrides = {}) => ({
  id,
  name: `項目${id}`,
  amount: 5000,
  day: 25,
  category: 'housing',
  active: true,
  ...overrides,
});

test('legacyとrecurring形式の判別とannualCoverage', () => {
  const dest = { scope: 'shared', monthly: [], annual: [] };
  const legacyBackup = {
    format: 'futari-ledger-backup-v1',
    scope: 'shared',
    fixedCosts: [basePlan('m1')],
  };
  const legacyRes = previewFixedCostRestore(legacyBackup, dest);
  assert.equal(legacyRes.annualCoverage, 'unknown');
  assert.equal(legacyRes.additions.length, 1);

  const recurringBackup = {
    format: 'futari-ledger-recurring-backup-v2',
    scope: 'shared',
    fixedCosts: [basePlan('a1', { cycle: 'annual', paymentMonth: 6 })],
  };
  const recurringRes = previewFixedCostRestore(recurringBackup, dest);
  assert.equal(recurringRes.annualCoverage, 'included');
  assert.equal(recurringRes.additions[0].target, 'annual');

  assert.throws(
    () => previewFixedCostRestore({ ...legacyBackup, fixedCosts: [basePlan('a1', { cycle: 'annual', paymentMonth: 6 })] }, dest),
    /旧形式に年払いは含められません/
  );
});

test('同一・差異・新規・cycle違いの分類とannualのpaymentMonth差', () => {
  const dest = {
    scope: 'personal',
    monthly: [basePlan('same'), basePlan('diff-month'), basePlan('cycle-mismatch')],
    annual: [basePlan('a-diff', { cycle: 'annual', paymentMonth: 3 })],
  };
  const backup = {
    format: 'futari-ledger-recurring-backup-v2',
    scope: 'personal',
    fixedCosts: [
      basePlan('same'),
      basePlan('diff-month', { amount: 6000 }),
      basePlan('cycle-mismatch', { cycle: 'annual', paymentMonth: 1 }),
      basePlan('a-diff', { cycle: 'annual', paymentMonth: 4 }),
      basePlan('new-item'),
    ],
  };
  const res = previewFixedCostRestore(backup, dest);
  assert.deepEqual(res.additions, []);
  assert.deepEqual(res.conflicts, [
    { id: 'diff-month', reason: 'different-details' },
    { id: 'cycle-mismatch', reason: 'different-cycle' },
    { id: 'a-diff', reason: 'different-details' },
  ]);
});

test('不正形式・scope不一致・重複IDなどのエラー境界', () => {
  const dest = { scope: 'shared', monthly: [], annual: [] };
  assert.throws(
    () => previewFixedCostRestore({ format: 'unknown-v0', scope: 'shared', fixedCosts: [] }, dest),
    /検証済みのバックアップが必要です/
  );
  assert.throws(
    () => previewFixedCostRestore({ format: 'futari-ledger-backup-v1', scope: 'personal', fixedCosts: [] }, dest),
    /バックアップと復元先の家計が一致しません/
  );
  assert.throws(
    () => previewFixedCostRestore({ format: 'futari-ledger-backup-v1', scope: 'shared', fixedCosts: [basePlan('dup'), basePlan('dup')] }, dest),
    /バックアップに同じIDの固定費があります/
  );
});

test('recheckFixedCostRestoreは変更検知とisCurrent falseでエラーを投げる', async () => {
  const backup = {
    format: 'futari-ledger-recurring-backup-v2',
    scope: 'shared',
    fixedCosts: [basePlan('m1')],
  };
  const dest = { scope: 'shared', monthly: [], annual: [] };
  const confirmed = previewFixedCostRestore(backup, dest);

  const ok = await recheckFixedCostRestore(backup, confirmed, async () => dest, () => true);
  assert.equal(ok.additions.length, 1);

  let current = true;
  await assert.rejects(
    () => recheckFixedCostRestore(backup, confirmed, async () => { current = false; return dest; }, () => current),
    /復元先の家計や画面が切り替わりました/,
  );

  await assert.rejects(
    () => recheckFixedCostRestore(backup, confirmed, async () => dest, () => false),
    /復元先の家計や画面が切り替わりました/
  );

  await assert.rejects(
    () => recheckFixedCostRestore(backup, confirmed, async () => ({ scope: 'shared', monthly: [basePlan('m1')], annual: [] }), () => true),
    /復元候補が変わりました/
  );
});
