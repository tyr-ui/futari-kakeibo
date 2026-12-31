import {expect,test} from '@playwright/test';

test('個人明細は初期設定で共有され、本人のみ明細は件数確認して一括共有できる',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 // 非公開の明細を1件登録する
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await expect(form.locator('#entryVisibility')).toHaveValue('shared');
 await expect(form.locator('#entryDetails')).not.toHaveJSProperty('open',true);
 await expect(form.locator('#entryVisibility')).toBeVisible();
 await form.locator('#entryStore').fill('架空の非公開店');
 await form.locator('#entryAmount').fill('913');
 await form.locator('#single').selectOption('unknown');
 await form.locator('#entryVisibility').selectOption('private');
 await form.locator('#save').click();
 const row=page.locator('#results [data-edit]').filter({hasText:'架空の非公開店'});
 await expect(row).toHaveCount(1);
 await expect(row).toContainText('本人のみ');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.getByRole('heading',{name:'本人のみの個人明細が1件あります'})).toBeVisible();
 await page.locator('#nav [data-tab="list"]').click();
 // 一括共有バナー（件数表示）から共有する
 await expect(page.getByRole('heading',{name:'本人のみの個人明細が1件あります'})).toBeVisible();
 page.once('dialog',async dialog=>{
  expect(dialog.message()).toContain('1件をすべて共有相手にも表示しますか');
  await dialog.accept();
 });
 await page.getByRole('button',{name:'1件をすべて共有する',exact:true}).click();
 await expect(page.locator('#app')).toContainText('1件を共有しました');
 await expect(row).toContainText('共有中');
 await expect(page.getByRole('button',{name:/すべて共有する/})).toHaveCount(0);
 await page.locator('#nav [data-tab="home"]').click();
 await expect(page.getByRole('button',{name:/すべて共有する/})).toHaveCount(0);
 await expect(page.getByText('1件を共有しました',{exact:false})).toHaveCount(0);
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.getByRole('button',{name:/すべて共有する/})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
