import test from 'node:test';
import assert from 'node:assert/strict';
import {assertFixedWriteScope, assertFixedWriteTarget} from '../public/fixed-cost-save.mjs';

test('assertFixedWriteScope の異常系: scope不正・uid空・currentUid不一致・currentScope不一致で例外', () => {
  assert.throws(() => assertFixedWriteScope('group', 'u1', 'group', 'u1'), /家計が切り替わりました/);
  assert.throws(() => assertFixedWriteScope('personal', '', 'personal', ''), /家計が切り替わりました/);
  assert.throws(() => assertFixedWriteScope('personal', 'u1', 'personal', 'u2'), /家計が切り替わりました/);
  assert.throws(() => assertFixedWriteScope('personal', 'u1', 'shared', 'u1'), /家計が切り替わりました/);
});

test('assertFixedWriteScope の正常系: personal/shared で一致する場合は例外なし', () => {
  assert.doesNotThrow(() => assertFixedWriteScope('personal', 'u1', 'personal', 'u1'));
  assert.doesNotThrow(() => assertFixedWriteScope('shared', 'u1', 'shared', 'u1'));
});

test('assertFixedWriteTarget (oldあり): fresh欠落・updatedAt不一致・isEqualなしで例外、isEqual true は通過', () => {
  const old = {updatedAt: {t: 1}};
  assert.throws(() => assertFixedWriteTarget(old, undefined), /他の端末で変更されました/);
  assert.throws(() => assertFixedWriteTarget(old, null), /他の端末で変更されました/);
  assert.throws(() => assertFixedWriteTarget(old, {updatedAt: {}}), TypeError);
  assert.throws(() => assertFixedWriteTarget(old, {updatedAt: {isEqual: () => false}}), /他の端末で変更されました/);
  assert.doesNotThrow(() => assertFixedWriteTarget(old, {updatedAt: {isEqual: (v) => v === old.updatedAt}}));
});

test('assertFixedWriteTarget (oldなし): fresh存在は例外、fresh undefined は通過', () => {
  assert.throws(() => assertFixedWriteTarget(undefined, {id: 'f1'}), /同じIDの固定費が既にあります/);
  assert.throws(() => assertFixedWriteTarget(null, null), /同じIDの固定費が既にあります/);
  assert.doesNotThrow(() => assertFixedWriteTarget(undefined, undefined));
  assert.doesNotThrow(() => assertFixedWriteTarget(null, undefined));
});
