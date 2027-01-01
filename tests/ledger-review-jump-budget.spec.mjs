import {test,expect} from '@playwright/test';

async function openReview(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
 await page.locator('#nav [data-tab="review"]').click();
 await expect(page.locator('.review-jump')).toBeVisible();
}

test('確認・設定のジャンプチップで各セクションへ着地し見出しへフォーカスする',async({page})=>{
 await openReview(page);
 const chips=page.locator('[data-review-jump]');
 await expect(chips).toHaveCount(4);
 await expect(chips.nth(0)).toHaveText('要確認');
 await expect(chips.nth(1)).toHaveText('銀行通知');
 await expect(chips.nth(2)).toHaveText('月末照合');
 await expect(chips.nth(3)).toHaveText('予算・設定');
 await page.locator('[data-review-jump="monthEndPanel"]').click();
 await expect(page.locator('#monthEndPanel')).toBeInViewport();
 await expect(page.locator('#monthEndPanel h2')).toBeFocused();
 // 着地先が固定ヘッダーの下に隠れない
 const clear=await page.evaluate(()=>{
  const header=document.querySelector('header').getBoundingClientRect();
  const panel=document.querySelector('#monthEndPanel').getBoundingClientRect();
  return panel.top>=header.bottom-1;
 });
 expect(clear).toBe(true);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await expect(page.locator('#budgetSettings')).toBeInViewport();
 await expect(page.locator('#budgetSettings h2')).toBeFocused();
});

test('銀行通知チップは移動のみで読み込みを開始しない',async({page})=>{
 await openReview(page);
 await page.locator('[data-review-jump="bankReview"]').click();
 await expect(page.locator('#bankReview')).toBeInViewport();
 await expect(page.locator('#bankReview h2')).toBeFocused();
 await expect(page.locator('#bankStatus')).toHaveText('');
 await expect(page.locator('#bankRows')).toHaveText('');
});

test('予算を空のまま保存すると項目を画面内で名指しし、直すと消える',async({page})=>{
 await openReview(page);
 // 予算は既定で折りたたまれているため、ジャンプチップで開いてから操作する
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await expect(page.locator('#budgetSettings')).toHaveJSProperty('open',true);
 await expect(page.locator('#budget')).toHaveAttribute('novalidate','');
 await page.locator('#budgetAmount').fill('');
 await page.locator('#budgetSupport').fill('');
 await page.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toContainText('通常生活費の月間予算が未入力です');
 await expect(page.locator('#budgetStatus')).toContainText('家賃補助の予定額が未入力です');
 await expect(page.locator('#budgetAmount')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#budgetAmount')).toBeFocused();
 await page.locator('#budgetAmount').fill('240000');
 await expect(page.locator('#budgetAmount')).not.toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#budgetStatus')).not.toContainText('通常生活費の月間予算が未入力です');
 await page.locator('#budgetSupport').fill('0');
 await expect(page.locator('#budgetStatus')).not.toContainText('未入力です');
 await page.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toContainText('予算を保存しました');
 // 保存後の再描画で折りたたまれず、完了表示が見えたままになる
 await expect(page.locator('#budgetSettings')).toHaveJSProperty('open',true);
 await expect(page.locator('#budgetStatus')).toBeVisible();
 await expect(page.locator('#budgetSettings > summary')).toContainText('月間予算 240,000円');
});

test('低頻度セクションだけ既定で畳まれ、要確認と月末照合は開いたまま',async({page})=>{
 await openReview(page);
 for(const id of ['ledgerExportPanel','ledgerBackupPanel','budgetSettings']){
  await expect(page.locator('#'+id)).toHaveJSProperty('open',false);
  await expect(page.locator('#'+id+' > summary')).toBeVisible();
 }
 // 畳んだまま状態が読める: CSVの範囲、バックアップの最終書き出し、現在の予算額
 await expect(page.locator('#ledgerExportPanel > summary')).toContainText('表示月／全期間');
 await expect(page.locator('#ledgerBackupPanel > summary')).toContainText('書き出し開始');
 await expect(page.locator('#budgetSettings > summary')).toContainText('月間予算');
 await expect(page.locator('#budgetSettings > summary')).toContainText('家賃補助予定');
 await expect(page.locator('#export')).toBeHidden();
 await expect(page.locator('#backupLedger')).toBeHidden();
 await expect(page.locator('#budgetAmount')).toBeHidden();
 // 要確認・月末照合・銀行通知は畳まず中身が見えている
 await expect(page.locator('#reviewQueueTitle')).toBeVisible();
 await expect(page.locator('#monthEndProgress')).toBeVisible();
 await expect(page.locator('#bankReload')).toBeVisible();
 // summaryで開閉でき、閉じた予算もジャンプチップで開いて着地する
 await page.locator('#ledgerExportPanel > summary').click();
 await expect(page.locator('#ledgerExportPanel')).toHaveJSProperty('open',true);
 await expect(page.locator('#export')).toBeVisible();
 await page.locator('#ledgerExportPanel > summary').click();
 await expect(page.locator('#ledgerExportPanel')).toHaveJSProperty('open',false);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await expect(page.locator('#budgetSettings')).toHaveJSProperty('open',true);
 await expect(page.locator('#budgetSettings')).toBeInViewport();
 await expect(page.locator('#budgetSettings h2')).toBeFocused();
 await expect(page.locator('#budgetAmount')).toBeVisible();
});

test('過去月表示中でも予算が月別でないことがフォーム内で分かる',async({page})=>{
 await openReview(page);
 // 前月を見ながら予算を開いても、その月だけの予算にはならない
 await page.getByRole('button',{name:'前月'}).click();
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await expect(page.locator('#budgetScopeNote')).toBeVisible();
 await expect(page.locator('#budgetScopeNote')).toContainText('予算は月ごとに分かれていません');
 await expect(page.locator('#budgetScopeNote')).toContainText(/表示月（\d{4}年\d{1,2}月）だけでなく今月を含む全ての表示月/);
});

test('表示の並べ替えは移動後も同じボタンにフォーカスが残り、位置を名指しする',async({page})=>{
 await openReview(page);
 await page.locator('summary',{hasText:'表示の並べ替え'}).click();
 const navOrder=()=>page.evaluate(()=>[...document.querySelectorAll('#nav button')].map(b=>b.dataset.tab).join(','));
 await expect.poll(navOrder).toBe('home,list,add,review');
 // キーボードで連続移動できる（従来は毎回フォーカスがbodyへ落ちていた）
 await page.getByRole('button',{name:'明細を下へ'}).focus();
 await page.keyboard.press('Enter');
 await expect.poll(navOrder).toBe('home,add,list,review');
 await expect(page.getByRole('button',{name:'明細を下へ'})).toBeFocused();
 await expect(page.locator('#layoutOptions [role="status"]')).toContainText('「明細」を3番目（全4件）に移動');
 // 端まで来たら反対向きのボタンへフォーカスが移る
 await page.keyboard.press('Enter');
 await expect.poll(navOrder).toBe('home,add,review,list');
 await expect(page.getByRole('button',{name:'明細を上へ'})).toBeFocused();
 await expect(page.locator('#layoutOptions [role="status"]')).toContainText('「明細」を4番目（全4件）に移動');
 // 初期状態に戻す操作でもフォーカスが残る
 await page.getByRole('button',{name:'表示順を初期状態に戻す'}).focus();
 await page.keyboard.press('Enter');
 await expect.poll(navOrder).toBe('home,list,add,review');
 await expect(page.getByRole('button',{name:'表示順を初期状態に戻す'})).toBeFocused();
});

test('予算を超えた月はホームで「予算超過」と正の金額で示す',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await openReview(page);
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await page.locator('#budgetAmount').fill('100000');
 await page.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toContainText('予算を保存しました');
 await page.locator('#nav [data-tab="home"]').click();
 await page.locator('#month').fill('2026-12');
 const budget=page.locator('[data-home-section="budget"]');
 await expect(budget).toContainText('予算超過');
 await expect(budget).toContainText('63,780円');
 await expect(budget).not.toContainText('予算残額');
 await expect(budget).not.toContainText('-63,780円');
});

