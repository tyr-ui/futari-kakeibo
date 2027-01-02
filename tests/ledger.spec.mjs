import {expect,test} from '@playwright/test';
const tab=(page,key)=>page.locator('#nav [data-tab="'+key+'"]');
const field=(page,key)=>page.locator('#entry [name="'+key+'"]');
const scope=(page,key)=>page.locator('[data-mode="'+key+'"]');

test.beforeEach(async({page})=>{
  // Even accidental requests cannot reach any external API in these tests.
  await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
  await page.goto('/?demo');
  await expect(page.getByText('操作対象：共用家計',{exact:true})).toBeVisible();
});
test('iPhone幅で新規明細・内訳・検索・家計切替を検証',async({page})=>{
  await tab(page,'add').click();
  await field(page,'store').fill('架空テスト店舗');
  await field(page,'amount').fill('1234');
  await page.locator('#single').selectOption('food');
  await expect(field(page,'p_food')).toHaveValue('1234');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await page.locator('#search').fill('架空テスト店舗');
  await expect(page.locator('#results [data-edit]')).toHaveCount(1);
  await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
  await expect(field(page,'amount')).toHaveValue('1234');
  await field(page,'note').fill('未保存の変更');
  await scope(page,'personal').click();
  await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
  await expect(field(page,'note')).toHaveValue('未保存の変更');
  await scope(page,'personal').click();
  await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
  await expect(page.getByText('操作対象：個人家計（本人）',{exact:true})).toBeVisible();
  await tab(page,'add').click();
  await expect(field(page,'visibility')).toHaveValue('shared');
  await field(page,'store').fill('架空個人明細');
  await field(page,'amount').fill('345');
  await page.locator('#single').selectOption('food');
  await page.locator('#save').click();
  await expect(page.locator('#results')).toContainText('架空個人明細');
  await scope(page,'shared').click();
  await tab(page,'list').click();
  await page.locator('#search').fill('架空個人明細');
  await expect(page.locator('#results [data-edit]')).toHaveCount(0);
  await scope(page,'visible').click();
  await expect(page.getByRole('heading',{name:'相手の共有明細'})).toBeVisible();
  await expect(page.locator('#nav')).toBeVisible();
  await expect(page.locator('#nav [aria-current]')).toHaveCount(0);
  await expect(page.locator('#entry')).toHaveCount(0);
});
test('未保存入力と金額不整合、取引区分、画面幅の回帰確認',async({page})=>{
  await tab(page,'add').click();
  await field(page,'store').fill('架空振替');
  await field(page,'amount').fill('987');
  page.once('dialog',dialog=>dialog.dismiss());
  await tab(page,'home').click();
  await expect(field(page,'store')).toHaveValue('架空振替');
  await page.locator('#single').selectOption('food');
  await page.locator('#entryDetails > summary').click();
  await page.locator('#splitDetails summary').click();
  await field(page,'p_food').fill('1');
  await page.locator('#save').click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('#entryCategoryError')).toHaveText('費目内訳の合計を支出額に合わせてください');
  await expect(field(page,'p_food')).toBeFocused();
  await field(page,'kind').selectOption('transfer');
  await expect(page.locator('#entryCategoryError')).toBeHidden();
  await expect(page.locator('#single')).not.toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#expenseFields')).toBeHidden();
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await page.locator('#search').fill('架空振替');
  await expect(page.locator('#results')).toContainText('振替');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('重複候補から既存明細へ移動するとレシート文字だけを引き継ぐ',async({page})=>{
  await tab(page,'add').click();
  await field(page,'store').fill('架空重複店舗');
  await field(page,'amount').fill('2468');
  await page.locator('#single').selectOption('food');
  await field(page,'note').fill('既存メモを維持');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
  await tab(page,'add').click();
  await field(page,'store').fill('架空重複店舗');
  await field(page,'amount').fill('2468');
  await page.locator('#single').selectOption('food');
  await page.locator('#receipt-tools summary').click();
  const raw='架空レシート\n食品 1200円\n合計 2468円';
  await page.locator('#ocr').fill(raw);
  const candidate=page.locator('#entryCandidates button').filter({hasText:'架空重複店舗'});
  await expect(candidate).toHaveCount(1);
  let duplicateMessage='';
  page.once('dialog',dialog=>{duplicateMessage=dialog.message();return dialog.dismiss()});
  await page.locator('#save').click();
  expect(duplicateMessage).toContain('架空重複店舗');
  expect(duplicateMessage).toContain('2,468円');
  expect(duplicateMessage).toContain('手入力');
  await expect(page.locator('#formError')).toContainText('入力内容は保持しています');
  await expect(page.locator('#ocr')).toHaveValue(raw);
  await expect(page.locator('#entry')).toBeVisible();
  page.once('dialog',dialog=>dialog.dismiss());
  await candidate.click();
  await expect(page.locator('#ocr')).toHaveValue(raw);
  page.once('dialog',dialog=>dialog.accept());
  await candidate.click();
  await expect(page.getByRole('heading',{name:'明細を確認・修正'})).toBeVisible();
  await expect(page.locator('#ocr')).toBeVisible();
  await expect(page.locator('#ocr')).toHaveValue(raw);
  await expect(field(page,'amount')).toHaveValue('2468');
  await expect(field(page,'note')).toHaveValue('既存メモを維持');
  await expect(field(page,'p_food')).toHaveValue('2468');
  await expect(page.locator('#formError')).toContainText('既存明細は変更していません');
  await tab(page,'list').click();
  await page.getByRole('dialog',{name:'未保存の入力内容があります'}).getByRole('button',{name:'破棄して移動',exact:true}).click();
  await page.locator('#search').fill('架空重複店舗');
  await expect(page.locator('#results [data-edit]')).toHaveCount(1);
});

test('予算の未保存入力を保護し、共通と個人に別々に保存する',async({page})=>{
 await tab(page,'review').click();await page.locator('#budgetSettings > summary').click();
 const budget=page.locator('#budget');
 await budget.locator('[name=amount]').fill('222000');
 await budget.locator('[name=housingSupport]').fill('50000');
 page.once('dialog',dialog=>dialog.dismiss());
 await scope(page,'personal').click();
 await expect(budget.locator('[name=amount]')).toHaveValue('222000');
 await budget.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toHaveText('予算を保存しました。');
 await scope(page,'personal').click();
 await tab(page,'review').click();
 await expect(budget.locator('[name=amount]')).toHaveValue('0');
 await budget.locator('[name=amount]').fill('33333');
 await budget.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toHaveText('予算を保存しました。');
 await scope(page,'shared').click();
 await tab(page,'review').click();
 await expect(budget.locator('[name=amount]')).toHaveValue('222000');
 await expect(budget.locator('[name=housingSupport]')).toHaveValue('50000');
});

test('重複保存の確認中は入力をロックし、取消後は編集を再開できる',async({page})=>{
 await tab(page,'add').click();
 await field(page,'store').fill('架空保存保護');
 await field(page,'amount').fill('1357');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await tab(page,'add').click();
 await field(page,'store').fill('架空保存保護');
 await field(page,'amount').fill('1357');
 await page.locator('#single').selectOption('food');
 await page.evaluate(()=>{
  window.confirm=()=>{
   const form=document.querySelector('#entry');
   document.body.dataset.saveLock=String(form.inert&&form.getAttribute('aria-busy')==='true');
   return false;
  };
 });
 await page.locator('#save').click();
 await expect(page.locator('body')).toHaveAttribute('data-save-lock','true');
 await expect(page.locator('#entry')).not.toHaveAttribute('inert','');
 await expect(page.locator('#save')).toBeEnabled();
 await expect(field(page,'amount')).toHaveValue('1357');
 await field(page,'note').fill('取消後に編集可能');
 await expect(field(page,'note')).toHaveValue('取消後に編集可能');
});

test('固定費の保存中は入力をロックし保存後に一覧へ戻る',async({page})=>{
 await tab(page,'review').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await page.locator('#fixedNew').click();
 const form=page.locator('#fixedForm');
 await form.locator('[name=name]').fill('架空固定費');
 await form.locator('[name=amount]').fill('1350');
 await page.evaluate(()=>{
  const form=document.querySelector('#fixedForm');
  new MutationObserver(records=>{
   if(records.some(record=>record.attributeName==='inert'&&record.oldValue===null))
    document.body.dataset.fixedSaveLock='true';
  }).observe(form,{attributes:true,attributeOldValue:true,attributeFilter:['inert']});
 });
 await form.locator('#fixedSave').click();
 await expect(page.locator('body')).toHaveAttribute('data-fixed-save-lock','true');
 await expect(form).toHaveCount(0);
 await expect(page.getByText('架空固定費',{exact:true})).toBeVisible();
});


test('表示月の明細を金額・メモ・支払い方法で検索できる',async({page})=>{
 await tab(page,'add').click();
 await field(page,'store').fill('架空検索店舗');
 await field(page,'amount').fill('1357');
 await page.locator('#single').selectOption('food');
 await field(page,'note').fill('架空メモ検索用');
 await field(page,'paymentMethod').selectOption('cash');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 const search=page.locator('#search');
 const entries=page.locator('#results [data-edit]');
 for(const q of ['1,357円','架空メモ検索用','架空検索店舗 現金']){
  await search.fill(q);
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText('架空検索店舗');
  await expect(page.locator('#results')).toContainText('表示明細の純支出（返金反映）：1,357円');
 }
 await search.fill('357');
 await expect(entries).toHaveCount(0);
 await expect(page.locator('#results')).not.toContainText('表示明細の純支出');
 await search.fill('架空検索店舗');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('food');
 await expect(page.locator('#results')).toContainText('食費内訳：1,357円');
 const clear=page.locator('#clearFilters');
 await expect(clear).toBeEnabled();
 await search.fill('存在しない明細');
 await expect(entries).toHaveCount(0);
 await clear.click();
 await expect(search).toHaveValue('');
 await expect(page.locator('#filter')).toHaveValue('');
 await expect(clear).toBeDisabled();
 await expect(clear).toBeHidden();
 await expect(entries.filter({hasText:'架空検索店舗'})).toHaveCount(1);
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('food');
 await expect(clear).toBeEnabled();
 await clear.click();
 await expect(clear).toBeDisabled();
 await expect(clear).toBeHidden();
});

test('認識候補で入力済みの日付と金額を置換する前に確認する',async({page})=>{
 await tab(page,'add').click();
 await field(page,'date').fill('2026-11-25');
 await field(page,'store').fill('架空レシート店舗');
 await field(page,'amount').fill('1357');
 await page.locator('#single').selectOption('food');
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill('2026/11/26\n合計 2468円');
 let prompt='';
 page.once('dialog',dialog=>{prompt=dialog.message();return dialog.dismiss()});
 await page.locator('#parse').click();
 expect(prompt).toContain('1,357');
 expect(prompt).toContain('2026-11-25 → 2026-11-26');
 await expect(field(page,'date')).toHaveValue('2026-11-25');
 await expect(field(page,'amount')).toHaveValue('1357');
 await expect(field(page,'p_food')).toHaveValue('1357');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#parse').click();
 await expect(field(page,'date')).toHaveValue('2026-11-26');
 await expect(field(page,'amount')).toHaveValue('2468');
 await expect(field(page,'p_food')).toHaveValue('2468');
});

test('レシート費目候補の選択金額・未分類残額・超過を確認できる',async({page})=>{
 await tab(page,'add').click();
 await field(page,'store').fill('架空店舗');
 await field(page,'amount').fill('800');
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill('牛乳 210円\nトイレットペーパー 420円\n合計 800円');
 await page.locator('#reviewItems').click();
 const panel=page.locator('#receiptReview');
 const checks=panel.getByRole('checkbox');
 const apply=panel.getByRole('button',{name:'選択した商品を内訳に反映'});
 await expect(apply).toBeDisabled();
 await checks.first().check();
 await expect(panel.getByRole('status')).toContainText('残り未分類 590円');
 await checks.nth(1).check();
 await expect(panel.getByRole('status')).toContainText('残り未分類 170円');
 await panel.getByLabel('2番 商品の税込金額').fill('700');
 await expect(panel.getByRole('status')).toContainText('支払総額を超過 110円');
 await expect(apply).toBeDisabled();
 await panel.getByLabel('2番 商品の税込金額').fill('420');
 await expect(apply).toBeEnabled();
 page.once('dialog',d=>d.accept());
 await apply.click();
 await expect(field(page,'p_food')).toHaveValue('210');
 await expect(field(page,'p_daily')).toHaveValue('420');
 await expect(field(page,'p_unknown')).toHaveValue('170');
});

test('320pxの登録画面で金額・店舗・日付を優先し明細一覧の横溢れを防ぐ',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await tab(page,'add').click();
 const amount=page.getByLabel('合計金額（返金はマイナス）');
 const merchant=page.getByLabel('店舗・支払先・入金元');
 const date=page.getByLabel('利用日',{exact:true});
 const hierarchy=await page.locator('.entry-core').evaluate(el=>[...el.querySelectorAll('input')].map(i=>i.name));
 expect(hierarchy).toEqual(['amount','store','date']);
 await expect(amount).toBeVisible();
 await expect(merchant).toBeVisible();
 await expect(date).toBeVisible();
 expect(await amount.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(24);
 await merchant.fill('架空の非常に長い店舗名'.repeat(5));
 await amount.fill('100000000');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#results')).toContainText('100,000,000円');
 await expect(page.locator('.ledger-filters')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('ホームは最近の取引を補助集計より前に表示し要確認の導線を重複させない',async({page})=>{
 await expect(page.getByRole('button',{name:/要確認 \d+件/})).toHaveCount(1);
 await expect(page.getByRole('heading',{name:/確認が必要な明細/})).toHaveCount(0);
 const recent=page.getByRole('heading',{name:'最近の取引'});
 const later=await recent.evaluate(el=>{const headings=[...document.querySelectorAll('main h2')];return headings.slice(headings.indexOf(el)+1).map(h=>h.textContent)});
 expect(later).toContain('費目別の支出');
 expect(later).toContain('収入・資金移動（支出に含めない）');
});

test('よく使う費目を1タップで選び金額変更と連動し複数内訳を保護する',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await tab(page,'add').click();
 await field(page,'store').fill('架空店舗');
 await field(page,'amount').fill('1000');
 const quick=page.getByRole('group',{name:'よく使う費目'});
 const food=quick.getByRole('button',{name:'食費',exact:true});
 // デモ明細の最近使用順（食費→光熱費→家具・家電→住居費）で並ぶ
 await expect(quick.getByRole('button')).toHaveText(['食費','光熱費','家具・家電','住居費']);
 const daily=quick.getByRole('button',{name:'光熱費',exact:true});
 await food.click();
 await expect(food).toHaveAttribute('aria-pressed','true');
 await expect(field(page,'p_food')).toHaveValue('1000');
 await field(page,'amount').fill('1200');
 await expect(field(page,'p_food')).toHaveValue('1200');
 await page.locator('#entryDetails > summary').click();
 await page.locator('#splitDetails summary').click();
 await field(page,'p_food').fill('800');
 await field(page,'p_utilities').fill('400');
 await expect(food).toHaveAttribute('aria-pressed','false');
 page.once('dialog',d=>d.dismiss());
 await daily.click();
 await expect(field(page,'p_food')).toHaveValue('800');
 await expect(field(page,'p_utilities')).toHaveValue('400');
 const selector=page.getByLabel('費目を一括設定（その他の費目も選べます）');
 page.once('dialog',d=>d.dismiss());
 await selector.selectOption('utilities');
 await expect(selector).toHaveValue('');
 await expect(field(page,'p_food')).toHaveValue('800');
 await expect(field(page,'p_utilities')).toHaveValue('400');
 await expect(daily).toHaveAttribute('aria-pressed','false');
 page.once('dialog',d=>d.accept());
 await selector.selectOption('utilities');
 await expect(daily).toHaveAttribute('aria-pressed','true');
 await expect(field(page,'p_food')).toHaveValue('0');
 await expect(field(page,'p_utilities')).toHaveValue('1200');
 await field(page,'kind').selectOption('transfer');
 await expect(quick).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('要確認一覧から開いた明細を保存すると一覧に戻り続けて確認できる',async({page})=>{
 for(const store of ['架空確認A','架空確認B']){
  await tab(page,'add').click();
  await field(page,'store').fill(store);
  await field(page,'amount').fill('1234');
  await page.locator('#single').selectOption('unknown');
  await page.locator('#save').click();
  await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 }
 await tab(page,'review').click();
 await page.getByRole('button',{name:/架空確認A/}).click();await page.locator('#beginEntryEdit').click();
 await expect(tab(page,'review')).toHaveAttribute('aria-current','page');
 await expect(tab(page,'add')).not.toHaveAttribute('aria-current','page');
 await field(page,'note').fill('未保存');
 await page.getByRole('button',{name:'要確認一覧に戻る'}).click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(field(page,'note')).toHaveValue('未保存');
 await page.getByRole('button',{name:'要確認一覧に戻る'}).click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
 await page.getByRole('button',{name:/架空確認A/}).click();await page.locator('#beginEntryEdit').click();
 await expect(field(page,'note')).toHaveValue('');
 await page.locator('#single').selectOption('food');
 await field(page,'status').selectOption('confirmed');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'確認・設定'})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空確認A/})).toHaveCount(0);
 await page.getByRole('button',{name:/架空確認B/}).click();await page.locator('#beginEntryEdit').click();
 await page.locator('#single').selectOption('food');
 await field(page,'status').selectOption('confirmed');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'要確認 2件'})).toBeVisible();
 await expect(page.getByRole('button',{name:/架空確認[AB]/})).toHaveCount(0);
 await expect(page.getByRole('button',{name:/ドン・キホーテ/})).toBeVisible();
 await expect(page.getByRole('button',{name:/西友/})).toBeVisible();
});

