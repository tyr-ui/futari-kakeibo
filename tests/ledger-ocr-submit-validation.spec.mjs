import {expect,test} from '@playwright/test';

test('登録内容の入力エラーが出ても進行中の画像読み取りを中止しない',async({page})=>{
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/ocr/tesseract.min.js')return route.fulfill({contentType:'text/javascript',body:`
   window.Tesseract={createWorker:async()=>({
    recognize:()=>new Promise(resolve=>{window.finishReceiptOcr=()=>resolve({data:{text:'継続した読み取り結果'}})}),
    terminate:async()=>{}
   })};
  `});
  return route.continue();
 });
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('[name="store"]').fill('架空の買物');
 await form.locator('[name="amount"]').fill('900');
 await form.locator('#receipt-tools summary').click();
 const image=form.locator('#receiptImage'),status=form.locator('#imageStatus'),cancel=form.locator('#cancelImage');
 await image.setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 await form.locator('#readImage').click();
 await page.waitForFunction(()=>typeof window.finishReceiptOcr==='function');
 await form.locator('#save').click();
 await expect(form.locator('#entryCategoryError')).toHaveText('費目を選択してください');
 await expect(form.locator('#single')).toBeFocused();
 await expect(form.locator('#single')).toHaveAttribute('aria-invalid','true');
 await expect(status).toContainText('端末内で読み取り中');
 await expect(cancel).toBeVisible();
 // A valid save still requires permission to interrupt the in-flight OCR.
 await form.locator('#single').selectOption('unknown');
 await expect(form.locator('#entryCategoryError')).toBeHidden();
 page.once('dialog',async dialog=>{expect(dialog.message()).toContain('画像の読み取り中');await dialog.dismiss()});
 await form.locator('#save').click();
 await expect(form.locator('#formError')).toContainText('画像の読み取りは継続しています');
 await expect(cancel).toBeVisible();
 await expect(form.locator('[name="p_unknown"]')).toHaveValue('900');
 await page.evaluate(()=>window.finishReceiptOcr());
 await expect(form.locator('#ocr')).toHaveValue('継続した読み取り結果');
 await expect(form).toBeVisible();
});


test('未反映の商品候補がある明細は保存前に確認し、取消で候補と内訳を保持する',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('[name="store"]').fill('架空の候補確認店');
 await form.locator('[name="amount"]').fill('900');
 await form.locator('#single').selectOption('unknown');
 await form.locator('#receipt-tools summary').click();
 await form.locator('#ocr').fill('牛乳 215円\n洗剤 398円');
 await form.locator('#reviewItems').click();
 const panel=form.locator('#receiptReview');
 await panel.getByRole('checkbox',{name:'牛乳',exact:true}).check();
 await panel.getByLabel('1番 商品の税込金額').fill('220');
 page.once('dialog',async dialog=>{expect(dialog.message()).toContain('未反映の入力');await dialog.dismiss()});
 await form.locator('#save').click();
 await expect(form.locator('#formError')).toContainText('保存を取り消しました');
 await expect(panel.getByRole('checkbox',{name:'牛乳',exact:true})).toBeChecked();
 await expect(panel.getByLabel('1番 商品の税込金額')).toHaveValue('220');
 await expect(form.locator('[name="p_unknown"]')).toHaveValue('900');
 page.once('dialog',dialog=>dialog.accept());
 await panel.getByRole('button',{name:'選択した商品を内訳に反映'}).click();
 await expect(form.locator('[name="p_food"]')).toHaveValue('220');
 await expect(form.locator('[name="p_unknown"]')).toHaveValue('680');
 await expect(panel).toBeHidden();
 await form.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#results [data-edit]').filter({hasText:'架空の候補確認店'})).toHaveCount(1);
});

test('レシートのお支払合計だけを候補にし、入力済み金額は確認してから変える',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 const amount=form.locator('[name="amount"]');
 await amount.fill('1550');
 await form.locator('#single').selectOption('food');
 await form.locator('#receipt-tools summary').click();
 await form.locator('#ocr').fill('お支払い合計：\n￥１，２８０\n消費税合計 116円\nお預り 2,000円\nお釣り 720円');
 const parse=form.locator('#parse');
 const pending=page.waitForEvent('dialog',{timeout:2500});
 await Promise.all([parse.click(),pending.then(async d=>{expect(d.message()).toContain('1,550円 → 1,280円');await d.dismiss()})]);
 await expect(amount).toHaveValue('1550');
 await expect(form.locator('[name="p_food"]')).toHaveValue('1550');
 page.once('dialog',d=>d.accept());
 await parse.click();
 await expect(amount).toHaveValue('1280');
 await expect(form.locator('[name="p_food"]')).toHaveValue('1280');
 await expect(form).toBeVisible();
});


test('合計候補の結果を取得ボタン直後で区別し入力済み金額を保護する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:650});
  await page.goto('/?demo');
  await page.locator('#nav [data-tab="add"]').click();
  const form=page.locator('#entry'),amount=form.locator('[name="amount"]');
  await amount.fill('900');
  await form.locator('#receipt-tools summary').click();
  const raw=form.locator('#ocr'),parse=form.locator('#parse'),status=form.locator('#receiptParseStatus');
  await raw.fill('牛乳 215円');await parse.click();
  await expect(status).toContainText('有効な合計候補が見つかりませんでした');
  await expect(amount).toHaveValue('900');
  await raw.fill('合計 1,280円\nお支払金額 980円');
  await expect(status).toBeHidden();await parse.click();
  await expect(status).toContainText('異なる有効な合計候補が複数あります');
  await expect(amount).toHaveValue('900');
  expect(await status.evaluate(el=>el.previousElementSibling?.id)).toBe('parse');
  for(const invalid of ['0','100000001']){
   await raw.fill('合計 '+invalid+'円\nお支払金額 900円');await parse.click();
   await expect(status).toContainText('有効な合計候補と範囲外の金額が混在しています');
   await expect(amount).toHaveValue('900');
   await raw.fill('合計 '+invalid+'円');await parse.click();
   await expect(status).toContainText('合計候補が有効な金額の範囲外です');
   await expect(amount).toHaveValue('900');
  }
  await raw.fill('合計 900円');await parse.click();
  await expect(status).toContainText('合計の候補を入力しました');
  await expect(amount).toHaveValue('900');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
