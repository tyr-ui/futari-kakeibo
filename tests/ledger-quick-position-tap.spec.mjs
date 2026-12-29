import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
}

test('クイック操作でスクロール位置が跳ばず、完了バーと次の操作先が残る',async({page})=>{
 await openDemo(page);
 // 明細一覧: 説明パネルは一覧の下にあるため、従来は確認済のたびに最下部へ跳んでいた
 await page.locator('#nav [data-tab="list"]').click();
 await page.evaluate(()=>window.scrollTo(0,500));
 const listY=await page.evaluate(()=>window.scrollY);
 await page.getByRole('button',{name:'ドン・キホーテを確認済にする',exact:true}).click();
 await expect(page.locator('#quickReviewStatus')).toContainText('「ドン・キホーテ」を確認済にしました');
 expect(Math.abs(await page.evaluate(()=>window.scrollY)-listY)).toBeLessThan(80);
 // 完了メッセージは下部ナビの上のバーで見え、フォーカスは同じ行に残る
 const bar=await page.locator('.quick-review-statusbar').boundingBox();
 expect(bar.y).toBeGreaterThanOrEqual(0);
 expect(bar.y+bar.height).toBeLessThanOrEqual(844);
 await expect(page.getByLabel('ドン・キホーテの費目を変更')).toBeFocused();
 await page.getByRole('button',{name:'完了メッセージを閉じる',exact:true}).click();
 await expect(page.locator('.quick-review-statusbar')).toHaveCount(0);
 await expect(page.getByLabel('ドン・キホーテの費目を変更')).toBeFocused();

 // 要確認キュー: 分類して行が消えても、キューの先頭へ跳ばず次の行へ移る
 await page.locator('#nav [data-tab="review"]').click();
 const select=page.getByLabel('ドン・キホーテの費目を変更');
 await select.scrollIntoViewIfNeeded();
 const reviewY=await page.evaluate(()=>window.scrollY);
 await select.selectOption('food');
 await expect(page.locator('#reviewQueueTitle')).toContainText('要確認 1件');
 await expect(page.locator('#quickReviewStatus')).toContainText('「食費」に変更しました');
 expect(Math.abs(await page.evaluate(()=>window.scrollY)-reviewY)).toBeLessThan(120);
 await expect(page.getByLabel('西友の費目を変更')).toBeFocused();
});

test('基本ボタンとチェックボックス行が44px以上のタップ対象になる',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await openDemo(page);
 // 年間推移の棒（12本横並びで幅は例外。月別一覧が広い導線）を除く表示中ボタン
 const smallButtons=await page.evaluate(()=>[...document.querySelectorAll('button')]
  .filter(b=>b.offsetParent&&!b.closest('.annual')&&!b.closest('details:not([open])'))
  .map(b=>({text:b.textContent.trim().replace(/\s+/g,' ').slice(0,20),height:b.getBoundingClientRect().height}))
  .filter(b=>b.height<44));
 expect(smallButtons).toEqual([]);
 // 登録フォームの詳細設定内「分類を記憶する」チェックボックス行
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryDetails > summary').click();
 const remember=page.locator('label:has(> input[name="remember"])');
 expect((await remember.boundingBox()).height).toBeGreaterThanOrEqual(44);
 // 固定費フォームの「予定に含める」と保存ボタン
 await page.locator('#nav [data-tab="home"]').click();
 await page.locator('[data-go="fixed"]').first().click();
 await page.locator('#fixedNew').click();
 const active=page.locator('label:has(> input[name="active"])');
 expect((await active.boundingBox()).height).toBeGreaterThanOrEqual(44);
 expect((await page.locator('#fixedSave').boundingBox()).height).toBeGreaterThanOrEqual(44);
 // 横溢れなし
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(0);
});

test('要確認から詳細編集で分類保存してもキューへ着地し完了が分かる',async({page})=>{
 await openDemo(page);
 await page.locator('#homeReviewJump').click();
 await expect(page.locator('#reviewQueueTitle')).toContainText('要確認 2件');
 // 分割など詳細画面で直す経路。従来は保存後に確認タブ先頭へ戻り、
 // キューまで毎回スクロールし直す必要があった
 await page.locator('#reviewQueue [data-edit]').filter({hasText:'西友'}).click();
 await page.getByRole('button',{name:'編集する',exact:true}).click();
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.locator('#reviewQueueTitle')).toContainText('要確認 1件');
 await expect(page.locator('#quickReviewStatus')).toContainText('「西友」を保存しました');
 // 先頭へ跳ばず、残りの行（次の要確認）の操作先へフォーカスが移る
 expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(300);
 await expect(page.getByLabel('ドン・キホーテの費目を変更')).toBeFocused();
 await expect(page.locator('#reviewQueue')).toBeInViewport();
});

test('絞り込み中の明細を詳細編集で対象外にすると解除したことが分かる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#advancedFilters > summary').click();
 await page.locator('#filter').selectOption('food');
 await expect(page.locator('.ledger-count')).toContainText('1件');
 await page.locator('#results [data-edit]').filter({hasText:'サミット'}).click();
 await page.getByRole('button',{name:'編集する',exact:true}).click();
 await page.locator('#single').selectOption('daily');
 await page.locator('#save').click();
 // 保存した明細を見せるため絞り込みは解除されるが、無言で全件に戻らない
 await expect(page.locator('#quickReviewStatus')).toContainText('「サミット」を保存しました');
 await expect(page.locator('#quickReviewStatus')).toContainText('絞り込みを解除しました');
 await expect(page.locator('#filter')).toHaveValue('');
 await expect(page.locator('.ledger-count')).toContainText('6件');
 await expect(page.locator('#results [data-edit]').filter({hasText:'サミット'})).toBeFocused();
});
