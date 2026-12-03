import {expect,test} from '@playwright/test';

test('登録の詳細欄を表示ラベルで検索・操作できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 const add=page.locator('#nav [data-tab="add"]');
 await add.click();
 const entry=page.locator('#entry');
 for(const [label,name] of [['取引区分','kind'],['支払い方法（任意）','paymentMethod'],['確認状態','status'],['メモ（任意）','note']]){
  await expect(entry.getByLabel(label,{exact:true})).toHaveAttribute('name',name);
 }
 await entry.getByText('メモ（任意）',{exact:true}).click();
 await expect(entry.getByLabel('メモ（任意）',{exact:true})).toBeFocused();
 await entry.locator('#receipt-tools summary').click();
 await entry.getByText('認識テキスト・アプリ連携データ',{exact:true}).click();
 await expect(entry.getByLabel('認識テキスト・アプリ連携データ',{exact:true})).toBeFocused();
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await add.click();
 await expect(entry.getByLabel('この明細の公開範囲',{exact:true})).toHaveValue('private');
});
