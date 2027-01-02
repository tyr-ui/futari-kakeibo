import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
});

test('検索に合わなくなった編集結果も保存先の月に表示し、費目は保持する',async({page})=>{
 const search=page.locator('#search'),filter=page.locator('#filter');
 await search.fill('ニトリ');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await filter.selectOption('furniture');
 await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
 const date=page.locator('#entry [name="date"]');
 const when=new Date((await date.inputValue())+'T00:00:00Z');
 when.setUTCMonth(when.getUTCMonth()-1);
 const target=when.toISOString().slice(0,10);
 await date.fill(target);
 await page.locator('#entry [name="store"]').fill('架空の家具店');
 await page.locator('#save').click();
 await expect(page.locator('#month')).toHaveValue(target.slice(0,7));
 await expect(search).toHaveValue('');
 await expect(filter).toHaveValue('furniture');
 await expect(page.locator('#results [data-edit]')).toContainText('架空の家具店');
 await expect(page.locator('#results [data-edit]')).toBeFocused();
});

test('費目を修正した明細を表示し、まだ合う店舗名検索は保持する',async({page})=>{
 const search=page.locator('#search'),filter=page.locator('#filter');
 await search.fill('ニトリ');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await filter.selectOption('furniture');
 await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#single').selectOption('daily');
 await page.locator('#save').click();
 await expect(search).toHaveValue('ニトリ');
 await expect(filter).toHaveValue('');
 await expect(page.locator('#results [data-edit]')).toContainText('ニトリ');
 await expect(page.locator('#results [data-edit]')).toContainText('日用品');
});

test('除外済みにした明細が一覧から消えても、保存結果と確認先を案内する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search');
 await search.fill('ニトリ');
 await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();

 const result=page.getByRole('status').filter({hasText:'「ニトリ」を除外済みに変更しました'});
 await expect(page.locator('#results [data-edit]')).toHaveCount(0);
 await expect(search).toHaveValue('ニトリ');
 await expect(result).toContainText('集計には含まれません');
 await expect(result).toBeFocused();
 await expect(result).toBeInViewport();

 await page.getByRole('button',{name:'前月'}).click();
 await expect(result).toHaveCount(0);
 await page.getByRole('button',{name:'今月に戻る'}).click();
 await expect(result).toHaveCount(0);
 await page.locator('#advancedFilters summary').click();
 await page.locator('#statusFilter').selectOption('excluded');
 await expect(page.locator('#results [data-edit]')).toContainText('ニトリ');
});

test('要確認から除外した案内は、別の家計に切り替えると残らない',async({page})=>{
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:/ドン・キホーテ/}).first().click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entry [name="store"]').fill('架空 <除外確認>');
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 const result=page.getByRole('status').filter({hasText:'「架空 <除外確認>」を除外済みに変更しました'});
 await expect(result).toBeVisible();
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect(result).toHaveCount(0);
 await page.getByRole('button',{name:'共用家計',exact:true}).click();
 await expect(result).toHaveCount(0);
});

test('除外直後の案内から一操作で同じ明細を確認できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search'),rows=page.locator('#results [data-edit]');
 await search.fill('ニトリ');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('furniture');
 const id=await rows.first().getAttribute('data-edit');
 await rows.first().click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await expect(rows).toHaveCount(0);
 const target=page.locator('#results [data-edit="'+id+'"]');
 const reveal=page.getByRole('button',{name:'除外した明細を確認'});
 await expect(reveal).toBeVisible();
 await reveal.focus();
 await reveal.press('Enter');
 await expect(page.locator('#statusFilter')).toHaveValue('excluded');
 await expect(search).toHaveValue('ニトリ');
 await expect(page.locator('#filter')).toHaveValue('furniture');
 await expect(target).toBeFocused();
 await expect(target).toBeInViewport();
 await expect(target).toContainText('除外');
 await expect(page.locator('#entry')).toHaveCount(0);
});


test('要確認から除外済みの明細に戻っても編集画面は開かない',async({page})=>{
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:/ドン・キホーテ/}).first().click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await page.getByRole('button',{name:'除外した明細を確認'}).click();
 await expect(page.locator('#statusFilter')).toHaveValue('excluded');
 await expect(page.locator('#results [data-edit]').filter({hasText:'ドン・キホーテ'})).toBeFocused();
 await expect(page.locator('#entry')).toHaveCount(0);
});

