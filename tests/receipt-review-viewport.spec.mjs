import {expect,test} from '@playwright/test';
for(const width of [320,390])test('商品候補の確認結果を下部ナビの上に表示する '+width,async({page})=>{
 await page.setViewportSize({width,height:568});
 await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:4178'?r.continue():r.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill('牛乳 ¥215\n洗剤 ¥398');
 const review=page.locator('#reviewItems');
 const placeNearBottom=()=>review.evaluate(button=>{
  const nav=document.querySelector('#nav').getBoundingClientRect();
  window.scrollBy(0,button.getBoundingClientRect().bottom-(nav.top-8));
 });
 const visible=target=>target.evaluate(el=>{
  const rect=el.getBoundingClientRect();
  return rect.top>=document.querySelector('header').getBoundingClientRect().bottom&&rect.bottom<=document.querySelector('#nav').getBoundingClientRect().top;
 });
 await placeNearBottom();
 await review.click();
 const error=page.locator('#receiptReview [role="alert"]');
 await expect(error).toHaveText('先に支払総額を確認してください。');
 expect(await visible(error)).toBe(true);
 await page.locator('#entryAmount').fill('900');
 await review.focus();
 await placeNearBottom();
 await page.keyboard.press('Enter');
 const first=page.locator('#receiptReview').getByRole('checkbox',{name:'牛乳'});
 await expect(first).not.toBeChecked();
 expect(await visible(first)).toBe(true);
 await expect(review).toBeFocused();
});
