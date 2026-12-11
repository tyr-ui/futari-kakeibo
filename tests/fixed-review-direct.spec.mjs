import {expect,test} from '@playwright/test';
test('固定費の直接レビューデモは家計・支払月・停止状態を区別し通常デモと分離する',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://127.0.0.1:4178')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.clock.setFixedTime(new Date('2026-12-11T03:00:00Z'));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&annualFixed=1&fixed=1');
  await expect(page.getByRole('heading',{name:'固定費管理',exact:true})).toBeVisible();
  const totals=page.locator('#recurringTotals');
  for(const [label,value] of [['月払い合計（月額）','50,000円'],['年払い合計（年額）','18,000円'],['年間合計','618,000円'],['月平均','51,500円'],['表示月の支払予定','62,000円']]){
   await expect(totals.locator('div').filter({has:page.getByText(label,{exact:true})})).toContainText(value);
  }
  await expect(page.getByText('架空の共用年払いサービス',{exact:true})).toBeVisible();
  await expect(page.locator('.fixed-inactive summary')).toContainText('1件');
  await page.getByRole('button',{name:'翌月',exact:true}).click();
  await expect(totals.locator('div').filter({has:page.getByText('表示月の支払予定',{exact:true})})).toContainText('56,000円');
  await page.getByRole('button',{name:'前月',exact:true}).click();
  await page.locator('[data-mode="personal"]').click();
  await expect(totals.locator('div').filter({has:page.getByText('表示月の支払予定',{exact:true})})).toContainText('6,600円');
  await expect(page.getByText('架空の個人年会費',{exact:true})).toBeVisible();
  await expect(page.getByText('架空の共用家賃',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.goto('/?demo=1&annualFixed=1');
 await expect(page.getByRole('heading',{name:'固定費管理',exact:true})).toHaveCount(0);
 await page.goto('/?demo=1&annualFixed=1&fixed=1&balance=1');
 await expect(page.getByRole('region',{name:'口座の推定残高'})).toBeVisible();
 expect(remote).toEqual([]);
});
