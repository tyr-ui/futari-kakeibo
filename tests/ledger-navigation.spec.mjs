import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
}

test('ホームの費目別支出から表示月のその費目の明細へ移動できる',async({page})=>{
 await openDemo(page);
 const categories=page.locator('[data-home-section="categories"]');
 await expect(categories).toContainText('費目を押すと、表示月のその費目の明細を表示します。');
 await categories.getByRole('button',{name:'食費の明細を表示（表示月）'}).click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#filter')).toHaveValue('food');
 const results=page.locator('#results');
 await expect(results).toContainText('1件');
 await expect(results).toContainText('サミット');
 await expect(results).not.toContainText('西友');
});

test('ドーナツ表示の凡例からも費目の明細へ移動できる',async({page})=>{
 await openDemo(page);
 const categories=page.locator('[data-home-section="categories"]');
 await categories.getByRole('button',{name:'ドーナツグラフ'}).click();
 await categories.getByRole('button',{name:'住居費の明細を表示（表示月）'}).click();
 await expect(page.locator('#filter')).toHaveValue('housing');
 await expect(page.locator('#results')).toContainText('家賃');
 await expect(page.locator('#results')).not.toContainText('サミット');
});

test('月末照合の進捗が分かり、未確定の明細だけを一覧で確認できる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 const panel=page.locator('#monthEndPanel');
 await expect(panel.locator('#monthEndProgress')).toContainText('確認済 4件 ／ 未確定 2件');
 await expect(panel).toContainText('要確認（未分類・重複候補）とは別の、確定明細との照合用です。');
 await panel.getByRole('button',{name:'未確定 2件の明細を確認'}).click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#statusFilter')).toHaveValue('pending');
 const results=page.locator('#results');
 await expect(results).toContainText('2件');
 await expect(results).toContainText('西友');
 await expect(results).toContainText('ドン・キホーテ');
 await expect(results).not.toContainText('サミット');
});

test('未確定が0件の月は月末照合ボタンが無効になる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'前月'}).click();
 const panel=page.locator('#monthEndPanel');
 await expect(panel.locator('#monthEndProgress')).toContainText('未確定 0件');
 await expect(panel.getByRole('button',{name:'未確定の明細はありません'})).toBeDisabled();
});

test('年間推移の棒をキーボードで押してもフォーカスがその月の棒に残る',async({page})=>{
 await openDemo(page);
 const november=page.locator('.annual button[data-month$="-11"]');
 await november.focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('#month')).toHaveValue(/-11$/);
 // 従来は再描画でフォーカスが消え、キーボード操作を続けられなかった
 await expect(november).toBeFocused();
});

test('下部ナビと家計切替をキーボードで押してもフォーカスがそのボタンに残る',async({page})=>{
 await openDemo(page);
 const listTab=page.locator('#nav [data-tab="list"]');
 await listTab.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 // 並べ替えのDOM移動と再描画でフォーカスがbodyへ落ちていた
 await expect(listTab).toBeFocused();
 const personal=page.locator('[data-mode="personal"]');
 await personal.focus();
 await page.keyboard.press('Enter');
 await expect(personal).toHaveAttribute('aria-pressed','true');
 await expect(personal).toBeFocused();
 const shared=page.locator('[data-mode="shared"]');
 await shared.focus();
 await page.keyboard.press('Enter');
 await expect(shared).toHaveAttribute('aria-pressed','true');
 await expect(shared).toBeFocused();
});

test('画面内ボタンで移動してもフォーカスが着地先の見出しに移る',async({page})=>{
 await openDemo(page);
 // 画面内ボタンは再描画で消えるため、従来はフォーカスがbodyへ落ちていた
 const addButton=page.getByRole('button',{name:'＋ 取引を登録'});
 await addButton.focus();
 await page.keyboard.press('Enter');
 // 新規登録だけは見出しでなく金額欄へ直接入る
 await expect(page.getByRole('heading',{name:'取引を登録'})).toBeVisible();
 await expect(page.locator('#entryAmount')).toBeFocused();
 const existing=page.getByRole('button',{name:'既存明細を探す'});
 await existing.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeFocused();
 const row=page.locator('button').filter({hasText:'サミット'}).first();
 await row.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'明細を確認・修正'})).toBeFocused();
 // 明細から戻るときは従来どおり元の行へ戻る（見出しで上書きしない）
 const back=page.getByRole('button',{name:'明細一覧に戻る'});
 await back.focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('button').filter({hasText:'サミット'}).first()).toBeFocused();
 // 要確認の絞り込みを変えても選択欄にフォーカスが残る
 await page.locator('#nav [data-tab="review"]').click();
 const reviewFilter=page.locator('#reviewFilter');
 await reviewFilter.focus();
 await page.keyboard.press('ArrowDown');
 await expect(reviewFilter).toHaveValue('unknown');
 await expect(reviewFilter).toBeFocused();
});

