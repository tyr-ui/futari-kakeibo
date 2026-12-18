import test from 'node:test'
import assert from 'node:assert/strict'
import { singleParts } from '../public/core.mjs'
import {
  backupMaxBytes,
  createLedgerBackup,
  parseLedgerBackup,
} from '../public/ledger-backup.mjs'

const baseRow = {
  id: 'tx-1',
  date: '2026-05-01',
  store: 'テストスーパー',
  amount: 1200,
  paymentMethod: 'card',
  housingSupport: false,
  parts: singleParts('food', 1200),
  source: 'manual',
  status: 'confirmed',
  note: '',
}

const baseFixed = [
  { id: 'fc-1', name: '家賃', amount: 80000, day: 27, category: 'housing', active: true },
]

const baseBudget = { amount: 200000, housingSupport: 0 }

test('createLedgerBackupとparseLedgerBackup: shared/personalの往復ができる', () => {
  const sharedJson = createLedgerBackup('shared', [baseRow], baseFixed, baseBudget)
  const sharedParsed = parseLedgerBackup(sharedJson)
  assert.equal(sharedParsed.scope, 'shared')
  assert.equal(sharedParsed.transactions.length, 1)
  assert.equal(sharedParsed.fixedCosts.length, 1)

  const personalRow = { ...baseRow, ownerUid: 'u1', visibility: 'private' }
  const personalJson = createLedgerBackup('personal', [personalRow], baseFixed, baseBudget, 'u1')
  const personalParsed = parseLedgerBackup(personalJson)
  assert.equal(personalParsed.scope, 'personal')
  assert.equal(personalParsed.transactions[0].visibility, 'private')
})

test('parseLedgerBackup: サイズ上限超過と不正JSONを拒否する', () => {
  assert.throws(() => parseLedgerBackup('{invalid'), /JSONの書式/)
  const oversized = 'a'.repeat(backupMaxBytes + 1)
  assert.throws(() => parseLedgerBackup(oversized), /8 MiBまで/)
  const multibyte = 'あ'.repeat(Math.floor(backupMaxBytes / 3) + 1);
  assert.ok(multibyte.length < backupMaxBytes);
  assert.throws(() => parseLedgerBackup(multibyte), /8 MiBまで/)
})

test('parseLedgerBackup: 不正なformat・重複ID・スラッシュ入りIDを拒否する', () => {
  const valid = JSON.parse(createLedgerBackup('shared', [baseRow], baseFixed, baseBudget))
  assert.throws(
    () => parseLedgerBackup(JSON.stringify({ ...valid, format: 'other-v1' })),
    /家計簿バックアップの形式/,
  )
  assert.throws(
    () =>
      parseLedgerBackup(
        JSON.stringify({ ...valid, transactions: [valid.transactions[0], valid.transactions[0]] }),
      ),
    /家計簿バックアップの形式/,
  )
  assert.throws(
    () =>
      parseLedgerBackup(
        JSON.stringify({
          ...valid,
          transactions: [{ ...valid.transactions[0], id: 'bad/id' }],
        }),
      ),
    /家計簿バックアップの形式/,
  )
})

test('createLedgerBackup: scopeに応じたownerUid・visibilityの制約を検証する', () => {
  assert.throws(
    () => createLedgerBackup('shared', [{ ...baseRow, ownerUid: 'u1' }], baseFixed, baseBudget),
    /家計簿バックアップの形式/,
  )
  assert.throws(
    () =>
      createLedgerBackup(
        'personal',
        [{ ...baseRow, ownerUid: 'u1', visibility: 'private' }],
        baseFixed,
        baseBudget,
        'u2',
      ),
    /家計簿バックアップの形式/,
  )
})
