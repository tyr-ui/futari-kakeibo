import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePaymentSchedule,
  confirmSchedulePayment,
  schedulePaymentState,
} from '../public/payment-schedule-contract.mjs';
import { balanceReviewFingerprint } from '../public/account-balance-ledger-adapter.mjs';

const baseCtx = (overrides = {}) => ({
  scope: 'shared',
  uid: 'user-1',
  accountId: 'acc-1',
  baselineRevision: 1,
  ...overrides,
});

const baseRecord = (overrides = {}) => ({
  version: 1,
  id: 'sched-1',
  scope: 'shared',
  accountId: 'acc-1',
  revision: 1,
  kind: 'cardStatement',
  label: '架空カード請求',
  due: '2026-05-10',
  amount: 25000,
  status: 'scheduled',
  ...overrides,
});

test('validatePaymentScheduleはctx不正・records重複・余分キー・金額/日付/revision境界を検証する', () => {
  const ctx = baseCtx();
  assert.deepEqual(validatePaymentSchedule([baseRecord({ amount: 1 })], ctx), [baseRecord({ amount: 1 })]);
  assert.deepEqual(validatePaymentSchedule([baseRecord({ amount: 100000000 })], ctx), [baseRecord({ amount: 100000000 })]);

  assert.throws(() => validatePaymentSchedule([baseRecord()], baseCtx({ scope: 'family' })));
  assert.throws(() => validatePaymentSchedule([baseRecord()], baseCtx({ baselineRevision: 0 })));
  assert.throws(() => validatePaymentSchedule([baseRecord({ extra: true })], ctx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ amount: 0 })], ctx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ amount: 100000001 })], ctx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ due: '2026-02-29' })], ctx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ revision: 0 })], ctx));
  assert.throws(() =>
    validatePaymentSchedule([baseRecord({ id: 'sched-1' }), baseRecord({ id: 'sched-1', amount: 30000 })], ctx),
  );
  assert.throws(() =>
    validatePaymentSchedule(
      [baseRecord({ id: 'sched-1', label: '架空 カード' }), baseRecord({ id: 'sched-2', label: '架空　カード' })],
      ctx,
    ),
  );
});

test('validatePaymentScheduleはscope/owner/account不一致とpaid時のsettlementを検証する', () => {
  const sharedCtx = baseCtx({ scope: 'shared' });
  assert.throws(() => validatePaymentSchedule([baseRecord({ ownerUid: 'user-1' })], sharedCtx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ accountId: 'acc-other' })], sharedCtx));

  const personalCtx = baseCtx({ scope: 'personal', uid: 'user-1' });
  assert.throws(() => validatePaymentSchedule([baseRecord({ scope: 'personal' })], personalCtx));
  assert.throws(() => validatePaymentSchedule([baseRecord({ scope: 'personal', ownerUid: 'user-2' })], personalCtx));

  assert.throws(() =>
    validatePaymentSchedule(
      [baseRecord({ status: 'scheduled', settlement: { transactionId: 'tx-1', fingerprint: 'fp', baselineRevision: 1 } })],
      sharedCtx,
    ),
  );
  assert.throws(() => validatePaymentSchedule([baseRecord({ status: 'paid' })], sharedCtx));
});

