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

test('未確定明細の直行では検索例を畳み、確認状態や結果をすぐ操作できる',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
  await page.goto('/?demo=1');
  await page.locator('#month').fill('2026-12');
  await page.locator('#homePendingJump').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await expect(page.locator('#advancedFilters')).toHaveJSProperty('open',true);
  await expect(page.locator('#statusFilter')).toHaveValue('pending');
  await expect(page.locator('#statusFilter')).toBeVisible();
  const help=page.locator('#ledgerSearchHelp'),summary=help.locator('summary'),examples=help.locator('p');
  const rows=page.locator('#results [data-edit]');
  await expect(help).toHaveJSProperty('open',false);
  await expect(summary).toBeVisible();
  await expect(examples).toBeHidden();
  await expect(rows).toHaveCount(2);
  await summary.click();
  await expect(examples).toBeVisible();
  await expect(examples).toContainText('金額だけ入力すると完全一致');
  await expect(rows).toHaveCount(2);
  // Use document coordinates rather than viewport scroll position.
  const expanded=await rows.first().evaluate(el=>el.getBoundingClientRect().top+scrollY);
  await summary.click();
  await expect(examples).toBeHidden();
  const collapsed=await rows.first().evaluate(el=>el.getBoundingClientRect().top+scrollY);
  expect(expanded-collapsed).toBeGreaterThan(100);
  await expect(page.locator('#statusFilter')).toHaveValue('pending');
  await page.locator('#search').fill('西友');
  await expect(rows).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.unrouteAll({behavior:'wait'});
 }
});