test('新規登録直後は保存した明細を隠す古い絞り込みだけ解除する',async({page})=>{
 await tab(page,'list').click();
 await page.locator('#search').fill('架空の過去検索');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('daily');
 await tab(page,'home').click();
 await tab(page,'list').click();
 await expect(page.locator('#search')).toHaveValue('架空の過去検索');
 await expect(page.locator('#filter')).toHaveValue('daily');
 await tab(page,'add').click();
 await field(page,'store').fill('架空新規食費');
 await field(page,'amount').fill('9876');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.locator('#search')).toHaveValue('');
 await expect(page.locator('#filter')).toHaveValue('');
 await expect(page.locator('#results')).toContainText('架空新規食費');
 await page.locator('#search').fill('架空新規');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('food');
 await tab(page,'add').click();
 await field(page,'store').fill('架空新規2');
 await field(page,'amount').fill('9877');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.locator('#search')).toHaveValue('架空新規');
 await expect(page.locator('#filter')).toHaveValue('food');
 await expect(page.locator('#results')).toContainText('架空新規2');
});

test('表示順を変更し再読込後も保持、予算下書きを消さず初期化できる',async({page})=>{
 await tab(page,'review').click();
 await page.getByText('表示の並べ替え（この端末のみ）',{exact:true}).click();await page.locator('#budgetSettings > summary').click();
 await page.locator('#budget [name=amount]').fill('123456');
 await page.getByRole('button',{name:'明細を上へ',exact:true}).click();
 await page.getByRole('button',{name:'月間支出・予算を上へ',exact:true}).click();
 await expect(page.locator('#budget [name=amount]')).toHaveValue('123456');
 await expect(page.locator('#nav button').first()).toHaveText(/明細/);
 page.once('dialog',d=>d.accept());
 await tab(page,'home').click();
 await expect(page.locator('[data-home-section]').first()).toHaveAttribute('data-home-section','budget');
 await page.reload();
 await expect(page.locator('#nav button').first()).toHaveText(/明細/);
 await expect(page.locator('[data-home-section]').first()).toHaveAttribute('data-home-section','budget');
 await tab(page,'review').click();
 await page.getByText('表示の並べ替え（この端末のみ）',{exact:true}).click();
 await page.getByRole('button',{name:'表示順を初期状態に戻す'}).click();
 await expect(page.locator('#nav button').first()).toHaveText(/ホーム/);
 await tab(page,'home').click();
 await expect(page.locator('[data-home-section]').first()).toHaveAttribute('data-home-section','actions');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('共用の同期情報を個人家計に表示せず、個人用の読取専用確認手順を案内する',async({page})=>{
 await expect(page.getByRole('button',{name:'取込状況を確認',exact:true})).toHaveCount(0);
 await tab(page,'review').click();
 await expect(page.getByText('架空デモ表示中（実データ未接続）',{exact:true})).toBeVisible();
 await expect(page.locator('#mailSyncReload')).toHaveCount(0);
 const guide=page.getByRole('region',{name:'個人カード通知の取込確認'});
 await expect(guide).toHaveCount(0);
 await scope(page,'personal').click();
 await tab(page,'review').click();
 await expect(page.getByRole('heading',{name:'メール自動取込'})).toHaveCount(0);
 await expect(guide).toBeVisible();
 await expect(guide).toContainText('同期結果はこの画面では取得していません');
 await expect(guide.getByRole('link')).toBeHidden();
 await guide.getByText('カード通知が明細にないとき',{exact:true}).click();
 await expect(guide).toContainText('previewPersonalImport');
 await expect(guide).toContainText('明細を登録しません');
 await expect(guide.getByRole('link',{name:'Apps Script一覧を開く（別画面）'})).toHaveAttribute('href','https://script.google.com/home');
 await scope(page,'shared').click();
 await tab(page,'review').click();
 await expect(guide).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'メール自動取込'})).toBeVisible();
});

