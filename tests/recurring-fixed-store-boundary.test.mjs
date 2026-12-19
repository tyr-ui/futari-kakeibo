import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recurringFixedStore, recurringFixedReadFailure, fixedSchemaGuidance } from '../public/recurring-fixed-store.mjs';
import { previewFixedCostRestore } from '../public/fixed-cost-restore-preview.mjs';

const ts = (n) => ({
  _n: n,
  isEqual(other) {
    return Boolean(other && other._n === this._n);
  },
});

const baseMonthly = (id = 'm1', over = {}) => ({
  id,
  name: '架空回線',
  amount: 4500,
  day: 10,
  category: 'other',
  active: true,
  createdBy: 'u1',
  updatedBy: 'u1',
  createdAt: ts(1),
  updatedAt: ts(1),
  ...over,
});

const baseAnnual = (id = 'a1', over = {}) => ({
  id,
  name: '架空年会費',
  amount: 12000,
  day: 15,
  category: 'other',
  active: true,
  cycle: 'annual',
  paymentMonth: 6,
  createdBy: 'u1',
  updatedBy: 'u1',
  createdAt: ts(1),
  updatedAt: ts(1),
  ...over,
});

function createFakeApi({
  monthlyDocs = [],
  annualDocs = [],
  onGetDocs,
  txDocs = {},
  onTxGet,
} = {}) {
  const calls = { set: [], delete: [], get: [] };
  let readCount = 0;

  // Firestore's data() excludes the document ID.
  const raw = ({ id, ...data }) => data;
  const makeSnap = (docs, meta = {}) => ({
    metadata: { fromCache: false, hasPendingWrites: false, ...meta },
    docs: docs.map((d) => ({ id: d.id, data: () => raw(d) })),
  });

  const api = {
    doc(_db, ...segments) {
      return { path: segments.join('/') };
    },
    collection(_db, ...segments) {
      return { path: segments.join('/'), col: segments.at(-1) };
    },
    async getDocsFromServer(colRef) {
      if (onGetDocs) return onGetDocs(colRef, ++readCount);
      return colRef.col === 'fixedCosts' ? makeSnap(monthlyDocs) : makeSnap(annualDocs);
    },
    serverTimestamp() {
      return ts(99);
    },
    async runTransaction(_db, fn) {
      const tx = {
        async get(ref) {
          calls.get.push(ref.path);
          if (onTxGet) await onTxGet(ref.path);
          const data = txDocs[ref.path];
          return {
            exists: () => data !== undefined,
            data: () => (data === undefined ? undefined : raw(data)),
          };
        },
        set(ref, data) {
          calls.set.push({ path: ref.path, data });
        },
        delete(ref) {
          calls.delete.push(ref.path);
        },
      };
      return fn(tx);
    },
  };

  return { api, calls, makeSnap };
}

test('不正なscope・uid・isCurrentで生成時例外、isCurrent=falseで各操作例外', async () => {
  const { api } = createFakeApi();
  for (const badScope of ['invalid', '', null]) {
    assert.throws(() => recurringFixedStore(api, {}, { scope: badScope, uid: 'u1', isCurrent: () => true }));
  }
  for (const badUid of ['', 'a/b', '.', '..', '__x__', 'a'.repeat(1501)]) {
    assert.throws(() => recurringFixedStore(api, {}, { scope: 'personal', uid: badUid, isCurrent: () => true }));
  }
  for (const badFn of [true, null, 'fn']) {
    assert.throws(() => recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: badFn }));
  }

  const store = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => false });
  await assert.rejects(() => store.load(), /切り替わりました/);
  await assert.rejects(() => store.save('m1', baseMonthly()), /切り替わりました/);
  await assert.rejects(() => store.remove(baseMonthly()), /切り替わりました/);
  await assert.rejects(() => store.restore({ scope: 'shared', fixedCosts: [] }, {}), /切り替わりました/);
});

