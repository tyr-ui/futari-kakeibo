import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
});

test('検索に合わなくなった編集結果も保存先の月に表示し、費目は保持する',async({page})=>{
 const search=page.locator('#search'),filter=page.locator('#filter');
 await search.fill('ニトリ');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await filter.selectOption('furniture');
 await page.locator('#results [data-edit]').click();
 const date=page.locator('#entry [name="date"]');
 const when=new Date((await date.inputValue())+'T00:00:00Z');
 when.setUTCMonth(when.getUTCMonth()-1);
 const target=when.toISOString().slice(0,10);
 await date.fill(target);
 await page.locator('#entry [name="store"]').fill('架空の家具店');
 await page.locator('#save').click();
 await expect(page.locator('#month')).toHaveValue(target.slice(0,7));
 await expect(search).toHaveValue('');
 await expect(filter).toHaveValue('furniture');
 await expect(page.locator('#results [data-edit]')).toContainText('架空の家具店');
});

test('費目を修正した明細を表示し、まだ合う店舗名検索は保持する',async({page})=>{
 const search=page.locator('#search'),filter=page.locator('#filter');
 await search.fill('ニトリ');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await filter.selectOption('furniture');
 await page.locator('#results [data-edit]').click();
 await page.locator('#single').selectOption('daily');
 await page.locator('#save').click();
 await expect(search).toHaveValue('ニトリ');
 await expect(filter).toHaveValue('');
 await expect(page.locator('#results [data-edit]')).toContainText('ニトリ');
 await expect(page.locator('#results [data-edit]')).toContainText('日用品');
});
