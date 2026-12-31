import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
});

test('除外直後の案内から1タップで除外前の確認状態へ戻せる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search');
 await search.fill('ニトリ');
 const row=page.locator('#results [data-edit]');
 await expect(row).toHaveCount(1);
 await row.click();await page.locator('#beginEntryEdit').click();
 const before=await page.locator('#entryStatus').inputValue();
 expect(['pending','confirmed']).toContain(before);
 const beforeLabel=before==='confirmed'?'確認済':'未確定';
 // Edit the note at the same time as excluding: undo must keep it.
 await page.locator('#entryNote').fill('架空の同時編集メモ');
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await expect(row).toHaveCount(0);
 const undo=page.getByRole('button',{name:'元に戻す（'+beforeLabel+'に戻す）'});
 await expect(undo).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await undo.click();
 const result=page.locator('#entryExclusionResult');
 await expect(result).toContainText('「ニトリ」を'+beforeLabel+'に戻しました');
 await expect(result).toContainText('除外を解除しました');
 await expect(undo).toHaveCount(0);
 // The entry is back in the normal list with the simultaneously edited note.
 await expect(row).toHaveCount(1);
 await row.click();await page.locator('#beginEntryEdit').click();
 await expect(page.locator('#entryStatus')).toHaveValue(before);
 await expect(page.locator('#entryNote')).toHaveValue('架空の同時編集メモ');
});

test('新規登録や除外済みの再編集では元に戻すボタンを出さない',async({page})=>{
 const search=page.locator('#search');
 await search.fill('ニトリ');
 const row=page.locator('#results [data-edit]');
 await row.click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 // Reveal the excluded entry and re-edit it while it stays excluded.
 await page.getByRole('button',{name:'除外した明細を確認'}).click();
 await expect(row).toHaveCount(1);
 await row.click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryNote').fill('架空の除外理由');
 await page.locator('#save').click();
 await expect(page.getByRole('button',{name:/元に戻す/})).toHaveCount(0);
});
