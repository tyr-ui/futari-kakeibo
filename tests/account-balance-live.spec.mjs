import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
test.beforeEach(async({page})=>{
 const app=await readFile('public/app.mjs','utf8'),sdk=await readFile('tests/account-balance-live-sdk-fixture.mjs','utf8');
 expect(app.split('const accountBalanceEnabled=true;')).toHaveLength(2);
 await page.clock.setFixedTime(new Date('2026-12-09T03:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:sdk});
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({contentType:'application/json',body:'{"projectId":"demo-balance-ui"}'});
  return route.continue();
 });
 await page.goto('/');
 await page.locator('#nav [data-tab="review"]').click();
});
const panel=page=>page.locator('#accountBalancePanel');
async function load(page,amount){
 await panel(page).getByRole('button',{name:'今日の推定残高を取得'}).click();
 await expect(page.locator('#balanceReadResult')).toBeVisible();
 await expect(page.locator('#balanceReadResult dl dd').first()).toHaveText(amount);
}
async function correction(page,store='架空共用入金'){
 await page.getByText('照合済み取引を訂正（1件）',{exact:true}).click();
 const choice=page.getByLabel(store+'の照合結果を訂正',{exact:true});
 await expect(choice).toHaveValue('in');
 const section=choice.locator('xpath=ancestor::section[1]');
 const save=section.getByRole('button',{name:'訂正を保存',exact:true});
 await expect(save).toBeDisabled();
 await choice.selectOption('none');
 return {choice,section,save};
}
test('取消と保存失敗で元明細を維持し、明示再試行で照合結果だけ訂正する',async({page})=>{
 await load(page,'105,000円');
 const {choice,section,save}=await correction(page);
 const source=await page.evaluate(()=>window.balanceTest.record('transactions/shared-income'));
 page.once('dialog',d=>d.dismiss());await save.click();
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 await expect(choice).toHaveValue('none');
 await page.evaluate(()=>{window.balanceTest.failWrite=true});
 page.once('dialog',d=>d.accept());await save.click();
 await expect(section.getByRole('status')).toContainText('訂正できませんでした');
 await expect(choice).toHaveValue('none');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 page.once('dialog',d=>d.accept());await save.click();
 await expect(page.locator('#balanceReadStatus')).toContainText('照合結果を訂正しました');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual(['accountBalances/shared/reviews/shared-income']);
 expect(await page.evaluate(()=>window.balanceTest.record('transactions/shared-income'))).toEqual(source);
 await load(page,'100,000円');
 await page.getByText('照合済み取引を訂正（1件）',{exact:true}).click();
 await expect(page.getByLabel('架空共用入金の照合結果を訂正')).toHaveValue('none');
});
test('別端末が照合を更新したら再取得時とトランザクション時の両方で拒否する',async({page})=>{
 await load(page,'105,000円');
 let form=await correction(page);
 await page.evaluate(()=>window.balanceTest.changeReview('shared'));
 page.once('dialog',d=>d.accept());await form.save.click();
 await expect(form.section.getByRole('status')).toContainText('訂正できませんでした');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 page.once('dialog',d=>d.accept());await load(page,'105,000円');form=await correction(page);
 await page.evaluate(()=>{window.balanceTest.changeOnTransaction=true});
 page.once('dialog',d=>d.accept());await form.save.click();
 await expect(form.section.getByRole('status')).toContainText('訂正できませんでした');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
});
test('個人家計へ切り替えたら共用の候補を破棄し本人の照合だけ訂正する',async({page})=>{
 await load(page,'105,000円');await correction(page);
 page.once('dialog',d=>d.accept());await page.locator('[data-mode="personal"]').click();
 await expect(panel(page)).toContainText('本人の口座');
 await expect(page.getByLabel('架空共用入金の照合結果を訂正')).toHaveCount(0);
 await load(page,'203,000円');const form=await correction(page,'架空本人入金');
 page.once('dialog',d=>d.accept());await form.save.click();
 await expect(page.locator('#balanceReadStatus')).toContainText('照合結果を訂正しました');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual(['personalSettings/a/accountBalances/current/reviews/private-income']);
 await load(page,'200,000円');
});