test('ホームの予算表示から予算設定へ直接着地できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
 // 設定済み（共用）でも変更先がホームから分からなかった
 await expect(page.locator('#homeBudgetJump')).toHaveText('予算を変更 ›');
 await page.locator('#homeBudgetJump').click();
 await expect(page.locator('#budgetSettings')).toHaveJSProperty('open',true);
 await expect(page.locator('#budgetSettings')).toBeInViewport();
 await expect(page.locator('#budgetSettings h2')).toBeFocused();
 await expect(page.locator('#budgetAmount')).toBeVisible();
 // 未設定（個人）は「予算未設定」の表示だけで設定先への導線がなかった
 await page.locator('[data-mode="personal"]').click();
 await page.locator('#nav [data-tab="home"]').click();
 await expect(page.locator('[data-home-section="budget"]')).toContainText('予算未設定');
 await expect(page.locator('#homeBudgetJump')).toHaveText('予算を設定 ›');
 await page.locator('#homeBudgetJump').click();
 await expect(page.locator('#budgetSettings')).toHaveJSProperty('open',true);
 await expect(page.locator('#budgetSettings h2')).toBeFocused();
 await expect(page.locator('#budgetSettings')).toContainText('個人家計');
});

test('今月のホーム予算に残り日数と1日あたりの目安が出て、過去月では出ない',async({page})=>{
 await openReview(page);
 await page.locator('[data-review-jump="budgetSettings"]').click();
 await page.locator('#budgetAmount').fill('100000000');
 await page.locator('#budgetSave').click();
 await expect(page.locator('#budgetStatus')).toContainText('予算を保存しました');
 await page.locator('#nav [data-tab="home"]').click();
 const pace=page.locator('#homeBudgetPace');
 await expect(pace).toContainText('今月は残り');
 await expect(pace).toContainText('日（今日を含む）・1日あたり約');
 await page.locator('#month').fill('2020-01');
 await expect(page.locator('#homeBudgetPace')).toHaveCount(0);
});