test('過去月から今月に1タップで戻り絞り込みと未保存の予算を保護する',async({page})=>{
 const picker=page.getByLabel('表示月',{exact:true});
 const goCurrent=page.getByRole('button',{name:'今月に戻る'});
 const prev=page.getByRole('button',{name:'前月'});
 const now=await picker.inputValue();
 await expect(goCurrent).toHaveCount(0);
 await tab(page,'list').click();
 await page.locator('#search').fill('サミット');
 if(!(await page.locator('#advancedFilters').evaluate(el=>el.open)))await page.locator('#advancedFilters summary').click();
 await page.locator('#filter').selectOption('food');
 await expect(page.locator('#results')).toContainText('サミット');
 await prev.click();
 await prev.click();
 await expect(picker).not.toHaveValue(now);
 await expect(page.locator('#results')).toContainText('該当する明細はありません');
 await goCurrent.click();
 await expect(picker).toHaveValue(now);
 await expect(page.locator('#search')).toHaveValue('サミット');
 await expect(page.locator('#filter')).toHaveValue('food');
 await expect(page.locator('#results')).toContainText('サミット');
 await expect(goCurrent).toHaveCount(0);
 await tab(page,'review').click();
 await prev.click();
 const previous=await picker.inputValue();
 await page.locator('#budgetSettings > summary').click();const budget=page.locator('#budget input[name=amount]');
 await budget.fill('123456');
 page.once('dialog',dialog=>dialog.dismiss());
 await goCurrent.click();
 await expect(picker).toHaveValue(previous);
 await expect(budget).toHaveValue('123456');
 page.once('dialog',dialog=>dialog.accept());
 await goCurrent.click();
 await expect(picker).toHaveValue(now);
 await expect(budget).toHaveValue('210000');
});