test('日付を変更して保存したら、同じ明細を表示して操作位置を戻す',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search');
 const row=page.getByRole('button',{name:/ニトリ/}).first();
 const id=await row.getAttribute('data-edit');
 await row.click();await page.locator('#beginEntryEdit').click();
 const date=page.locator('#entry [name=date]');
 const when=await date.inputValue();
 await date.fill(when.slice(0,7)+'-01');
 await page.locator('#save').click();

 const saved=page.locator('#results [data-edit="'+id+'"]');
 await expect(saved).toContainText(when.slice(0,7)+'-01');
 await expect(saved).toBeFocused();
 await expect(saved).toBeInViewport();
 await expect(search).toHaveValue('');
 await expect(page.locator('#entry')).toHaveCount(0);
});

test('明細の編集を戻る操作で閉じると元の明細と検索を保つ',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search');
 await search.fill('ニトリ');
 const row=page.locator('#results [data-edit]');
 await expect(row).toHaveCount(1);
 await row.click();await page.locator('#beginEntryEdit').click();
 const back=page.getByRole('button',{name:/明細一覧に戻る/}),note=page.locator('#entryNote');
 await expect(back).toBeVisible({timeout:2000});
 await expect(back).toHaveAttribute('aria-label','明細一覧に戻る');
 await expect(back.locator('svg')).toHaveCount(1);
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});
  const bounds=await back.boundingBox();expect(bounds.width).toBeGreaterThanOrEqual(44);expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await note.fill('架空の未保存メモ');
 await back.click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(note).toHaveValue('架空の未保存メモ');
 await back.click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
 await expect(search).toHaveValue('ニトリ');
 await expect(row).toBeFocused();
 await expect(row).toBeInViewport();
 await row.click();await page.locator('#beginEntryEdit').click();
 await expect(note).toHaveValue('');
 // With no changes, the same control returns directly without confirmation.
 await back.click();
 await expect(row).toBeFocused();
});

test('除外結果の日付・金額を確認でき、除外済みの再編集後も同じ行へ戻る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const search=page.locator('#search');
 await search.fill('ニトリ');
 const row=page.locator('#results [data-edit]').filter({hasText:'ニトリ'});
 await row.click();await page.locator('#beginEntryEdit').click();
 const date=await page.locator('#entryDate').inputValue();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 const notice=page.locator('#entryExclusionResult');
 await expect(notice).toContainText(date);
 await expect(notice).toContainText('9,500円');
 await page.getByRole('button',{name:'除外した明細を確認'}).click();
 await row.click();await page.locator('#beginEntryEdit').click();
 const note=page.locator('#entryNote');
 await note.fill('架空の除外理由');
 await page.locator('#save').click();
 await expect(page.locator('#statusFilter')).toHaveValue('excluded');
 await expect(search).toHaveValue('ニトリ');
 await expect(row).toBeFocused();
 await expect(row).toBeInViewport({ratio:1});
 await expect(notice).toHaveCount(0);
 await row.press('Enter');
 await expect(note).toHaveValue('架空の除外理由');
});


test('明細一覧は確認情報を維持したまま従来の余白より短く、44px以上で操作できる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});
  await page.locator('#search').fill('ニトリ');
  const row=page.locator('#results [data-edit]');await expect(row).toHaveCount(1);await expect(row).toContainText('ニトリ');await expect(row).toContainText('9,500円');await expect(row).toContainText('家具');
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);
   const compact=await row.boundingBox();expect(compact.height).toBeGreaterThanOrEqual(44);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   const baseline=await page.addStyleTag({content:'.ledger-list .date-group .item{padding-block:13px;gap:'+ (width<=360?'7':'12')+'px}.ledger-list .date-group .item small{margin-top:3px;line-height:normal}.ledger-list .date-group .item .icon{width:'+(width<=360?'28':'34')+'px;height:'+(width<=360?'28':'34')+'px}'});
   const previous=await row.boundingBox();await baseline.evaluate(el=>el.remove());expect(compact.height).toBeLessThan(previous.height);console.log('LEDGER_ROW_DENSITY',JSON.stringify({width,scale,previous:previous.height,compact:compact.height}));
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='');await row.click();await page.locator('#beginEntryEdit').click();await expect(page.locator('#entryStore')).toHaveValue('ニトリ');await page.getByRole('button',{name:'明細一覧に戻る',exact:true}).click();await expect(row).toBeFocused();
 }
});


