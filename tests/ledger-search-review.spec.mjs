import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
}

test('表示月にない検索結果は他月の一致として出て、その月へ移動できる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#search').fill('サミット');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('.other-month-results')).toHaveCount(0);
 await page.getByRole('button',{name:'前月'}).click();
 await expect(page.locator('#search')).toHaveValue('サミット');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 const other=page.locator('.other-month-results');
 await expect(other).toContainText('表示月以外で一致 1件');
 await expect(other).toContainText('サミット');
 await expect(other).toContainText('上の件数・合計には含みません');
 await other.getByRole('button',{name:/サミット.*の月へ移動して表示/}).click();
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('.other-month-results')).toHaveCount(0);
});

test('一致がどこにもない検索では他月セクションを出さない',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#search').fill('存在しない店xyz');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await expect(page.locator('.other-month-results')).toHaveCount(0);
});

test('確認状態の絞り込みを保ったまま他月の一致へ移動できる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#search').fill('サミット');
 await page.locator('#advancedFilters summary').click();
 await page.locator('#statusFilter').selectOption('confirmed');
 await page.getByRole('button',{name:'前月'}).click();
 await expect(page.locator('.other-month-results')).toContainText('表示月以外で一致 1件');
 await page.locator('[data-other-month]').click();
 await expect(page.locator('#statusFilter')).toHaveValue('confirmed');
 await expect(page.locator('#results')).toContainText('サミット');
});

test('要確認の重複候補は相手の明細を一覧で比較できる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('.duplicate-candidate')).toHaveCount(0);
 const month=await page.locator('#month').inputValue();
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('4280');
 await page.locator('#entryStore').fill('西友');
 await page.locator('#entryDate').fill(month+'-24');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#nav [data-tab="review"]').click();
 const candidates=page.locator('.duplicate-candidate');
 await expect(candidates.first()).toBeVisible();
 await expect(page.locator('#reviewQueue')).toContainText('候補：');
 await expect(page.locator('#reviewQueue')).toContainText('西友 ／ 4,280円 ／ メール');
 await expect(page.locator('#reviewQueue')).toContainText('西友 ／ 4,280円 ／ 手入力');
});

test('明細検索はひらがな・小さいかなの表記ゆれでも店舗名に一致する',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 店舗名はカタカナで取り込まれることが多く、ひらがな入力で0件になっていた
 for(const query of ['さみっと','サミツト','どん・きほーて']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 // 金額・費目の検索は従来どおり
 await page.locator('#search').fill('さみっと 42000円');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#search').fill('食費');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('重複候補や確認済の未分類で登録すると完了表示が要確認入りを知らせる',async({page})=>{
 await openDemo(page);
 const month=await page.locator('#month').inputValue();
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('42000');
 await page.locator('#entryStore').fill('サミット');
 await page.locator('#entryDate').fill(month+'-20');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 // 従来は重複候補として要確認に入るのに「確認不要です」と出ていた
 await expect(page.locator('#newEntryReceipt')).toContainText('要確認に入りました（重複候補）');
 await expect(page.locator('#newEntryReceipt')).not.toContainText('確認不要');
 // 確認済で登録した未分類も要確認の対象なので同じく知らせる
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('2222');
 await page.locator('#entryStore').fill('確認済未分類店');
 await page.locator('#single').selectOption('unknown');
 await page.locator('#entryDetails > summary').click();
 await page.locator('#entryStatus').selectOption('confirmed');
 await page.locator('#save').click();
 await expect(page.locator('#newEntryReceipt')).toContainText('要確認に入りました（未分類）');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('#reviewQueue')).toContainText('確認済未分類店');
});

test('明細検索は店舗名・費目と裸の金額を並べても一致する',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 従来は円・¥が付いていないと金額として扱われず、複合検索が0件だった
 for(const query of ['サミット 42000','さみっと 42,000','食費 42000','サミット　42000']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
  await expect(page.locator('#results')).toContainText('サミット');
 }
 // 金額が合わなければ一致しない。円付き・金額のみの従来検索も不変
 await page.locator('#search').fill('サミット 9999');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('サミット 42000円');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#search').fill('42000');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索欄は検索用入力で、消去しても全件に戻る',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await expect(page.locator('#search')).toHaveAttribute('type','search');
 await page.locator('#search').fill('サミット');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 // ブラウザの消去ボタン相当（searchイベント）でも絞り込みが解除される
 await page.locator('#search').evaluate(el=>{el.value='';el.dispatchEvent(new Event('search',{bubbles:true}))});
 await expect(page.locator('#results .ledger-count')).toContainText('6件');
});

