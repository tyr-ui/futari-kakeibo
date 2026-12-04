import {expect,test} from '@playwright/test';

const add=page=>page.locator('#nav [data-tab="add"]');
const field=(page,name)=>page.locator('#entry [name="'+name+'"]');
const transfer=(date,store,receiptTotal,foodSubtotal)=>[date,'合計 '+receiptTotal+'円','MealLife receipt v1 '+JSON.stringify({version:1,currency:'JPY',date,store,receiptTotal,foodSubtotal})].join('\n');
const check=async(page,text,accept=false)=>{
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill(text);
 let message='';
 page.once('dialog',dialog=>{message=dialog.message();return accept?dialog.accept():dialog.dismiss()});
 await page.locator('#mealLifeImport').click();
 return message;
};
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
});

test('新規入力の連携で置き換える合計・店舗・費目を示し、取消で下書きを保つ',async({page})=>{
 await add(page).click();
 await field(page,'store').fill('架空の手入力店');
 await field(page,'amount').fill('900');
 await page.locator('#single').selectOption('daily');
 const date=await field(page,'date').inputValue(), text=transfer(date,'架空の連携店',1200,700);
 const message=await check(page,text);
 expect(message).toContain('店舗：架空の手入力店 → 架空の連携店');
 expect(message).toContain('総額：900円 → 1,200円');
 expect(message).toContain('日用品：900円 → 0円');
 expect(message).toContain('食費：0円 → 700円');
 await expect(field(page,'store')).toHaveValue('架空の手入力店');
 await expect(field(page,'amount')).toHaveValue('900');
 await expect(field(page,'p_daily')).toHaveValue('900');
 await expect(page.locator('#ocr')).toHaveValue(text);
});

test('既存明細の連携で未分類の減額も確認でき、確定しても未保存',async({page})=>{
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit]').filter({hasText:'西友'}).click();
 const date=await field(page,'date').inputValue(), text=transfer(date,'西友',4280,1000);
 const message=await check(page,text,true);
 expect(message).toContain('食費：0円 → 1,000円');
 expect(message).toContain('未分類：4,280円 → 3,280円');
 await expect(field(page,'amount')).toHaveValue('4280');
 await expect(field(page,'p_unknown')).toHaveValue('3280');
 await expect(page.locator('#formError')).toContainText('未保存');
});
