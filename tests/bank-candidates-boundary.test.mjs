import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateBankCandidate,
  bankCandidateMatches,
  bankCandidateDraft,
} from '../public/bank-candidates.mjs';

const VALID_ID = `bank_${'a'.repeat(64)}`;
const baseCandidate = (overrides = {}) => ({
  id: VALID_ID,
  kind: 'incoming',
  review: 'unreviewed',
  date: '2026-04-15',
  amount: 12000,
  scope: 'shared',
  ...overrides,
});

test('validateBankCandidateはID形式64hex・kind/review/scope・日付実在性・金額境界を検証する', () => {
  assert.deepEqual(validateBankCandidate(baseCandidate({ amount: 1 })), baseCandidate({ amount: 1 }));
  assert.deepEqual(validateBankCandidate(baseCandidate({ amount: 100000000 })), baseCandidate({ amount: 100000000 }));

  assert.throws(() => validateBankCandidate(baseCandidate({ id: `bank_${'a'.repeat(63)}` })));
  assert.throws(() => validateBankCandidate(baseCandidate({ id: `bank_${'g'.repeat(64)}` })));
  assert.throws(() => validateBankCandidate(baseCandidate({ kind: 'unknown' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ review: 'pending' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ scope: 'family' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ date: '2026-02-29' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ amount: 0 })));
  assert.throws(() => validateBankCandidate(baseCandidate({ amount: 100000001 })));
  assert.throws(() => validateBankCandidate(baseCandidate({ amount: 100.5 })));
});

test('validateBankCandidateはpersonalのownerUid必須128文字上限とsharedのownerUid混入を検証する', () => {
  const uid128 = 'u'.repeat(128);
  const personalOk = baseCandidate({ scope: 'personal', ownerUid: uid128 });
  assert.deepEqual(validateBankCandidate(personalOk), personalOk);

  assert.throws(() => validateBankCandidate(baseCandidate({ scope: 'personal' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ scope: 'personal', ownerUid: '' })));
  assert.throws(() => validateBankCandidate(baseCandidate({ scope: 'personal', ownerUid: 'u'.repeat(129) })));
  assert.throws(() => validateBankCandidate(baseCandidate({ scope: 'shared', ownerUid: 'user-1' })));
});

test('bankCandidateMatchesは±2日境界・excluded除外・scope不一致を判定する', () => {
  const candidate = baseCandidate({ date: '2026-04-15', amount: 5000, scope: 'shared' });
  const rows = [
    { id: 'in-minus2', date: '2026-04-13', amount: 5000, status: 'confirmed' },
    { id: 'in-plus2', date: '2026-04-17', amount: 5000, status: 'confirmed' },
    { id: 'out-minus3', date: '2026-04-12', amount: 5000, status: 'confirmed' },
    { id: 'out-plus3', date: '2026-04-18', amount: 5000, status: 'confirmed' },
    { id: 'excluded-row', date: '2026-04-15', amount: 5000, status: 'excluded' },
    { id: 'personal-row', date: '2026-04-15', amount: 5000, status: 'confirmed', ownerUid: 'user-1' },
  ];

  const matched = bankCandidateMatches(candidate, rows, 'shared', 'user-1');
  assert.deepEqual(matched.map(r => r.id), ['in-minus2', 'in-plus2']);

  assert.throws(() => bankCandidateMatches(candidate, rows, 'personal', 'user-1'));
});

test('bankCandidateDraftはdecision別の許容区分・確定明細・費目・personal属性を検証する', () => {
  const incoming = baseCandidate({ kind: 'incoming', amount: 30000, scope: 'shared' });
  const incomeDraft = bankCandidateDraft(
    incoming,
    { confirmedActual: true, kind: 'income', store: '  架空銀行振込  ' },
    'shared',
    'user-1',
  );
  assert.equal(incomeDraft.id, VALID_ID);
  assert.equal(incomeDraft.draft.kind, 'income');
  assert.equal(incomeDraft.draft.store, '架空銀行振込');
  assert.equal(incomeDraft.draft.ownerUid, undefined);

  assert.throws(() =>
    bankCandidateDraft(incoming, { confirmedActual: false, kind: 'income', store: '架空銀行' }, 'shared', 'user-1'),
  );
  assert.throws(() =>
    bankCandidateDraft(incoming, { confirmedActual: true, kind: 'expense', store: '架空銀行' }, 'shared', 'user-1'),
  );

  const outgoingPersonal = baseCandidate({ kind: 'outgoing', amount: 4500, scope: 'personal', ownerUid: 'user-1' });
  assert.throws(() =>
    bankCandidateDraft(
      outgoingPersonal,
      { confirmedActual: true, kind: 'expense', category: 'invalid_cat', store: '架空ストア' },
      'personal',
      'user-1',
    ),
  );

  const expenseDraft = bankCandidateDraft(
    outgoingPersonal,
    { confirmedActual: true, kind: 'expense', category: 'food', store: '架空ストア' },
    'personal',
    'user-1',
  );
  assert.equal(expenseDraft.draft.ownerUid, 'user-1');
  assert.equal(expenseDraft.draft.visibility, 'shared');
  assert.equal(expenseDraft.draft.parts.food, 4500);

  const debitPlanned = baseCandidate({ kind: 'debitPlanned' });
  assert.throws(() =>
    bankCandidateDraft(debitPlanned, { confirmedActual: true, kind: 'expense', store: '架空' }, 'shared', 'user-1'),
  );
});

test('個人銀行明細は既定共有、明示非公開を保存し不正な公開範囲を拒否する',()=>{
 const row=baseCandidate({scope:'personal',ownerUid:'user-1'});
 const decision={confirmedActual:true,kind:'income',store:'架空銀行'};
 assert.equal(bankCandidateDraft(row,decision,'personal','user-1').draft.visibility,'shared');
 assert.equal(bankCandidateDraft(row,{...decision,visibility:'private'},'personal','user-1').draft.visibility,'private');
 assert.equal(bankCandidateDraft(row,{...decision,visibility:'shared'},'personal','user-1').draft.visibility,'shared');
 for(const visibility of [null,'','public',true]){
  assert.throws(()=>bankCandidateDraft(row,{...decision,visibility},'personal','user-1'),/公開範囲/);
 }
 assert.equal(bankCandidateDraft(baseCandidate(),{...decision,visibility:'private'},'shared','user-1').draft.visibility,undefined);
});
