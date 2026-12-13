import {expect,test} from '@playwright/test';

test('空白なしでも円記号の付いた商品候補を登録画面で確認できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entry [name="amount"]').fill('900');
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill('牛乳¥215\n洗剤￥ ３９８\n白菜180円\n合計¥900円\n値引¥100\n店舗:スーパー青空¥900\n卵2パック¥420\n豆腐1個あたり¥90');
 await page.locator('#reviewItems').click();
 const panel=page.locator('#receiptReview');
 await expect(panel.getByRole('checkbox')).toHaveCount(2);
 await expect(panel.getByRole('checkbox',{name:'牛乳'})).not.toBeChecked();
 await expect(panel.getByRole('checkbox',{name:'洗剤'})).not.toBeChecked();
 await expect(panel.getByLabel('1番 商品の税込金額')).toHaveValue('215');
 await expect(panel.getByLabel('2番 商品の税込金額')).toHaveValue('398');
});

test('読み取り結果を変更した後は商品候補の横で反映できない理由を案内する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('900');
 await page.locator('#entryStore').fill('架空の店舗');
 await page.locator('#receipt-tools summary').click();
 const text='牛乳¥215\n洗剤¥398',ocr=page.locator('#ocr'),panel=page.locator('#receiptReview');
 await ocr.fill(text);
 await page.locator('#reviewItems').click();
 await panel.getByRole('checkbox',{name:'牛乳'}).check();
 await panel.getByLabel('1番 商品の税込金額').fill('220');
 const apply=panel.getByRole('button',{name:'選択した商品を内訳に反映'});
 const alert=panel.getByRole('alert');
 await ocr.fill('卵¥310');
 await apply.click();
 await expect(alert).toHaveText('入力が変更されました。候補を取得し直してください。',{timeout:1800});
 const visible=await alert.evaluate(el=>{const rect=el.getBoundingClientRect();return rect.top>=document.querySelector('header').getBoundingClientRect().bottom&&rect.bottom<=document.querySelector('#nav').getBoundingClientRect().top});
 expect(visible).toBe(true);
 await expect(panel.getByRole('checkbox',{name:'牛乳'})).toBeChecked();
 await expect(panel.getByLabel('1番 商品の税込金額')).toHaveValue('220');
 await expect(page.locator('#p_food')).toHaveValue('0');
 await ocr.fill(text);
 page.once('dialog',d=>d.accept());
 await apply.click();
 await expect(panel).toBeHidden();
 await expect(page.locator('#p_food')).toHaveValue('220');
});