test('loadは正常系を返し、キャッシュ・未同期・形式不正・同ID重複・2回読み変化を拒否する', async () => {
  const m1 = baseMonthly('m1');
  const a1 = baseAnnual('a1');
  const ok = createFakeApi({ monthlyDocs: [m1], annualDocs: [a1] });
  const okStore = recurringFixedStore(ok.api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
  const loaded = await okStore.load();
  assert.equal(loaded.monthly.length, 1);
  assert.equal(loaded.annual.length, 1);
  assert.equal(loaded.monthly[0].id, 'm1');
  assert.equal(loaded.annual[0].id, 'a1');

  for (const meta of [{ fromCache: true }, { hasPendingWrites: true }]) {
    const { api, makeSnap } = createFakeApi({
      onGetDocs: (colRef) => makeSnap(colRef.col === 'fixedCosts' ? [m1] : [], meta),
    });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.load(), /同期が完了していません/);
  }

  // 月次に cycle / paymentMonth 混入
  for (const extra of [{ cycle: 'monthly' }, { paymentMonth: 3 }]) {
    const { api } = createFakeApi({ monthlyDocs: [baseMonthly('m1', extra)] });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.load(), /保存先・形式/);
  }

  // 年次に cycle なし
  {
    const badAnnual = { ...baseAnnual('a1') };
    delete badAnnual.cycle;
    const { api } = createFakeApi({ annualDocs: [badAnnual] });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.load(), /保存先・形式/);
  }

  // 両周期同ID
  {
    const { api } = createFakeApi({ monthlyDocs: [baseMonthly('dup')], annualDocs: [baseAnnual('dup')] });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.load(), /同じIDの固定費/);
  }

  // 2回読みで内容変化
  {
    const { api, makeSnap } = createFakeApi({
      onGetDocs: (colRef, count) => {
        if (colRef.col !== 'fixedCosts') return makeSnap([]);
        return makeSnap([baseMonthly('m1', { amount: count <= 2 ? 4500 : 4600 })]);
      },
    });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.load(), /取得中に変更されました/);
  }
});

test('saveは正常系・月次⇔年次移動でset+deleteを行い、不正ID・old.id不一致・反対周期既存を拒否する', async () => {
  // 新規保存（正常系）
  {
    const { api, calls } = createFakeApi();
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await s.save('m1', baseMonthly('m1'));
    assert.equal(calls.set.length, 1);
    assert.equal(calls.set[0].path, 'fixedCosts/m1');
    assert.equal(calls.delete.length, 0);
  }

  // 月次 -> 年次移動
  {
    const oldM = baseMonthly('m1');
    const { api, calls } = createFakeApi({ txDocs: { 'fixedCosts/m1': oldM } });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await s.save('m1', baseAnnual('m1'), oldM);
    assert.equal(calls.set.length, 1);
    assert.equal(calls.set[0].path, 'annualFixedCosts/m1');
    assert.equal(calls.set[0].data.cycle, 'annual');
    assert.equal(calls.set[0].data.paymentMonth, 6);
    assert.deepEqual(calls.delete, ['fixedCosts/m1']);
  }

  // 年次 -> 月次移動（cycle / paymentMonth 除去）
  {
    const oldA = baseAnnual('a1');
    const { api, calls } = createFakeApi({ txDocs: { 'annualFixedCosts/a1': oldA } });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await s.save('a1', baseMonthly('a1'), oldA);
    assert.equal(calls.set.length, 1);
    assert.equal(calls.set[0].path, 'fixedCosts/a1');
    assert.equal(Object.hasOwn(calls.set[0].data, 'cycle'), false);
    assert.equal(Object.hasOwn(calls.set[0].data, 'paymentMonth'), false);
    assert.deepEqual(calls.delete, ['annualFixedCosts/a1']);
  }

  // 不正ID / old.id不一致 / 反対周期既存
  {
    const { api } = createFakeApi({ txDocs: { 'annualFixedCosts/m1': baseAnnual('m1') } });
    const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => s.save('a/b', baseMonthly('a/b')), /IDを確認/);
    await assert.rejects(() => s.save('m1', baseMonthly('m1'), baseMonthly('m2')), /IDを確認/);
    await assert.rejects(() => s.save('m1', baseMonthly('m1')), /別の周期にもあります/);
  }
});

