import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
}

test('固定費管理の戻り先は入口画面に合わせる',async({page})=>{
 await openDemo(page);
 // ホームの「管理 ›」から入ったら、戻り先はホーム（確認・設定ではない）
 await page.getByRole('button',{name:'管理 ›'}).click();
 await expect(page.getByRole('heading',{name:'固定費管理'})).toBeVisible();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
 await page.getByRole('button',{name:'ホームへ戻る'}).click();
 await expect(page.locator('#homeExpenseTiming')).toBeVisible();
 // 確認・設定から入ったら、従来どおり確認・設定へ戻る
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.getByRole('heading',{name:'固定費管理'})).toBeVisible();
 await expect(page.locator('#nav [data-tab="review"]')).toHaveAttribute('aria-current','page');
 await page.getByRole('button',{name:'確認・設定へ戻る'}).click();
 await expect(page.getByRole('heading',{name:'確認・設定'})).toBeVisible();
});

test('ホームの支出内訳は表示月が今月でないとき月基準の文言にする',async({page})=>{
 await openDemo(page);
 const timing=page.locator('#homeExpenseTiming');
 // 今月は従来どおり「今日まで／未来日」
 await expect(timing).toContainText('今日まで（未確定を除く）');
 await expect(timing).toContainText('未来日');
 // 前月では「今日まで」「未来日」と言わず、表示月の確認済・未確定として出す
 await page.getByRole('button',{name:'前月'}).click();
 await expect(timing).toContainText(/表示月（\d{4}年\d{1,2}月）の確認済/);
 await expect(timing).toContainText(/表示月（\d{4}年\d{1,2}月）の未確定/);
 await expect(timing).not.toContainText('今日まで');
 await expect(timing).not.toContainText('未来日');
 // 翌月（未来の月）では表示月の未来日として出し、「今日まで」は出さない
 await page.getByRole('button',{name:'今月に戻る'}).click();
 await page.getByRole('button',{name:'翌月'}).click();
 await expect(timing).toContainText(/表示月（\d{4}年\d{1,2}月）の未来日/);
 await expect(timing).not.toContainText('今日まで');
});

test('過去月表示中でも固定費設定が全月に効くことがフォーム内で分かる',async({page})=>{
 await openDemo(page);
 await page.getByRole('button',{name:'前月'}).click();
 await page.getByRole('button',{name:'管理 ›'}).click();
 await page.locator('#fixedNew').click();
 await expect(page.locator('#fixedScopeNote')).toBeVisible();
 await expect(page.locator('#fixedScopeNote')).toContainText('名称・金額などの設定は月ごとに分かれておらず');
 await expect(page.locator('#fixedScopeNote')).toContainText('停止・再開だけは表示月（未来月表示時は今月）を境界にし、それより前の月の予定は残ります');
 await expect(page.locator('#fixedScopeNote')).toContainText(/表示月（\d{4}年\d{1,2}月）だけでなく全ての表示月の支払予定/);
 await expect(page.locator('#fixedScopeNote')).toContainText('過去月の予定表示も変わります');
 await expect(page.locator('#fixedScopeNote')).toContainText('実際の明細や口座残高は変わりません');
});

test('ホームの最近の取引から開いた明細はホームへ戻り、保存後もホームに着地する',async({page})=>{
 await openDemo(page);
 // 入口がホームなら下部ナビの現在地もホームで、戻る先もホーム
 const recent=page.locator('[data-home-section="recent"] [data-edit]').filter({hasText:'サミット'});
 await recent.click();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
 await page.getByRole('button',{name:'ホームに戻る',exact:true}).click();
 await expect(page.locator('[data-home-section="recent"]')).toBeVisible();
 await expect(recent).toBeFocused();
 // 詳細編集の保存後も明細一覧へ送らず、完了バー付きでホームの同じ行へ着地する
 await recent.click();
 await page.getByRole('button',{name:'編集する',exact:true}).click();
 await page.locator('#entryNote').fill('ホーム着地テスト');
 await page.locator('#save').click();
 await expect(page.locator('#nav [data-tab="home"]')).toHaveAttribute('aria-current','page');
 await expect(page.locator('#quickReviewStatus')).toContainText('「サミット」を保存しました');
 await expect(recent).toBeFocused();
 await page.getByRole('button',{name:'完了メッセージを閉じる',exact:true}).click();
 await expect(page.locator('.quick-review-statusbar')).toHaveCount(0);
 await expect(recent).toBeFocused();
});

test('ホームの取引見出しは表示月が今月でないとき表示月の取引と示す',async({page})=>{
 await openDemo(page);
 const recent=page.locator('[data-home-section="recent"]');
 await expect(recent.getByRole('heading')).toHaveText('最近の取引');
 // 前月（明細なし）では「最近」「まだ取引はありません」と言わず表示月を名指しする
 await page.getByRole('button',{name:'前月'}).click();
 await expect(recent.getByRole('heading')).toHaveText(/^\d{4}年\d{1,2}月の取引$/);
 await expect(recent).toContainText(/\d{4}年\d{1,2}月の取引はありません/);
 await expect(recent).not.toContainText('最近の取引');
 await expect(recent).not.toContainText('まだ取引はありません');
 // 今月に戻ると従来の見出しに戻る
 await page.getByRole('button',{name:'今月に戻る'}).click();
 await expect(recent.getByRole('heading')).toHaveText('最近の取引');
});

test('ホーム固定費に今月の次の支払予定が出て、過去月では出ない',async({page})=>{
 await openDemo(page);
 await expect(page.locator('#homeNextFixedDue')).toHaveCount(0);
 await page.getByRole('button',{name:'管理 ›'}).click();
 await page.locator('#fixedNew').click();
 await page.locator('#fixedName').fill('架空の月末通信費');
 await page.locator('#fixedAmount').fill('3000');
 await page.locator('#fixedDay').fill('31');
 await page.locator('#fixedSave').click();
 await expect(page.locator('body')).toContainText('架空の月末通信費');
 await page.getByRole('button',{name:'ホームへ戻る'}).click();
 const next=page.locator('#homeNextFixedDue');
 await expect(next).toContainText('次の支払予定');
 await expect(next).toContainText('架空の月末通信費');
 await expect(next).toContainText('3,000円');
 await expect(next).toContainText(/（(今日|あと\d+日)・同名同額の明細候補がないもの）/);
 await page.getByRole('button',{name:'前月'}).click();
 await expect(page.locator('#homeNextFixedDue')).toHaveCount(0);
});
