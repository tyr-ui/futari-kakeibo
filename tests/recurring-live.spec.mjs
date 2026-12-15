import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
test('年払いの通常画面と保存経路: 部分取得を拒否し、再試行・家計切替・保存後再取得を検証',async({page})=>{
 const app=await readFile('public/app.mjs','utf8'),sdk=await readFile('tests/recurring-live-sdk-fixture.mjs','utf8');
 expect(app.split('const annualLiveEnabled=true;')).toHaveLength(2);
 expect(app.split('const accountBalanceEnabled=true;')).toHaveLength(2);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({contentType:'application/json',body:'{"projectId":"demo-recurring-ui"}'});
  return route.continue();
 });
 await page.goto('/?backupRoundtrip');
 await expect(page.getByText('操作対象：共用家計',{exact:true})).toBeVisible();
 await expect(page.getByText('ホームは月払いのみ。',{exact:false})).toBeVisible();
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('#accountBalancePanel')).toBeVisible();
 await expect(page.locator('#balanceReadStatus')).toHaveText('まだ取得していません。');
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.getByRole('alert')).toContainText('取得できません');
 await expect(page.locator('#recurringTotals')).toHaveCount(0);
 await expect(page.locator('#fixedNew')).toHaveCount(0);
 await page.evaluate(()=>{window.recurringTest.failAnnual=false});
 await page.getByRole('button',{name:'再試行',exact:true}).click();
 await expect(page.locator('#recurringTotals')).toContainText('24,000円');
 const annual=page.locator('article.item').filter({hasText:'架空共用年会費'});
 await expect(annual).toBeVisible();
 await annual.getByRole('button',{name:'編集',exact:true}).click();
 await page.locator('#fixedAmount').fill('24000');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#recurringTotals')).toContainText('36,000円');
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee']);
 await page.evaluate(()=>{window.recurringTest.holdAnnual=true});
 await page.getByRole('button',{name:'最新の固定費を取得'}).click();
 await expect(page.getByRole('status')).toContainText('取得中');
 await page.locator('[data-mode="personal"]').click();
 await expect(page.locator('#recurringTotals')).toContainText('6,000円');
 await expect(page.getByText('架空個人年会費',{exact:true})).toBeVisible();
 await page.evaluate(()=>{window.recurringTest.holdAnnual=false;window.recurringTest.release?.()});
 await expect(page.getByText('架空共用年会費',{exact:true})).toHaveCount(0);
 await expect(page.locator('#recurringTotals')).toContainText('6,000円');
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee']);
 await page.locator('#nav [data-tab="review"]').click();
 await page.evaluate(()=>{window.recurringTest.reads=[];window.recurringTest.changeOnSecondRead=true});
 let downloads=0;page.on('download',()=>downloads++);
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'この家計のJSONを保存'}).click();
 await expect(page.locator('#backupLedgerStatus')).toContainText('固定費が取得中に変更されました');
 expect(downloads).toBe(0);
 await page.evaluate(()=>{window.recurringTest.reads=[]});
 page.once('dialog',d=>d.accept());
 const event=page.waitForEvent('download');
 await page.getByRole('button',{name:'この家計のJSONを保存'}).click();
 const backup=JSON.parse(await readFile(await (await event).path(),'utf8'));
 expect(backup.scope).toBe('personal');
 expect(backup.transactions).toHaveLength(1);
 expect(backup.transactions[0]).toMatchObject({id:'own-expense',store:'架空本人明細',amount:1234,visibility:'private'});
 expect(backup.budget).toEqual({amount:23000,housingSupport:0});
 expect(backup.fixedCosts).toHaveLength(1);
 expect(backup.fixedCosts[0]).toMatchObject({name:'架空個人年会費',amount:6000,cycle:'annual',paymentMonth:7});
 const reads=await page.evaluate(()=>window.recurringTest.reads);
 expect(reads.filter(p=>p==='personalSettings/a/fixedCosts')).toHaveLength(2);
 expect(reads.filter(p=>p==='personalSettings/a/annualFixedCosts')).toHaveLength(2);
 const restored={...backup,fixedCosts:[...backup.fixedCosts,{id:'missing-fee',name:'架空復元会費',amount:3000,day:1,category:'other',active:true,cycle:'annual',paymentMonth:9}]};
 await page.locator('#checkLedgerBackup').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(restored))});
 const restore=page.getByRole('button',{name:'不足している固定費 1件を復元'});
 await expect(restore).toBeVisible();
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee']);
 page.once('dialog',d=>d.accept());await restore.click();
 await expect(page.locator('#backupLedgerStatus')).toContainText('固定費を1件復元しました');
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee','personalSettings/a/annualFixedCosts/missing-fee']);
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.getByText('架空復元会費',{exact:true})).toBeVisible();
 await expect(page.locator('#recurringTotals')).toContainText('9,000円');

 // Write -> read -> re-export through the same production UI against a synthetic SDK.
 // Only missing fixed-cost records are restorable; transactions and budget must stay intact.
 await page.locator('#nav [data-tab="review"]').click();
 const exportAgain=async()=>{
  page.once('dialog',d=>d.accept());
  const event=page.waitForEvent('download');
  await page.getByRole('button',{name:'この家計のJSONを保存'}).click();
  return JSON.parse(await readFile(await (await event).path(),'utf8'));
 };
 const canonical=backup=>({...backup,transactions:[...backup.transactions].sort((a,b)=>a.id.localeCompare(b.id)),fixedCosts:[...backup.fixedCosts].sort((a,b)=>a.id.localeCompare(b.id))});
 const after=await exportAgain();
 expect(canonical(after)).toEqual(canonical(restored));
 await page.locator('#checkLedgerBackup').setInputFiles({name:'roundtrip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(after))});
 await expect(page.locator('#fixedRestoreReview')).toContainText('追加 0件、競合 0件');
 await expect(page.getByRole('button',{name:/不足している固定費.*復元/})).toHaveCount(0);
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee','personalSettings/a/annualFixedCosts/missing-fee']);
 await page.locator('[data-mode="shared"]').click();
 const shared=await exportAgain();
 expect(shared.scope).toBe('shared');
 expect(shared.transactions).toHaveLength(1);
 expect(shared.transactions[0]).toMatchObject({id:'shared-expense',store:'架空共用明細',amount:4321});
 expect(shared.transactions[0]).not.toHaveProperty('visibility');
 expect(shared.budget).toEqual({amount:45000,housingSupport:0});
 expect(shared.fixedCosts.map(x=>x.id).sort()).toEqual(['fee','rent']);
 await page.locator('#checkLedgerBackup').setInputFiles({name:'wrong-scope.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(after))});
 await expect(page.locator('#backupLedgerStatus')).toContainText('現在の家計とは範囲が異なります。');
 await expect(page.locator('#fixedRestoreReview')).toBeHidden();
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual(['annualFixedCosts/fee','personalSettings/a/annualFixedCosts/missing-fee']);
});


test('ホームの年払い込み集計は明示取得のみ・失敗時は部分集計せず家計切替で破棄する',async({page})=>{
 const sdk=await readFile('tests/recurring-live-sdk-fixture.mjs','utf8');
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({contentType:'application/json',body:'{"projectId":"demo-recurring-ui"}'});
  return route.continue();
 });
 await page.goto('/');
 const card=page.locator('[data-home-section="fixed"]');
 await expect(card).toContainText('ホームは月払いのみ。');
 expect(await page.evaluate(()=>window.recurringTest.reads.filter(p=>p==='annualFixedCosts'))).toEqual([]);
 await card.getByRole('button',{name:'年払い込みの予定を取得',exact:true}).click();
 await expect(card.getByRole('alert')).toContainText('取得できません');
 await expect(card).not.toContainText('1,000円');
 await page.evaluate(()=>{window.recurringTest.failAnnual=false;window.recurringTest.reads=[]});
 await card.getByRole('button',{name:'年払い込みの予定を再試行'}).click();
 await expect(card).toContainText('年払い込み月平均');
 await expect(card).toContainText('2,000円');
 expect(await page.evaluate(()=>window.recurringTest.reads.filter(p=>p==='annualFixedCosts').length)).toBe(2);
 const month=page.locator('#month'),year=(await month.inputValue()).slice(0,4);
 await month.fill(year+'-06');
 await expect(card).toContainText('13,000円');
 expect(await page.evaluate(()=>window.recurringTest.reads.filter(p=>p==='annualFixedCosts').length)).toBe(2);
 await page.locator('[data-mode="personal"]').click();
 await expect(card).toContainText('ホームは月払いのみ。');
 await expect(card).not.toContainText('13,000円');
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual([]);
});


