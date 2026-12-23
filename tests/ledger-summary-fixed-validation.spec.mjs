import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
}

test('全タブのdetails summaryが44px以上のタップ対象になる',async({page})=>{
 await openDemo(page);
 for(const tab of ['home','list','add','review']){
  await page.locator(`#nav [data-tab="${tab}"]`).click();
  const heights=await page.evaluate(()=>[...document.querySelectorAll('details>summary')]
   .filter(s=>s.offsetParent).map(s=>s.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
 }
 await page.locator('[data-go="fixed"]').first().click();
 const fixedHeights=await page.evaluate(()=>[...document.querySelectorAll('details>summary')]
  .filter(s=>s.offsetParent).map(s=>s.getBoundingClientRect().height));
 expect(fixedHeights.every(h=>h>=44)).toBe(true);
});

test('固定費を空・範囲外のまま保存すると項目を画面内で名指しし、直すと消える',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 await page.locator('[data-go="fixed"]').first().click();
 await page.locator('#fixedNew').click();
 await expect(page.locator('#fixedForm')).toHaveAttribute('novalidate','');
 await page.locator('#fixedName').fill('   ');
 await page.locator('#fixedAmount').fill('');
 await page.locator('#fixedDay').fill('32');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedError')).toContainText('名称が未入力です');
 await expect(page.locator('#fixedError')).toContainText('予定月額が未入力です');
 await expect(page.locator('#fixedError')).toContainText('1〜31の整数で入力してください');
 await expect(page.locator('#fixedName')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#fixedName')).toBeFocused();
 await expect(page.locator('#fixedDay')).toHaveValue('32');
 await page.locator('#fixedName').fill('テスト固定費');
 await expect(page.locator('#fixedError')).not.toContainText('名称が未入力です');
 await expect(page.locator('#fixedName')).not.toHaveAttribute('aria-invalid','true');
 await page.locator('#fixedAmount').fill('5000');
 await page.locator('#fixedDay').fill('15');
 await expect(page.locator('#fixedError')).toBeHidden();
 await page.locator('#fixedSave').click();
 await expect(page.locator('body')).toContainText('テスト固定費');
});

test('固定費の追加・停止は完了表示で分かり、画面を離れると消える',async({page})=>{
 await openDemo(page);
 await page.locator('[data-go="fixed"]').first().click();
 await page.locator('#fixedNew').click();
 await page.locator('#fixedName').fill('通知テスト固定費');
 await page.locator('#fixedAmount').fill('3000');
 await page.locator('#fixedDay').fill('25');
 await page.locator('#fixedSave').click();
 // 従来は無言で一覧に戻り、保存できたか画面から分からなかった
 await expect(page.locator('#fixedNotice')).toContainText('「通知テスト固定費」を追加しました');
 await page.getByRole('button',{name:'編集',exact:true}).first().click();
 await page.locator('#fixedAmount').fill('3500');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「通知テスト固定費」を保存しました');
 await page.getByRole('button',{name:'編集',exact:true}).first().click();
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#fixedStop').click();
 await expect(page.locator('#fixedNotice')).toContainText('「通知テスト固定費」を停止しました');
 // ホームへ戻って入り直すと古い完了表示は残らない
 await page.getByRole('button',{name:/ホームへ戻る/}).click();
 await page.locator('[data-go="fixed"]').first().click();
 await expect(page.locator('#fixedNotice')).toHaveCount(0);
});

test('同じ有効な固定費をもう1件保存すると二重計上の確認が出て、断れば入力を保持する',async({page})=>{
 await openDemo(page);
 await page.locator('[data-go="fixed"]').first().click();
 const addSame=async()=>{
  await page.locator('#fixedNew').click();
  await page.locator('#fixedName').fill('重複テスト固定費');
  await page.locator('#fixedAmount').fill('7000');
  await page.locator('#fixedDay').fill('10');
 };
 await addSame();
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「重複テスト固定費」を追加しました');
 // 2件目は保存前に確認が出る。断ると保存されず入力が残る
 await addSame();
 page.once('dialog',async dialog=>{
  expect(dialog.message()).toContain('支払予定が二重に計上されます');
  await dialog.dismiss();
 });
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedSaveNotice')).toContainText('保存を取り消しました');
 await expect(page.locator('#fixedName')).toHaveValue('重複テスト固定費');
 await expect(page.getByRole('button',{name:'編集',exact:true})).toHaveCount(1);
 // 承認すれば意図的な同額2件として保存できる
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「重複テスト固定費」を追加しました');
 await expect(page.getByRole('button',{name:'編集',exact:true})).toHaveCount(2);
});

test('同名・同支払日で金額だけ違う固定費も二重計上の確認が出る',async({page})=>{
 await openDemo(page);
 await page.locator('[data-go="fixed"]').first().click();
 const addFixed=async amount=>{
  await page.locator('#fixedNew').click();
  await page.locator('#fixedName').fill('金額違い固定費');
  await page.locator('#fixedAmount').fill(String(amount));
  await page.locator('#fixedDay').fill('10');
 };
 await addFixed(7000);
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「金額違い固定費」を追加しました');
 // 金額変更のつもりで2件目を作ると月額予定が二重になるため確認が出る
 await addFixed(7500);
 page.once('dialog',async dialog=>{
  expect(dialog.message()).toContain('金額を変更する場合は既存の固定費を編集してください');
  expect(dialog.message()).toContain('支払予定が二重に計上されます');
  await dialog.dismiss();
 });
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedSaveNotice')).toContainText('保存を取り消しました');
 await expect(page.locator('#fixedAmount')).toHaveValue('7500');
 await expect(page.getByRole('button',{name:'編集',exact:true})).toHaveCount(1);
 // 承認すれば意図的な同名2件として保存でき、金額だけの編集では確認を繰り返さない
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「金額違い固定費」を追加しました');
 await expect(page.getByRole('button',{name:'編集',exact:true})).toHaveCount(2);
 let dialogCount=0;
 page.on('dialog',async dialog=>{dialogCount++;await dialog.accept()});
 await page.getByRole('button',{name:'編集',exact:true}).first().click();
 await page.locator('#fixedAmount').fill('7100');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「金額違い固定費」を保存しました');
 expect(dialogCount).toBe(0);
});

test('空白だけ違う名称の固定費も二重計上の確認が出る',async({page})=>{
 await openDemo(page);
 await page.locator('[data-go="fixed"]').first().click();
 const addFixed=async name=>{
  await page.locator('#fixedNew').click();
  await page.locator('#fixedName').fill(name);
  await page.locator('#fixedAmount').fill('14500');
  await page.locator('#fixedDay').fill('18');
  await page.locator('#fixedCategory').selectOption('utilities');
 };
 await addFixed('東京ガス');
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedNotice')).toContainText('「東京ガス」を追加しました');
 // 空白の有無だけ違う2件目は確認をすり抜けて月額予定が二重になっていた
 await addFixed('東京 ガス');
 page.once('dialog',async dialog=>{
  expect(dialog.message()).toContain('表記が近い有効な固定費「東京ガス」');
  expect(dialog.message()).toContain('支払予定が二重に計上されます');
  await dialog.dismiss();
 });
 await page.locator('#fixedSave').click();
 await expect(page.locator('#fixedSaveNotice')).toContainText('保存を取り消しました');
 await expect(page.getByRole('button',{name:'編集',exact:true})).toHaveCount(1);
});