test('confirmSchedulePaymentはexpectedRevision競合と証拠不一致を拒否し一致時はpaidへ遷移する', () => {
  const ctx = baseCtx();
  const records = [baseRecord({ id: 'sched-1', revision: 2, due: '2026-05-10', amount: 25000 })];
  const txRow = {
    id: 'tx-1',
    date: '2026-05-10',
    amount: 25000,
    status: 'confirmed',
    kind: 'settlement',
    paymentMethod: 'bank',
    store: '架空カード会社',
    source: 'manual',
  };
  const review = {
    scope: 'shared',
    viewerUid: 'user-1',
    id: 'tx-1',
    baselineRevision: 1,
    accountId: 'acc-1',
    impact: 'out',
    fingerprint: balanceReviewFingerprint(txRow),
  };
  const validEvidence = {
    complete: true,
    fromCache: false,
    hasPendingWrites: false,
    rows: [txRow],
    reviews: [review],
    unresolvedDuplicateIds: [],
  };

  assert.throws(() =>
    confirmSchedulePayment(records, ctx, {
      id: 'sched-1',
      expectedRevision: 1,
      transactionId: 'tx-1',
      asOf: '2026-05-10',
      evidence: validEvidence,
    }),
  );

  assert.throws(() =>
    confirmSchedulePayment(records, ctx, {
      id: 'sched-1',
      expectedRevision: 2,
      transactionId: 'tx-1',
      asOf: '2026-05-10',
      evidence: { ...validEvidence, fromCache: true },
    }),
  );

  // Keep the review fingerprint current when testing an amount/date mismatch.
  // Otherwise a broken amount/date guard could be masked by fingerprint rejection.
  const wrongAmount = { ...txRow, amount: 24999 };
  const wrongDate = { ...txRow, date: '2026-05-09' };
  const evidenceFor = row => ({
    ...validEvidence,
    rows: [row],
    reviews: [{ ...review, fingerprint: balanceReviewFingerprint(row) }],
  });
  const rejected = [
    ['amount mismatch only', evidenceFor(wrongAmount)],
    ['date mismatch only', evidenceFor(wrongDate)],
    ['fingerprint mismatch only', { ...validEvidence, reviews: [{ ...review, fingerprint: 'stale' }] }],
    ['account mismatch only', { ...validEvidence, reviews: [{ ...review, accountId: 'acc-other' }] }],
    ['unreviewed transaction', { ...validEvidence, reviews: [] }],
    ['unresolved duplicate', { ...validEvidence, unresolvedDuplicateIds: [txRow.id] }],
    ['pending writes', { ...validEvidence, hasPendingWrites: true }],
    ['incomplete evidence', { ...validEvidence, complete: false }],
  ];
  for (const [reason, evidence] of rejected) {
    assert.throws(() => confirmSchedulePayment(records, ctx, {
      id: 'sched-1',
      expectedRevision: 2,
      transactionId: 'tx-1',
      asOf: '2026-05-10',
      evidence,
    }), /支払予定の形式・対象口座・照合状態を確認してください/, reason);
    assert.equal(records[0].status, 'scheduled', reason);
    assert.equal(records[0].revision, 2, reason);
  }

  const confirmed = confirmSchedulePayment(records, ctx, {
    id: 'sched-1',
    expectedRevision: 2,
    transactionId: 'tx-1',
    asOf: '2026-05-10',
    evidence: validEvidence,
  });
  assert.equal(confirmed[0].status, 'paid');
  assert.equal(confirmed[0].revision, 3);
  assert.equal(confirmed[0].settlement.transactionId, 'tx-1');
});

test('schedulePaymentStateは期限前後とpaid照合状態を判定する', () => {
  const ctx = baseCtx();
  const scheduled = baseRecord({ due: '2026-05-10', status: 'scheduled' });
  const emptyEvidence = {
    complete: true,
    fromCache: false,
    hasPendingWrites: false,
    rows: [],
    reviews: [],
    unresolvedDuplicateIds: [],
  };

  assert.equal(schedulePaymentState(scheduled, ctx, emptyEvidence, '2026-05-10'), 'scheduled');
  assert.equal(schedulePaymentState(scheduled, ctx, emptyEvidence, '2026-05-11'), 'overdue-review');
  assert.equal(schedulePaymentState(baseRecord({ status: 'cancelled' }), ctx, emptyEvidence, '2026-05-11'), 'cancelled');

  const txRow = {
    id: 'tx-1',
    date: '2026-05-10',
    amount: 25000,
    status: 'confirmed',
    kind: 'settlement',
    paymentMethod: 'bank',
    store: '架空カード会社',
    source: 'manual',
  };
  const fp = balanceReviewFingerprint(txRow);
  const paidRecord = baseRecord({
    status: 'paid',
    settlement: { transactionId: 'tx-1', fingerprint: fp, baselineRevision: 1 },
  });
  const evidence = {
    complete: true,
    fromCache: false,
    hasPendingWrites: false,
    rows: [txRow],
    reviews: [
      {
        scope: 'shared',
        viewerUid: 'user-1',
        id: 'tx-1',
        baselineRevision: 1,
        accountId: 'acc-1',
        impact: 'out',
        fingerprint: fp,
      },
    ],
    unresolvedDuplicateIds: [],
  };

  assert.equal(schedulePaymentState(paidRecord, ctx, evidence, '2026-05-10'), 'paid-confirmed');
  assert.equal(
    schedulePaymentState(paidRecord, baseCtx({ baselineRevision: 2 }), evidence, '2026-05-10'),
    'payment-review',
  );
});