test('表示月以外の年払いと停止中の固定費も金額・周期・費目を確認できる',async({page})=>{
 const sdk=await readFile('tests/recurring-live-sdk-fixture.mjs','utf8');
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({contentType:'application/json',body:'{"projectId":"demo-recurring-ui"}'});
  return route.continue();
 });
 await page.setViewportSize({width:390,height:664});
 await page.goto('/?fixedDetails');
 await page.evaluate(()=>{window.recurringTest.failAnnual=false});
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.locator('#recurringTotals')).toBeVisible();
 const month=page.locator('#month'),year=(await month.inputValue()).slice(0,4);await month.fill(year+'-01');
 const annual=page.locator('article.item').filter({hasText:'架空共用年会費'});
 await expect(annual).toContainText('年払い');await expect(annual).toContainText('6月末予定（31日設定）');await expect(annual).not.toContainText('6月31日');await expect(annual).toContainText('その他');await expect(annual).toContainText('12,000円');
 const inactive=page.locator('details.fixed-inactive');await expect(inactive.locator('summary')).toContainText('2件');await inactive.locator('summary').click();
 const monthly=inactive.locator('.item').filter({hasText:'架空停止月払い'}),yearly=inactive.locator('.item').filter({hasText:'架空停止年払い'});
 await expect(monthly).toContainText('月払い ・ 毎月10日予定 ・ その他');await expect(monthly).toContainText('500円');
 await expect(yearly).toContainText('年払い ・ 2月28日予定 ・ その他');await expect(yearly).toContainText('2,400円');
 await month.fill(year+'-06');await expect(annual).toContainText(year+'-06-30');await expect(annual).not.toContainText(year+'-06-31');
 await month.fill(year+'-02');await expect(page.locator('article.item').filter({hasText:'架空月払い'})).toContainText(year+'-02-'+(Number(year)%4===0?'29':'28'));
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual([]);
});

