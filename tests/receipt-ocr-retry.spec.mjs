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
