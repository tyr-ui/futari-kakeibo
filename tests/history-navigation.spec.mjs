import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await expect(page.locator('#nav')).toBeVisible();
}

test('タブ遷移後にブラウザ戻るで前のタブへ戻り、進むで戻れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.getByRole('heading',{name:'確認・設定'})).toBeVisible();
 await page.goBack();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.goBack();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
 await page.goForward();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 // URLは変わらずデモのまま
 expect(new URL(page.url()).search).toContain('demo');
});

test('明細を開いて戻ると明細一覧へ戻る',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit]').first().click();
 await expect(page.locator('#entry')).toBeVisible();
 await page.goBack();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.goForward();
 await expect(page.locator('#entry')).toBeVisible();
});

test('登録画面で未保存入力があると戻る操作でも破棄確認が出る',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.locator('#entry')).toBeVisible();
 await page.locator('#entry [name="store"]').fill('戻る確認テスト');
 let dialogMessage='';
 page.once('dialog',async dialog=>{dialogMessage=dialog.message();await dialog.dismiss()});
 await page.goBack();
 await expect.poll(()=>dialogMessage).toContain('未保存の入力内容があります');
 // 破棄しなければ登録画面に留まり入力も残る
 await expect(page.locator('#entry [name="store"]')).toHaveValue('戻る確認テスト');
 page.once('dialog',async dialog=>{await dialog.accept()});
 await page.goBack();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
});

test('家計切替後に戻ると前の家計へ戻る',async({page})=>{
 await openDemo(page);
 await page.getByRole('button',{name:'個人家計'}).click();
 await expect(page.getByRole('button',{name:'個人家計'})).toHaveAttribute('aria-pressed','true');
 await page.goBack();
 await expect(page.getByRole('button',{name:'共用家計'})).toHaveAttribute('aria-pressed','true');
});

test('固定費編集を開いて戻ると固定費一覧へ戻る',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'固定費 ›'}).click();
 await expect(page.getByRole('heading',{name:'固定費管理'})).toBeVisible();
 await page.locator('#fixedNew').click();
 await expect(page.locator('#fixedForm')).toBeVisible();
 await page.goBack();
 await expect(page.getByRole('heading',{name:'固定費管理'})).toBeVisible();
 await expect(page.locator('#fixedForm')).toHaveCount(0);
});