test('固定費の保存に変更がない場合は通信せず、年払いの支払月を変えたときだけ保存する',async({page})=>{
 const sdk=await readFile('tests/recurring-live-sdk-fixture.mjs','utf8');
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'demo-recurring-ui'}});
  return route.continue();
 });
 await page.setViewportSize({width:320,height:568});
 await page.goto('/');
 await expect(page.getByText('操作対象：共用家計',{exact:true})).toBeVisible();
 await page.evaluate(()=>{window.recurringTest.failAnnual=false});
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.locator('#recurringTotals')).toBeVisible();
 const form=page.locator('#fixedForm'),save=form.locator('#fixedSave');
 const stats=()=>page.evaluate(()=>({reads:[...window.recurringTest.reads],writes:[...window.recurringTest.writes]}));
 for(const name of ['架空月払い','架空共用年会費']){
  await page.locator('article.item').filter({hasText:name}).getByRole('button',{name:'編集',exact:true}).click();
  const before=await stats();
  await form.locator('[name=name]').fill('  '+name+'　');
  await save.focus();
  await page.keyboard.press('Enter');
  expect(await stats()).toEqual(before);
  await expect(form.getByRole('status')).toHaveText('固定費に変更はありません。',{timeout:2300});
  await expect(save).toBeFocused();
  expect(await stats()).toEqual(before);
  if(name==='架空月払い'){
   const close=form.getByRole('button',{name:'閉じる',exact:true});
   await close.click();
   await expect(form).toHaveCount(0);
   await page.locator('article.item').filter({hasText:name}).getByRole('button',{name:'編集',exact:true}).click();
   await form.locator('[name=name]').fill('別の架空固定費名');
   page.once('dialog',async prompt=>{expect(prompt.message()).toContain('未保存');await prompt.dismiss()});
   await close.click();
   await expect(form.locator('[name=name]')).toHaveValue('別の架空固定費名');
   page.once('dialog',prompt=>prompt.accept());
   await close.click();
   await expect(form).toHaveCount(0);
  }
 }
 await form.getByLabel('支払月').selectOption('7');
 await expect(form.getByRole('status')).toHaveText('');
 await save.click();
 await expect(form).toHaveCount(0);
 expect((await stats()).writes).toEqual(['annualFixedCosts/fee']);
 await page.locator('article.item').filter({hasText:'架空共用年会費'}).getByRole('button',{name:'編集',exact:true}).click();
 await expect(form.getByLabel('支払月')).toHaveValue('7');
});