test('固定費から開いた明細は保存後も連続して照合できる',async({page})=>{
 await tab(page,'review').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 for(const [name,amount] of [['家賃','100000'],['東京ガス','14500']]){
  await page.locator('#fixedNew').click();
  const form=page.locator('#fixedForm');
  await form.locator('[name=name]').fill(name);
  await form.locator('[name=amount]').fill(amount);
  await form.locator('#fixedSave').click();
  await expect(form).toHaveCount(0);
 }
 await expect(tab(page,'review')).toHaveAttribute('aria-current','page');
 const candidate=name=>page.locator('article.item').filter({hasText:name}).getByRole('button',{name:/確認済を確認/});
 await candidate('家賃').click();await page.locator('#beginEntryEdit').click();
 await expect(tab(page,'review')).toHaveAttribute('aria-current','page');
 await expect(tab(page,'add')).not.toHaveAttribute('aria-current','page');
 const back=page.getByRole('button',{name:'固定費一覧に戻る',exact:true});
 await expect(back).toBeVisible();
 await field(page,'note').fill('架空の照合メモ');
 await back.click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(field(page,'note')).toHaveValue('架空の照合メモ');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'固定費管理',exact:true})).toBeVisible();
 await candidate('東京ガス').click();await page.locator('#beginEntryEdit').click();
 await expect(field(page,'store')).toHaveValue('東京ガス');
 await back.click();
 await candidate('家賃').click();await page.locator('#beginEntryEdit').click();
 await expect(field(page,'note')).toHaveValue('架空の照合メモ');
});

test('過去月の取引登録は利用日を選んでから表示月に保存できる',async({page})=>{
 await tab(page,'add').click();
 const today=await field(page,'date').inputValue();
 expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
 await expect(page.getByRole('button',{name:'今日を入力'})).toHaveCount(0);
 await tab(page,'list').click();
 await page.getByRole('button',{name:'前月',exact:true}).click();
 const previous=await page.locator('#month').inputValue();
 expect(previous).not.toBe(today.slice(0,7));
 await tab(page,'add').click();
 await expect(field(page,'date')).toHaveValue('');
 await expect(field(page,'date')).toHaveAttribute('required','');
 await page.getByRole('button',{name:'今日を入力',exact:true}).click();
 await expect(field(page,'date')).toHaveValue(today);
 await field(page,'date').fill(previous+'-15');
 await field(page,'store').fill('架空の過去月店舗');
 await field(page,'amount').fill('3579');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.locator('#month')).toHaveValue(previous);
 await expect(page.locator('#results')).toContainText('架空の過去月店舗');
});

test('表示月の日付と店舗を組み合わせて明細を検索できる',async({page})=>{
 await tab(page,'list').click();
 const month=Number((await page.locator('#month').inputValue()).slice(-2));
 const input=page.locator('#search'),results=page.locator('#results');
 await input.fill(month+'/20 サミット');
 await expect(results.locator('[data-edit]')).toHaveCount(1);
 await expect(results).toContainText('サミット');
 await input.fill(month+'月2日');
 await expect(results.locator('[data-edit]')).toHaveCount(0);
 await input.fill(month+'月20日');
 await expect(results.locator('[data-edit]')).toHaveCount(1);
 await input.fill('42,000円');
 await expect(results).toContainText('サミット');
});

test('レシートから異なる日付を読むと明示した今日を保護する',async({page})=>{
 await tab(page,'add').click();
 const today=await field(page,'date').inputValue();
 await tab(page,'list').click();
 await page.getByRole('button',{name:'前月',exact:true}).click();
 const previous=await page.locator('#month').inputValue();
 await tab(page,'add').click();
 await page.getByRole('button',{name:'今日を入力',exact:true}).click();
 await expect(field(page,'date')).toHaveValue(today);
 await page.locator('#receipt-tools summary').click();
 await page.locator('#ocr').fill(previous.replace('-','/')+'/15\n合計 2468円');
 const parse=page.locator('#parse');
 let prompt='';
 page.once('dialog',dialog=>{prompt=dialog.message();return dialog.dismiss()});
 await parse.click();
 expect(prompt).toContain('日付：'+today+' → '+previous+'-15');
 await expect(field(page,'date')).toHaveValue(today);
 await expect(field(page,'amount')).toHaveValue('');
 page.once('dialog',dialog=>dialog.accept());
 await parse.click();
 await expect(field(page,'date')).toHaveValue(previous+'-15');
 await expect(field(page,'amount')).toHaveValue('2468');
});