test('既存明細の未保存確認は画面内で継続・破棄を選べる',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo');await page.locator('#nav [data-tab="list"]').click();await page.locator('#search').fill('ニトリ');await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
  const note=page.locator('#entryNote'),back=page.getByRole('button',{name:'明細一覧に戻る',exact:true});await note.fill('架空の編集中メモ');
  const dialog=page.getByRole('dialog',{name:'未保存の入力内容があります'});
  const unexpected=[];page.on('dialog',async d=>{unexpected.push(d.type());await d.dismiss()});
  await back.click();await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'編集を続ける'})).toBeFocused();
  await dialog.getByRole('button',{name:'編集を続ける'}).click();await expect(dialog).toHaveCount(0);await expect(note).toHaveValue('架空の編集中メモ');await expect(note).toBeFocused();
  await page.locator('#nav [data-tab="home"]').click();await expect(dialog).toBeVisible();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(note).toHaveValue('架空の編集中メモ');
  await page.locator('[data-mode="personal"]').click();await expect(dialog).toBeVisible();await expect(page.locator('[data-mode="shared"]')).toHaveAttribute('aria-pressed','true');
  await page.evaluate(()=>document.documentElement.style.fontSize='150%');expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await dialog.getByRole('button',{name:'編集を続ける'}).click();await expect(note).toHaveValue('架空の編集中メモ');await page.evaluate(()=>document.documentElement.style.fontSize='');
  await back.click();await dialog.getByRole('button',{name:'破棄して移動'}).click();await expect(dialog).toHaveCount(0);await expect(page.locator('#search')).toHaveValue('ニトリ');await expect(page.locator('#results [data-edit]')).toBeFocused();
  expect(unexpected).toEqual([]);
 }
});


test('新規登録後は未来日付より下にあっても対象明細と未確定の保存結果を示す',async({page})=>{
 for(const scope of ['shared','personal']){
  await page.setViewportSize({width:320,height:568});await page.goto('/?demo');if(scope==='personal')await page.locator('[data-mode="personal"]').click();
  await page.locator('#nav [data-tab="add"]').click();const name='架空の新規登録 '+scope;
  const date=(await page.locator('#entryDate').inputValue()).slice(0,7)+'-02';await page.locator('#entryDate').fill(date);await page.locator('#entry [name="store"]').fill(name);await page.locator('#entry [name="amount"]').fill('1234');await page.locator('#single').selectOption('daily');await page.locator('#save').click();
  const notice=page.locator('#newEntryReceipt'),row=page.locator('#results [data-edit]').filter({hasText:name});await expect(notice).toContainText('登録しました');await expect(notice).toContainText('手入力の未確定明細です');await expect(notice).toContainText('要確認の対象外');await expect(notice).not.toContainText('自動仕分け済み');await expect(notice).not.toContainText('確認不要');await expect(notice).toContainText('1,234円');await expect(row).toBeFocused();await expect(row).toBeInViewport();await expect(row).toHaveClass(/entry-just-added/);
  await page.getByRole('button',{name:'登録結果を閉じる',exact:true}).click();await expect(notice).toHaveCount(0);await expect(row).not.toHaveClass(/entry-just-added/);await expect(row).toBeFocused();
 }
});


test('未保存案内は保存操作に重ならず、元の入力に戻すと消える',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();
  const store=page.locator('#entryStore'),save=page.locator('#save'),notice=page.locator('#draftLeaveNotice');const original=await store.inputValue();await store.fill('架空の未保存店舗');await page.locator('#nav [data-tab="home"]').click();
  await expect(notice).toContainText('もう一度同じ操作をして');
  for(const scale of ['100%','125%']){
   await page.evaluate(s=>document.documentElement.style.fontSize=s,scale);await expect.poll(async()=>{await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));const s=await save.boundingBox(),n=await notice.boundingBox();return !!s&&!!n&&s.y>=0&&s.y+s.height<=n.y}).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await store.fill(original);await expect(notice).toHaveCount(0);expect(await page.locator('#app').evaluate(e=>e.style.getPropertyValue('--draft-notice-space'))).toBe('');await page.evaluate(()=>document.documentElement.style.fontSize='');await page.locator('#nav [data-tab="home"]').click();await expect(page.locator('#entry')).toHaveCount(0);
 }
});


