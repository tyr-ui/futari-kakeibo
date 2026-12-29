import {expect,test} from '@playwright/test';

test('明細一覧で貼り付けた返金額を店名と一緒に検索できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry'),field=name=>form.locator('[name="'+name+'"]');
 await field('store').fill('架空返品センター');
 await field('kind').selectOption('refund');
 await field('amount').fill('-1280');
 await form.locator('#entryDetails > summary').click();
 await form.locator('#splitDetails summary').click();
 await field('p_food').fill('-1280');
 await form.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 const search=page.locator('#search'),rows=page.locator('#results [data-edit]');
 await search.fill('架空返品センター −￥　１，２８０ 円');
 await expect(rows).toHaveCount(1);
 await expect(rows.first()).toContainText('-1,280円');
 await search.fill('架空返品センター ￥　１，２８０ 円');
 await expect(rows).toHaveCount(0);
 await search.fill('架空返品センター -1,280円');
 await expect(rows).toHaveCount(1);
});


test('明細検索は固定費予定や予算設定を含まない範囲を明示する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search');
 await expect(search).toHaveAccessibleName('明細検索（表示月）');
 await expect(search).toHaveAccessibleDescription('取引明細のみが対象です。固定費の予定・予算設定は対象外です。');
 await expect(page.locator('#searchScope')).toBeVisible();
 await search.fill('架空の存在しない検索語');
 await expect(page.locator('#results [data-edit]')).toHaveCount(0);
 await expect(page.locator('#searchScope')).toBeVisible();
});