test('レシート商品候補の再取得に失敗・取消したら確認中の内訳を保持する',async({page})=>{
 await tab(page,'add').click();
 await field(page,'amount').fill('800');
 await page.locator('#receipt-tools summary').click();
 const raw=page.locator('#ocr'), read=page.locator('#reviewItems'), panel=page.locator('#receiptReview');
 const original='牛乳 210円\n合計 800円';
 await raw.fill(original);
 await read.click();
 const milk=panel.getByRole('checkbox',{name:'牛乳'});
 const amount=panel.getByLabel('1番 商品の税込金額');
 await milk.check();
 await amount.fill('215');
 await raw.fill('');
 await read.click();
 await expect(panel.getByRole('alert')).toContainText('金額が明記された商品候補がありません');
 await expect(milk).toBeChecked();
 await expect(amount).toHaveValue('215');
 await raw.fill('大根 180円\n合計 800円');
 page.once('dialog',dialog=>dialog.dismiss());
 await read.click();
 await expect(milk).toBeChecked();
 await expect(amount).toHaveValue('215');
 await raw.fill(original);
 const apply=panel.getByRole('button',{name:'選択した商品を内訳に反映'});
 await expect(apply).toBeEnabled();
 page.once('dialog',dialog=>dialog.accept());
 await apply.click();
 await expect(field(page,'p_food')).toHaveValue('215');
 await expect(field(page,'p_unknown')).toHaveValue('585');
 await raw.fill('大根 180円\n合計 800円');
 await read.click();
 await expect(panel.getByRole('checkbox',{name:'大根'})).not.toBeChecked();
});

test('固定費で予定より高い月の明細を参考表示し、元の一覧へ戻れる',async({page})=>{
 await tab(page,'review').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await page.locator('#fixedNew').click();
 const form=page.locator('#fixedForm'), item=page.locator('article.item').filter({hasText:'東京ガス'});
 await form.locator('[name=name]').fill('東京ガス');
 await form.locator('[name=amount]').fill('13000');
 await form.locator('#fixedSave').click();
 await expect(form).toHaveCount(0);
 await expect(item).toContainText('同名・同額の明細候補なし');
 await item.getByRole('button',{name:/参考明細を確認/}).click();await page.locator('#beginEntryEdit').click();
 await expect(field(page,'store')).toHaveValue('東京ガス');
 await expect(field(page,'amount')).toHaveValue('14500');
 await page.getByRole('button',{name:'固定費一覧に戻る',exact:true}).click();
 await item.getByRole('button',{name:'編集',exact:true}).click();
 await form.locator('[name=amount]').fill('14500');
 await form.locator('#fixedSave').click();
 await expect(item.getByRole('button',{name:/参考明細を確認/})).toHaveCount(0);
 await expect(item.getByRole('button',{name:/確認済を確認/})).toBeVisible();
});


test('同じ支払いが複数の固定費の候補になったときだけ一覧に注意を表示する',async({page})=>{
 await tab(page,'review').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 const form=page.locator('#fixedForm'), items=page.locator('article.item').filter({hasText:'東京ガス'});
 const warning='同じ明細が複数の固定費の候補です。';
 for(const [i,day] of ['5','20'].entries()){
  await page.locator('#fixedNew').click();
  await form.locator('[name=name]').fill('東京ガス');
  await form.locator('[name=amount]').fill('14500');
  await form.locator('[name=day]').fill(day);
  await form.locator('#fixedSave').click();
  await expect(form).toHaveCount(0);
  await expect(items).toHaveCount(i+1);
 }
 await expect(items.filter({hasText:warning})).toHaveCount(2);
 await expect(items.getByRole('button',{name:/確認済を確認/})).toHaveCount(2);
 await items.last().getByRole('button',{name:'編集',exact:true}).click();
 await form.locator('[name=active]').uncheck();
 await form.locator('#fixedSave').click();
 await expect(items).toHaveCount(1);
 await expect(items.first()).not.toContainText(warning);
 await expect(items.first().getByRole('button',{name:/確認済を確認/})).toBeVisible();
});

test('既存明細の金額修正で重複候補が生じた場合は確認し取消後も入力を保持する',async({page})=>{
 await tab(page,'add').click();
 const when=(await field(page,'date').inputValue()).slice(0,7)+'-24';
 await field(page,'date').fill(when);
 await field(page,'store').fill('架空修正明細');
 await field(page,'amount').fill('1234');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await page.locator('#search').fill('架空修正明細');
 await page.locator('#results [data-edit]').click();await page.locator('#beginEntryEdit').click();
 await field(page,'amount').fill('4280');
 await page.locator('#single').selectOption('food');
 let message='';
 page.once('dialog',dialog=>{message=dialog.message();return dialog.dismiss()});
 await page.locator('#save').click();
 expect(message).toContain('西友');
 expect(message).toContain('変更を保存');
 await expect(field(page,'amount')).toHaveValue('4280');
 await expect(page.locator('#formError')).toContainText('変更の保存を取り消しました');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('4,280円');
});