test('通常のフォーム末尾から登録すると保存通知全体と対象行が固定ヘッダー・ナビの間に見える',async({page})=>{
 for(const width of [320,390])for(const height of [568,844]){
  await page.setViewportSize({width,height});await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();
  const name='架空の保存位置確認';await page.locator('#entryDate').fill((await page.locator('#entryDate').inputValue()).slice(0,7)+'-02');await page.locator('#entryStore').fill(name);await page.locator('#entry [name="amount"]').fill('1234');await page.locator('#single').selectOption('daily');
  await page.locator('#save').scrollIntoViewIfNeeded();await page.locator('#save').click();
  const row=page.locator('#results [data-edit]').filter({hasText:name}),notice=page.locator('#newEntryReceipt');await expect(row).toBeFocused();await expect(notice).toContainText('手入力の未確定明細です');await expect(notice).not.toContainText('自動仕分け済み');await expect(notice).not.toContainText('確認不要');
  await expect.poll(()=>page.evaluate(()=>{const n=document.querySelector('#newEntryReceipt').getBoundingClientRect(),r=document.querySelector('.entry-just-added').getBoundingClientRect(),top=document.querySelector('header').getBoundingClientRect().bottom,bottom=document.querySelector('#nav').getBoundingClientRect().top;return n.top>=top-1&&n.bottom<=bottom+1&&r.top>=top-1&&r.bottom<=bottom+1})).toBe(true);
 }
});


test('編集時に削除の代わりとなる除外と復旧方法を案内し、案内だけでは変更しない',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:568});await page.goto('/?demo');await page.locator('#nav [data-tab="list"]').click();await page.locator('#search').fill('ニトリ');const row=page.locator('#results [data-edit]');await row.click();await page.locator('#beginEntryEdit').click();
  const status=page.locator('#entryStatus'),help=page.locator('#entryExclusionHelp');await expect(help).toContainText('削除の代わりに「除外」');await expect(help).toContainText('「除外済」を選び');await expect(help).toContainText('復旧できます');await expect(status).toHaveAttribute('aria-describedby','entryExclusionHelp');await expect(status).toHaveValue('confirmed');
  await status.selectOption('excluded');await page.locator('#save').click();await page.getByRole('button',{name:'除外した明細を確認'}).click();await row.click();await page.locator('#beginEntryEdit').click();await expect(status).toHaveValue('excluded');await status.selectOption('confirmed');await page.locator('#save').click();await expect(row).toHaveCount(1);await expect(row).toContainText('確認済');await expect(row).toBeFocused();const restored=page.locator('#newEntryReceipt');await expect(restored).toContainText('確認済に戻しました');await expect(restored).toContainText('除外を解除しました');await expect(restored).toContainText('取引種別に応じて集計に反映');await expect(restored).toBeInViewport({ratio:1});await expect(restored).not.toContainText('登録しました');
  await page.locator('#nav [data-tab="add"]').click();await expect(restored).toHaveCount(0);await expect(page.locator('#entryExclusionHelp')).toHaveCount(0);await expect(page.locator('#entryStatus option[value="excluded"]')).toHaveCount(0);
 }
});


test('除外を未確定へ復旧した場合は要確認の案内を表示する',async({page})=>{
 await page.goto('/?demo');await page.locator('#nav [data-tab="list"]').click();await page.locator('#search').fill('ニトリ');const row=page.locator('#results [data-edit]');await row.click();await page.locator('#beginEntryEdit').click();await page.locator('#entryStatus').selectOption('excluded');await page.locator('#save').click();await page.getByRole('button',{name:'除外した明細を確認'}).click();await row.click();await page.locator('#beginEntryEdit').click();await page.locator('#entryStatus').selectOption('pending');await page.locator('#save').click();const notice=page.locator('#newEntryReceipt');await expect(notice).toContainText('未確定に戻しました');await expect(notice).toContainText('メール取込の未確定明細です');await expect(notice).toContainText('要確認の対象外');await expect(notice).not.toContainText('自動仕分け済み');await expect(notice).not.toContainText('確認不要');await expect(row).toBeFocused();
});


test('レシート日付が不明なら利用日の直下にも案内を出し、日付の修正で解除する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();await page.locator('#receipt-tools summary').click();const ocr=page.locator('#ocr'),date=page.locator('#entryDate'),hint=page.locator('#receiptDateHint'),original=await date.inputValue();
  await ocr.fill('伝票番号 12026/12/10\n合計 1280円');await page.locator('#parse').click();await expect(date).toHaveValue(original);await expect(hint).toBeVisible();await expect(hint).toContainText('原本の利用日を確認');await expect(date).toHaveAttribute('aria-describedby','receiptDateHint');await expect(page.locator('#entryAmount')).toHaveValue('1280');
  await date.fill('2026-12-10');await expect(hint).toBeHidden();await ocr.fill('伝票番号 2026/12/100\n合計 1280円');await page.locator('#parse').click();await expect(hint).toBeVisible();await ocr.fill('2026/12/10 14:30\n合計 1280円');await page.locator('#parse').click();await expect(hint).toBeHidden();await expect(date).toHaveValue('2026-12-10');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});

