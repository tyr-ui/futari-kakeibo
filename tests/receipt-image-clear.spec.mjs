import {expect,test} from '@playwright/test';

test('レシート画像だけを解除して、入力中の文字や金額を保持できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 const amount=page.locator('#entry [name="amount"]');
 await amount.fill('900');
 await page.locator('#receipt-tools summary').click();
 const ocr=page.locator('#ocr'),image=page.locator('#receiptImage');
 const clear=page.getByRole('button',{name:'画像の選択を解除',exact:true});
 await ocr.fill('貼り付けたレシート文字');
 await expect(clear).toBeHidden();
 const fake={name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')};
 await image.setInputFiles(fake);
 await expect(clear).toBeVisible();
 await clear.click();
 expect(await image.evaluate(el=>el.files.length)).toBe(0);
 await expect(image).toBeFocused();
 await expect(clear).toBeHidden();
 await expect(ocr).toHaveValue('貼り付けたレシート文字');
 await expect(amount).toHaveValue('900');
 await image.setInputFiles(fake);
 await expect(clear).toBeVisible();
});