test('家計のJSONの対象を明示し、形式確認で明細や固定費を変更しない',async({page})=>{
 await tab(page,'review').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 await page.locator('#fixedNew').click();
 const form=page.locator('#fixedForm');
 await form.locator('[name=name]').fill('架空の月払い');
 await form.locator('[name=amount]').fill('900');
 await form.locator('#fixedSave').click();
 await expect(form).toHaveCount(0);
 await tab(page,'review').click();await page.locator('#ledgerBackupPanel > summary').click();
 await expect(page.getByRole('heading',{name:'バックアップ（共用家計）',exact:true})).toBeVisible();
 await expect(page.locator('#ledgerBackupPanel')).toContainText('共用家計の明細のみです。個人家計の明細は含みません。');
 await expect(page.locator('#ledgerBackupPanel')).not.toContainText('本人の個人明細のみです。');
 await expect(page.locator('#ledgerBackupPanel')).toContainText('年払いの固定費は対象外です。');
 await expect(page.locator('#ledgerBackupPanel')).toContainText('デモでは形式確認のみです。本番では固定費の不足分のみ復元可能です（明細・予算は未対応）。');
 await expect(page.locator('#backupRestoreScope')).toBeVisible();
 await expect(page.locator('#backupLedger')).toHaveAttribute('aria-describedby','backupRestoreScope');
 await expect(page.locator('#checkLedgerBackup')).toHaveAttribute('aria-describedby','backupRestoreScope');
 await expect(page.locator('#fixedRestoreReview')).toHaveCount(0);
 await expect(page.locator('#backupLastStarted')).toHaveText('デモでは書き出し開始日時を記録しません。');
 let message='';
 page.once('dialog',d=>{message=d.message();return d.accept()});
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'この家計のJSONを保存'}).click();
 const saved=JSON.parse(await (await import('node:fs/promises')).readFile(await (await download).path(),'utf8'));
 expect(message).toContain('月払いの固定費');
 expect(message).toContain('年払いの固定費は対象外です。');
 expect(saved.scope).toBe('shared');expect(saved.transactions.length).toBe(6);
 expect(saved.format).toBe('futari-ledger-backup-v1');
 expect(saved.fixedCosts).toHaveLength(1);
 expect(saved.fixedCosts[0]).toMatchObject({name:'架空の月払い',amount:900});
 expect(saved.fixedCosts[0]).not.toHaveProperty('cycle');
 const file=page.getByLabel('保存したJSONの形式を確認');
 await file.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('broken')});
 await expect(page.locator('#backupLedgerStatus')).toContainText('JSONの書式');
 await file.setInputFiles({name:'check.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...saved,transactions:[]}))});
 await expect(page.locator('#backupLedgerStatus')).toContainText('明細 0件・月払いの固定費 1件');
 await expect(page.locator('#backupLedgerStatus')).toContainText('この形式の対象は月払いです。');
 page.once('dialog',d=>d.accept());const again=page.waitForEvent('download');await page.getByRole('button',{name:'この家計のJSONを保存'}).click();
 expect(JSON.parse(await (await import('node:fs/promises')).readFile(await (await again).path(),'utf8'))).toEqual(saved);
 await expect(page.locator('#backupLastStarted')).toHaveText('デモでは書き出し開始日時を記録しません。');
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('futari-backup-started-v1:')))).toEqual([]);
 await scope(page,'personal').click();await tab(page,'review').click();
 await expect(page.getByRole('heading',{name:'バックアップ（個人家計）',exact:true})).toBeVisible();
 await expect(page.locator('#ledgerBackupPanel')).toContainText('本人の個人明細のみです。共用家計や相手の明細は含みません。');
 await expect(page.locator('#ledgerBackupPanel')).not.toContainText('共用家計の明細のみです。');
});

test('個人カード通知は本人の新規入力だけに使い、確認後も保存前は未登録',async({page})=>{
 await tab(page,'add').click();
 await expect(page.locator('#personalNoticeImport')).toHaveCount(0);
 await scope(page,'personal').click();await tab(page,'add').click();
 await page.locator('#receipt-tools summary').click();
 const date=await field(page,'date').inputValue();
 await page.locator('#ocr').fill('利用カード：個人カード\n利用取引：買物\n利用日：'+date.replaceAll('-','/')+'\n利用店名：架空個人通知店舗\n利用金額：1,234円');
 await field(page,'amount').fill('567');
 page.once('dialog',dialog=>dialog.dismiss());await page.locator('#personalNoticeImport').click();
 await expect(field(page,'amount')).toHaveValue('567');
 page.once('dialog',dialog=>dialog.accept());await page.locator('#personalNoticeImport').click();
 await expect(field(page,'amount')).toHaveValue('1234');
 await expect(field(page,'store')).toHaveValue('架空個人通知店舗');
 await expect(field(page,'visibility')).toHaveValue('shared');
 await expect(field(page,'status')).toHaveValue('pending');
 await expect(field(page,'p_unknown')).toHaveValue('1234');
 await expect(page.locator('#formError')).toContainText('未保存');
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('架空個人通知店舗');
 await scope(page,'shared').click();await tab(page,'list').click();
 await page.locator('#search').fill('架空個人通知店舗');await expect(page.locator('#results [data-edit]')).toHaveCount(0);
});

test('明細・固定費・予算の画面を保ち個人と共通を分離する',async({page})=>{
 await expect(page.locator('[data-home-section="budget"]')).not.toContainText('家具・家電／引っ越し');
 await tab(page,'list').click();const month=await page.locator('#month').inputValue();
 await scope(page,'personal').click();await expect(page.getByRole('heading',{name:'取引明細',exact:true})).toBeVisible();await expect(page.locator('#month')).toHaveValue(month);
 await scope(page,'shared').click();await expect(page.getByRole('heading',{name:'取引明細',exact:true})).toBeVisible();
 await tab(page,'review').click();await expect(page.getByRole('heading',{name:'予算設定：共用家計'})).toBeVisible();
 await scope(page,'personal').click();await expect(page.getByRole('heading',{name:'予算設定：個人家計'})).toBeVisible();await expect(page.locator('#budgetSave')).toHaveText('個人家計の予算を保存');
 await scope(page,'shared').click();await page.getByRole('button',{name:'固定費を管理'}).click();
 const add=async(name,amount)=>{await page.locator('#fixedNew').click();const f=page.locator('#fixedForm');await f.locator('[name=name]').fill(name);await f.locator('[name=amount]').fill(amount);await f.locator('#fixedSave').click();await expect(f).toHaveCount(0)};
 await add('架空共用固定費','1000');await scope(page,'personal').click();await expect(page.getByRole('heading',{name:'個人家計の固定費',exact:true})).toBeVisible();await expect(page.getByText('架空共用固定費',{exact:true})).toHaveCount(0);
 await add('架空個人固定費','2000');const item=page.locator('article.item').filter({hasText:'架空個人固定費'});await item.getByRole('button',{name:'編集',exact:true}).click();
 page.once('dialog',d=>d.dismiss());await page.locator('#fixedStop').click();await expect(page.locator('#fixedForm')).toBeVisible();
 page.once('dialog',d=>d.accept());await page.locator('#fixedStop').click();await expect(item).toHaveCount(0);await expect(page.getByRole('heading',{name:'現在の月額予定 0円'})).toBeVisible();
 await page.locator('.fixed-inactive summary').click();await expect(page.locator('.fixed-inactive')).toContainText('架空個人固定費');
 await scope(page,'shared').click();await expect(page.getByRole('heading',{name:'共用家計の固定費',exact:true})).toBeVisible();await expect(page.getByText('架空共用固定費',{exact:true})).toBeVisible();await expect(page.getByText('架空個人固定費',{exact:true})).toHaveCount(0);
});

test('誤登録した個人の固定費だけを削除し共通の家賃と実際の明細は残す',async({page})=>{
 await tab(page,'review').click();await page.getByRole('button',{name:'固定費を管理'}).click();
 const add=async()=>{await page.locator('#fixedNew').click();const form=page.locator('#fixedForm');await form.locator('[name=name]').fill('家賃');await form.locator('[name=amount]').fill('100000');await form.locator('#fixedSave').click();await expect(form).toHaveCount(0)};
 await add();await scope(page,'personal').click();await add();
 const item=page.locator('article.item').filter({hasText:'家賃'});await item.getByRole('button',{name:'編集',exact:true}).click();
 page.once('dialog',d=>d.dismiss());await page.locator('#fixedDelete').click();await expect(page.locator('#fixedForm')).toBeVisible();
 let message='';page.once('dialog',d=>{message=d.message();return d.accept()});await page.locator('#fixedDelete').click();expect(message).toContain('個人家計');await expect(item).toHaveCount(0);await expect(page.locator('.fixed-inactive')).not.toContainText('家賃');
 await scope(page,'shared').click();await expect(item).toBeVisible();await expect(item.getByRole('button',{name:/確認済を確認/})).toBeVisible();
});

