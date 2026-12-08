import {expect,test} from '@playwright/test';

const preview=page=>page.getByRole('button',{name:'復元候補を確認'});
const apply=page=>page.getByRole('button',{name:'表示した固定費を追加する'});
const saved=page=>page.getByRole('list',{name:'試験用の共通家計にある固定費'});
async function changeFromAnotherDevice(page,kind){
 await page.getByText('別端末からの変更を再現',{exact:true}).click();
 await page.getByLabel('再現する変更').selectOption(kind);
 await page.getByRole('button',{name:'別端末の変更を反映'}).click();
}

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:720});
 await page.goto('/__fixture/fixed-cost-restore.html');
});

test('旧形式のプレビューから月払いだけを追加し既存の年払いを保持する',async({page})=>{
 await page.getByLabel('試験用バックアップ').selectOption('legacy');
 await preview(page).click();
 await expect(page.getByRole('heading',{name:'復元プレビュー'})).toBeFocused();
 await expect(page.getByText('旧形式のため年払いの有無は不明です。',{exact:false})).toBeVisible();
 await expect(page.getByRole('list',{name:'追加候補と競合'}).getByRole('listitem')).toHaveCount(1);
 await apply(page).click();
 await expect(page.getByRole('status')).toContainText('1 件追加');
 await expect(saved(page)).toContainText('動画サービス');
 await expect(saved(page)).toContainText('火災保険');
 await expect(saved(page)).not.toContainText('カード年会費');
 await expect(preview(page)).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('確認後に同じ予定が追加されたら再確認し、残りの予定を一度だけ追加する',async({page})=>{
 await preview(page).click();
 await expect(page.getByRole('list',{name:'追加候補と競合'})).toContainText('カード年会費 ／ 年払い 2月 ／ 10,800円 ／ 停止中');
 await changeFromAnotherDevice(page,'same');
 await apply(page).click();
 await expect(page.getByRole('status')).toContainText('復元候補が変わりました');
 await expect(saved(page)).not.toContainText('動画サービス');
 await preview(page).click();
 await expect(page.getByRole('list',{name:'追加候補と競合'}).getByRole('listitem')).toHaveCount(1);
 await apply(page).click();
 await expect(saved(page).getByRole('listitem').filter({hasText:'カード年会費'})).toHaveCount(1);
 await expect(saved(page)).toContainText('動画サービス');
});

test('最新データに金額違いがあれば競合を表示して追加を止める',async({page})=>{
 await preview(page).click();
 await changeFromAnotherDevice(page,'different');
 await apply(page).click();
 await expect(page.getByRole('status')).toContainText('復元候補が変わりました');
 await preview(page).click();
 await expect(page.getByText('同じIDの予定が異なる内容で登録されています。',{exact:false})).toBeVisible();
 await expect(apply(page)).toBeDisabled();
 await expect(saved(page)).toContainText('12,800円');
 await expect(saved(page)).not.toContainText('動画サービス');
});

test('年払い対応形式を確認して月払いと停止中の年払いを追加する',async({page})=>{
 await preview(page).click();
 await expect(page.getByRole('list',{name:'追加候補と競合'}).getByRole('listitem')).toHaveCount(2);
 await apply(page).click();
 await expect(page.getByRole('status')).toContainText('2 件追加');
 await expect(saved(page)).toContainText('動画サービス');
 await expect(saved(page)).toContainText('カード年会費 ／ 年払い 2月 ／ 10,800円 ／ 停止中');
 await expect(saved(page)).toContainText('火災保険');
 await preview(page).click();
 await expect(page.getByText('追加候補 0 件',{exact:true})).toBeVisible();
 await expect(apply(page)).toBeDisabled();
});

test('月払い・年払い・年額・月平均・表示月の予定額を分け、停止中を集計から外す',async({page})=>{
 await preview(page).click();
 await apply(page).click();
 const amounts=page.getByRole('region',{name:'固定費の予定額'});
 for(const [id,value] of [['monthlyTotal','900円'],['annualFees','12,000円'],['annualTotal','22,800円'],['monthlyAverage','1,900円'],['dueTotal','12,900円']]){
  await expect(amounts.locator('#'+id)).toHaveText(value);
 }
 await amounts.getByLabel('表示月').fill('2026-02');
 await expect(amounts.locator('#dueTotal')).toHaveText('900円');
 await expect(amounts.locator('#annualTotal')).toHaveText('22,800円');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('年払いの取得中と取得失敗時は古い合計を消し、取得後に再表示する',async({page})=>{
 const amounts=page.getByRole('region',{name:'固定費の予定額'});
 const state=amounts.getByLabel('年払いの取得状況を再現');
 const total=amounts.locator('#annualTotal');
 await expect(total).toBeVisible();
 await state.selectOption('loading');
 await expect(amounts.getByText('年払いを取得中です。',{exact:false})).toBeVisible();
 await expect(total).toBeHidden();
 await expect(total).toHaveText('');
 await state.selectOption('failed');
 await expect(amounts.getByText('年払いを取得できませんでした。',{exact:false})).toBeVisible();
 await expect(total).toBeHidden();
 await expect(amounts.locator('#dueTotal')).toHaveText('');
 await state.selectOption('ready');
 await expect(total).toBeVisible();
 await expect(total).toHaveText('12,000円');
});
