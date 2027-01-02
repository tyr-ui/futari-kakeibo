import {test,expect} from '@playwright/test';

for(const [scope,width] of [['shared',320],['personal',390]]){
 test(`ホームの立替は支出外として予算の近くから同じ家計の明細を開ける（${scope}・${width}px）`,async({page})=>{
  await page.setViewportSize({width,height:700});
  await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
  await page.goto('/?demo=1');
  if(scope==='personal')await page.locator('[data-mode="personal"]').click();
  const home=page.locator('[data-tab="home"]');
  await home.click();
  const budget=page.locator('[data-home-section="budget"]');
  const advance=page.locator('[data-kind-drill="advance"]');
  await expect(advance).toHaveCount(1);
  await expect(budget.locator('[data-kind-drill="advance"]')).toBeVisible();
  await expect(advance).toContainText('支出外');
  const initialExpense=await budget.locator('.amount').innerText();
  const initialAdvance=await advance.locator('strong').innerText();
  await expect(advance).toContainText('0円');
  // Existing layout section keys stay available; the low-frequency funding
  // section remains separate and retains all four existing drill-downs.
  await expect(page.locator('[data-home-section="income"] [data-kind-drill]')).toHaveCount(4);
  await expect(page.locator('[data-home-section="income"] [data-kind-drill="advance"]')).toHaveCount(0);
  await page.locator('[data-tab="add"]').click();
  await page.locator('#entryAmount').fill('3000');
  await page.locator('#entryStore').fill('架空立替テスト');
  await page.locator('#entryKind').selectOption('advance');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await home.click();
  await expect(budget.locator('.amount')).toHaveText(initialExpense);
  await expect(advance.locator('strong')).not.toHaveText(initialAdvance);
  await expect(advance.locator('strong')).toHaveText('3,000円');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await advance.click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await expect(page.locator('#results')).toContainText('架空立替テスト');
  await expect(page.locator('[data-mode="'+scope+'"]')).toHaveAttribute('aria-pressed','true');
  await home.click();
  await expect(advance.locator('strong')).toHaveText('3,000円');
  await expect(budget.locator('.amount')).toHaveText(initialExpense);
 });
}
