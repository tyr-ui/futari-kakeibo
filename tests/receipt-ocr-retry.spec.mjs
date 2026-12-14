import {expect,test} from '@playwright/test';

test('文字認識の一時失敗後、同じ画像を選び直さず再試行できる',async({page})=>{
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/ocr/tesseract.min.js')return route.fulfill({contentType:'text/javascript',body:`
   let attempts=0;
   window.Tesseract={createWorker:async()=>{if(++attempts===1)throw Error('テスト用の一時エラー');
    return {recognize:async()=>({data:{text:'テスト用レシート\\n合計 900円'}}),terminate:async()=>{}};
   }};
  `});
  return route.continue();
 });
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#receipt-tools summary').click();
 const image=page.locator('#receiptImage'),read=page.locator('#readImage'),status=page.locator('#imageStatus');
 await image.setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 await read.click();
 await expect(status).toHaveText('テスト用の一時エラー');
 await expect(read).toBeEnabled();
 expect(await image.evaluate(el=>el.files[0]?.name)).toBe('receipt.png');
 await read.click();
 await expect(status).toContainText('文字を読み取りました');
 await expect(page.locator('#ocr')).toHaveValue('テスト用レシート\n合計 900円');
 expect(await image.evaluate(el=>el.files.length)).toBe(0);
});

test('空または金額候補のない認識結果を一度再試行し、入力は自動確定しない',async({page})=>{
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/ocr/tesseract.min.js')return route.fulfill({contentType:'text/javascript',body:`
   let workers=0;
   window.receiptPasses=[];
   window.Tesseract={createWorker:async()=>{
    const id=++workers;let mode='default';
    return {setParameters:async p=>{mode=p.tessedit_pageseg_mode},
      recognize:async()=>{window.receiptPasses.push([id,mode]);return {data:{text:id===1&&mode==='default'?'   ':id===3?'':id===4&&mode==='default'?'案内のみ':id===5?'案内だけ':'架空レシート\\n合計 900円'}}},
      terminate:async()=>{}};
   }};
  `});
  return route.continue();
 });
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#receipt-tools summary').click();
 const image=page.locator('#receiptImage'),read=page.locator('#readImage'),status=page.locator('#imageStatus'),ocr=page.locator('#ocr');
 const amount=page.locator('#entryAmount');
 const fake={name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')};
 await amount.fill('1200');
 await image.setInputFiles(fake);
 await read.click();
 await expect(ocr).toHaveValue('架空レシート\n合計 900円');
 await expect(amount).toHaveValue('1200');
 expect(await page.evaluate(()=>window.receiptPasses)).toEqual([[1,'default'],[1,'11']]);
 await ocr.fill('');
 await image.setInputFiles(fake);
 await read.click();
 await expect(ocr).toHaveValue('架空レシート\n合計 900円');
 expect(await page.evaluate(()=>window.receiptPasses)).toEqual([[1,'default'],[1,'11'],[2,'default']]);
 await ocr.fill('');
 await image.setInputFiles(fake);
 await read.click();
 await expect(status).toHaveText('文字が認識できませんでした。');
 await expect(read).toBeEnabled();
 expect(await image.evaluate(el=>el.files.length)).toBe(1);
 expect(await page.evaluate(()=>window.receiptPasses)).toEqual([[1,'default'],[1,'11'],[2,'default'],[3,'default'],[3,'11']]);
 await read.click();
 await expect(ocr).toHaveValue('架空レシート\n合計 900円');
 await ocr.fill('');
 await image.setInputFiles(fake);
 await read.click();
 await expect(status).toContainText('金額候補を特定できませんでした');
 await expect(ocr).toHaveValue('案内だけ');
 expect(await image.evaluate(el=>el.files.length)).toBe(1);
 page.once('dialog',d=>d.accept());
 await read.click();
 await expect(ocr).toHaveValue('架空レシート\n合計 900円');
 expect(await page.evaluate(()=>window.receiptPasses)).toEqual([[1,'default'],[1,'11'],[2,'default'],[3,'default'],[3,'11'],[4,'default'],[4,'11'],[5,'default'],[5,'11'],[6,'default']]);
 await expect(amount).toHaveValue('1200');
});

test('税込注記付きの支払合計は候補になり、明細金額を勝手に置き換えない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/ocr/tesseract.min.js')return route.fulfill({contentType:'text/javascript',body:
   'window.Tesseract={createWorker:async()=>({recognize:async()=>({data:{text:"税込合計 1,480円\\n値引き 200円\\nお支払 合計（税込）\\n￥１，２８０\\nお預り 2,000円"}}),terminate:async()=>{}})};'
  });
  return route.continue();
 });
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const amount=page.locator('#entryAmount');
 await amount.fill('1200');
 await page.locator('#receipt-tools summary').click();
 await page.locator('#receiptImage').setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 await page.locator('#readImage').click();
 await expect(page.locator('#imageStatus')).toContainText('文字を読み取りました');
 await expect(amount).toHaveValue('1200');
 const parse=page.locator('#parse');
 page.once('dialog',async dialog=>{expect(dialog.message()).toContain('1,200円 → 1,280円');await dialog.dismiss()});
 await parse.click();
 await expect(amount).toHaveValue('1200');
 page.once('dialog',dialog=>dialog.accept());
 await parse.click();
 await expect(amount).toHaveValue('1280');
 await expect(page.locator('#entry')).toBeVisible();
});

for(const width of [320,390])test(`認識中の手入力を元の文字に戻しても遅いOCR結果で上書きしない（${width}px）`,async({page})=>{
 await page.setViewportSize({width,height:700});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178')return route.abort();
  if(url.pathname==='/ocr/tesseract.min.js')return route.fulfill({contentType:'text/javascript',body:
   'window.Tesseract={createWorker:async()=>({recognize:()=>new Promise(resolve=>{window.finishReceipt=()=>resolve({data:{text:"架空レシート\\n合計 900円"}})}),terminate:async()=>{}})};'
  });
  return route.continue();
 });
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#receipt-tools summary').click();
 const ocr=page.locator('#ocr'),read=page.locator('#readImage');
 const image=page.locator('#receiptImage'),amount=page.locator('#entryAmount');
 await amount.fill('1200');
 await ocr.fill('残したい手入力');
 await image.setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 page.once('dialog',dialog=>dialog.accept());
 await read.click();
 await page.waitForFunction(()=>typeof window.finishReceipt==='function');
 await ocr.fill('途中の変更');
 await ocr.fill('残したい手入力');
 await page.evaluate(()=>window.finishReceipt());
 await expect(read).toBeEnabled();
 await expect(ocr).toHaveValue('残したい手入力',{timeout:1500});
 await expect(page.locator('#imageStatus')).toContainText('上書きしませんでした');
 await expect(amount).toHaveValue('1200');
 expect(await image.evaluate(el=>el.files.length)).toBe(1);
});
