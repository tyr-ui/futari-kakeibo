import {expect,test} from '@playwright/test';

test('共用費拠出の拠出者を登録でき、未設定と分けて表示する',async({page})=>{
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:'＋ 取引を登録'}).click();
 await expect(page.getByRole('heading',{name:'取引を登録'})).toBeVisible();
 await page.locator('#entryAmount').fill('43210');
 await page.locator('#entryStore').fill('共用費拠出テスト');
 await page.locator('#entryKind').selectOption('contribution');
 const contributor=page.locator('#entryContributor');
 await expect(contributor).toBeVisible();
 await expect(contributor).toHaveValue('');
 await contributor.selectOption({label:'本人'});
 await page.getByRole('button',{name:'登録する'}).click();
 await expect(page.locator('button').filter({hasText:'共用費拠出テスト'}).first()).toContainText('拠出者：本人');
 await page.locator('[data-tab="home"]').click();
 await expect(page.locator('[data-home-section="income"]')).toContainText('共用費拠出の内訳（表示月）：本人 43,210円（1件）');
 await expect(page.locator('[data-home-section="income"]')).toContainText('分担方法は未設定のため、精算額は計算しません');
});
