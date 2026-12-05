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
  await input.fill(data.date+'\n合計 '+data.receiptTotal+'円\n'+prefix+JSON.stringify(data));
  page.once('dialog',d=>d.accept());
  await page.locator('#mealLifeImport').click();
 };
 await transfer('NewLife purchase v1 ',{version:1,currency:'JPY',date:month+'-12',store:'ニトリ',receiptTotal:9500,category:'furniture'});
 await expect(page.locator('#entryCandidates button').filter({hasText:'ニトリ'})).toContainText('連携内容と一致（同じ取引か要確認）');
 const furnitureCandidate=page.locator('#entryCandidates button').filter({hasText:'ニトリ'});
 const original=await input.inputValue();
 await page.locator('#entryStore').fill('別の架空店舗');
 await expect(furnitureCandidate).toBeVisible();
 await expect(furnitureCandidate).not.toContainText('連携内容と一致');
 await page.locator('#entryStore').fill('ニトリ');
 await expect(furnitureCandidate).toContainText('連携内容と一致');
 await input.fill('別のレシート');
 await expect(furnitureCandidate).toBeVisible();
 await expect(furnitureCandidate).not.toContainText('連携内容と一致');
 await input.fill(original);
 await expect(furnitureCandidate).toContainText('連携内容と一致');
 await transfer('MealLife receipt v1 ',{version:1,currency:'JPY',date:month+'-20',store:'サミット',receiptTotal:42000,foodSubtotal:42000});
 await expect(page.locator('#entryCandidates button').filter({hasText:'サミット'})).toContainText('連携内容と一致（同じ取引か要確認）');
 await transfer('MealLife receipt v1 ',{version:1,currency:'JPY',date:month+'-24',store:'西友',receiptTotal:4280,foodSubtotal:4280});
 const candidate=page.locator('#entryCandidates button').filter({hasText:'西友'});
 await expect(candidate).toBeVisible();await expect(candidate).not.toContainText('連携内容と一致');
 await expect(page.locator('#formError')).toContainText('未保存');
});

test('献立連携では分類済み食費を勝手に未分類へ戻さない',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const month=(await page.locator('#entryDate').inputValue()).slice(0,7);
 await page.locator('#entryDate').fill(month+'-20');
 await page.locator('#entryStore').fill('サミット');
 await page.locator('#entryAmount').fill('42000');
 const candidate=page.locator('#entryCandidates button').filter({hasText:'サミット'});
 await expect(candidate).toBeVisible();
 page.once('dialog',d=>d.accept());
 await candidate.click();
 await expect(page.getByRole('heading',{name:'明細を確認・修正'})).toBeVisible();
 const food=page.locator('#entry [name="p_food"]'),unknown=page.locator('#entry [name="p_unknown"]');
 const beforeFood=await food.inputValue(),beforeUnknown=await unknown.inputValue();
 expect(Number(beforeFood)).toBeGreaterThan(1);
 if(!await page.locator('#receipt-tools').evaluate(el=>el.open))await page.locator('#receipt-tools summary').click();
 const p={version:1,currency:'JPY',date:month+'-20',store:'サミット',receiptTotal:42000,foodSubtotal:Number(beforeFood)-1};
 await page.locator('#ocr').fill(p.date+'\n合計 '+p.receiptTotal+'円\nMealLife receipt v1 '+JSON.stringify(p));
 await page.locator('#mealLifeImport').click();
 await expect(page.locator('#formError')).toContainText('既存の食費を減額');
 await expect(food).toHaveValue(beforeFood);
 await expect(unknown).toHaveValue(beforeUnknown);
});