test('基準残高の当日設定を拒否し、保存失敗時の入力保持と基準・履歴の同時保存を確認する',async({page})=>{
 await load(page,'105,000円');
 await panel(page).locator('#baselineOpen').click();
 const form=page.locator('#baselineForm'),date=form.locator('#baselineDate'),amount=form.locator('#baselineAmount');
 await expect(date).toHaveValue('2026-12-07');await expect(date).toHaveAttribute('max','2026-12-08');
 await expect(amount).toHaveValue('100000');
 await date.fill('2026-12-09');await amount.fill('110000');
 expect(await date.evaluate(el=>el.validity.rangeOverflow)).toBe(true);
 await form.getByRole('button',{name:'基準残高を保存'}).click();
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 await date.fill('2026-12-08');
 const save=form.getByRole('button',{name:'基準残高を保存'});
 page.once('dialog',d=>d.dismiss());await save.click();
 await expect(amount).toHaveValue('110000');expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 await expect(page.locator('#balanceReadResult')).toBeVisible();
 await page.evaluate(()=>{window.balanceTest.failWrite=true});
 page.once('dialog',d=>d.accept());await save.click();
 await expect(form.locator('#baselineError')).toContainText('保存できませんでした');await expect(amount).toHaveValue('110000');await expect(date).toHaveValue('2026-12-08');
 await expect(page.locator('#balanceReadResult')).toBeHidden();
 await expect(page.locator('#balanceReadStatus')).toContainText('推定残高を取得し直してください');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 page.once('dialog',d=>d.accept());await save.click();
 await expect(page.locator('#balanceReadStatus')).toContainText('基準残高を保存しました');
 const stored=await page.evaluate(()=>({writes:window.balanceTest.writes,baseline:window.balanceTest.record('accountBalances/shared'),history:window.balanceTest.record('accountBalances/shared/history/r2'),personal:window.balanceTest.record('personalSettings/a/accountBalances/current')}));
 expect(stored.writes).toEqual(['accountBalances/shared','accountBalances/shared/history/r2']);
 expect(stored.baseline).toMatchObject({scope:'shared',date:'2026-12-08',balance:110000,revision:2,historyId:'r2'});
 expect(stored.history).toMatchObject({operation:'reconcile',revision:2,previous:{date:'2026-12-07',balance:100000},next:{date:'2026-12-08',balance:110000}});
 expect(stored.personal).toMatchObject({balance:200000,revision:1});
});

test('残高履歴を本人・共用別に出力し、形式確認で書き込まない',async({page})=>{
 const exportArchive=async(scope)=>{
  const p=panel(page);
  await p.getByText('残高の履歴バックアップ',{exact:true}).click();
  const button=p.getByRole('button',{name:'残高履歴をJSONに保存'});
  page.once('dialog',d=>d.dismiss());await button.click();
  expect(await page.evaluate(()=>window.balanceTest.reads.filter(p=>p.endsWith('/history')))).toHaveLength(scope==='shared'?0:1);
  const pending=page.waitForEvent('download');page.once('dialog',d=>d.accept());await button.click();
  const download=await pending;expect(download.suggestedFilename()).toBe('kakeibo-balance-'+scope+'-2026-12-09.json');
  const text=await readFile(await download.path(),'utf8'),a=JSON.parse(text);
  expect(a.format).toBe('futari-balance-archive-v2');
  expect(a.baselineArchive.scope).toBe(scope);
  expect(a.baselineArchive.history).toHaveLength(1);
  expect(a.reviews).toHaveLength(1);
  expect(a.reviews[0].id).toBe(scope==='shared'?'shared-income':'private-income');
  const file=p.locator('#balanceArchiveFile');
  await file.setInputFiles({name:'sample.json',mimeType:'application/json',buffer:Buffer.from(text)});
  await expect(p.locator('#balanceArchiveStatus')).toContainText('形式確認済み');
  return text;
 };
 const sharedText=await exportArchive('shared');
 await page.locator('[data-mode="personal"]').click();
 await expect(panel(page)).toContainText('本人の口座');
 await exportArchive('personal');
 await panel(page).locator('#balanceArchiveFile').setInputFiles({name:'wrong.json',mimeType:'application/json',buffer:Buffer.from(sharedText)});
 await expect(panel(page).locator('#balanceArchiveStatus')).toContainText('家計の範囲・本人');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
});

test('空の口座の復旧候補を明示確認し、基準残高だけを設定する',async({page})=>{
 const p=panel(page);
 await p.getByText('残高の履歴バックアップ',{exact:true}).click();
 const pending=page.waitForEvent('download');page.once('dialog',d=>d.accept());await p.getByRole('button',{name:'残高履歴をJSONに保存'}).click();
 const text=await readFile(await (await pending).path(),'utf8');
 const choose=()=>p.locator('#balanceArchiveFile').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(text)});
 const preview=p.getByRole('button',{name:'基準残高の復旧候補を確認'}),save=p.getByRole('button',{name:'この基準残高を設定'});
 await choose();await preview.click();await expect(p.locator('#balanceArchiveStatus')).toContainText('既存の基準残高は上書きしません');
 await expect(save).toHaveCount(0);
 await page.evaluate(()=>window.balanceTest.clearBalance('shared'));
 await choose();await preview.click();await expect(p.locator('#balanceRecoveryPreview')).toContainText('2026-12-07 終了時点 100,000円');
 await expect(save).toBeVisible();
 page.once('dialog',d=>d.dismiss());await save.click();
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 page.once('dialog',d=>d.accept());await save.click();
 await expect(p.locator('#balanceArchiveStatus')).toContainText('基準残高を設定しました');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual(['accountBalances/shared','accountBalances/shared/history/r1']);
 const result=await page.evaluate(()=>({base:window.balanceTest.record('accountBalances/shared'),personal:window.balanceTest.record('personalSettings/a/accountBalances/current')}));
 expect(result.base).toMatchObject({revision:1,balance:100000});
 expect(result.personal).toMatchObject({revision:1,balance:200000});
});

