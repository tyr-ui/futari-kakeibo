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
 await expect(form.locator('#formError')).toContainText('費目内訳の合計');
 await expect(status).toContainText('端末内で読み取り中');
 await expect(cancel).toBeVisible();
 await page.evaluate(()=>window.finishReceiptOcr());
 await expect(form.locator('#ocr')).toHaveValue('継続した読み取り結果');
 await expect(form).toBeVisible();
});
