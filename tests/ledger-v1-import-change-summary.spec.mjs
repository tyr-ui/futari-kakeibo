import {expect,test} from '@playwright/test';

const add=page=>page.locator('#nav [data-tab="add"]');
const field=(page,name)=>page.locator('#entry [name="'+name+'"]');
const transfer=(date,store,receiptTotal,foodSubtotal)=>[date,'合計 '+receiptTotal+'円','MealLife receipt v1 '+JSON.stringify({version:1,currency:'JPY',date,store,receiptTotal,foodSubtotal})].join('\n');
const check=async(page,text,accept=false)=>{
 if(!await page.locator('#receipt-tools').evaluate(el=>el.open))await page.locator('#receipt-tools summary').click();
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
 await page.locator('#results [data-edit]').filter({hasText:'西友'}).click();await page.locator('#beginEntryEdit').click();
 const date=await field(page,'date').inputValue(), text=transfer(date,'西友',4280,1000);
 const message=await check(page,text,true);
 expect(message).toContain('転記元（MealLife）：'+date+' ／ 西友 ／ 合計 4,280円');
 expect(message).toContain('反映先（共用家計の既存明細）：'+date+' ／ 西友 ／ 合計 4,280円');
 expect(message).not.toContain('が異なります');
 expect(message).toContain('食費：0円 → 1,000円');
 expect(message).toContain('未分類：4,280円 → 3,280円');
 await expect(field(page,'amount')).toHaveValue('4280');
 await expect(field(page,'p_unknown')).toHaveValue('3280');
 await expect(page.locator('#formError')).toContainText('未保存');
});

test('日付が1日違うMealLife連携を取り消しても既存明細の入力を保持する',async({page})=>{
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit]').filter({hasText:'西友'}).click();await page.locator('#beginEntryEdit').click();
 const date=await field(page,'date').inputValue(),sourceDate=date.slice(0,7)+'-25';
 const paymentMethod=await field(page,'paymentMethod').inputValue();
 await field(page,'note').fill('編集中のメモ');
 const text=transfer(sourceDate,'西友',4280,700);
 const message=await check(page,text);
 expect(message).toContain('転記元（MealLife）：'+sourceDate+' ／ 西友 ／ 合計 4,280円');
 expect(message).toContain('反映先（共用家計の既存明細）：'+date+' ／ 西友 ／ 合計 4,280円');
 expect(message).toContain('利用日が異なります');
 await expect(field(page,'date')).toHaveValue(date);
 await expect(field(page,'store')).toHaveValue('西友');
 await expect(field(page,'amount')).toHaveValue('4280');
 await expect(field(page,'p_food')).toHaveValue('0');
 await expect(field(page,'p_unknown')).toHaveValue('4280');
 await expect(field(page,'paymentMethod')).toHaveValue(paymentMethod);
 await expect(field(page,'note')).toHaveValue('編集中のメモ');
 await expect(page.locator('#ocr')).toHaveValue(text);
});

test('新生活ノート連携の複数候補から開いた明細の値と相違点を確認する',async({page})=>{
 await add(page).click();
 const month=(await field(page,'date').inputValue()).slice(0,7);
 await field(page,'date').fill(month+'-28');
 await field(page,'store').fill('架空の別店舗');
 await field(page,'amount').fill('4280');
 await page.locator('#single').selectOption('unknown');
 await page.locator('#save').click();
 await expect(page.locator('#results [data-edit]').filter({hasText:'架空の別店舗'})).toBeVisible();

 await add(page).click();
 const date=month+'-26', data={version:1,currency:'JPY',date,store:'架空の別店舗',receiptTotal:4280,category:'daily'};
 const text=[date,'合計 4280円','NewLife purchase v1 '+JSON.stringify(data)].join('\n');
 await check(page,text,true);
 const candidates=page.locator('#entryCandidates button');
 await expect(candidates).toHaveCount(2);
 await expect(candidates.first()).toContainText('架空の別店舗');
 page.once('dialog',dialog=>dialog.accept());
 await candidates.filter({hasText:'西友'}).click();
 await expect(page.locator('#ocr')).toHaveValue(text);

 const message=await check(page,text,true);
 expect(message).toContain('転記元（新生活ノート）：'+date+' ／ 架空の別店舗 ／ 合計 4,280円');
 expect(message).toContain('反映先（共用家計の既存明細）：'+month+'-24 ／ 西友 ／ 合計 4,280円');
 expect(message).toContain('利用日・店舗名が異なります');
 expect(message).toContain('日用品：0円 → 4,280円');
 await expect(field(page,'date')).toHaveValue(month+'-24');
 await expect(field(page,'store')).toHaveValue('西友');
 await expect(field(page,'amount')).toHaveValue('4280');
 await expect(field(page,'p_daily')).toHaveValue('4280');
 await expect(page.locator('#formError')).toContainText('未保存');
 await page.locator('[data-mode="personal"]').click();
 await page.getByRole('dialog',{name:'未保存の入力内容があります'}).getByRole('button',{name:'破棄して移動',exact:true}).click();
 await add(page).click();
 await expect(page.locator('#mealLifeImport')).toHaveCount(0);
});
