import {test,expect} from '@playwright/test';
for(const width of [320,390]){
 test('月間支出の内訳は日付境界で変わっても合計を保つ '+width,async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
  await page.setViewportSize({width,height:844});
  await page.clock.setFixedTime(new Date('2026-12-17T03:00:00Z'));
  await page.goto('/?demo');
  const budget=page.locator('[data-home-section="budget"]');
  const timing=budget.locator('[aria-label="日付と確認状態別の支出内訳"]');
  const amount=budget.locator('.amount');
  await expect(amount).toHaveText('173,280円');
  await expect(timing).toContainText('今日まで（未確定を除く） 109,500円');
  await expect(timing).toContainText('今日までの未確定 0円（0件）');
  await expect(timing).toContainText('未来日 63,780円（4件・未確定を含む）');
  await page.clock.setFixedTime(new Date('2026-12-22T03:00:00Z'));
  await page.reload();
  await expect(amount).toHaveText('173,280円');
  await expect(timing).toContainText('今日まで（未確定を除く） 166,000円');
  await expect(timing).toContainText('今日までの未確定 3,000円（1件）');
  await expect(timing).toContainText('未来日 4,280円（1件・未確定を含む）');
  await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
  await page.reload();
  await expect(amount).toHaveText('173,280円');
  await expect(timing).toContainText('今日までの未確定 7,280円（2件）');
  await expect(timing).toContainText('未来日 0円（0件・未確定を含む）');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}
