import {expect,test} from '@playwright/test';
const amount=page=>page.getByLabel('基準残高（円）');
const calc=page=>page.getByRole('button',{name:'推定残高を計算する'});
const balance=page=>page.locator('#balance');
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:720});
 await page.goto('/__fixture/account-balance.html');
});
test('基準残高は空欄と0円を区別し、カード利用を引落と二重計上しない',async({page})=>{
 await expect(balance(page)).toBeHidden();
 await calc(page).click();
 await expect(balance(page)).toBeHidden();
 await amount(page).fill('100000');
 await calc(page).click();
 await expect(balance(page)).toHaveText('310,000円');
 await expect(page.locator('#applied')).toHaveText('3件');
 await expect(page.locator('#nonAccount')).toHaveText('1件');
 await amount(page).fill('0');
 await expect(balance(page)).toBeHidden();
 await calc(page).click();
 await expect(balance(page)).toHaveText('210,000円');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
test('個人・共用の基準残高入力と計算結果を混同しない',async({page})=>{
 await amount(page).fill('100000');await calc(page).click();
 await expect(balance(page)).toHaveText('310,000円');
 await page.getByLabel('対象家計').selectOption('shared');
 await expect(amount(page)).toHaveValue('');
 await expect(balance(page)).toBeHidden();
 await amount(page).fill('20000');await calc(page).click();
 await expect(balance(page)).toHaveText('50,000円');
 await page.getByLabel('対象家計').selectOption('personal');
 await expect(amount(page)).toHaveValue('100000');
 await expect(balance(page)).toHaveText('');
 await calc(page).click();
 await expect(balance(page)).toHaveText('310,000円');
});
test('取得失敗・未取得・取得期間不足では古い計算額を消す',async({page})=>{
 await amount(page).fill('100000');await calc(page).click();
 for(const state of ['loading','failed','partial','unreviewed']){
  await page.getByLabel('明細の取得状況（試験）').selectOption(state);
  await expect(balance(page)).toBeHidden();
  await expect(balance(page)).toHaveText('');
  await calc(page).click();
  await expect(balance(page)).toBeHidden();
 }
 await page.getByLabel('明細の取得状況（試験）').selectOption('ready');
 await calc(page).click();await expect(balance(page)).toHaveText('310,000円');
 await page.getByLabel('集計日').fill('2027-01-04');await calc(page).click();
 await expect(page.getByRole('status')).toContainText('取得期間が不足');
 await expect(balance(page)).toHaveText('');
});

test('基準日・集計日・取得状態を金額と一緒に家計別で保持する',async({page})=>{
 const date=page.getByLabel('基準日（終了時点）'),asOf=page.getByLabel('集計日'),scope=page.getByLabel('対象家計'),state=page.getByLabel('明細の取得状況（試験）');
 await amount(page).fill('100000');await date.fill('2027-01-02');await asOf.fill('2027-01-02');await calc(page).click();
 await expect(balance(page)).toHaveText('100,000円');
 await state.selectOption('failed');
 await scope.selectOption('shared');
 await expect(amount(page)).toHaveValue('');await expect(date).toHaveValue('2026-12-31');await expect(asOf).toHaveValue('2027-01-03');await expect(state).toHaveValue('ready');
 await amount(page).fill('20000');await calc(page).click();await expect(balance(page)).toHaveText('50,000円');
 await scope.selectOption('personal');
 await expect(amount(page)).toHaveValue('100000');await expect(date).toHaveValue('2027-01-02');await expect(asOf).toHaveValue('2027-01-02');await expect(state).toHaveValue('failed');await expect(balance(page)).toHaveText('');
 await state.selectOption('ready');await calc(page).click();await expect(balance(page)).toHaveText('100,000円');
});
test('一部未反映の取引があるときは金額を完全な推定値と表示しない',async({page})=>{
 await amount(page).fill('100000');
 await page.getByLabel('明細の取得状況（試験）').selectOption('someUnresolved');await calc(page).click();
 await expect(page.locator('#balanceLabel')).toHaveText('一部反映した推定残高');
 await expect(balance(page)).toHaveText('310,000円');
 await expect(page.locator('#pending')).toHaveText('1件');await expect(page.locator('#unresolved')).toHaveText('2件');
 await expect(page.getByRole('status')).toHaveText('未反映の取引があります。');
 await page.getByLabel('対象家計').selectOption('shared');
 await expect(balance(page)).toHaveText('');
});
