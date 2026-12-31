import {expect,test} from '@playwright/test';

test('立替は支出合計と分けて表示し、返済マイナスで相殺できる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 const homeExpense=page.locator('[data-home-section="budget"] .amount');
 const before=await homeExpense.textContent();
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await expect(form.locator('#single option[value="clothing"]')).toHaveText('被服費');
 for(const [value,label] of [['medical','医療費'],['beauty','美容'],['education','教育・学習'],['travel','旅行'],['social','交際費'],['insurance','保険'],['tax','税金・社会保険']])
  await expect(form.locator('#single option[value="'+value+'"]')).toHaveText(label);
 await form.locator('[name="store"]').fill('架空の立替先');
 await form.locator('[name="amount"]').fill('8000');
 await form.locator('[name="kind"]').selectOption('advance');
 await form.locator('#save').click();
 const row=page.locator('#results [data-edit]').filter({hasText:'架空の立替先'});
 await expect(row).toHaveCount(1);
 await expect(row).toContainText('立替');
 await expect(page.locator('#results').getByText(/立替（返ってくる分） 8,000円/)).toBeVisible();
 await page.locator('#nav [data-tab="home"]').click();
 await expect(homeExpense).toHaveText(before);
 await expect(page.locator('[data-kind-drill="advance"]')).toContainText('8,000円');
 // 返ってきた分は立替をマイナスで登録して相殺する
 await page.locator('#nav [data-tab="add"]').click();
 await form.locator('[name="store"]').fill('架空の立替返済');
 await form.locator('[name="amount"]').fill('-3000');
 await form.locator('[name="kind"]').selectOption('advance');
 await form.locator('#save').click();
 await expect(page.locator('#results')).toContainText('立替（返ってくる分） 5,000円（支出外）');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('被服費で支出を登録できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('[name="store"]').fill('架空の衣料店');
 await form.locator('[name="amount"]').fill('6000');
 await form.locator('#single').selectOption('clothing');
 await form.locator('#save').click();
 const row=page.locator('#results [data-edit]').filter({hasText:'架空の衣料店'});
 await expect(row).toHaveCount(1);
 await expect(row).toContainText('被服費');
});

test('既知の店舗名を入力すると候補が出るが、手動選択は上書きしない',async({page})=>{
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('[name="amount"]').fill('1500');
 await form.locator('[name="store"]').fill('ユニクロ');
 await expect(form.locator('#single')).toHaveValue('clothing');
 await expect(form.locator('#storeCategoryNotice')).toContainText('店舗名から推定');
 await form.locator('[name="store"]').fill('架空の不明店');
 await expect(form.locator('#single')).toHaveValue('');
 await form.locator('[name="store"]').fill('ユニクロ');
 await form.locator('#single').selectOption('daily');
 await form.locator('[name="store"]').fill('ニトリ');
 await expect(form.locator('#single')).toHaveValue('daily');
 await expect(form.locator('#storeCategoryNotice')).not.toBeVisible();
});

test('辞書と本人の確認済み店舗履歴が競合したら履歴を優先する',async({page})=>{
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('[name="amount"]').fill('1500');
 await form.locator('[name="store"]').fill('ユニクロ');
 await expect(form.locator('#single')).toHaveValue('clothing');
 await form.locator('#single').selectOption('daily');
 if(!await form.locator('#entryStatus').isVisible())await form.locator('#entryDetails summary').first().click();
 await form.locator('#entryStatus').selectOption('confirmed');
 await form.locator('#save').click();
 await expect(page.locator('#results [data-edit]').filter({hasText:'ユニクロ'})).toContainText('日用品');
 await page.locator('#nav [data-tab="add"]').click();
 await form.locator('[name="amount"]').fill('2000');
 await form.locator('[name="store"]').fill('ユニクロ');
 await expect(form.locator('#single')).toHaveValue('daily');
 await expect(form.locator('#storeCategoryNotice')).toContainText('同じ店舗の確認済み明細から');
 await expect(form.locator('#storeCategoryNotice')).not.toContainText('店舗名から推定');
});
