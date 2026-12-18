import {expect,test} from '@playwright/test';

test('手入力で分けた費目は残し、未分類だけに残額を加えて保存できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry'), field=name=>form.locator('[name="'+name+'"]');
 const action=form.getByRole('button',{name:'残額を未分類に入れる'});
 await field('store').fill('架空振分テスト');
 await field('amount').fill('1000');
 await form.locator('#splitDetails summary').click();
 await field('p_food').fill('900');
 await field('p_daily').fill('80');
 await field('p_unknown').fill('100');
 await expect(action).toBeHidden();
 await field('p_food').fill('730');
 await expect(action).toBeVisible();
 await action.click();
 await expect(field('p_food')).toHaveValue('730');
 await expect(field('p_daily')).toHaveValue('80');
 await expect(field('p_unknown')).toHaveValue('190');
 await expect(form.locator('#difference')).toHaveText('0円');
 await expect(action).toBeHidden();
 await expect(form).toBeVisible();
 await form.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#results [data-edit]').filter({hasText:'架空振分テスト'}).click();await page.locator('#beginEntryEdit').click();
 await expect(field('p_unknown')).toHaveValue('190');
});