test('removeは正常系を処理し、oldなし・反対周期既存を拒否する', async () => {
  const oldM = baseMonthly('m1');
  const ok = createFakeApi({ txDocs: { 'personalSettings/u1/fixedCosts/m1': oldM } });
  const okStore = recurringFixedStore(ok.api, {}, { scope: 'personal', uid: 'u1', isCurrent: () => true });
  await okStore.remove(oldM);
  assert.deepEqual(ok.calls.delete, ['personalSettings/u1/fixedCosts/m1']);

  await assert.rejects(() => okStore.remove(null), /削除対象/);

  const dup = createFakeApi({
    txDocs: {
      'personalSettings/u1/fixedCosts/m1': oldM,
      'personalSettings/u1/annualFixedCosts/m1': baseAnnual('m1'),
    },
  });
  const dupStore = recurringFixedStore(dup.api, {}, { scope: 'personal', uid: 'u1', isCurrent: () => true });
  await assert.rejects(() => dupStore.remove(oldM), /別の周期にもあります/);
});

test('restoreはscope不一致・51件超・plan.id不正を拒否する', async () => {
  const { api } = createFakeApi();
  const s = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });

  await assert.rejects(() => s.restore({ scope: 'personal', fixedCosts: [] }, {}), /50件以内/);

  const fiftyOne = Array.from({ length: 51 }, (_, i) => baseMonthly(`id-${i}`));
  await assert.rejects(() => s.restore({ scope: 'shared', fixedCosts: fiftyOne }, {}), /50件以内/);

  await assert.rejects(() => s.restore({ scope: 'shared', fixedCosts: [{ id: '__bad__', name: '架空', amount: 1000, day: 1, category: 'other', active: true }] }, {}), /IDを確認/);
});

