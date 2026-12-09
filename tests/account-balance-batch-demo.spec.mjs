import {expect,test} from '@playwright/test';
const preview=page=>page.getByRole('button',{name:'確認内容を見る'}),apply=page=>page.getByRole('button',{name:'選択した取引を確定'}),choice=page=>page.getByLabel('選択した取引の扱い');
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:720});await page.goto('/__fixture/account-balance-batch.html');
});
test('未選択を既定にし選択した入金だけ確認・反映する',async({page})=>{
 await expect(preview(page)).toBeDisabled();await expect(page.locator('#balance')).toHaveText('100,000円');
 await page.getByRole('checkbox',{name:/給与/}).check();await choice(page).selectOption('apply');await preview(page).click();
 await expect(page.getByRole('heading',{name:'確認プレビュー'})).toBeFocused();await expect(page.locator('#previewSummary')).toContainText('1件 ／ 50,000円');
 await expect(page.getByRole('list',{name:'確認対象の明細'})).not.toContainText('返金');
 await expect(page.locator('#balance')).toHaveText('100,000円');await apply(page).click();
 await expect(page.locator('#balance')).toHaveText('150,000円');await expect(page.getByRole('status')).toContainText('1件を確認');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
test('確認直前の別端末変更で処理を止める',async({page})=>{
 await page.getByRole('checkbox',{name:/給与/}).check();await choice(page).selectOption('apply');await preview(page).click();
 await page.getByText('別端末での明細変更を再現',{exact:true}).click();await page.getByRole('button',{name:'選択した明細の金額を変更する'}).click();await apply(page).click();
 await expect(page.getByRole('status')).toContainText('明細が変更されました');await expect(page.locator('#balance')).toHaveText('100,000円');
 await expect(page.getByRole('checkbox',{name:/50,100円/})).toBeVisible();
});
test('個人・共用を切り替えると確認プレビューを破棄し別家計へ反映しない',async({page})=>{
 await page.getByRole('checkbox',{name:/給与/}).check();await choice(page).selectOption('apply');await preview(page).click();
 await page.getByLabel('対象家計').selectOption('shared');await expect(apply(page)).toBeHidden();
 await expect(page.getByRole('checkbox',{name:/共用口座入金/})).toBeVisible();await expect(page.locator('#balance')).toHaveText('100,000円');
 await page.getByRole('checkbox',{name:/共用口座入金/}).check();await choice(page).selectOption('none');await preview(page).click();await apply(page).click();
 await expect(page.locator('#balance')).toHaveText('100,000円');await page.getByLabel('対象家計').selectOption('personal');await expect(page.getByRole('checkbox',{name:/給与/})).toBeVisible();
});