test('明細検索は確認状態・取得元の表示語でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 一覧に表示される「メール・未確定」等をそのまま入力しても0件だった
 for(const [query,count] of [['メール 未確定','2件'],['手入力 確認済','2件'],['西友 未確定','1件'],['未確定','2件'],['メール','4件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('西友 確認済');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 // 従来の店舗名・金額検索は不変
 await page.locator('#search').fill('サミット 42000');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索は中黒を省いた店舗名・費目でも見つかる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「ドン・キホーテ」「家具・家電」は中黒を省くと0件だった
 for(const [query,count] of [['ドンキ','1件'],['ドンキホーテ','1件'],['家具家電','1件'],['ドンキ 3000','1件'],['ドンキ 未確定','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 // 中黒あり・従来検索は不変
 await page.locator('#search').fill('ドン・キホーテ');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#search').fill('家具・家電');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 // 引っ越し・初期費用の明細も中黒省略・表記ゆれで見つかる
 const month=await page.locator('#month').inputValue();
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('8000');
 await page.locator('#entryStore').fill('引っ越し業者');
 await page.locator('#entryDate').fill(month+'-15');
 await page.locator('#single').selectOption('moving');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 for(const query of ['引っ越し初期費用','引越し初期費用']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
});

test('明細検索は年月だけでも利用日で絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const month=await page.locator('#month').inputValue();
 const [year,monthNumber]=month.split('-').map(Number);
 // 「12月」「2026年12月」等は日付まで書かないと0件だった
 for(const query of [`${monthNumber}月`,`${year}年${monthNumber}月`,`${year}年`]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('6件');
 }
 await page.locator('#search').fill('13月');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 // 表示月以外は他月の一致として提示され、その月へ移動できる
 await page.getByRole('button',{name:'前月'}).click();
 await page.locator('#search').fill(`${monthNumber}月`);
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await expect(page.locator('.other-month-results')).toContainText('表示月以外で一致 6件');
 await page.locator('[data-other-month]').first().click();
 await expect(page.locator('#results .ledger-count')).toContainText('6件');
});

test('明細検索は半角カナと店舗名の空白省略でも見つかる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 銀行通知からコピーした半角カナ（ｻﾐｯﾄ等）は小さいカナを含むと0件だった
 for(const [query,count] of [['ｻﾐｯﾄ','1件'],['ｶﾞｽ','1件'],['ﾄﾞﾝｷ','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 // 空白入りの店舗名・半角カナの店舗名も、空白なし・全角で見つかる
 const month=await page.locator('#month').inputValue();
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1200');
 await page.locator('#entryStore').fill('テスト 店');
 await page.locator('#entryDate').fill(month+'-15');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('テスト店');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1300');
 await page.locator('#entryStore').fill('ﾃｽﾄﾃﾝ');
 await page.locator('#entryDate').fill(month+'-16');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 for(const query of ['テストテン','てすとてん']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 // 従来検索は不変
 await page.locator('#search').fill('サミット 42000');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索は日だけ・「日」を省いた月日・金額の万表記でも一致する',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 年月は対応済みなのに日だけ・月日（日省略）・万表記は0件だった
 for(const query of ['24日','12月24','4万2000','4.2万','サミット 4万2000','10万','24日 未確定']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 await page.locator('#search').fill('24日');
 await expect(page.locator('#results')).toContainText('西友');
 // 範囲外の日は通常の語として扱い、一致しない
 await page.locator('#search').fill('32日');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は金額の千・百表記でも一致する',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 万表記は対応済みでも千・百表記（4千280／4万2千等）は0件だった
 for(const query of ['4千280','西友 4千280','4万2千','42千','420百','4.28千','サミット 4万2千']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 await page.locator('#search').fill('4千280');
 await expect(page.locator('#results')).toContainText('西友');
 // 金額が違う千表記・従来の万表記は不変
 await page.locator('#search').fill('4千281');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('4万2000');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索は支払い方法の正式名称・略称と要確認の語でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // フォーム・詳細に表示される正式名称（クレジットカード等）や略称では0件だった
 for(const query of ['クレジットカード','クレカ']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('4件');
 }
 // 要確認は未分類・重複候補だけ（定義は不変）。分類済みは含まない
 await page.locator('#search').fill('要確認');
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 await page.locator('#search').fill('西友 要確認');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#search').fill('サミット 要確認');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 // デビットカード・その他（支払い方法／費目）も表示どおりに検索できる
 const month=await page.locator('#month').inputValue();
 for(const [store,payment,category] of [['支払甲','debit','food'],['支払乙','other','food'],['費目乙','cash','other']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill('1100');
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(month+'-10');
  await page.locator('#entryPaymentMethod').selectOption(payment);
  await page.locator('#single').selectOption(category);
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const [query,count] of [['デビットカード','1件'],['デビット','1件'],['その他','2件'],['現金','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
});

test('明細検索は金額の範囲（以上・以下・未満・超・〜）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 完全一致しかなく、大きい支出・小さい支出をまとめて探せなかった
 for(const [query,count] of [['1万円以上','3件'],['10000円以上','3件'],['5000円以下','2件'],['4280円未満','1件'],['42000円超','1件'],['食費 1万円以上','1件'],['4000円〜5000円','1件'],['4千円から5千円','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 // 返金も金額の大きさ（絶対額）で比べ、区分と並べれば支出だけに絞れる
 const month=await page.locator('#month').inputValue();
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryKind').selectOption('refund');
 await page.locator('#entryAmount').fill('-42000');
 await page.locator('#entryStore').fill('返金甲');
 await page.locator('#entryDate').fill(month+'-10');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('4万円以上');
 await expect(page.locator('#results .ledger-count')).toContainText('3件');
 await page.locator('#search').fill('支出 4万円以上');
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
 // 金額として読めない語・完全一致は従来どおり
 await page.locator('#search').fill('abc円以上');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('4万2000');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索は今日・明日・今月・先月などの相対日付でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 const shiftMonths=(base,months)=>{const [year,month]=base.slice(0,7).split('-').map(Number);const total=year*12+(month-1)+months;return String(Math.floor(total/12)).padStart(4,'0')+'-'+String(total%12+1).padStart(2,'0')+'-15'};
 // 年月・日は書けても「明日の明細」「先月の明細」は0件だった
 for(const [store,date,amount] of [['先月店',shiftMonths(todayText,-1),'1111'],['来月店',shiftMonths(todayText,1),'2222'],['今日店',todayText,'3333'],['明日店',shiftDays(todayText,1),'4444']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(date);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await page.locator('#search').fill(store+' '+{'先月店':'先月','来月店':'来月','今日店':'今日','明日店':'明日'}[store]);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
  await expect(page.locator('#results')).toContainText(store);
 }
 // 読み（あした）でも一致し、違う相対日付では一致しない
 await page.locator('#search').fill('明日店 あした');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await page.locator('#search').fill('明日店 今日');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は週・曜日・旬の語でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 const weekdayNames=['日曜','月曜','火曜','水曜','木曜','金曜','土曜'];
 const todayWeekday=new Date(todayText+'T00:00:00Z').getUTCDay();
 // 次の土曜（週末）と次の月曜（平日）、今月の上旬（5日）
 const nextSaturday=shiftDays(todayText,(6-todayWeekday+7)%7||7);
 const nextMonday=shiftDays(todayText,(1-todayWeekday+7)%7||7);
 // 相対日付は対応済みでも「先週」「週末」等は0件だった
 for(const [store,date,amount,query] of [
  ['今週店',todayText,'1111','今週'],
  ['先週店',shiftDays(todayText,-7),'2222','先週'],
  ['来週店',shiftDays(todayText,7),'3333','来週'],
  ['週末店',nextSaturday,'4444','週末'],
  ['平日店',nextMonday,'5555','平日'],
  ['曜日店',todayText,'6666',weekdayNames[todayWeekday]],
  ['上旬店',todayText.slice(0,8)+'05','7777','上旬']
 ]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(date);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await page.locator('#search').fill(store+' '+query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
  await expect(page.locator('#results')).toContainText(store);
 }
 // 違う週・曜日・旬では一致しない
 await page.locator('#search').fill('先週店 今週');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('週末店 平日');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('曜日店 '+weekdayNames[(todayWeekday+1)%7]);
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
 await page.locator('#search').fill('上旬店 下旬');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は概算金額（約・前後・◯円台）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 金額をうろ覚えで探す入力（約5千円等）は0件だった
 for(const [query,count] of [['約5千円','1件'],['約5000円','1件'],['4000円前後','1件'],['4千円くらい','1件'],['約3千円','1件'],['4千円台','1件'],['4000円台','1件'],['1万円台','1件'],['食費 4万円台','1件'],['西友 約4000円','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('約5千円');
 await expect(page.locator('#results')).toContainText('西友');
 await page.locator('#search').fill('1万円台');
 await expect(page.locator('#results')).toContainText('東京ガス');
 // 範囲外・金額として読めない語は一致しない
 for(const query of ['約7千円','4280円台','abc円台','約abc円','西友 約1万円']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('0件');
 }
});

test('明細検索は「◯◯以外」「-◯◯」で費目・店舗・状態を除ける',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「家賃を除いた支出」のような除外入力は0件だった
 for(const [query,count] of [['食費以外','5件'],['住居費以外','5件'],['西友以外','5件'],['-西友','5件'],['未分類以外','4件'],['未確定以外','4件'],['要確認以外','4件'],['1万円以上以外','3件'],['42000以外','5件'],['支出 食費以外','5件'],['食費以外 未確定','2件'],['-食費 -住居費','4件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('住居費以外');
 await expect(page.locator('#results')).not.toContainText('家賃');
 await expect(page.locator('#results')).toContainText('サミット');
 // 負の金額は従来どおり金額として扱い、除外にはならない
 await page.locator('#search').fill('-5000円');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は日付の範囲（◯月◯日から◯月◯日）でも絞れる',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 金額の範囲は対応済みでも、期間で探す入力は0件だった
 for(const [query,count] of [['12月1日から12月10日','1件'],['12/12〜12/21','4件'],['12月18日〜12月24日','4件'],['12月24日から12月18日','4件'],['2026年12月1日から2026年12月10日','1件'],['食費 12月1日から12月31日','1件'],['12/1-12/10','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('12月1日から12月10日');
 await expect(page.locator('#results')).toContainText('家賃');
 // 日付として読めない語・範囲外は一致しない。金額の範囲は従来どおり
 for(const query of ['13月1日から13月10日','12月25日から1月5日']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('0件');
 }
 await page.locator('#search').fill('4000円〜5000円');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});

test('明細検索は「または」「、」でどちらかに合う明細を探せる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「どちらの店だったか」曖昧な記憶のOR入力は0件だった
 for(const [query,count] of [['西友またはサミット','2件'],['西友、サミット','2件'],['食費、光熱費','2件'],['食費または光熱費','2件'],['西友|サミット','2件'],['存在しない店またはサミット','1件'],['西友 4280円またはサミット 42000円','2件'],['食費以外または住居費','5件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('西友またはサミット');
 await expect(page.locator('#results')).toContainText('西友');
 await expect(page.locator('#results')).toContainText('サミット');
 // 空白は従来どおりANDで、区切りだけの入力は一致しない
 for(const query of ['西友 サミット','、','または','存在しない店または存在しない店2']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('0件');
 }
});

test('明細検索は日付の片側範囲（20日以降・今日以降）と日だけの範囲でも絞れる',async({page})=>{
 // 月末・年末でも、相対日付を実行日の偶然に依存させない。
 const fixedNow=new Date('2026-12-31T03:00:00Z');
 await page.clock.setFixedTime(fixedNow);
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthNumber=Number((await page.locator('#month').inputValue()).slice(5,7));
 // 金額は以上・以下で片側に絞れても日付は両端の範囲しかなく、
 // 「20日以降の支出」「18日から21日」は0件だった（デモ明細は1・12・18・20・21・24日）
 for(const [query,count] of [['20日以降','3件'],['20日以前','4件'],['20日まで','4件'],['20日から','3件'],['20日より後','2件'],['20日より前','3件'],['18日から21日','3件'],['20日〜21日','2件'],[monthNumber+'月20日以降','3件'],[monthNumber+'/20以降','3件'],['食費 20日以降','1件'],['20日以降以外','3件'],['24日以降または1日以前','2件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('20日以降');
 await expect(page.locator('#results')).toContainText('西友');
 await expect(page.locator('#results')).not.toContainText('家賃');
 // 日付として読めない語は一致しない
 for(const query of ['32日以降','0日以前','13月1日以降']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('0件');
 }
 // 相対日付の片側（今日以降・昨日以前）も今日基準で絞れる
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(fixedNow);
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 for(const [store,date,amount] of [['昨日店',shiftDays(todayText,-1),'1111'],['今日店',todayText,'2222'],['明日店',shiftDays(todayText,1),'3333']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(date);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 // 表示月内の件数として検証。年をまたぐ明日店も対象月へ移動してから検索する。
 for(const [query,count,targetDate] of [['今日店 今日以降','1件',todayText],['明日店 今日以降','1件',shiftDays(todayText,1)],['昨日店 今日以降','0件',shiftDays(todayText,-1)],['昨日店 昨日以前','1件',shiftDays(todayText,-1)],['今日店 昨日以前','0件',todayText],['今日店 今月以降','1件',todayText]]){
  const targetMonth=targetDate.slice(0,7);
  await page.locator('#month').fill(targetMonth);
  await expect(page.locator('#month')).toHaveValue(targetMonth);
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
});

test('明細検索は支払い方法の部分語・同義語でも絞れ、未指定は未指定の明細だけに合う',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 正式名称・略称（クレジットカード／クレカ）は対応済みでも「カード」
 // 「クレジット」は0件で、逆に「未指定」はカード扱いのメール明細まで
 // 全件一致していた（デモはメール4件・手入力2件）
 for(const [query,count] of [['カード','4件'],['クレジット','4件'],['クレジットカード','4件'],['未指定','2件'],['未指定以外','4件'],['カード以外','2件'],['カードまたは未指定','6件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('未指定');
 await expect(page.locator('#results')).toContainText('東京ガス');
 await expect(page.locator('#results')).not.toContainText('西友');
 // 銀行振込・引落／電子マネー／現金／デビットの同義語・部分語
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 for(const [store,amount,payment] of [['振込店','1111','bank'],['マネー店','2222','emoney'],['現金店','3333','cash'],['デビット店','4444','debit']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#entryPaymentMethod').selectOption(payment);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const query of ['振込店 引き落とし','振込店 口座振替','振込店 銀行','マネー店 QR決済','マネー店 スマホ決済','現金店 現金払い','デビット店 カード']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 // クレジットはデビットを含めない
 await page.locator('#search').fill('デビット店 クレジット');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は助詞でつないだ言い回し（12月の食費・西友で・今月分）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthNumber=Number((await page.locator('#month').inputValue()).slice(5,7));
 // 空白で区切る検索語しか対応しておらず、助詞でつないだ自然な入力は
 // すべて0件だった（デモ明細6件、食費はサミット1件、カード扱い4件）
 for(const [query,count] of [[monthNumber+'月の食費','1件'],['今月の食費','1件'],['食費の明細','1件'],['西友で','1件'],['西友の明細','1件'],['今月分','6件'],[monthNumber+'月分','6件'],['明細','6件'],['食費は','1件'],['カードで','4件'],['食費の明細以外','5件'],['西友でまたはサミットで','2件'],['20日まで','4件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill(monthNumber+'月の食費');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).not.toContainText('西友');
 // 「の」を含む店舗名は割らず、そのまま探せる
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1111');
 await page.locator('#entryStore').fill('道の駅');
 await page.locator('#entryDate').fill(todayText);
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('道の駅');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('#results')).toContainText('道の駅');
 await page.locator('#search').fill('存在しない店の明細');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索は前半・後半・月初・月末・半期・四半期・年末・年始でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthValue=await page.locator('#month').inputValue();
 const [year,monthNumber]=monthValue.split('-').map(Number);
 const daysInMonth=new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
 // デモ明細は1・12・18・20・21・24日。旬は対応済みでも「月末の支出」
 // 「後半の支出」「下半期の支出」は0件だった
 const monthEndCount=[1,12,18,20,21,24].filter(day=>day>daysInMonth-5).length;
 const quarter=Math.floor((monthNumber-1)/3)+1;
 const otherQuarter=quarter===1?2:1;
 for(const [query,count] of [['前半','2件'],['後半','4件'],['月前半','2件'],['月後半','4件'],['月初','1件'],['月末',monthEndCount+'件'],['上半期',(monthNumber<=6?6:0)+'件'],['下半期',(monthNumber>=7?6:0)+'件'],['半期','6件'],['第'+quarter+'四半期','6件'],['第'+otherQuarter+'四半期','0件'],['四半期','6件'],['年末',(monthNumber===12?6:0)+'件'],['年始',(monthNumber===1?6:0)+'件'],['後半 食費','1件'],['後半以外','2件'],['月末または月初',(monthEndCount+1)+'件'],['げっしょ','1件'],['ぜんはん','2件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('後半');
 await expect(page.locator('#results')).toContainText('西友');
 await expect(page.locator('#results')).not.toContainText('家賃');
 // 月の最終日の明細は月末に入り、前半には入らない
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('2222');
 await page.locator('#entryStore').fill('月末店');
 await page.locator('#entryDate').fill(monthValue+'-'+String(daysInMonth).padStart(2,'0'));
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('月末');
 await expect(page.locator('#results .ledger-count')).toContainText((monthEndCount+1)+'件');
 await expect(page.locator('#results')).toContainText('月末店');
 await page.locator('#search').fill('前半');
 await expect(page.locator('#results .ledger-count')).toContainText('2件');
});

test('明細検索は列挙（食費と光熱費・西友かサミット）と限定（食費だけ）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「または」「、」だけ対応で、自然な列挙・限定の言い回しは0件だった
 // （デモ明細6件、食費・光熱費は各1件、未分類は2件）
 for(const [query,count] of [['食費と光熱費','2件'],['西友かサミット','2件'],['食費＆光熱費','2件'],['食費+光熱費','2件'],['食費だけ','1件'],['西友のみ','1件'],['未分類だけ','2件'],['食費だけの明細','1件'],['全件','6件'],['すべて','6件'],['食費と光熱費以外','4件'],['サミット','1件'],['ドン・キホーテ','1件'],['クレジットカード','4件'],['存在しない店か存在しない店2','0件'],['テストテン','0件'],['サミットと食費','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('食費と光熱費');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).toContainText('東京ガス');
 await expect(page.locator('#results')).not.toContainText('西友');
});

test('明細検索は漢数字の金額・日付（四万二千・十二月二十四日）でも絞れる',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthNumber=Number((await page.locator('#month').inputValue()).slice(5,7));
 const kanjiMonth=['一','二','三','四','五','六','七','八','九','十','十一','十二'][monthNumber-1];
 // 数字・万千百表記は対応済みでも、漢数字の金額・日付は0件だった
 for(const [query,count] of [['四万二千','1件'],['四千二百八十円','1件'],['十万円','1件'],['一万円以上','3件'],['約四千円','1件'],['四千円台','1件'],['四万二千 食費','1件'],[kanjiMonth+'月','6件'],['二十四日','1件'],[kanjiMonth+'月二十四日','1件'],[kanjiMonth+'月一日から'+kanjiMonth+'月十日','1件'],['二千二十六年','6件'],['四万二千以外','5件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('四万二千');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).not.toContainText('西友');
});

test('明細検索は質問・依頼の言い回し（食費はいくら・見せて）と電気代等の言い方でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 検索語だけ対応で、自然な聞き方・日常の言い方はすべて0件だった
 // （デモ明細6件、食費・光熱費は各1件）
 for(const [query,count] of [['食費はいくら','1件'],['今月の食費はいくらですか','1件'],['食費の合計','1件'],['合計','6件'],['いくら使った','6件'],['食費を見せて','1件'],['食費を探して','1件'],['食費を表示して','1件'],['西友で買ったもの','1件'],['食費は？','1件'],['食費って','1件'],['電気代','1件'],['ガス代','1件'],['食費代','1件'],['外食代','0件'],['存在しない店はいくら','0件'],['食費はいくら以外','5件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('食費はいくら');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).not.toContainText('西友');
 await page.locator('#search').fill('電気代');
 await expect(page.locator('#results')).toContainText('東京ガス');
});

test('明細検索は年中行事・固定日の祝日名（クリスマスイブ・大晦日・正月）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthValue=await page.locator('#month').inputValue();
 const [year,monthNumber]=monthValue.split('-').map(Number);
 // 日付そのものは書けても行事名では0件だった。デモ明細は表示月の
 // 1・12・18・20・21・24日で、年は問わず月日で比べる
 for(const [query,count] of [['クリスマスイブ',(monthNumber===12?1:0)+'件'],['クリスマス','0件'],['大晦日','0件'],['元日',(monthNumber===1?1:0)+'件'],['正月',(monthNumber===1?1:0)+'件'],['年末年始',(monthNumber===1?1:0)+'件'],['お盆','0件'],['ゴールデンウィーク',(monthNumber===5?1:0)+'件'],['こどもの日','0件'],['七夕','0件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 // 12月24日の明細はクリスマスイブに合い、クリスマス・年末年始には入らない
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1111');
 await page.locator('#entryStore').fill('イブ店');
 await page.locator('#entryDate').fill(year+'-12-24');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 // Saving a dated entry navigates to its month; restore the original
 // displayed month before testing cross-month results.
 await page.locator('#month').fill(monthValue);
 await page.locator('#search').fill('イブ店 クリスマスイブ');
 await expect(page.locator('#results .ledger-count')).toContainText((monthNumber===12?1:0)+'件');
 if(monthNumber!==12)await expect(page.locator('.other-month-results')).toContainText('イブ店');
 for(const query of ['イブ店 クリスマス','イブ店 年末年始']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('0件');
 }
});

test('明細検索は費目の読みと行事名の漢字表記（しょくひ・正月・お盆）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 const monthValue=await page.locator('#month').inputValue();
 const [year,monthNumber]=monthValue.split('-').map(Number);
 // 店舗名はかなで探せても費目の読みは0件で、正月・お盆・年末年始・節分は
 // 読み（しょうがつ等）でしか見つからなかった（デモ明細6件）
 for(const [query,count] of [['しょくひ','1件'],['こうねつひ','1件'],['じゅうきょひ','1件'],['みぶんるい','2件'],['がいしょく','0件'],['しょくひ以外','5件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('しょくひ');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).not.toContainText('西友');
 // 行事名の漢字表記は、該当日の明細を足して他月の一致で確かめる
 page.on('dialog',dialog=>dialog.accept());
 for(const [store,date,amount] of [['店A',year+'-01-01','1111'],['店B',year+'-08-14','2222'],['店C',year+'-02-03','3333']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(date);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 await page.locator('#month').fill(monthValue);
 await page.locator('#search').fill('正月');
 await expect(page.locator('#results .ledger-count')).toContainText((monthNumber===1?2:0)+'件');
 if(monthNumber!==1)await expect(page.locator('.other-month-results')).toContainText('店A');
 await page.locator('#search').fill('年末年始');
 await expect(page.locator('#results .ledger-count')).toContainText((monthNumber===1?2:0)+'件');
 if(monthNumber!==1)await expect(page.locator('.other-month-results')).toContainText('店A');
 await page.locator('#search').fill('お盆');
 await expect(page.locator('#results .ledger-count')).toContainText((monthNumber===8?1:0)+'件');
 if(monthNumber!==8)await expect(page.locator('.other-month-results')).toContainText('店B');
 await page.locator('#search').fill('節分');
 await expect(page.locator('#results .ledger-count')).toContainText((monthNumber===2?1:0)+'件');
 if(monthNumber!==2)await expect(page.locator('.other-month-results')).toContainText('店C');
});

test('明細検索は金額の比較・片側の言い回し（より高い・から・弱・数千円）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 以上・以下しか対応しておらず、比較・片側・概算の言い換えはすべて
 // 0件だった（デモ明細6件、金額は4280・3000・42000・14500・9500・100000）
 for(const [query,count] of [['5000円より高い','4件'],['5000円より安い','2件'],['5000円を超える','4件'],['5000円を下回る','2件'],['1万円を超えた','3件'],['4000円から','5件'],['4000円まで','1件'],['4280円ぴったり','1件'],['4280円ちょうど','1件'],['4500円弱','1件'],['4000円強','1件'],['5000円弱','0件'],['数千円','3件'],['数万円','1件'],['千円台','3件'],['万円台','2件'],['食費 5000円より高い','1件'],['5000円より高い以外','2件'],['存在しない店 5000円より高い','0件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('5000円より安い');
 await expect(page.locator('#results')).toContainText('西友');
 await expect(page.locator('#results')).not.toContainText('サミット');
});

test('明細検索は遡り期間（直近・過去30日・ここ1か月・1週間以内）でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 // 相対日付や片側範囲は対応済みでも、今日から遡る期間の言い回しは
 // すべて0件だった。直近・最近は直近7日間（今日含む）として扱う
 for(const [store,days,amount] of [['今日店',0,'1111'],['6日前店',-6,'2222'],['7日前店',-7,'3333'],['40日前店',-40,'4444'],['明日店',1,'5555']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(shiftDays(todayText,days));
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 // 登録結果の表示に店舗名が残るため閉じてから確かめる
 const closeReceipt=page.getByRole('button',{name:'登録結果を閉じる'});
 if(await closeReceipt.count())await closeReceipt.click();
 for(const [query,store,match] of [
  ['今日店 直近','今日店',true],['6日前店 直近','6日前店',true],
  ['7日前店 直近','7日前店',false],['7日前店 最近','7日前店',false],
  ['7日前店 過去30日','7日前店',true],['40日前店 過去30日','40日前店',false],
  ['40日前店 ここ3か月','40日前店',true],['40日前店 半年以内','40日前店',true],
  ['明日店 直近','明日店',false],['6日前店 7日以内','6日前店',true],
  ['7日前店 1週間以内','7日前店',false],['6日前店 3日前','6日前店',false],
  ['6日前店 3日前から','6日前店',false],['今日店 3日前から','今日店',true],
  ['今日店 最近の食費','今日店',true],['7日前店 直近以外','7日前店',true]
 ]){
  await page.locator('#search').fill(query);
  if(match)await expect(page.locator('#results')).toContainText(store);
  else await expect(page.locator('#results')).not.toContainText(store);
 }
});

test('明細検索は否定の言い回し（じゃない・を除く・抜き・以外で）でも除ける',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「以外」「-」だけ対応で、自然な否定はすべて0件だった（デモ明細6件）
 for(const [query,count] of [['食費じゃない','5件'],['食費ではない','5件'],['食費を除く','5件'],['食費を除いて','5件'],['食費抜き','5件'],['食費以外で','5件'],['西友以外は','5件'],['西友じゃない','5件'],['食費じゃない 未確定','2件'],['存在しない店じゃない','6件'],['食費じゃないまたは光熱費','5件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('食費じゃない');
 await expect(page.locator('#results')).not.toContainText('サミット');
 await expect(page.locator('#results')).toContainText('西友');
});

test('未来日の明細は行に明示され、「未来日」でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 // 未来日の明細は日付だけでは済んだ支出と見分けにくく、「未来日」で
 // 探しても0件だった（ホームの集計では未来日として分けられていた）
 for(const [store,days,amount] of [['今日店',0,'1111'],['明日店',1,'2222']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(shiftDays(todayText,days));
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 const closeReceipt=page.getByRole('button',{name:'登録結果を閉じる'});
 if(await closeReceipt.count())await closeReceipt.click();
 await page.locator('#search').fill('明日店');
 await expect(page.locator('#results')).toContainText('明日店');
 await expect(page.locator('#results')).toContainText('未来日');
 await page.locator('#search').fill('今日店');
 await expect(page.locator('#results')).toContainText('今日店');
 await expect(page.locator('#results')).not.toContainText('未来日');
 await page.locator('#search').fill('未来日');
 await expect(page.locator('#results')).toContainText('明日店');
 await expect(page.locator('#results')).not.toContainText('今日店');
 await page.locator('#search').fill('未来日以外');
 await expect(page.locator('#results')).toContainText('今日店');
 await expect(page.locator('#results')).not.toContainText('明日店');
});

test('明細検索は費目の日常語（電車代・スマホ代・家賃等）でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // 電気代等の「〜代」だけ対応で、交通費・通信費の日常語は0件だった
 for(const [store,amount,category] of [['交通店','1111','transport'],['通信店','2222','communication'],['住居店','3333','housing']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#single').selectOption(category);
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 const closeReceipt=page.getByRole('button',{name:'登録結果を閉じる'});
 if(await closeReceipt.count())await closeReceipt.click();
 for(const [query,store] of [['電車代','交通店'],['バス代','交通店'],['スマホ代','通信店'],['ネット代','通信店'],['家賃','住居店'],['電車代またはスマホ代','交通店']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results')).toContainText(store);
 }
 await page.locator('#search').fill('電車代以外');
 await expect(page.locator('#results')).not.toContainText('交通店');
 await expect(page.locator('#results')).toContainText('通信店');
});

test('明細検索は週・年の片側（先週から・先週まで・今年から）でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const shiftDays=(base,days)=>{const date=new Date(base+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 // 日・月の片側は対応済みでも「先週からの支出」は0件だった（週は月曜始まり）
 for(const [store,date,amount] of [['今週店',todayText,'1111'],['先週店',shiftDays(todayText,-7),'2222'],['来週店',shiftDays(todayText,7),'3333']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(date);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 const closeReceipt=page.getByRole('button',{name:'登録結果を閉じる'});
 if(await closeReceipt.count())await closeReceipt.click();
 for(const [query,store,match] of [
  ['先週店 先週から','先週店',true],['先週店 今週から','先週店',false],
  ['今週店 先週から','今週店',true],['今週店 先週まで','今週店',false],
  ['先週店 先週まで','先週店',true],['来週店 今週まで','来週店',false],
  ['今週店 今年から','今週店',true],['今週店 去年まで','今週店',false],
  ['今週店 先週から以外','今週店',false]
 ]){
  await page.locator('#search').fill(query);
  if(match)await expect(page.locator('#results')).toContainText(store);
  else await expect(page.locator('#results')).not.toContainText(store);
 }
});

test('明細検索は状態の言い換え（確認済み・未確認・重複候補等）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 表示どおりの「確認済」「未確定」だけ対応で、言い換えは0件だった
 // （デモ明細6件。未確認・未照合は未確定と同じ扱いで、要確認とは別）
 for(const [query,count] of [['確認済み','4件'],['確定済み','4件'],['照合済み','4件'],['未確認','2件'],['未照合','2件'],['分類済み','4件'],['重複候補','0件'],['確認済み以外','2件'],['未確認以外','4件'],['未確認 未分類','2件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('確認済み');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results')).not.toContainText('西友');
});

test('明細検索は相対的な金額（高額・少額・一番高い等）でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // 金額の範囲は書けても「高額な支出」「一番高い支出」は0件だった。
 // 高額は1万円以上、少額は1,000円未満、一番高い・安いは表示月の中で
 // 絶対額が最大・最小の明細とする
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('500');
 await page.locator('#entryStore').fill('少額店');
 await page.locator('#entryDate').fill(todayText);
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 const closeReceipt=page.getByRole('button',{name:'登録結果を閉じる'});
 if(await closeReceipt.count())await closeReceipt.click();
 for(const [query,store,match] of [
  ['少額','少額店',true],['小さい支出','少額店',true],
  ['高額','家賃',true],['高額な支出','家賃',true],['大きな支出','サミット',true],
  ['高額','少額店',false],['一番高い','家賃',true],['最高額','家賃',true],
  ['一番安い','少額店',true],['最低額','少額店',true],
  ['食費 高額','サミット',true],['一番高い以外','家賃',false],
  ['高額以外','少額店',true]
 ]){
  await page.locator('#search').fill(query);
  if(match)await expect(page.locator('#results')).toContainText(store);
  else await expect(page.locator('#results')).not.toContainText(store);
 }
});

test('明細検索は限定の言い回し（光熱費のみ・支出のみ等）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 「◯◯のみ」は「の」分割に先を越され「光熱費」と「ミ」に割れて
 // 0件、「支出のみ」は「ミ」を含むサミットだけ1件になっていた
 // （「◯◯だけ」は従来どおり。デモ明細6件）
 for(const [query,count] of [['光熱費のみ','1件'],['未分類のみ','2件'],['支出のみ','6件'],['メールのみ','4件'],['手入力のみ','2件'],['住居費のみ','1件'],['西友のみ','1件'],['今月のみ','6件'],['食費の明細のみ','1件'],['光熱費だけ','1件'],['食費の明細','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('光熱費のみ');
 await expect(page.locator('#results')).toContainText('東京ガス');
 await expect(page.locator('#results')).not.toContainText('サミット');
});

test('明細検索は支払い方法・取得元の言い換え（カード払い・メール取込・手動等）でも絞れる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 // 正式名称・部分語は対応済みでも「カード払い」「メール取込」「手動」
 // 等の言い換えは0件だった（デモはカード扱いメール4件・未指定手入力2件。
 // 「カード払い」は「カード」と同じくクレジット＋デビット）
 for(const [query,count] of [['カード払い','4件'],['カード決済','4件'],['クレジット払い','4件'],['クレカ決済','4件'],['支払い方法未指定','2件'],['方法未指定','2件'],['メール取込','4件'],['メール取り込み','4件'],['自動取込','4件'],['手動','2件'],['手打ち','2件'],['カード払い以外','2件'],['手動以外','4件'],['カード払いまたは手動','6件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 for(const [store,amount,payment] of [['振込店','1111','bank'],['マネー店','2222','emoney'],['現金店','3333','cash'],['デビット店','4444','debit']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#entryPaymentMethod').selectOption(payment);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const query of ['振込店 口座引き落とし','振込店 自動引き落とし','振込店 銀行払い','マネー店 電子マネー決済','マネー店 QRコード決済','マネー店 バーコード決済','現金店 現金決済','デビット店 デビット払い','デビット店 カード払い']){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText('1件');
 }
 // クレジット払いはデビットを含めない
 await page.locator('#search').fill('デビット店 クレジット払い');
 await expect(page.locator('#results .ledger-count')).toContainText('0件');
});

test('明細検索はメモの有無（メモあり・メモなし等）でも絞れる',async({page})=>{
 await openDemo(page);
 // メモの有無を表す語はすべて0件だった（デモ明細6件はメモなし）。
 // メモ付き明細を1件登録して有無・複合・除外・ORを確認する
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('777');
 await page.locator('#entryStore').fill('メモ確認店');
 await page.locator('#entryDate').fill(todayText);
 await page.locator('#single').selectOption('daily');
 await page.locator('#entryNote').fill('領収書は財布の中');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 for(const [query,count] of [['メモあり','1件'],['メモがある','1件'],['メモ付き','1件'],['備考あり','1件'],['メモなし','6件'],['メモがない','6件'],['メモ無し','6件'],['日用品 メモあり','1件'],['食費 メモあり','0件'],['メモあり以外','6件'],['メモなし以外','1件'],['メモありまたは食費','2件'],['領収書','1件']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
 }
 await page.locator('#search').fill('メモあり');
 await expect(page.locator('#results')).toContainText('メモ確認店');
});

test('メモ本文が明細行に表示され、検索で当たった理由が見える',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await openDemo(page);
 // メモ本文（豆乳）で検索しても行にメモがなく、なぜ当たったか
 // 分からなかった。メモがある明細だけ行にも表示する
 page.on('dialog',dialog=>dialog.accept());
 const todayText='2026-12-28'; // Matches the fixed browser clock above.
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1234');
 await page.locator('#entryStore').fill('メモ表示店');
 await page.locator('#entryDate').fill(todayText);
 await page.locator('#single').selectOption('food');
 await page.locator('#entryNote').fill('来客用の特別な豆乳を買った');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('豆乳');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
 await expect(page.locator('#results')).toContainText('メモ：来客用の特別な豆乳を買った');
 // メモがない明細の行にはメモ行を出さない
 await page.locator('#search').fill('サミット');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(page.locator('#results .item-note')).toHaveCount(0);
 // ホームの最近の取引でも同じ行表示になる
 await page.locator('#nav [data-tab="home"]').click();
 await expect(page.locator('#app')).toContainText('メモ：来客用の特別な豆乳を買った');
});

test('取引区分の日常語（給料・資金移動・チャージ等）でも絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // 区分名そのものしか対応しておらず、給料・ボーナス・資金移動・
 // チャージのような日常語は0件だった
 for(const [kind,amount,store] of [['income','300000','月例振込'],['transfer','20000','口座移動'],['contribution','50000','共用費入金'],['settlement','42000','カード引落']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#entryKind').selectOption(kind);
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const [query,count,store] of [['給料','1件','月例振込'],['ボーナス','1件','月例振込'],['資金移動','3件','口座移動'],['チャージ','1件','口座移動'],['ATM出金','1件','口座移動'],['入金','2件','共用費入金'],['資金移動以外','7件','サミット'],['給料 300000','1件','月例振込']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
  await expect(page.locator('#results')).toContainText(store);
 }
 // 支出明細は資金移動に含まれない
 await page.locator('#search').fill('資金移動');
 await expect(page.locator('#results')).not.toContainText('サミット');
 await expect(page.locator('#results')).toContainText('カード引落');
});

test('明細検索は漢字の店舗名を読み・略称でも探せる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // 費目の読みは対応済みでも、西友・東京ガス・家賃は読みで0件だった。
 // 楽天・Amazon・ファミリーマートも読み・略称で探せるようにする
 for(const [store,amount] of [['楽天市場','1111'],['Amazon','2222'],['ファミリーマート','333']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const [query,count,store] of [['せいゆう','1件','西友'],['セイユウ','1件','西友'],['とうきょうがす','1件','東京ガス'],['やちん','1件','家賃'],['らくてん','1件','楽天市場'],['rakuten','1件','楽天市場'],['あまぞん','1件','Amazon'],['ファミマ','1件','ファミリーマート'],['せいゆう 未確定','1件','西友'],['せいゆう以外','8件','サミット'],['せいゆうまたはさみっと','2件','西友']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
  await expect(page.locator('#results')).toContainText(store);
 }
});

test('対応費目がない日常語（病院代・薬代・税金等）は店舗名・メモの同義語で絞れる',async({page})=>{
 await openDemo(page);
 page.on('dialog',dialog=>dialog.accept());
 const todayText=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // 病院・薬局・市役所（住民税）の明細があっても病院代・薬代・税金は
 // 0件だった。「その他」費目へ寄せず同義語で拾うため、その他費目の
 // 無関係な明細（保険料の語がないもの）は含めない
 for(const [store,amount,note] of [['病院','4444','診察'],['薬局','555','処方'],['市役所','6666','住民税'],['雑貨店','777','']]){
  await page.locator('#nav [data-tab="add"]').click();
  await page.locator('#entryAmount').fill(amount);
  await page.locator('#entryStore').fill(store);
  await page.locator('#entryDate').fill(todayText);
  await page.locator('#single').selectOption('other');
  if(note)await page.locator('#entryNote').fill(note);
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 for(const [query,count,store] of [['病院代','1件','病院'],['医療費','1件','病院'],['びょういん','1件','病院'],['薬代','1件','薬局'],['やっきょく','1件','薬局'],['税金','1件','市役所'],['保険料','0件',''],['病院代以外','9件','サミット'],['病院代または薬代','2件','病院']]){
  await page.locator('#search').fill(query);
  await expect(page.locator('#results .ledger-count')).toContainText(count);
  if(store)await expect(page.locator('#results')).toContainText(store);
 }
 await page.locator('#search').fill('病院代');
 await expect(page.locator('#results .ledger-count')).toContainText('1件');
});
