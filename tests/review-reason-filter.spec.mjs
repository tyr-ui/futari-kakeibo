import {expect,test} from '@playwright/test';
test('要確認明細を確認理由で絞り込める',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 const filter=page.locator('#reviewFilter');
 await expect(filter.locator('option[value="pending"]')).toHaveCount(0);
 await expect(filter.locator('option[value="unknown"]')).toContainText('2件');
 await expect(page.getByText('未分類と重複候補だけを表示します。分類済み・重複なしの未確定明細 0件（手入力 0件／メール 0件）は要確認の対象外です（月末照合で確認）。',{exact:true})).toBeVisible();
 const section=filter.locator('xpath=ancestor::section[1]');
 await filter.selectOption('duplicate');
 await expect(section.locator('[data-edit]')).toHaveCount(0);
 await filter.selectOption('unknown');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
 await filter.selectOption('');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
});

test('手入力の未確定明細は要確認の件数内訳で手入力として区別される',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryStore').fill('架空手入力スーパー');
 await page.locator('#entryAmount').fill('1500');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 const receipt=page.locator('#newEntryReceipt');
 await expect(receipt).toContainText('手入力の未確定明細です');
 await expect(receipt).not.toContainText('自動仕分け済み');
 await expect(receipt).not.toContainText('確認不要');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.getByText('未分類と重複候補だけを表示します。分類済み・重複なしの未確定明細 1件（手入力 1件／メール 0件）は要確認の対象外です（月末照合で確認）。',{exact:true})).toBeVisible();
});

test('メールと手入力の重複候補だけを絞り込んで確認できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await expect(page.getByRole('button',{name:'重複候補を確認する'})).toHaveCount(0);
 await page.locator('#nav [data-tab="add"]').click();
 const field=name=>page.locator('#entry [name="'+name+'"]');
 await field('date').fill((await field('date').inputValue()).slice(0,7)+'-24');
 await field('store').fill('架空手入力レシート');
 await field('amount').fill('4280');
 await page.locator('#single').selectOption('food');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#nav [data-tab="review"]').click();
 await page.locator('#nav [data-tab="home"]').click();
 await expect(page.getByText('重複候補 2件（明細件数）。うち2件は表示月の支出に計上中です。確認して同じ取引だけ片方を除外してください。',{exact:true})).toBeVisible();
 await expect(page.locator('[data-home-section="budget"]').getByText(/うち2件は表示月の支出に計上中/)).toBeVisible();
 await page.getByRole('button',{name:'重複候補を確認する'}).click();
 await expect(page.locator('#reviewFilter')).toHaveValue('duplicate');
 const filter=page.locator('#reviewFilter');
 await expect(filter.locator('option[value="mailManual"]')).toContainText('2件');
 await filter.selectOption('mailManual');
 const section=filter.locator('xpath=ancestor::section[1]');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
 await section.getByRole('button',{name:/^＋ 架空手入力レシート/}).click();await page.locator('#beginEntryEdit').click();
 const duplicates=page.getByRole('region',{name:'重複候補の確認'});
 await expect(duplicates).toContainText('確認前でも、表示月の支出対象となる明細はそれぞれ計上されます。');
 await expect(duplicates.getByText('表示月の支出に計上中（4,280円）',{exact:true})).toHaveCount(2);
 await expect(duplicates.getByRole('button',{name:/西友/})).toBeVisible();
 await expect(duplicates.getByText('開いている明細（保存済み）',{exact:true})).toBeVisible();
 await expect(duplicates.getByText(/食費 4,280円/)).toBeVisible();
 await expect(duplicates.getByText(/未分類 4,280円/)).toBeVisible();
 const before=await field('status').inputValue();
 await duplicates.getByRole('button',{name:'この明細の確認状態へ移動'}).click();
 await expect(field('status')).toBeFocused();
 await expect(field('status')).toHaveValue(before);
 await expect(field('p_food')).toHaveValue('4280');
 await page.getByRole('button',{name:'要確認一覧に戻る'}).click();
 await expect(filter).toHaveValue('mailManual');
 await expect(section.locator('[data-edit]')).toHaveCount(2);
});

async function addSyntheticEntry(page,{date,store,amount,kind}){
 await page.locator('#nav [data-tab="add"]').click();
 const field=name=>page.locator('#entry [name="'+name+'"]');
 await field('date').fill(date);
 await field('kind').selectOption(kind);
 await field('store').fill(store);
 await field('amount').fill(String(amount));
 if(kind==='expense')await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#month')).toHaveValue(date.slice(0,7));
}
test('支出対象外の重複候補は計上中と表示しない',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 page.on('dialog',dialog=>dialog.accept());
 const entry={date:'2026-11-15',store:'架空収入照合',amount:1234567,kind:'income'};
 await addSyntheticEntry(page,entry);
 await addSyntheticEntry(page,{...entry,date:'2026-11-16'});
 await page.locator('#nav [data-tab="home"]').click();
 const budget=page.locator('[data-home-section="budget"]');
 await expect(budget.getByText('重複候補 2件（明細件数）。表示月の支出に計上される候補はありません。',{exact:true})).toBeVisible();
 await expect(budget.getByRole('button',{name:'重複候補を確認する'})).toBeVisible();
 await expect(budget.locator('.amount')).toHaveText('0円');
});
test('別月の重複相手は表示月の候補件数や支出に加算しない',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 page.on('dialog',dialog=>dialog.accept());
 const entry={date:'2026-09-30',store:'架空月またぎ照合',amount:76543,kind:'expense'};
 await addSyntheticEntry(page,entry);
 await addSyntheticEntry(page,{...entry,date:'2026-10-01'});
 await page.locator('#nav [data-tab="home"]').click();
 const budget=page.locator('[data-home-section="budget"]');
 for(const month of ['2026-10','2026-09']){
  await expect(page.locator('#month')).toHaveValue(month);
  await expect(budget.getByText('重複候補 1件（明細件数）。うち1件は表示月の支出に計上中です。確認して同じ取引だけ片方を除外してください。',{exact:true})).toBeVisible();
  await expect(budget.locator('.amount')).toHaveText('76,543円');
  if(month==='2026-10')await page.getByRole('button',{name:'前月',exact:true}).click();
 }
});
