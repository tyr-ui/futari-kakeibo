import test from 'node:test';
import assert from 'node:assert/strict';
import { personalNoticeDraft } from '../public/personal-notice-draft.mjs';

test('全角NFKC・カンマ付き金額・日付形式の揺れを正常にパースする', () => {
  const body = [
    '◇利用カード：テストカード',
    '・取引区分：ショッピング',
    '■ご利用日時：２０２６年４月５日 12:34:56',
    '●ご利用店名：テストマート　渋谷店',
    '◆ご利用金額：¥12,345円',
  ].join('\n');

  assert.deepEqual(personalNoticeDraft(body), {
    date: '2026-04-05',
    store: 'テストマート 渋谷店',
    amount: 12345,
  });
});

test('カードや取引区分の欠落・重複、買物以外、取消・認証コード行でエラーになる', () => {
  const missingCard = ['取引区分: 買物', '利用日: 2026/04/01', '利用店名: テスト店', '利用金額: 500円'].join('\n');
  assert.throws(() => personalNoticeDraft(missingCard), /買物の利用通知を一意に確認できません/);

  const dupKind = [
    '利用カード: テストカード',
    '取引区分: 買物',
    '取引区分: 買い物',
    '利用日: 2026/04/01',
    '利用店名: テスト店',
    '利用金額: 500円',
  ].join('\n');
  assert.throws(() => personalNoticeDraft(dupKind), /買物の利用通知を一意に確認できません/);

  const nonShopping = [
    '利用カード: テストカード',
    '取引区分: キャッシング',
    '利用日: 2026/04/01',
    '利用店名: テスト店',
    '利用金額: 500円',
  ].join('\n');
  assert.throws(() => personalNoticeDraft(nonShopping), /買物の利用通知を一意に確認できません/);

  const cancelNotice = [
    '利用カード: テストカード',
    '取引区分: 買物',
    '利用日: 2026/04/01',
    '利用店名: テスト店',
    '利用金額: 500円',
    'ご利用取消のお知らせ',
  ].join('\n');
  assert.throws(() => personalNoticeDraft(cancelNotice), /買物の利用通知を一意に確認できません/);

  const authNotice = [
    '利用カード: テストカード',
    '取引区分: 買物',
    '利用日: 2026/04/01',
    '利用店名: テスト店',
    '利用金額: 500円',
    '認証コード: 123456',
  ].join('\n');
  assert.throws(() => personalNoticeDraft(authNotice), /買物の利用通知を一意に確認できません/);
});

test('不正日付・金額0および上限超過・店舗名120字境界を検証する', () => {
  const makeBody = ({ date = '2026-04-01', store = 'テスト店', amount = '1000円' }) =>
    ['利用カード: テストカード', '取引区分: 買物', `利用日: ${date}`, `利用店名: ${store}`, `利用金額: ${amount}`].join('\n');

  assert.throws(() => personalNoticeDraft(makeBody({ date: '2026-02-30' })), /日付・店舗・利用金額を一意に確認できません/);
  assert.throws(() => personalNoticeDraft(makeBody({ amount: '0円' })), /日付・店舗・利用金額を一意に確認できません/);
  assert.throws(() => personalNoticeDraft(makeBody({ amount: '100000001円' })), /日付・店舗・利用金額を一意に確認できません/);
  assert.equal(personalNoticeDraft(makeBody({ amount: '100000000円' })).amount, 100000000);

  const store120 = 'あ'.repeat(120);
  const store121 = 'あ'.repeat(121);
  assert.equal(personalNoticeDraft(makeBody({ store: store120 })).store.length, 120);
  assert.throws(() => personalNoticeDraft(makeBody({ store: store121 })), /日付・店舗・利用金額を一意に確認できません/);
});

test('20000字超と非文字列でエラーになる', () => {
  assert.throws(() => personalNoticeDraft(null), /利用通知の文字を確認してください/);

  const base = ['利用カード: テストカード', '取引区分: 買物', '利用日: 2026/04/01', '利用店名: テスト店', '利用金額: 500円', ''].join('\n');
  const over20000 = base + 'a'.repeat(20001 - base.length);
  assert.throws(() => personalNoticeDraft(over20000), /利用通知の文字を確認してください/);
});