test('日付不明のレシートからアプリ連携に切り替えたら、採用した日付の古い案内を消す',async({page})=>{
 await page.setViewportSize({width:320,height:568});await page.goto('/?demo');
 await page.locator('#nav [data-tab="add"]').click();await page.locator('#receipt-tools summary').click();
 const ocr=page.locator('#ocr'),hint=page.locator('#receiptDateHint'),date=page.locator('#entryDate');
 await ocr.fill('伝票番号 12026/12/10\n合計 1280円');await page.locator('#parse').click();await expect(hint).toBeVisible();
 const payload={version:1,currency:'JPY',date:'2026-12-10',store:'架空の家具店',receiptTotal:1280,category:'furniture'};
 await ocr.fill(payload.date+'\n合計 1280円\nNewLife purchase v1 '+JSON.stringify(payload));
 const importButton=page.locator('#mealLifeImport');
 page.once('dialog',d=>d.dismiss());await importButton.click();await expect(hint).toBeVisible();
 page.once('dialog',d=>d.accept());await importButton.click();
 await expect(date).toHaveValue(payload.date);await expect(hint).toBeHidden({timeout:1500});
 await expect(page.locator('#entryStore')).toHaveValue(payload.store);await expect(page.locator('#entryAmount')).toHaveValue('1280');
});


test('日付候補なしの取得直後に確認操作が見え、利用日へ移動できる',async({page})=>{
 for(const width of [320,390])for(const height of [568,844]){
  await page.setViewportSize({width,height});await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();await page.locator('#receipt-tools summary').click();const ocr=page.locator('#ocr'),date=page.locator('#entryDate'),hint=page.locator('#receiptDateHint'),jump=page.locator('#receiptDateJump'),status=page.locator('#receiptParseStatus'),original=await date.inputValue();
  await ocr.fill('伝票番号 12026/12/10\n合計 1280円');await page.locator('#parse').click();await expect(status).toContainText('日付候補を特定できませんでした');await expect(jump).toBeInViewport({ratio:1});await expect(date).toHaveValue(original);
  await jump.click();await expect(date).toBeFocused();await expect(date).toBeInViewport({ratio:1});await expect(hint).toBeInViewport({ratio:1});await date.fill('2026-12-10');await expect(jump).toBeHidden();await expect(hint).toBeHidden();await expect(status).toContainText('利用日を入力しました');await expect(status).toContainText('内訳・合計を確認');await expect(status).not.toContainText('日付候補を特定できませんでした');await expect(status).not.toContainText('日付は原本を確認');
 }
});


test('日付を修正してもOCR合計不明の警告は残る',async({page})=>{
 await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();await page.locator('#receipt-tools summary').click();await page.locator('#ocr').fill('伝票番号 12026/12/10');await page.locator('#parse').click();const status=page.locator('#receiptParseStatus');await expect(status).toContainText('有効な合計候補が見つかりませんでした');await page.locator('#entryDate').fill('2026-12-10');await expect(status).toContainText('利用日を入力しました');await expect(status).toContainText('合計は原本を確認して入力');await expect(status).not.toContainText('日付候補を特定できませんでした');
});


test('OCR後に利用日を空に戻すと警告が復帰し、再入力で解除する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});await page.goto('/?demo');await page.locator('#nav [data-tab="add"]').click();await page.locator('#receipt-tools summary').click();await page.locator('#ocr').fill('合計 1280円');await page.locator('#parse').click();const date=page.locator('#entryDate'),hint=page.locator('#receiptDateHint'),jump=page.locator('#receiptDateJump'),status=page.locator('#receiptParseStatus');
  await date.fill('2026-12-09');await expect(hint).toBeHidden();await expect(status).toContainText('利用日を入力しました');await date.fill('');await expect(hint).toBeVisible();await expect(jump).toBeVisible();await expect(status).toContainText('利用日が未入力です');await expect(status).not.toContainText('利用日を入力しました');await expect(status).toContainText('内訳・合計を確認');await date.fill('2026-12-10');await expect(hint).toBeHidden();await expect(jump).toBeHidden();await expect(status).toContainText('利用日を入力しました');await expect(status).not.toContainText('利用日が未入力です');
 }
});

