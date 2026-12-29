import {expect,test} from '@playwright/test';
test.use({viewport:{width:1280,height:900},isMobile:false,hasTouch:false,deviceScaleFactor:1});
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1');
});

test('編集中のスクロールで金額・費目が変わらず、除外と復元で元の金額を維持する',async({page})=>{
 const row=page.getByRole('button',{name:/西友.*4,280円/});
 await row.click();
 await page.locator('#beginEntryEdit').click();
 const amount=page.locator('#entryAmount'),part=page.locator('[name="p_unknown"]'),warning=page.locator('#entryAmountChange');
 await expect(amount).toBeFocused();
 await expect(amount).toHaveValue('4280');
 await expect(part).toHaveValue('4280');
 await amount.hover();
 // Real mouse wheel: the first gesture prevents native stepping and clears focus.
 await page.mouse.wheel(0,120);
 await expect(amount).not.toBeFocused();
 for(let i=0;i<7;i++)await page.mouse.wheel(0,120);
 await expect(amount).toHaveValue('4280');
 await expect(part).toHaveValue('4280');
 await expect(warning).toBeHidden();
 // A deliberate amount edit remains possible and shows the old/new amounts.
 await amount.fill('4288');
 await expect(part).toHaveValue('4288');
 await expect(warning).toHaveText('金額を変更します：4,280円 → 4,288円');
 await expect(warning).toBeVisible();
 await amount.fill('4280');
 await expect(warning).toBeHidden();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await page.getByRole('button',{name:'除外した明細を確認'}).click();
 await row.click();
 await page.locator('#beginEntryEdit').click();
 await expect(amount).toHaveValue('4280');
 await expect(part).toHaveValue('4280');
 await page.locator('#entryStatus').selectOption('pending');
 await page.locator('#save').click();
 await expect(row).toBeVisible();
});

test('共用費拠出の入力欄には説明文が表示される',async({page})=>{
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryKind').selectOption('contribution');
 const hint=page.locator('#entryContributorHint');
 await expect(hint).toBeVisible();
 await expect(hint).toContainText('誰が共用口座へ入れたかを明示します。');
});