test('通常の固定費管理画面で年払いを登録・照合月確認・停止・個人共用分離できる（架空モード限定）',async({page})=>{
 await page.goto('/?demo&annualFixed');
 await tab(page,'review').click();await page.getByRole('button',{name:'固定費を管理'}).click();
 await expect(page.getByRole('status').filter({hasText:'架空データで年払い'})).toBeVisible();
 const form=page.locator('#fixedForm'),total=page.locator('#recurringTotals');
 const value=label=>total.locator('.row').filter({has:page.getByText(label,{exact:true})}).locator('dd');
 const add=async(name,amount,cycle,paymentMonth)=>{
  await page.locator('#fixedNew').click();
  await form.locator('[name=name]').fill(name);
  await form.locator('[name=cycle]').selectOption(cycle);
  if(cycle==='annual')await form.locator('[name=paymentMonth]').selectOption(paymentMonth);
  await form.locator('[name=amount]').fill(amount);
  await form.locator('#fixedSave').click();
  await expect(form).toHaveCount(0);
 };
 const current=await page.locator('#month').inputValue(),other=current.slice(5)==='01'?'2':'1';
 await add('架空月払い','1000','monthly');
 await add('架空年会費','12000','annual',other);
 await expect(value('月払い合計（月額）')).toHaveText('1,000円');
 await expect(value('年払い合計（年額）')).toHaveText('12,000円');
 await expect(value('年間合計')).toHaveText('24,000円');
 await expect(value('月平均')).toHaveText('2,000円');
 await expect(value('表示月の支払予定')).toHaveText('1,000円');
 const annual=page.locator('article.item').filter({hasText:'架空年会費'});
 await expect(annual).toContainText('表示月は対象外');
 await page.locator('#month').fill(current.slice(0,5)+other.padStart(2,'0'));
 await expect(annual).not.toContainText('表示月は対象外');
 await expect(value('表示月の支払予定')).toHaveText('13,000円');
 await annual.getByRole('button',{name:'編集',exact:true}).click();
 await expect(form.locator('[name=cycle]')).toHaveValue('annual');
 await expect(form.locator('[name=paymentMonth]')).toHaveValue(other);
 const impact=form.locator('#fixedCycleImpact'),originalViewport=page.viewportSize();
 for(const [width,height] of [[320,568],[390,844]]){
  await page.setViewportSize({width,height});
  await expect(impact).toBeHidden();
  await form.locator('[name=cycle]').selectOption('monthly');
  await expect(form.locator('[name=amount]')).toHaveValue('12000');
  await expect(impact).toContainText('12,000円 → 144,000円');
  await expect(impact).toContainText('金額は自動換算しません');
  await form.locator('[name=amount]').fill('1000');
  await expect(impact).toContainText('12,000円 → 12,000円');
  await form.locator('[name=amount]').fill('');
  await expect(impact).toContainText('金額を確認してください');
  await form.locator('[name=amount]').fill('12000');
  await form.locator('[name=cycle]').selectOption('annual');
  await expect(impact).toBeHidden();
  await expect(form.locator('[name=paymentMonth]')).toHaveValue(other);
  await expect(value('年間合計')).toHaveText('24,000円');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 if(originalViewport)await page.setViewportSize(originalViewport);
 page.once('dialog',d=>d.accept());
 await form.locator('#fixedStop').click();await expect(form).toHaveCount(0);
 await expect(value('年払い合計（年額）')).toHaveText('0円');
 await expect(value('年間合計')).toHaveText('12,000円');
 await expect(value('表示月の支払予定')).toHaveText('1,000円');
 await page.locator('.fixed-inactive summary').click();
 await expect(page.locator('.fixed-inactive')).toContainText('架空年会費');
 await scope(page,'personal').click();
 await expect(page.getByText('架空月払い',{exact:true})).toHaveCount(0);
 await expect(page.getByText('架空年会費',{exact:true})).toHaveCount(0);
});

test('年払い対応の通常画面から新形式JSONを保存し、旧形式も内容確認できる（架空モード限定）',async({page})=>{
 await page.goto('/?demo&annualFixed');
 await tab(page,'review').click();await page.getByRole('button',{name:'固定費を管理'}).click();
 await page.locator('#fixedNew').click();
 const form=page.locator('#fixedForm');
 await form.locator('[name=name]').fill('架空年会費');
 await form.locator('[name=cycle]').selectOption('annual');
 await form.locator('[name=paymentMonth]').selectOption('6');
 await form.locator('[name=amount]').fill('12000');
 await form.locator('#fixedSave').click();await expect(form).toHaveCount(0);
 await tab(page,'review').click();await page.locator('#ledgerBackupPanel > summary').click();
 const download=async()=>{page.once('dialog',d=>d.accept());const event=page.waitForEvent('download');await page.getByRole('button',{name:'この家計のJSONを保存'}).click();return JSON.parse(await (await import('node:fs/promises')).readFile(await (await event).path(),'utf8'))};
 const shared=await download();
 expect(shared.format).toBe('futari-ledger-recurring-backup-v2');
 expect(shared.scope).toBe('shared');expect(shared.fixedCosts).toHaveLength(1);
 expect(shared.fixedCosts[0]).toMatchObject({name:'架空年会費',cycle:'annual',paymentMonth:6,amount:12000,active:true});
 const file=page.getByLabel('保存したJSONの形式を確認');
 const check=async value=>file.setInputFiles({name:'check.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
 await check(shared);await expect(page.locator('#backupLedgerStatus')).toContainText('年払いの固定費 1件');
 await expect(page.locator('#ledgerBackupPanel')).toContainText('デモでは形式確認のみです。本番では固定費の不足分のみ復元可能です（明細・予算は未対応）。');
 await expect(page.locator('#backupRestoreScope')).toBeVisible();
 await expect(page.locator('#backupLedger')).toHaveAttribute('aria-describedby','backupRestoreScope');
 await expect(page.locator('#checkLedgerBackup')).toHaveAttribute('aria-describedby','backupRestoreScope');
 await expect(page.locator('#fixedRestoreReview')).toHaveCount(0);
 await check({...shared,fixedCosts:[{...shared.fixedCosts[0],paymentMonth:13}]});
 await expect(page.locator('#backupLedgerStatus')).toContainText('支払周期・支払月');
 await check({...shared,format:'futari-ledger-backup-v1',fixedCosts:[]});
 await expect(page.locator('#backupLedgerStatus')).toContainText('この形式の対象は月払いです。');
 expect(await download()).toEqual(shared);
 await scope(page,'personal').click();
 await expect(page.locator('#backupRestoreScope')).toBeVisible();
 await expect(page.locator('#backupLedger')).toHaveAttribute('aria-describedby','backupRestoreScope');
 await expect(page.locator('#checkLedgerBackup')).toHaveAttribute('aria-describedby','backupRestoreScope');
 const own=await download();expect(own.scope).toBe('personal');expect(own.format).toBe('futari-ledger-recurring-backup-v2');expect(own.fixedCosts).toEqual([]);
 await check(shared);await expect(page.locator('#backupLedgerStatus')).toContainText('現在の家計とは範囲が異なります。');
 expect(await download()).toEqual(own);
});

test('ホーム補助文字のコントラストと操作領域を明暗・320/390幅で確認する',async({page})=>{
 for(const [width,height,colorScheme] of [[320,568,'light'],[390,844,'light'],[320,568,'dark'],[390,844,'dark']]){
  await page.setViewportSize({width,height});
  await page.emulateMedia({colorScheme});
  await page.goto('/?demo');
  await expect(page.locator('.hero')).toBeVisible();
  const metrics=await page.evaluate(()=>{
   const luminance=rgb=>{
    const values=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return values[0]*.2126+values[1]*.7152+values[2]*.0722;
   };
   const hero=document.querySelector('.hero'),background=luminance(getComputedStyle(hero).backgroundColor);
   const contrasts=[...hero.querySelectorAll('small,.small')].filter(e=>e.getClientRects().length).map(e=>{const fg=luminance(getComputedStyle(e).color);return (Math.max(fg,background)+.05)/(Math.min(fg,background)+.05)});
   const targets=[...document.querySelectorAll('.ledger-switch button,[data-home-section] button.link')].map(e=>({text:e.textContent,height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width}));
   return {contrasts,targets,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  expect(metrics.contrasts.length).toBeGreaterThan(0);
  expect(Math.min(...metrics.contrasts)).toBeGreaterThanOrEqual(4.5);
  expect(metrics.targets.length).toBeGreaterThanOrEqual(5);
  for(const target of metrics.targets){expect(target.height,target.text).toBeGreaterThanOrEqual(44);expect(target.width,target.text).toBeGreaterThanOrEqual(44)}
  expect(metrics.overflow).toBe(false);
 }
});

test('keyboard previous month keeps its focus for consecutive navigation',async({page})=>{
 await page.route(/.*/,r=>r.request().url().startsWith('http://127.0.0.1:4178/')?r.continue():r.abort());
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2026-12-15T08:00:00Z'));
 await page.goto('/?demo=1');
 const prev=page.getByRole('button',{name:'前月',exact:true});
 const month=page.getByLabel('表示月',{exact:true});
 await expect(month).toHaveValue('2026-12');
 await prev.focus();await page.keyboard.press('Enter');
 await expect(month).toHaveValue('2026-11');
 await expect(prev).toBeFocused({timeout:2000});
 await page.keyboard.press('Enter');await expect(month).toHaveValue('2026-10');
});

test('month paging keeps focus on the same control for click and keyboard',async({page})=>{
 await page.route(/.*/,r=>r.request().url().startsWith('http://127.0.0.1:4178/')?r.continue():r.abort());
 await page.clock.setFixedTime(new Date('2026-12-15T08:00:00Z'));
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab=list]').click();
 const prev=page.getByRole('button',{name:'前月',exact:true});
 const next=page.getByRole('button',{name:'翌月',exact:true});
 const month=page.getByLabel('表示月',{exact:true});
 await prev.click();
 await expect(month).toHaveValue('2026-11');await expect(prev).toBeFocused();
 await next.focus();await page.keyboard.press('Space');
 await expect(month).toHaveValue('2026-12');await expect(next).toBeFocused();
 await prev.focus();await page.keyboard.press('Enter');
 const today=page.getByRole('button',{name:'今月に戻る',exact:true});
 await today.focus();await page.keyboard.press('Enter');
 await expect(today).toHaveCount(0);await expect(month).toBeFocused();
});

test('月入力を消して確定しても画面に表示中の月を維持する',async({page})=>{
 await page.route(/.*/,r=>r.request().url().startsWith('http://127.0.0.1:4178/')?r.continue():r.abort());
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2026-12-15T08:00:00Z'));
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab=list]').click();
 const month=page.getByLabel('表示月',{exact:true});
 await month.fill('2026-11');
 await expect(page.locator('.month strong')).toHaveText('2026年11月');
 await page.getByRole('searchbox',{name:'明細検索（表示月）'}).fill('架空');
 await month.fill('');
 await expect(month).toHaveValue('2026-11',{timeout:1200});
 await expect(page.locator('.month strong')).toHaveText('2026年11月');
 await expect(page.getByRole('searchbox',{name:'明細検索（表示月）'})).toHaveValue('架空');
});

test('範囲外の月入力で編集中の予算の破棄確認が出ない',async({page})=>{
 await page.route(/.*/,r=>r.request().url().startsWith('http://127.0.0.1:4178/')?r.continue():r.abort());
 await page.setViewportSize({width:390,height:844});
 await page.clock.setFixedTime(new Date('2026-12-15T08:00:00Z'));
 await page.goto('/?demo=1');
 await page.locator('#nav [data-tab=review]').click();await page.locator('#budgetSettings > summary').click();
 const budget=page.locator('#budgetAmount');
 const month=page.getByLabel('表示月',{exact:true});
 await budget.fill('123456');
 const dialogs=[];
 page.on('dialog',async dialog=>{dialogs.push(dialog.type());await dialog.dismiss()});
 await month.fill('2100-01');
 expect(dialogs).toEqual(['alert']);
 await expect(month).toHaveValue('2026-12');
 await expect(budget).toHaveValue('123456');
 await month.dispatchEvent('change');
 expect(dialogs).toEqual(['alert']);
 await expect(budget).toHaveValue('123456');
 await month.fill('2026-11');
 expect(dialogs).toEqual(['alert','confirm']);
 await expect(month).toHaveValue('2026-12');
 await expect(budget).toHaveValue('123456');
});

test('支払い方法の前回記憶と費目クイックの最近使用順が次の新規登録に反映される',async({page})=>{
 // Reopen the fixture after setting a date later than its 24th-day sample.
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await page.goto('/?demo');
 await tab(page,'add').click();
 await expect(field(page,'paymentMethod')).toHaveValue('unknown');
 await field(page,'store').fill('架空薬局');
 await field(page,'amount').fill('800');
 await page.locator('#single').selectOption('medical');
 await field(page,'paymentMethod').selectOption('emoney');
 await page.locator('#save').click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await tab(page,'add').click();
 await expect(field(page,'paymentMethod')).toHaveValue('emoney');
 const quick=page.getByRole('group',{name:'よく使う費目'});
 await expect(quick.getByRole('button').first()).toHaveText('医療費');
});