test('未保存案内を閉じると家計を切り替えず最後の編集欄から入力を再開できる',async({page})=>{
 for(const [width,scope,next] of [[320,'shared','personal'],[390,'personal','shared']]){
  await page.setViewportSize({width,height:568});
  await page.goto('/?demo');
  if(scope==='personal')await page.locator('[data-mode="personal"]').click();
  await page.locator('#nav [data-tab="add"]').click();
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');
  const store=page.locator('#entryStore'),note=page.locator('#entryNote');
  await store.fill('架空の入力再開テスト');
  await note.fill('編集を継続');
  await page.locator('[data-mode="'+next+'"]').click();
  const notice=page.locator('#draftLeaveNotice');
  await notice.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(note).toBeFocused();
  await expect(note).toBeInViewport();
  await expect(page.locator('[data-mode="'+scope+'"]')).toHaveAttribute('aria-pressed','true');
  await expect(note).toHaveValue('編集を継続');
  await store.fill('架空の編集後店舗');
  await page.locator('#nav [data-tab="home"]').click();
  await notice.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(store).toBeFocused();
  await expect(store).toBeInViewport();
  await expect(store).toHaveValue('架空の編集後店舗');
  await expect(notice).toHaveCount(0);
 }
});

for(const [scope,width,height] of [['shared',320,568],['personal',390,844]])test(scope+' 未保存のレシートを折りたたんで移動を中止したら、内容を開かず見出しへ戻る',async({page})=>{
  page.on('dialog',dialog=>dialog.dismiss());
  await page.setViewportSize({width,height});
  await page.goto('/?demo');
  if(scope==='personal')await page.locator('[data-mode="personal"]').click();
  await page.locator('#nav [data-tab="add"]').click();
  const summary=page.locator('#receipt-tools summary').first(),ocr=page.locator('#ocr');
  await summary.click();
  await ocr.fill('架空スーパー 1234円');
  await summary.click();
  await expect(ocr).toBeHidden();
  await page.locator('#nav [data-tab="list"]').click();
  await page.locator('#draftLeaveNotice').getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(summary).toBeFocused({timeout:1800});
  await expect(summary).toBeInViewport();
  await expect(ocr).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(ocr).toBeVisible();
  await expect(ocr).toHaveValue('架空スーパー 1234円');
  await expect(page.locator('[data-mode="'+scope+'"]')).toHaveAttribute('aria-pressed','true');
});

for(const [width,scope] of [[320,'shared'],[390,'personal']])test(scope+'の既存明細は閲覧から明示編集するまで変更できない',async({page})=>{
 await page.setViewportSize({width,height:700});await page.goto('/?demo');
 if(scope==='personal')await page.locator('[data-mode="personal"]').click();
 await page.locator('#nav [data-tab="add"]').click();await page.locator('#entryStore').fill('架空の閲覧確認店');await page.locator('#entryAmount').fill('913');await page.locator('#single').selectOption('unknown');await page.locator('#save').click();
 const row=page.locator('#results [data-edit]').filter({hasText:'架空の閲覧確認店'});await row.click();
 const form=page.locator('#entry');await expect(form).toHaveAttribute('data-entry-reading','true');await expect(page.locator('#entryAmount')).toHaveValue('913');await expect(page.locator('#entryAmount')).toBeDisabled();await expect(page.locator('#entryStore')).toBeDisabled();await expect(page.locator('#save')).toBeHidden();await expect(page.locator('#receipt-tools')).toBeHidden();
 await page.locator('#entryStore').evaluate(el=>el.click());await expect(page.locator('#entryStore')).toHaveValue('架空の閲覧確認店');
 await page.evaluate(()=>document.documentElement.style.fontSize='150%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.getByRole('button',{name:'明細一覧に戻る',exact:true}).click();await expect(row).toBeFocused();await row.click();
 await page.locator('#beginEntryEdit').click();await expect(form).not.toHaveAttribute('data-entry-reading','true');await expect(page.locator('#entryAmount')).toBeEnabled();await expect(page.locator('#entryAmount')).toBeFocused();await page.locator('#entryNote').fill('架空の明示編集');await page.locator('#save').click();await expect(row).toBeFocused();
 await row.click();await expect(page.locator('#entryNote')).toHaveValue('架空の明示編集');await expect(page.locator('#entryNote')).toBeDisabled();
});