test('同じIDが共用・本人・相手にあるときも、月払い・年払いの移動と削除は選択家計だけに限定する', async () => {
  const id = 'same-id';
  const shared = baseMonthly(id, { amount: 2000 });
  const own = baseAnnual(id, { amount: 12000 });
  const other = baseMonthly(id, { amount: 9999, createdBy: 'u2', updatedBy: 'u2' });
  const docs = {
    ['fixedCosts/' + id]: shared,
    ['personalSettings/u1/annualFixedCosts/' + id]: own,
    ['personalSettings/u2/fixedCosts/' + id]: other,
  };
  const { api, calls } = createFakeApi({ txDocs: docs });
  const ownStore = recurringFixedStore(api, {}, { scope: 'personal', uid: 'u1', isCurrent: () => true });
  await ownStore.save(id, baseMonthly(id, { amount: 3000 }), own);
  assert.deepEqual(calls.get.sort(), [
    'personalSettings/u1/annualFixedCosts/' + id,
    'personalSettings/u1/fixedCosts/' + id,
  ]);
  assert.deepEqual(calls.set.map(x => x.path), ['personalSettings/u1/fixedCosts/' + id]);
  assert.equal(calls.set[0].data.amount, 3000);
  assert.equal(Object.hasOwn(calls.set[0].data, 'cycle'), false);
  assert.equal(Object.hasOwn(calls.set[0].data, 'paymentMonth'), false);
  assert.deepEqual(calls.delete, ['personalSettings/u1/annualFixedCosts/' + id]);

  // Independent shared transaction starting from the same fixture.
  const sharedOps = createFakeApi({ txDocs: docs });
  const sharedStore = recurringFixedStore(sharedOps.api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
  await sharedStore.save(id, baseAnnual(id, { amount: 24000 }), shared);
  assert.deepEqual(sharedOps.calls.get.sort(), ['annualFixedCosts/' + id, 'fixedCosts/' + id]);
  assert.deepEqual(sharedOps.calls.set.map(x => x.path), ['annualFixedCosts/' + id]);
  assert.equal(sharedOps.calls.set[0].data.cycle, 'annual');
  assert.equal(sharedOps.calls.set[0].data.paymentMonth, 6);
  assert.equal(sharedOps.calls.set[0].data.amount, 24000);
  assert.deepEqual(sharedOps.calls.delete, ['fixedCosts/' + id]);

  const removeOps = createFakeApi({ txDocs: docs });
  const removeStore = recurringFixedStore(removeOps.api, {}, { scope: 'personal', uid: 'u1', isCurrent: () => true });
  await removeStore.remove(own);
  assert.deepEqual(removeOps.calls.get.sort(), [
    'personalSettings/u1/annualFixedCosts/' + id,
    'personalSettings/u1/fixedCosts/' + id,
  ]);
  assert.equal(removeOps.calls.set.length, 0);
  assert.deepEqual(removeOps.calls.delete, ['personalSettings/u1/annualFixedCosts/' + id]);
});

test('両周期の読取中に家計・利用者が変更された場合は移動・削除を拒否し、書込を行わない', async () => {
  for (const scope of ['shared', 'personal']) {
    const prefix = scope === 'personal' ? 'personalSettings/u1/' : '';
    for (const operation of ['move', 'remove']) {
      let currentScope = scope, currentUid = 'u1';
      let release, started;
      const pending = new Promise(resolve => { release = resolve; });
      const reading = new Promise(resolve => { started = resolve; });
      const old = baseMonthly('m1');
      const { api, calls } = createFakeApi({
        txDocs: { [prefix + 'fixedCosts/m1']: old },
        onTxGet: async path => {
          if (path === prefix + 'annualFixedCosts/m1') { started(); await pending; }
        },
      });
      const store = recurringFixedStore(api, {}, {
        scope, uid: 'u1', isCurrent: () => currentScope === scope && currentUid === 'u1',
      });
      const attempt = operation === 'move' ? store.save('m1', baseAnnual('m1'), old) : store.remove(old);
      await reading;
      if (operation === 'move') currentScope = scope === 'shared' ? 'personal' : 'shared';
      else currentUid = 'u2';
      release();
      await assert.rejects(attempt, /切り替わりました/);
      assert.deepEqual(calls.get.sort(), [prefix + 'annualFixedCosts/m1', prefix + 'fixedCosts/m1']);
      assert.equal(calls.set.length, 0);
      assert.equal(calls.delete.length, 0);
    }
  }
});

test('保存済み固定費に未知フィールド・個人用情報・不正な監査情報がある場合は取得せず、削除・移動もしない', async () => {
  for (const [cycle, makeRow, col, target] of [
    ['monthly', baseMonthly, 'fixedCosts', baseAnnual],
    ['annual', baseAnnual, 'annualFixedCosts', baseMonthly],
  ]) {
    const old = makeRow('x');
    for (const extra of [
      { unknownField: 'legacy' }, { ownerUid: 'u2', visibility: 'private' },
      { createdBy: '' }, { updatedBy: null }, { createdAt: '2026-12-19' },
      { updatedAt: undefined },
      ...(cycle === 'monthly' ? [{ paymentMonth: 6 }] : [{ cycle: 'monthly' }]),
    ]) {
      const malformed = makeRow('x', extra);
      const { api, calls } = createFakeApi({
        monthlyDocs: cycle === 'monthly' ? [malformed] : [],
        annualDocs: cycle === 'annual' ? [malformed] : [],
        txDocs: { [col + '/x']: malformed },
      });
      const store = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
      await assert.rejects(() => store.load(), /保存先・形式/);
      await assert.rejects(() => store.save('x', target('x'), old), /保存先・形式/);
      await assert.rejects(() => store.remove(old), /保存先・形式/);
      assert.deepEqual(calls.set, []);
      assert.deepEqual(calls.delete, []);
    }
  }
});

test('保存データのID混入とサーバー同期状態が明示されない取得結果は拒否する', async () => {
  for (const invalid of [
    { metadata: {}, docs: [] },
    { metadata: { fromCache: false }, docs: [] },
    { metadata: null, docs: [] },
    { metadata: { fromCache: false, hasPendingWrites: false }, docs: null },
    { metadata: { fromCache: false, hasPendingWrites: false }, docs: [{ id: 'm1', data: () => baseMonthly('forged') }] },
  ]) {
    const { api } = createFakeApi({ onGetDocs: () => invalid });
    const store = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => store.load(), /同期が完了していません|保存先・形式/);
  }
});

