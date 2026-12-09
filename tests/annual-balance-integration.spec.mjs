import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
test('両機能の同時利用でも固定費予定と口座残高・家計区分を混同しない',async({page})=>{
 const app=await readFile('public/app.mjs','utf8'),sdk=await readFile('tests/account-balance-live-sdk-fixture.mjs','utf8');
 for(const flag of ['annualLiveEnabled','accountBalanceEnabled'])expect(app.split('const '+flag+'=false;')).toHaveLength(2);
 await page.clock.setFixedTime(new Date('2026-12-09T03:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/app.mjs')return route.fulfill({contentType:'text/javascript',body:app.replace('const annualLiveEnabled=false;','const annualLiveEnabled=true;').replace('const accountBalanceEnabled=false;','const accountBalanceEnabled=true;')});
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({contentType:'application/json',body:'{"projectId":"demo-combined-ui"}'});
  return route.continue();
 });
 await page.goto('/');
 const review=()=>page.locator('#nav [data-tab="review"]').click();
 async function balance(amount){
  await page.getByRole('button',{name:'今日の推定残高を取得'}).click();
  await expect(page.locator('#balanceReadResult dl dd').first()).toHaveText(amount);
 }
 async function fixed(amount){
  await page.getByRole('button',{name:'固定費を管理'}).click();
  await expect(page.locator('#recurringTotals')).toContainText(amount);
 }
 await review();await balance('105,000円');await fixed('12,000円');
 const fee=page.locator('article.item').filter({hasText:'架空共用年会費'});
 await fee.getByRole('button',{name:'編集',exact:true}).click();
 await page.locator('#fixedAmount').fill('24000');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#recurringTotals')).toContainText('24,000円');
 await review();await balance('105,000円');
 await page.getByText('照合済み取引を訂正（1件）',{exact:true}).click();
 await page.getByLabel('架空共用入金の照合結果を訂正').selectOption('none');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'訂正を保存',exact:true}).click();
 await expect(page.locator('#balanceReadStatus')).toContainText('照合結果を訂正しました');
 await balance('100,000円');await fixed('24,000円');
 await page.locator('[data-mode="personal"]').click();
 await expect(page.locator('#recurringTotals')).toContainText('6,000円');
 await expect(page.getByText('架空共用年会費',{exact:true})).toHaveCount(0);
 await review();await balance('203,000円');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual(['annualFixedCosts/shared-fee','accountBalances/shared/reviews/shared-income']);
 expect(await page.evaluate(()=>window.balanceTest.record('personalSettings/a/annualFixedCosts/private-fee').amount)).toBe(6000);
 expect(await page.evaluate(()=>window.balanceTest.record('personalSettings/a/accountBalances/current/reviews/private-income').impact)).toBe('in');
});
