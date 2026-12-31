import {expect,test} from '@playwright/test';

test('取引区分は費目より前にあり、立替では費目欄が畳まれる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 const orderOk=await form.evaluate(el=>{
  const amount=el.querySelector('#entryAmount'),kind=el.querySelector('#entryKind'),single=el.querySelector('#single'),payment=el.querySelector('#entryPaymentMethod');
  const before=(a,b)=>Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
  return before(amount,kind)&&before(kind,single)&&before(single,payment);
 });
 expect(orderOk).toBe(true);
 await expect(form.locator('#entryStatusNotice')).toContainText('確認状態は「未確定」で登録されます');
 await form.locator('#entryKind').selectOption('advance');
 await expect(form.locator('#expenseFields')).toBeHidden();
 await expect(form.locator('#nonExpenseNotice')).toBeVisible();
 await expect(form.locator('#nonExpenseNotice')).toContainText('支出費目は不要です');
 await form.locator('#entryKind').selectOption('expense');
 await expect(form.locator('#expenseFields')).toBeVisible();
 // 詳細設定で確認済に変えると登録前の表示も追随する
 await form.locator('#entryDetails > summary').click();
 await form.locator('#entryStatus').selectOption('confirmed');
 await expect(form.locator('#entryStatusNotice')).toContainText('確認状態は「確認済」で登録されます');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('登録結果から続けて登録でき、金額欄にフォーカスする',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry');
 await form.locator('#entryAmount').fill('1234');
 await form.locator('#entryStore').fill('架空の連続登録店');
 await form.locator('#single').selectOption('food');
 await form.locator('#save').click();
 await expect(page.locator('#newEntryReceipt')).toContainText('登録しました');
 const continueButton=page.getByRole('button',{name:'続けて登録',exact:true});
 await expect(continueButton).toBeVisible();
 await continueButton.click();
 await expect(form).toBeVisible();
 await expect(form.locator('#entryAmount')).toBeFocused();
 await expect(form.locator('#entryAmount')).toHaveValue('');
 await expect(form.locator('#entryStore')).toHaveValue('');
 // 2件目もそのまま登録できる
 await form.locator('#entryAmount').fill('567');
 await form.locator('#entryStore').fill('架空の二件目店');
 await form.locator('#single').selectOption('daily');
 await form.locator('#save').click();
 await expect(page.locator('#results [data-edit]').filter({hasText:'架空の二件目店'})).toHaveCount(1);
 // 登録結果を閉じると続けて登録ボタンも消える
 await page.getByRole('button',{name:'登録結果を閉じる',exact:true}).click();
 await expect(page.getByRole('button',{name:'続けて登録',exact:true})).toHaveCount(0);
});
