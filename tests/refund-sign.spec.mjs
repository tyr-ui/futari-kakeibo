import {expect,test} from '@playwright/test';

test('返金の合計と内訳を明示操作だけでマイナスにして登録できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry'), field=name=>form.locator('[name="'+name+'"]');
 const button=page.getByRole('button',{name:'合計と費目をマイナスにする'});
 await field('store').fill('架空返品センター');
 await field('amount').fill('900');
 await form.locator('#splitDetails summary').click();
 await field('p_food').fill('300');
 await field('p_daily').fill('600');
 await expect(button).toBeHidden();
 await field('kind').selectOption('refund');
 await expect(button).toBeVisible();
 await expect(field('amount')).toHaveValue('900');
 await expect(field('p_food')).toHaveValue('300');
 await expect(field('p_daily')).toHaveValue('600');
 await button.click();
 await expect(field('amount')).toHaveValue('-900');
 await expect(field('p_food')).toHaveValue('-300');
 await expect(field('p_daily')).toHaveValue('-600');
 await expect(field('p_unknown')).toHaveValue('0');
 await expect(button).toBeHidden();
 await form.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 const row=page.locator('#results [data-edit]').filter({hasText:'架空返品センター'});
 await expect(row).toContainText('-900円');
 await row.click();
 await expect(field('kind')).toHaveValue('refund');
 await expect(field('p_daily')).toHaveValue('-600');
});

test('費目別支出は棒が既定で、円への切替・家計分離・返金時の安全な表示を維持する',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'dark'});await page.goto('/?demo');
 const chart=page.locator('[data-home-section="categories"]');
 const bar=chart.getByRole('button',{name:'棒グラフ',exact:true}),donut=chart.getByRole('button',{name:'ドーナツグラフ',exact:true});
 await expect(bar).toHaveAttribute('aria-pressed','true');await expect(chart.locator('.category-donut')).toHaveCount(0);
 await donut.click();await expect(donut).toHaveAttribute('aria-pressed','true');await expect(chart.locator('.category-donut')).toContainText('173,280円');await expect(chart.locator('.category-legend')).toContainText('未分類');await expect(chart.locator('.category-legend')).toContainText('7,280円');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();await expect(chart.locator('.category-donut')).toHaveCount(0);await expect(chart).toContainText('支出がないため');
 await page.locator('#nav [data-tab="add"]').click();const form=page.locator('#entry');await form.locator('[name="store"]').fill('架空返品');await form.locator('[name="kind"]').selectOption('refund');await form.locator('[name="amount"]').fill('-900');await page.locator('#single').selectOption('food');await form.locator('#save').click();
 await page.locator('#nav [data-tab="home"]').click();await expect(chart).toContainText('負の費目');await expect(chart).toContainText('-900円');await expect(chart.locator('.category-donut')).toHaveCount(0);
 await page.getByRole('button',{name:'共通家計',exact:true}).click();await expect(chart.locator('.category-donut')).toContainText('173,280円');await bar.click();await expect(chart.locator('.catbar').first()).toBeVisible();await expect(chart.locator('.category-donut')).toHaveCount(0);
});