test('書き出し開始日時は本人・端末・家計別、失敗や取消では更新しない',async({page})=>{
 const sdk=await readFile('tests/recurring-live-sdk-fixture.mjs','utf8');
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'demo-recurring-ui'}});
  return route.continue();
 });
 await page.setViewportSize({width:320,height:568});
 await page.goto('/');
 const review=page.locator('#nav [data-tab="review"]'),label=page.locator('#backupLastStarted'),button=page.locator('#backupLedger');
 const key=scope=>'futari-backup-started-v1:a:'+scope;
 const stored=scope=>page.evaluate(k=>localStorage.getItem(k),key(scope));
 await review.click();
 await expect(label).toContainText('未記録');
 await expect(label).toContainText('保存完了は保証しません');
 page.once('dialog',d=>d.dismiss());await button.click();
 expect(await stored('shared')).toBeNull();
 page.once('dialog',d=>d.accept());await button.click();
 await expect(page.locator('#backupLedgerStatus')).toContainText('保存できませんでした');
 expect(await stored('shared')).toBeNull();
 await page.locator('[data-mode="personal"]').click();
 await expect(label).toContainText('未記録');
 const download=async()=>{page.once('dialog',d=>d.accept());const event=page.waitForEvent('download');await button.click();await event;await expect(page.locator('#backupLedgerStatus')).toContainText('JSONの保存を開始しました。')};
 await download();
 const personalStamp=await stored('personal');
 expect(personalStamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
 await expect(label).toContainText('日本時間');
 await expect(label).not.toContainText('未記録');
 expect(await stored('shared')).toBeNull();
 await page.reload();
 await expect(page.getByText('操作対象：共用家計',{exact:true})).toBeVisible();
 await review.click();
 await expect(label).toContainText('未記録');
 await page.locator('[data-mode="personal"]').click();
 await expect(label).toContainText('日本時間');
 expect(await stored('personal')).toBe(personalStamp);
 await page.locator('[data-mode="shared"]').click();
 await page.evaluate(()=>{window.recurringTest.failAnnual=false;const set=Storage.prototype.setItem;window.restoreBackupStorage=()=>{Storage.prototype.setItem=set};Storage.prototype.setItem=function(k,v){if(k.startsWith('futari-backup-started-v1:'))throw new DOMException('full','QuotaExceededError');return set.call(this,k,v)}});
 try{
  await download();
  await expect(page.locator('#backupLedgerStatus')).toContainText('最終書き出し開始日時を端末に保存できませんでした');
  await expect(label).toContainText('未記録');
  expect(await stored('shared')).toBeNull();
 }finally{await page.evaluate(()=>window.restoreBackupStorage())}
 await download();
 expect(await stored('shared')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
 expect(await stored('personal')).toBe(personalStamp);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await page.evaluate(()=>window.recurringTest.writes)).toEqual([]);
});