test('復旧候補の確認後に基準残高が別操作で設定された場合は上書きせず再取得を案内する',async({page})=>{
 const p=panel(page);
 await p.getByText('残高の履歴バックアップ',{exact:true}).click();
 const pending=page.waitForEvent('download');page.once('dialog',d=>d.accept());await p.getByRole('button',{name:'残高履歴をJSONに保存'}).click();
 const text=await readFile(await (await pending).path(),'utf8');
 await page.evaluate(()=>window.balanceTest.clearBalance('shared'));
 await p.locator('#balanceArchiveFile').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(text)});
 await p.getByRole('button',{name:'基準残高の復旧候補を確認'}).click();
 const save=p.getByRole('button',{name:'この基準残高を設定'});
 await expect(save).toBeVisible();
 await p.locator('#baselineOpen').click();
 await p.locator('#baselineDate').fill('2026-12-08');
 await p.locator('#baselineAmount').fill('123000');
 await save.click();
 await expect(p.locator('#balanceArchiveStatus')).toContainText('編集中の基準残高');
 await expect(p.locator('#baselineAmount')).toHaveValue('123000');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
 page.once('dialog',d=>d.accept());await p.getByRole('button',{name:'基準残高を保存'}).click();
 await expect(p.locator('#balanceReadStatus')).toContainText('基準残高を保存しました');
 await load(page,'123,000円');
 page.once('dialog',d=>d.accept());await save.click();
 await expect(p.locator('#balanceArchiveStatus')).toContainText('現在の基準残高を取得し直してください');
 await expect(p.locator('#balanceReadResult')).toBeHidden();
 await expect(save).toHaveCount(0);
 const actual=await page.evaluate(()=>({writes:window.balanceTest.writes,base:window.balanceTest.record('accountBalances/shared')}));
 expect(actual.writes).toEqual(['accountBalances/shared','accountBalances/shared/history/r1']);
 expect(actual.base).toMatchObject({revision:1,balance:123000,date:'2026-12-08'});
});

test('初回利用時は未設定残高を0円と表示せず、基準残高の登録手順を案内する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.evaluate(()=>window.balanceTest.clearBalance('shared'));
 const p=panel(page);
 await expect(p.getByText('初めて使う場合は',{exact:false})).toBeVisible();
 await p.locator('#balanceRead').click();
 await expect(p.locator('#balanceReadStatus')).toContainText('基準残高が未設定です。0円としては扱いません');
 await expect(p.locator('#balanceReadResult')).toBeHidden();
 await p.locator('#baselineOpen').click();
 await expect(p.locator('#baselineDate')).toHaveValue('2026-12-08');
 await expect(p.locator('#baselineAmount')).toHaveValue('');
 await p.locator('#baselineAmount').fill('0');
 page.once('dialog',d=>d.accept());await p.getByRole('button',{name:'基準残高を保存'}).click();
 await expect(p.locator('#balanceReadStatus')).toContainText('基準残高を保存しました');
 await load(page,'0円');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual(['accountBalances/shared','accountBalances/shared/history/r1']);
});

test('ホームから推定残高へ直接移動し、明示取得前に残高を読まない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.locator('#nav [data-tab="home"]').click();
 const reads=()=>page.evaluate(()=>window.balanceTest.reads.filter(p=>p.includes('accountBalances')).length);
 const before=await reads();
 await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(panel(page)).toBeVisible();
 await expect(panel(page).locator('#balanceRead')).toBeFocused();
 await expect(panel(page).locator('#balanceReadStatus')).toHaveText('まだ取得していません。');
 expect(await reads()).toBe(before);
 await load(page,'105,000円');
 await page.locator('[data-mode="personal"]').click();
 await page.locator('#nav [data-tab="home"]').click();
 const personalBefore=await reads();
 await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(panel(page)).toContainText('本人の口座');
 await expect(panel(page).locator('#balanceRead')).toBeFocused();
 expect(await reads()).toBe(personalBefore);
 await load(page,'203,000円');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
});

test('未保存の残高照合は移動・再取得を取り消して保持でき、承認時だけ破棄する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await load(page,'105,000円');
 const {choice}=await correction(page);
 const mode=page.locator('[data-mode="personal"]');
 const read=panel(page).locator('#balanceRead');
 const reads=await page.evaluate(()=>window.balanceTest.reads.length);
 page.once('dialog',async d=>{expect(d.message()).toContain('未保存');await d.dismiss()});await mode.click();
 await expect(panel(page)).toContainText('共通口座');
 await expect(choice).toHaveValue('none');
 page.once('dialog',async d=>{expect(d.message()).toContain('未保存');await d.dismiss()});await read.click();
 await expect(choice).toHaveValue('none');
 expect(await page.evaluate(()=>window.balanceTest.reads.length)).toBe(reads);
 page.once('dialog',d=>d.accept());await load(page,'105,000円');
 await page.getByText('照合済み取引を訂正（1件）',{exact:true}).click();
 await expect(choice).toHaveValue('in');
 await mode.click();
 await expect(panel(page)).toContainText('本人の口座');
 expect(await page.evaluate(()=>window.balanceTest.writes)).toEqual([]);
});
