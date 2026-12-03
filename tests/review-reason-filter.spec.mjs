import {expect,test} from '@playwright/test';
test('要確認明細を確認理由で絞り込める',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 const filter=page.locator('#reviewFilter');
 await expect(filter.locator('option[value="pending"]')).toContainText('2件');
 await expect(filter.locator('option[value="unknown"]')).toContainText('2件');
 const section=filter.locator('xpath=ancestor::section[1]');
 await filter.selectOption('duplicate');
 await expect(section.locator('[data-edit]')).toHaveCount(0);
 await filter.selectOption('pending');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
 await filter.selectOption('unknown');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
 await filter.selectOption('');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
});
