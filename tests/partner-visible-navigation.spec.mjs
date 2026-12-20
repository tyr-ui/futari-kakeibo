import {test,expect} from '@playwright/test';
for(const [scope,label] of [['shared','共用家計'],['personal','個人家計（本人）']]){
 test('相手の共有明細から各下部タブへ戻る：'+scope,async({page})=>{
  const foreign=[];
  await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://127.0.0.1:4178')return route.continue();foreign.push(route.request().url());return route.abort()});
  await page.goto('/?demo=1');
  const nav=page.locator('#nav');
  const modes=page.getByRole('region',{name:'家計の切替'});
  if(scope==='personal')await modes.getByRole('button',{name:'個人家計',exact:true}).click();
  for(const tab of ['home','list','review','add']){
   await modes.getByRole('button',{name:'相手の共有明細',exact:true}).click();
   await expect(page.getByRole('heading',{name:'相手の共有明細',exact:true})).toBeVisible();
   await expect(nav).toBeVisible();
   await expect(nav.locator('[aria-current]')).toHaveCount(0);
   await expect(page.locator('#entry')).toHaveCount(0);
   await expect(page.getByText('下部ナビは'+label+'へ戻ります。',{exact:false})).toBeVisible();
   await nav.locator('[data-tab="'+tab+'"]').click();
   await expect(page.locator('.scope-indicator')).toHaveText('操作対象：'+label);
   await expect(nav.locator('[data-tab="'+tab+'"]')).toHaveAttribute('aria-current','page');
   if(tab==='add')await expect(page.locator('#entry')).toBeVisible();
  }
  expect(foreign).toEqual([]);
 });
}
