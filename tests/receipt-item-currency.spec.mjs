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
