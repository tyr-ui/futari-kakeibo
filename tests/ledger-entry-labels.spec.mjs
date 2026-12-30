import {expect,test} from '@playwright/test';

test('登録の詳細欄を表示ラベルで検索・操作できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 const add=page.locator('#nav [data-tab="add"]');
 await add.click();
 const entry=page.locator('#entry');
 await entry.locator('#entryDetails > summary').click();
 for(const [label,name] of [['取引区分','kind'],['支払い方法（任意）','paymentMethod'],['確認状態','status'],['メモ（任意）','note']]){
  await expect(entry.getByLabel(label,{exact:true})).toHaveAttribute('name',name);
 }
 await entry.getByText('メモ（任意）',{exact:true}).click();
 await expect(entry.getByLabel('メモ（任意）',{exact:true})).toBeFocused();
 await entry.locator('#receipt-tools summary').click();
 await entry.getByText('認識テキスト・アプリ連携データ',{exact:true}).click();
 await expect(entry.getByLabel('認識テキスト・アプリ連携データ',{exact:true})).toBeFocused();
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await add.click();
 await expect(entry.getByLabel('この明細の公開範囲',{exact:true})).toHaveValue('shared');
});


test('明細の店名・メモの前後空白だけでは未保存警告を出さず実変更は保持する',async({page})=>{
 for(const [scope,width] of [['shared',320],['personal',390]]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1');
  if(scope==='personal')await page.getByRole('button',{name:'個人家計',exact:true}).click();
  const nav=page.locator('#nav'),home=nav.locator('[data-tab="home"]'),list=nav.locator('[data-tab="list"]'),add=nav.locator('[data-tab="add"]');
  await add.click();
  const form=page.locator('#entry'),store=form.locator('[name="store"]'),note=form.locator('[name="note"]');
  await store.fill('架空の空白確認店');await note.fill('架空のメモ');await form.locator('[name="amount"]').fill('913');await form.locator('#single').selectOption('unknown');
  await form.locator('#save').click();
  const row=page.locator('#results [data-edit]').filter({hasText:'架空の空白確認店'});
  await expect(row).toHaveCount(1);await row.click();await page.locator('#beginEntryEdit').click();
  await store.fill(' 　架空の空白確認店　 ');await note.fill('　 架空のメモ 　');
  const unexpected=[];const dismiss=async d=>{unexpected.push(d.message());await d.dismiss()};
  page.on('dialog',dismiss);await home.click();page.off('dialog',dismiss);
  expect(unexpected).toEqual([]);await expect(form).toHaveCount(0);
  await list.click();await row.click();await page.locator('#beginEntryEdit').click();await expect(store).toHaveValue('架空の空白確認店');await expect(note).toHaveValue('架空のメモ');
  await note.fill('架空の 変更メモ');
  await home.click();await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
  await expect(note).toHaveValue('架空の 変更メモ');
  await home.click();await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();await add.click();
  await store.fill(' 　');await form.locator('[name="amount"]').fill('913');await form.locator('#single').selectOption('unknown');
  await form.locator('#save').click();
  await expect(form.locator('#formError')).toContainText('店舗・支払先・入金元は空白だけでは登録できません');
  await expect(form).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});

test('取引登録は基本項目を先に表示し、低頻度項目を折りたたむ',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 for(const [scope,width] of [['shared',320],['personal',390]]){
  await page.setViewportSize({width,height:664});
  await page.goto('/?demo=1');
  if(scope==='personal')await page.getByRole('button',{name:'個人家計',exact:true}).click();
  await page.locator('#nav [data-tab="add"]').click();
  const form=page.locator('#entry');
  await expect(form.locator('#entryAmount')).toBeVisible();
  await expect(form.locator('#entryStore')).toBeVisible();
  await expect(form.locator('#entryDate')).toBeVisible();
  await expect(form.locator('#single')).toBeVisible();
  await expect(form.locator('#entryPaymentMethod')).toBeVisible();
  await expect(form.locator('#entryKind')).toBeVisible();
  await expect(form.locator('#entryNote')).toBeVisible();
  await expect(form.locator('#receipt-tools')).not.toHaveJSProperty('open',true);
  await expect(form.locator('#entryDetails')).not.toHaveJSProperty('open',true);
  if(scope==='personal')await expect(form.locator('#entryVisibility')).toBeVisible();
  // 基本項目が折りたたみ項目より前に並んでいること
  const orderOk=await form.evaluate(el=>{
   const amount=el.querySelector('#entryAmount');
   const note=el.querySelector('#entryNote');
   const receipt=el.querySelector('#receipt-tools');
   const details=el.querySelector('#entryDetails');
   return Boolean((amount.compareDocumentPosition(note)&Node.DOCUMENT_POSITION_FOLLOWING)&&(note.compareDocumentPosition(receipt)&Node.DOCUMENT_POSITION_FOLLOWING)&&(receipt.compareDocumentPosition(details)&Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(orderOk).toBe(true);
  // 保存ボタンが画面内に見え、下部ナビに重ならない
  const saveBox=await form.locator('#save').boundingBox();
  const navBox=await page.locator('#nav').boundingBox();
  expect(saveBox.y).toBeGreaterThanOrEqual(0);
  expect(saveBox.y+saveBox.height).toBeLessThanOrEqual(navBox.y+1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  // 詳細設定を開くと既存項目がすべて使える
  await form.locator('#entryDetails > summary').click();
  await expect(form.locator('#entryStatus')).toBeVisible();
  await expect(form.locator('#splitDetails')).toBeVisible();
  if(scope==='personal')await expect(form.locator('#entryVisibility')).toBeVisible();
  else await expect(form.locator('input[name="remember"]')).toBeVisible();
 }
});