test('更新日時が同じでも既に取得した固定費の実内容・監査情報が違えば変更しない', async () => {
  const old = baseMonthly('m1');
  for (const extra of [{ amount: 4600 }, { createdAt: ts(2) }, { updatedBy: 'u2' }]) {
    const { api, calls } = createFakeApi({ txDocs: { 'fixedCosts/m1': baseMonthly('m1', extra) } });
    const store = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
    await assert.rejects(() => store.save('m1', baseAnnual('m1'), old), /変更されました/);
    await assert.rejects(() => store.remove(old), /変更されました/);
    assert.deepEqual(calls.set, []);
    assert.deepEqual(calls.delete, []);
  }
});

test('復元の再確認中に同じIDの形式不正なデータが見つかれば、別の候補も書き込まない', async () => {
  const { id, name, amount, day, category, active } = baseMonthly('m1');
  const backup = {
    format: 'futari-ledger-recurring-backup-v2', scope: 'shared',
    fixedCosts: [{ id, name, amount, day, category, active }, { id: 'm2', name, amount, day, category, active }],
  };
  const confirmed = previewFixedCostRestore(backup, { scope: 'shared', monthly: [baseMonthly('m1')], annual: [] });
  assert.equal(confirmed.additions.length, 1);
  const { api, calls } = createFakeApi({ txDocs: { 'fixedCosts/m1': baseMonthly('m1', { ownerUid: 'u2' }) } });
  const store = recurringFixedStore(api, {}, { scope: 'shared', uid: 'u1', isCurrent: () => true });
  await assert.rejects(() => store.restore(backup, confirmed), /保存先・形式/);
  assert.deepEqual(calls.set, []);
  assert.deepEqual(calls.delete, []);
});

test('混在した保存データの形式不正だけを識別し、通信・権限・同期未完了と区別する', async () => {
  const row = baseMonthly('m1'), annual = baseAnnual('a1');
  const options = { scope: 'shared', uid: 'u1', isCurrent: () => true };
  for (const malformed of [
    { ...annual, ownerUid: 'fixture-sensitive-value' },
    { ...annual, amount: -100 },
    { ...annual, paymentMonth: 13 },
  ]) {
    const { api, calls } = createFakeApi({ monthlyDocs: [row], annualDocs: [annual, { ...malformed, id: 'bad-fixture-id' }] });
    const store = recurringFixedStore(api, {}, options);
    await assert.rejects(() => store.load(), err => {
      assert.equal(recurringFixedReadFailure(err), 'schema');
      assert.equal(err.message, fixedSchemaGuidance);
      assert.doesNotMatch(err.message, /fixture-sensitive-value|bad-fixture-id|ownerUid/);
      return true;
    });
    assert.deepEqual(calls.set, []);
    assert.deepEqual(calls.delete, []);
  }
  for (const [code, expected] of [['permission-denied','access'],['unauthenticated','access'],['unavailable','retry']]) {
    let unavailable = true;
    const good = createFakeApi({ monthlyDocs: [row], annualDocs: [annual] });
    const { api } = createFakeApi({
      onGetDocs: (colRef) => {
        if (colRef.col === 'annualFixedCosts' && unavailable) throw Object.assign(Error(fixedSchemaGuidance), { code });
        return good.makeSnap(colRef.col === 'fixedCosts' ? [row] : [annual]);
      },
    });
    const store = recurringFixedStore(api, {}, options);
    await assert.rejects(() => store.load(), err => recurringFixedReadFailure(err) === expected);
    unavailable = false;
    assert.deepEqual(await store.load(), { monthly: [row], annual: [annual] });
  }
  const { api } = createFakeApi({ onGetDocs: () => ({ metadata: { fromCache: true, hasPendingWrites: false }, docs: [] }) });
  await assert.rejects(() => recurringFixedStore(api, {}, options).load(), err => recurringFixedReadFailure(err) === 'retry');
});