test('固定の連携受付リンクで共通家計のレシート欄だけを開く',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.addInitScript(()=>{window.clipboardReads=0;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>{window.clipboardReads++;return 'unexpected'}}})});
 await page.goto('/?demo#receipt-import');
 await expect(page.getByRole('heading',{name:'取引を登録',exact:true})).toBeVisible();
 await expect(page.locator('[data-mode="shared"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#receipt-tools')).toHaveAttribute('open','');
 await expect(page.locator('#ocr')).toHaveValue('');
 const order=await page.locator('#receipt-tools').evaluate(el=>Array.from(el.querySelectorAll('button,textarea,input')).map(node=>node.id));
 expect(order.slice(0,4)).toEqual(['pasteHandoff','ocr','mealLifeImport','receiptImage']);
 expect(await page.evaluate(()=>window.clipboardReads)).toBe(0);
 expect(new URL(page.url()).hash).toBe('');
 await page.locator('#nav [data-tab="home"]').click();
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.locator('#receipt-tools')).not.toHaveAttribute('open','');
 // A fragment-only navigation keeps the existing document and its active tab.
 await page.goto('/?demo#receipt-import-extra');
 await expect(page.locator('#nav [data-tab="add"]')).toHaveAttribute('aria-current','page');
 // A fresh document must also ignore an unrecognized marker.
 await page.reload();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
 await expect(page.locator('#entry')).toHaveCount(0);
});


test('明示操作の連携貼り付けは確認前の明細を変更せず、失敗・競合時は原文を保持する',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.addInitScript(()=>{
  window.reads=0;window.clipboardValue='';window.clipboardMode='ok';
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>{
   window.reads++;
   if(window.clipboardMode==='denied')throw Error('denied');
   if(window.clipboardMode==='pending')return new Promise(resolve=>{window.finishPaste=resolve});
   return window.clipboardValue;
  }}})
 });
 await page.goto('/?demo#receipt-import');
 const button=page.locator('#pasteHandoff'),status=page.locator('#pasteHandoffStatus'),ocr=page.locator('#ocr'),amount=page.locator('#entryAmount'),store=page.locator('#entryStore');
 const month=(await page.locator('#entryDate').inputValue()).slice(0,7);
 const data={version:1,currency:'JPY',date:month+'-12',store:'架空店舗',receiptTotal:9500,category:'furniture'};
 const value=data.date+'\n合計 9500円\nNewLife purchase v1 '+JSON.stringify(data);
 await page.evaluate(v=>window.clipboardValue=v,value);
 expect(await page.evaluate(()=>window.reads)).toBe(0);
 await amount.fill('1234');
 await store.fill('入力中の店舗');
 await button.click();
 await expect(ocr).toHaveValue(value);
 await expect(status).toContainText('まだ明細には反映していません');
 await expect(amount).toHaveValue('1234');
 await expect(store).toHaveValue('入力中の店舗');
 await page.evaluate(()=>window.clipboardValue='連携形式ではない文字');
 await button.click();
 await expect(status).toContainText('手動で貼り付けてください');
 await expect(ocr).toHaveValue(value);
 await page.evaluate(()=>window.clipboardMode='denied');
 await button.click();
 await expect(status).toContainText('手動で貼り付けてください');
 await expect(ocr).toHaveValue(value);
 await page.evaluate(()=>window.clipboardMode='pending');
 await button.click();
 await expect.poll(()=>page.evaluate(()=>typeof window.finishPaste)).toBe('function');
 await ocr.fill('編集中の認識文字');
 await page.evaluate(v=>window.finishPaste(v),value);
 await expect(status).toContainText('現在の内容を保持しました');
 await expect(ocr).toHaveValue('編集中の認識文字');
 await page.evaluate(v=>{window.clipboardValue=v;window.clipboardMode='ok'},value);
 page.once('dialog',d=>d.dismiss());
 await button.click();
 await expect(ocr).toHaveValue('編集中の認識文字');
 page.once('dialog',d=>d.accept());
 await button.click();
 await expect(ocr).toHaveValue(value);
 await expect(amount).toHaveValue('1234');
 page.once('dialog',d=>d.accept());
 await page.locator('[data-mode="personal"]').click();
 await page.locator('#nav [data-tab="add"]').click();
 await expect(button).toHaveCount(0);
 await expect(page.locator('#mealLifeImport')).toHaveCount(0);
 const personalOrder=await page.locator('#receipt-tools').evaluate(el=>Array.from(el.querySelectorAll('button,textarea,input')).map(node=>node.id));
 expect(personalOrder.indexOf('receiptImage')).toBeLessThan(personalOrder.indexOf('ocr'));
});
