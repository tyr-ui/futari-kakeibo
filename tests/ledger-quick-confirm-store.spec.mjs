import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
}

test('月末照合の未確定一覧から1タップで確認済にでき、取り消せる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 // 要確認キューでは確認済ボタンを出さない（分類が先）
 await expect(page.locator('#reviewQueue [data-quick-confirm]')).toHaveCount(0);
 await page.locator('#monthEndPending').click();
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 await page.getByRole('button',{name:'西友を確認済にする',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「西友」を確認済にしました');
 // 未確定の絞り込みを保ったまま対象だけ消える
 await expect(page.locator('#statusFilter')).toHaveValue('pending');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('#results')).not.toContainText('西友');
 await page.getByRole('button',{name:'元に戻す',exact:true}).click();
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 await expect(page.locator('#results')).toContainText('西友');
});

test('店舗名候補は取得済みの同じ家計の店舗だけを出す',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.locator('#entryStore')).toHaveAttribute('list','storeSuggestions');
 const shared=await page.locator('#storeSuggestions option').evaluateAll(os=>os.map(o=>o.value));
 expect(shared).toContain('サミット');
 expect(shared).toContain('西友');
 // 個人家計では共用の店舗名を候補に出さない
 await page.locator('[data-mode="personal"]').click();
 await page.locator('#nav [data-tab="add"]').click();
 const personal=await page.locator('#storeSuggestions option').evaluateAll(os=>os.map(o=>o.value));
 expect(personal).not.toContain('サミット');
 expect(personal).not.toContain('西友');
});

test('ホームの要確認からキューへ直接着地し、絞り込みを残さない',async({page})=>{
 await openDemo(page);
 // 先に重複候補だけへ絞ってからホームへ戻り、件数表示と着地が一致することを見る
 await page.locator('#nav [data-tab="review"]').click();
 await page.locator('#reviewFilter').selectOption('duplicate');
 await page.locator('#nav [data-tab="home"]').click();
 await page.locator('#homeReviewJump').click();
 await expect(page.locator('#reviewQueueTitle')).toContainText('要確認 2件');
 await expect(page.locator('#reviewFilter')).toHaveValue('');
 await expect(page.locator('#reviewFilter')).toBeFocused();
 const queueTop=await page.locator('#reviewQueue').evaluate(el=>el.getBoundingClientRect().top);
 expect(queueTop).toBeLessThan(200);
});

test('収入の未確定も明細一覧から確認済にでき、費目・除外は出ない',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryKind').selectOption('income');
 await page.locator('#entryAmount').fill('300000');
 await page.locator('#entryStore').fill('架空給与');
 await page.locator('#save').click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#advancedFilters summary').click();
 await page.locator('#advancedFilters').evaluate(el=>{el.open=true});
 await page.locator('#statusFilter').selectOption('pending');
 await expect(page.locator('#results')).toContainText('架空給与');
 await expect(page.getByRole('button',{name:'架空給与を除外',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'架空給与を確認済にする',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「架空給与」を確認済にしました');
 await expect(page.locator('#statusFilter')).toHaveValue('pending');
 // 登録結果の通知文は残るため、行そのものはボタンと件数で見る（未確定3件→2件）
 await expect(page.getByRole('button',{name:'架空給与を確認済にする',exact:true})).toHaveCount(0);
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 await page.getByRole('button',{name:'元に戻す',exact:true}).click();
 await expect(page.getByRole('button',{name:'架空給与を確認済にする',exact:true})).toHaveCount(1);
});

test('除外済み一覧から未確定に戻せ、未分類は要確認入りを知らせる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 確認済のサミットを除外し、除外済み一覧から詳細を開かずに戻す
 await page.getByRole('button',{name:'サミットを除外',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「サミット」を除外しました');
 await page.locator('#advancedFilters summary').click();
 await page.locator('#statusFilter').selectOption('excluded');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.getByRole('button',{name:'サミットを未確定に戻す',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「サミット」を未確定に戻しました');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 // 戻した明細は未確定として通常一覧に現れる（確認済には直接戻らない）
 await page.locator('#advancedFilters').evaluate(el=>{el.open=true});
 await page.locator('#statusFilter').selectOption('pending');
 await expect(page.getByRole('button',{name:'サミットを確認済にする',exact:true})).toHaveCount(1);
 // 未分類の明細を戻すと要確認の対象になることを完了表示で知らせる
 await page.locator('#advancedFilters').evaluate(el=>{el.open=true});
 await page.locator('#statusFilter').selectOption('');
 await page.getByRole('button',{name:'西友を除外',exact:true}).click();
 await page.locator('#advancedFilters').evaluate(el=>{el.open=true});
 await page.locator('#statusFilter').selectOption('excluded');
 await page.getByRole('button',{name:'西友を未確定に戻す',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('未分類のため要確認の対象です');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('#reviewQueue')).toContainText('西友');
});

test('クイック操作で未分類に変えると要確認入りを知らせ、取り消せる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 確認済・食費の明細を未分類にすると要確認の対象になることを完了表示で知らせる
 await page.getByLabel('サミットの費目を変更').selectOption('unknown');
 await expect(page.locator('#quickReviewStatus')).toContainText('「サミット」を「未分類」に変更しました');
 await expect(page.locator('#quickReviewStatus')).toContainText('未分類のため要確認の対象です');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('#reviewQueue')).toContainText('サミット');
 // 明細詳細の除外案内は現在の復旧経路（未確定に戻す）を示す
 await page.locator('#nav [data-tab="list"]').click();
 await page.getByRole('button',{name:/サミット/}).first().click();
 await expect(page.locator('#entryExclusionHelp')).toContainText('「未確定に戻す」を押してください');
 await expect(page.locator('#entryExclusionHelp')).toContainText('確認済へは直接戻らず未確定に戻ります');
});

test('未分類をクイック確認済にしても要確認に残ることを知らせる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 未分類は確認済にしても要確認の対象のままなので、完了表示で知らせる
 await page.getByRole('button',{name:'西友を確認済にする',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「西友」を確認済にしました');
 await expect(page.locator('#quickReviewStatus')).toContainText('未分類のため要確認の対象です');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('#reviewQueue')).toContainText('西友');
});

test('ホームの未確定件数から未確定だけの明細一覧へ直接移動できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await openDemo(page);
 const jump=page.locator('#homePendingJump');
 await expect(jump).toContainText('（表示月）の未確定');
 await expect(jump).toContainText('2件');
 await expect(jump).toBeEnabled();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(0);
 await jump.click();
 await expect(page.locator('#statusFilter')).toHaveValue('pending');
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 await expect(page.locator('#results .ledger-count')).toBeFocused();
});

test('ホームの前月支出から前月の明細一覧へ直接移動できる',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await openDemo(page);
 const current=await page.locator('#month').inputValue();
 const [y,m]=current.split('-').map(Number);
 const previous=new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);
 const jump=page.locator('#homePreviousJump');
 await expect(jump).toContainText('の支出総額');
 await expect(jump).toBeEnabled();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(0);
 await jump.click();
 await expect(page.locator('#month')).toHaveValue(previous);
 await expect(page.locator('#results .ledger-count')).toBeFocused();
 await expect(page.locator('#search')).toHaveValue('');
});
