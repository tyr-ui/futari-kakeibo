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

test('拠出者の説明文にコードが露出しない',async({page})=>{
 await page.goto('/?demo=1');
 await page.getByRole('button',{name:'＋ 取引を登録'}).click();
 await page.locator('#entryKind').selectOption('contribution');
 const hint=page.locator('#entryContributorHint');
 await expect(hint).toBeVisible();
 await expect(hint).toContainText('誰が共用口座へ入れたかを明示します');
 await expect(hint).not.toContainText('${');
 await expect(hint).not.toContainText('contributorHint');
});

test('金額欄にフォーカスしたままホイールでスクロールしても金額が変わらない',async({page})=>{
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('button').filter({hasText:'西友'}).first().click();
 await page.locator('#beginEntryEdit').click();
 const amount=page.locator('#entryAmount');
 await expect(amount).toHaveValue('4280');
 await amount.focus();
 const box=await amount.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.wheel(0,800);
 await page.mouse.wheel(0,800);
 await expect(amount).toHaveValue('4280');
 // 確認状態だけ変えて保存しても金額は不変
 await page.evaluate(()=>{document.querySelector('#entryDetails').open=true;const st=document.querySelector('#entryStatus');st.value='confirmed';st.dispatchEvent(new Event('change',{bubbles:true}))});
 await page.locator('#save').click();
 await expect(page.locator('button').filter({hasText:'西友'}).first()).toContainText('4,280円');
});
