import {expect,test} from '@playwright/test';

test('予算設定と固定費の入力欄をラベルから操作し保存できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const budget=page.locator('#budget'), amount=budget.getByLabel('通常生活費の月間予算（0＝設定なし）');
 await budget.locator('label[for="budgetAmount"]').click();
 await expect(amount).toBeFocused();
 await expect(amount).toHaveAttribute('inputmode','numeric');
 await amount.fill('230000');
 await budget.getByLabel('家賃補助の予定額（参考表示）').fill('40000');
 await budget.getByRole('button',{name:'共用家計の予算を保存',exact:true}).click();
 await expect(budget.getByRole('status')).toContainText('予算を保存しました');
 await expect(amount).toHaveValue('230000');
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await page.locator('#fixedNew').click();
 const fixed=page.locator('#fixedForm');
 await fixed.getByLabel('名称（明細の店舗名と合わせると照合候補を表示）').fill('架空通信費');
 await fixed.locator('label[for="fixedAmount"]').click();
 await expect(fixed.getByLabel('予定月額（円）')).toBeFocused();
 await fixed.getByLabel('予定月額（円）').fill('3300');
 await fixed.getByLabel('予定支払日（毎月）').fill('25');
 await fixed.getByLabel('費目',{exact:true}).selectOption('utilities');
 await fixed.getByRole('button',{name:'保存',exact:true}).click();
 await expect(fixed).toHaveCount(0);
 await expect(page.locator('article.item').filter({hasText:'架空通信費'})).toContainText('3,300');
});

test('予算に変更がない場合は編集位置と個人・共用の値を維持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'),amount=form.locator('#budgetAmount'),support=form.locator('#budgetSupport');
 const save=form.locator('#budgetSave'),status=form.getByRole('status');
 const initial=[await amount.inputValue(),await support.inputValue()];
 await save.focus();
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('予算に変更はありません。',{timeout:2500});
 await expect(save).toBeFocused();
 await expect(amount).toHaveValue(initial[0]);
 await expect(support).toHaveValue(initial[1]);
 await amount.fill('230001');
 await expect(status).toHaveText('');
 await save.click();
 await expect(status).toHaveText('予算を保存しました。');
 await expect(amount).toHaveValue('230001');
 await page.locator('[data-mode="personal"]').click();
 await expect(page.getByRole('heading',{name:'予算設定：個人家計'})).toBeVisible();
 await expect(amount).not.toHaveValue('230001');
 await save.focus();
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('予算に変更はありません。');
 await expect(save).toBeFocused();
});

test('キーボードから予算を保存するとフォーカスが保存ボタンに残る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'),amount=form.locator('#budgetAmount'),save=form.locator('#budgetSave');
 await amount.fill('165000');
 await save.focus();
 await page.keyboard.press('Enter');
 await expect(form.getByRole('status')).toHaveText('予算を保存しました。');
 await expect(amount).toHaveValue('165000');
 await expect(save).toBeFocused({timeout:2500});
});

test('予算と家賃補助の入力欄でEnter保存しても元の欄に戻る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'),amount=form.locator('#budgetAmount'),support=form.locator('#budgetSupport');
 for(const [field,value] of [[amount,'165001'],[support,'31001']]){
  await field.fill(value);await field.press('Enter');
  await expect(form.getByRole('status')).toHaveText('予算を保存しました。');
  await expect(field).toHaveValue(value);
  await expect(field).toBeFocused();
 }
 await page.locator('[data-mode="personal"]').click();
 await amount.fill('72001');await amount.press('Enter');
 await expect(form.getByRole('status')).toHaveText('予算を保存しました。');
 await expect(amount).toHaveValue('72001');await expect(amount).toBeFocused();
});
