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
 await expect(contributor.locator('option')).toHaveText(['未設定','本人','相手']);
 await contributor.selectOption({label:'本人'});
 await page.getByRole('button',{name:'登録する'}).click();
 await expect(page.locator('button').filter({hasText:'共用費拠出テスト'}).first()).toContainText('拠出者：本人');
 await page.locator('[data-tab="home"]').click();
 await expect(page.locator('[data-home-section="income"]')).toContainText('共用費拠出の内訳（表示月）：本人 43,210円（1件）');
 await expect(page.locator('[data-home-section="income"]')).toContainText('分担方法は未設定のため、精算額は計算しません');
});

test('相手候補が明細なしでも表示され、既存明細の未設定は推測しない',async({page})=>{
 // The fixture's contribution is five days before the as-of date.
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await page.goto('/?demo=1&balance=1');
 await page.locator('[data-tab="home"]').click();
 await expect(page.locator('[data-home-section="income"]')).toContainText('拠出者未設定 80,000円（1件）');
 await expect(page.locator('[data-home-section="income"]')).toContainText('分担方法は未設定のため、精算額は計算しません');
 await page.getByRole('button',{name:'＋ 取引を登録'}).click();
 await page.locator('#entryAmount').fill('12000');
 await page.locator('#entryStore').fill('相手拠出テスト');
 await page.locator('#entryKind').selectOption('contribution');
 const contributor=page.locator('#entryContributor');
 await expect(contributor.locator('option')).toHaveText(['未設定','本人','相手']);
 await contributor.selectOption({label:'相手'});
 await page.getByRole('button',{name:'登録する'}).click();
 await expect(page.locator('button').filter({hasText:'相手拠出テスト'}).first()).toContainText('拠出者：相手');
 await page.locator('[data-tab="home"]').click();
 await expect(page.locator('[data-home-section="income"]')).toContainText('相手 12,000円（1件）');
 await expect(page.locator('[data-home-section="income"]')).toContainText('拠出者未設定 80,000円（1件）');
 await expect(page.locator('[data-home-section="income"]')).toContainText('分担方法は未設定のため、精算額は計算しません');
});
