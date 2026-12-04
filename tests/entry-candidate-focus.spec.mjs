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
 await expect(candidate).toContainText('費目：未分類');
 await date.fill((await date.inputValue()).slice(0,7)+'-20');
 await field('store').fill('サミット');
 await amount.fill('42000');
 await expect(page.locator('#entryCandidates button').filter({hasText:'サミット'})).toContainText('費目：食費');
 await date.fill((await date.inputValue()).slice(0,7)+'-24');
 await field('store').fill('西友');
 await amount.fill('4280');
 // Preserve the original focus regression: use keyboard input so change fires on blur.
 await amount.fill('');
 await amount.pressSequentially('4280');
 await expect(candidate).toBeVisible();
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

test('アプリ連携の一致候補を表示しても明細を自動保存しない',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const month=(await page.locator('#entryDate').inputValue()).slice(0,7);
 await page.locator('#receipt-tools summary').click();
 const input=page.locator('#ocr');
 const transfer=async(prefix,data)=>{
  await input.fill(data.date+'\u005cn合計 '+data.receiptTotal+'円\u005cn'+prefix+JSON.stringify(data));
  page.once('dialog',d=>d.accept());
  await page.locator('#mealLifeImport').click();
 };
 await transfer('NewLife purchase v1 ',{version:1,currency:'JPY',date:month+'-12',store:'ニトリ',receiptTotal:9500,category:'furniture'});
 await expect(page.locator('#entryCandidates button').filter({hasText:'ニトリ'})).toContainText('連携内容と一致（同じ取引か要確認）');
 await transfer('MealLife receipt v1 ',{version:1,currency:'JPY',date:month+'-20',store:'サミット',receiptTotal:42000,foodSubtotal:42000});
 await expect(page.locator('#entryCandidates button').filter({hasText:'サミット'})).toContainText('連携内容と一致（同じ取引か要確認）');
 await transfer('MealLife receipt v1 ',{version:1,currency:'JPY',date:month+'-24',store:'西友',receiptTotal:4280,foodSubtotal:4280});
 const candidate=page.locator('#entryCandidates button').filter({hasText:'西友'});
 await expect(candidate).toBeVisible();await expect(candidate).not.toContainText('連携内容と一致');
 await expect(page.locator('#formError')).toContainText('未保存');
});