test('前月の要確認は月が替わっても表示月以外として知らせ、最古の月へ移動できる',async({page})=>{
 await openDemo(page);
 const currentMonth=await page.locator('#month').inputValue();
 const [year,mon]=currentMonth.split('-').map(Number);
 const prev=new Date(year,mon-2,15);
 const prevMonth=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`;
 const prevLabel=`${prev.getFullYear()}年${prev.getMonth()+1}月`;
 // 前月に未分類を1件登録する
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1234');
 await page.locator('#entryStore').fill('前月未分類店');
 await page.locator('#entryDate').fill(`${prevMonth}-15`);
 await page.locator('#single').selectOption('unknown');
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('前月未分類店');
 // 今月のホームへ戻ると、表示月の要確認とは別枠で前月分が見える
 await page.locator('#nav [data-tab="home"]').click();
 await page.getByRole('button',{name:'翌月'}).click();
 await expect(page.locator('#month')).toHaveValue(currentMonth);
 await expect(page.locator('[data-home-section="actions"]')).toContainText('表示月以外にも要確認 1件あります');
 await expect(page.locator('[data-home-section="actions"]')).toContainText(`最古：${prevLabel}`);
 // 確認・設定でも未処理合計とは別に表示され、ボタンで前月のキューへ着地する
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('.pending-review')).toContainText('表示月以外にも要確認 1件あります');
 await page.locator('.pending-review').getByRole('button',{name:`${prevLabel}の要確認を確認`}).click();
 await expect(page.locator('#month')).toHaveValue(prevMonth);
 await expect(page.locator('#reviewQueue')).toContainText('前月未分類店');
 await expect(page.locator('#reviewFilter')).toBeFocused();
});

test('明細一覧の日付見出しに件数と純支出の小計が出る',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 日付だけでは、その日にいくら使ったか明細を足さないと分からなかった
 const headers=page.locator('.date-group h2');
 await expect(headers.first()).toContainText('1件 ・ 純支出 4,280円');
 // 同日に支出と返金を足すと、返金反映の小計になる
 const month=await page.locator('#month').inputValue();
 for(const [amount,store,kind] of [['1000','同日追加店','expense'],['-500','返金テスト店','refund']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(month+'-20');
  if(kind!=='expense')await page.locator('#entryKind').selectOption(kind);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 await expect(headers.filter({hasText:month.replace('-','/')+'/20'})).toContainText('3件 ・ 純支出 42,500円');
 // 絞り込み中は表示分だけの小計だと分かる
 await page.locator('#search').fill('サミット');
 await expect(headers.first()).toContainText('純支出（表示分） 42,000円');
 // 除外済み一覧では純支出を出さず件数だけにする
 await page.locator('#results [data-edit]').first().click();
 await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('');
 await page.locator('#advancedFilters summary').click();
 await page.locator('#statusFilter').selectOption('excluded');
 await expect(headers.first()).toContainText('1件');
 await expect(headers.first()).not.toContainText('純支出');
});

test('月移動はクリック・表示月入力でもフォーカスが月操作に残る',async({page})=>{
 await openDemo(page);
 const currentMonth=await page.locator('#month').inputValue();
 const [year,mon]=currentMonth.split('-').map(Number);
 const prev=new Date(year,mon-2,15);
 const prevMonth=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`;
 // キーボードのEnterでは残っていたが、クリック／タップでは再描画で
 // 押したボタンが消え、フォーカスがbodyへ落ちて続きの操作位置を失っていた
 await page.getByRole('button',{name:'前月'}).click();
 await expect(page.locator('#month')).toHaveValue(prevMonth);
 await expect(page.getByRole('button',{name:'前月'})).toBeFocused();
 // 「今月に戻る」は戻ると消えるため、表示月の入力欄へ着地する
 await page.getByRole('button',{name:'今月に戻る'}).click();
 await expect(page.locator('#month')).toHaveValue(currentMonth);
 await expect(page.locator('#month')).toBeFocused();
 // 表示月を直接選んでも入力欄にフォーカスが残る
 await page.locator('#month').fill(prevMonth);
 await page.keyboard.press('Enter');
 await expect(page.locator('#month')).toHaveValue(prevMonth);
 await expect(page.locator('#month')).toBeFocused();
 // 明細タブでも同じ（検索条件は保たれる）
 await page.locator('#nav [data-tab="list"]').click();
 await page.getByRole('button',{name:'翌月'}).click();
 await expect(page.locator('#month')).toHaveValue(currentMonth);
 await expect(page.getByRole('button',{name:'翌月'})).toBeFocused();
});

test('ホームの収入・資金移動の区分から表示月のその区分の明細へ移動できる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('300000');
 await page.locator('#entryStore').fill('月例振込');
 await page.locator('#entryDate').fill(todayText);
 await page.locator('#entryKind').selectOption('income');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#nav [data-tab="home"]').click();
 // 金額表示だけで、内訳の明細へ行く導線がなかった
 const income=page.locator('[data-home-section="income"]');
 await expect(income).toContainText('区分を押すと、表示月のその区分の明細を表示します。');
 await income.getByRole('button',{name:'収入の明細を表示（表示月）'}).click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#filter')).toHaveValue('kind:income');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('#results')).toContainText('月例振込');
 await expect(page.locator('#results')).not.toContainText('サミット');
 await expect(page.locator('#results .ledger-count')).toBeFocused();
 // 0円の区分も押せて、空状態と解除導線が出る
 await page.locator('#nav [data-tab="home"]').click();
 await income.getByRole('button',{name:'振替の明細を表示（表示月）'}).click();
 await expect(page.locator('#filter')).toHaveValue('kind:transfer');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await expect(page.locator('#results')).toContainText('該当する明細はありません');
});
