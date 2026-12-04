import {expect,test} from '@playwright/test';

test('入力欄を離れるだけで候補ボタンが差し替わらず、1回の操作で既存明細を開ける',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const field=name=>page.locator('#entry [name="'+name+'"]');
 const date=field('date'), amount=field('amount'), candidate=page.locator('#entryCandidates button').filter({hasText:'西友'});
 await date.fill((await date.inputValue()).slice(0,7)+'-24');
 await field('store').fill('西友');
 await amount.pressSequentially('4280');
 await expect(candidate).toBeVisible();
 await expect(candidate).toContainText('クレジットカード');
 await amount.evaluate(el=>el.addEventListener('change',()=>{el.dataset.committed='yes'},{once:true}));
 const first=await candidate.elementHandle();
 await candidate.focus();
 await expect(amount).toHaveAttribute('data-committed','yes');
 expect(await first.evaluate(el=>el.isConnected)).toBe(true);
 await expect(candidate).toBeFocused();
 await amount.fill('4281');
 await expect(candidate).toHaveCount(0);
 await amount.fill('4280');
 await expect(candidate).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await candidate.click();
 await expect(page.getByRole('heading',{name:'明細を確認・修正'})).toBeVisible();
 await expect(field('store')).toHaveValue('西友');
});
