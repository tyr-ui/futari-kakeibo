import {expect,test} from '@playwright/test';

test('予算設定と固定費の入力欄をラベルから操作し保存できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 const budget=page.locator('#budget'), amount=budget.getByLabel('通常生活費の月間予算（0＝設定なし）');
 await budget.locator('label[for="budgetAmount"]').click();
 await expect(amount).toBeFocused();
 await expect(amount).toHaveAttribute('inputmode','numeric');
 await amount.fill('230000');
 await budget.getByLabel('家賃補助の予定額（参考表示）').fill('40000');
 await budget.getByRole('button',{name:'共通家計の予算を保存',exact:true}).click();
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
