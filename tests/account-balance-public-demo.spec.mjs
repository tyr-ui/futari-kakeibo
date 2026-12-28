import {expect,test} from '@playwright/test';
test('残高付きデモは架空の個人・共用明細から同じ計算を行い外部接続しない',async({page})=>{
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://127.0.0.1:4178')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'});
 const result=panel.locator('#balanceReadResult');
 await expect(result).toBeVisible();
 await expect(result).toContainText('140,000円');
 await expect(result).toContainText('一部反映した推定残高');
 await expect(result).toContainText('未照合・保留');
 await expect(result).toContainText('未確定の支出は支出集計に含まれますが、口座残高には未反映です。');
 await expect(result).toContainText('カード利用は請求の引落とは別');
 await expect(panel.locator('#baselineOpen')).toBeHidden();
 await expect(panel.getByText(/照合保存・復旧は無効/)).toBeVisible();
 await page.locator('[data-mode="personal"]').click();
 if(!await panel.isVisible())await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(result).toBeVisible();
 await expect(result).toContainText('205,000円');
 await expect(result).not.toContainText('140,000円');
 await expect(panel.getByText('月末残高の自動予測は未対応です。架空の手入力による条件付き試算のみ利用できます。',{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'推定残高を再計算',exact:true}).click();
 await expect(result).toContainText('205,000円');
 await expect(result.locator('dl')).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.goto('/?demo=1');
 await expect(page.locator('[data-balance-open]')).toHaveCount(0);
 expect(remote).toEqual([]);
});

 test('残高デモの共用と個人の明細は別の架空取引として区別する',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
  await page.goto('/?demo=1&balance=1');
  const data=await page.evaluate(async()=>{const {createBalanceDemo}=await import('/account-balance-review-demo.mjs');return createBalanceDemo('2026-12-10')});
  for(const key of ['card','pending','unknown']){
   const shared=data.shared.rows.find(r=>r.id.endsWith('-'+key)),personal=data.personal.rows.find(r=>r.id.endsWith('-'+key));
   expect(shared.store).not.toBe(personal.store);expect(shared.amount).not.toBe(personal.amount);
  }
  await page.locator('[data-tab="home"]').click();
  await expect(page.locator('[data-home-section="budget"] .amount')).toHaveText('73,600円');
  await page.locator('[data-mode="personal"]').click();
  await expect(page.locator('[data-home-section="budget"] .amount')).toHaveText('48,600円');
 });

test('残り固定費候補は家計別で推定残高から差し引かない',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'}),schedule=panel.getByRole('region',{name:'今月の残り固定費候補'});
 await expect(schedule).toContainText('4,800円');
 await expect(schedule).toContainText('未払い確定額ではありません');
 await expect(schedule).toContainText('推定残高から差し引いていません');
 await expect(panel.locator('#balanceReadResult')).toContainText('140,000円');
 await page.locator('[data-mode="personal"]').click();
 if(!await panel.isVisible())await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(schedule).toContainText('1,200円');
 await expect(schedule).not.toContainText('4,800円');
 await expect(panel.locator('#balanceReadResult')).toContainText('205,000円');
});

 test('架空のカード引落予定は固定費候補と合算せず残高を変更しない',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
  await page.setViewportSize({width:320,height:700});
  await page.goto('/?demo=1&balance=1');
   const panel=page.getByRole('region',{name:'口座の推定残高'});
  const schedule=panel.getByRole('region',{name:'今月のカード引落予定（架空請求）'});
  await expect(schedule).toContainText('32,000円');
  await expect(schedule).not.toContainText('12,000円');
  await expect(schedule).toContainText('固定費候補とは合算せず');
  await expect(panel.locator('#balanceReadResult > dl')).toContainText('140,000円');
  await page.locator('[data-mode="personal"]').click();
  if(!await panel.isVisible())await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
  await expect(schedule).toContainText('18,600円');
  await expect(schedule).not.toContainText('32,000円');
  await expect(panel.locator('#balanceReadResult > dl')).toContainText('205,000円');
  await panel.getByRole('button',{name:'推定残高を再計算',exact:true}).click();
  await expect(schedule).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });

test('カード引落のみ反映した参考残高は家計切替で更新され、現在残高とは別表示',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'}),scenario=panel.getByRole('region',{name:'カード引落のみ反映した参考残高'});
 const title=scenario.getByRole('heading',{name:'カード引落のみ反映した参考残高',exact:true});
 await title.scrollIntoViewIfNeeded();
 const limitation=scenario.locator('h3 + [data-scenario-limit]');
 await expect(limitation).toContainText('固定費候補・他の引落・入金・未照合取引は未反映');
 await expect(limitation).toBeInViewport();
 await expect(limitation).toContainText('月末残高の予測ではありません');
 await expect(scenario).toContainText('108,000円');
 await expect(scenario).toContainText('現在残高には未反映の取引があります');
 await expect(scenario).toContainText('月末残高の予測ではありません');
 await expect(panel.locator('#balanceReadResult > dl')).toContainText('140,000円');
 await page.locator('[data-mode="personal"]').click();
 if(!await panel.isVisible())await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(scenario).toContainText('186,400円');
 await expect(scenario).not.toContainText('108,000円');
 await expect(panel.locator('#balanceReadResult > dl')).toContainText('205,000円');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('架空の引落予定を追加・取消すると参考残高だけ変化し、再読込で初期化する',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'}),scenario=panel.getByRole('region',{name:'カード引落のみ反映した参考残高'});
 await panel.getByText('架空の引落予定を追加・取消',{exact:true}).click();
 const form=panel.getByRole('form',{name:'架空の引落予定を追加'});
 await form.getByLabel('架空の請求名').fill('架空追加請求');
 await form.getByLabel('引落予定日').fill('2026-12-29');
 await form.getByLabel('確定請求額（円）').fill('5000');
 await form.getByLabel('この架空口座から引き落とすことを確認した').check();
 await form.getByRole('button',{name:'架空の引落予定を追加',exact:true}).click();
 await expect(scenario).toContainText('103,000円');
 await expect(panel.locator('#balanceReadResult > dl')).toContainText('140,000円');
 await panel.getByText('架空の引落予定を追加・取消',{exact:true}).click();
 page.once('dialog',dialog=>dialog.accept());
 await panel.getByRole('button',{name:'架空追加請求を取消',exact:true}).click();
 await expect(scenario).toContainText('108,000円');
 await page.reload();
 await expect(scenario).toContainText('108,000円');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('残高デモの直リンクは320/390pxで操作不要、通常デモはホームのまま',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&balance=1');
  const panel=page.getByRole('region',{name:'口座の推定残高'});
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('heading',{name:'口座の推定残高',exact:true})).toBeInViewport();
  await expect(panel.locator('#balanceReadResult > dl')).toContainText('140,000円');
  await page.locator('[data-mode="personal"]').click();
  await expect(panel.locator('#balanceReadResult > dl')).toContainText('205,000円');
  await page.reload();
  await expect(panel.locator('#balanceReadResult > dl')).toContainText('140,000円');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.goto('/?demo=1');
 await expect(page.locator('[data-home-section="budget"]')).toBeVisible();
 await expect(page.locator('#accountBalancePanel')).toHaveCount(0);
});


test('balanceパラメータだけでは認証済み通常起動で口座残高を自動取得しない',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 const external=[];
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:4178'){external.push(url.origin);return route.abort()}
  if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'demo-kakeibo'}});
  if(url.pathname==='/firebase-sdk.mjs')return route.fulfill({contentType:'text/javascript',body:`
    const user={uid:'fixture-a'},auth={currentUser:user};
    const ref=(_db,...parts)=>({path:parts.join('/')});
    const record=r=>{(window.__fixtureReads??=[]).push(r.path)};
    const empty={metadata:{fromCache:false,hasPendingWrites:false},docs:[],exists:()=>true,data:()=>({})};
    export async function loadFirebaseSdk(){return [
      {initializeApp:()=>({})},
      {getAuth:()=>auth,browserSessionPersistence:{},setPersistence:async()=>{},getRedirectResult:async()=>null,onAuthStateChanged:(_auth,callback)=>{queueMicrotask(()=>callback(user));return ()=>{}}},
      {initializeFirestore:()=>({}),memoryLocalCache:()=>({}),doc:ref,collection:ref,query:r=>r,where:()=>({}),orderBy:()=>({}),limit:()=>({}),
       getDocFromServer:async r=>{record(r);if(r.path==='members/fixture-a')return {...empty,data:()=>({enabled:true})};if(r.path==='accountBalances/shared')return {...empty,data:()=>({scope:'shared',date:'2026-12-09',balance:12345,revision:1})};throw Error('Unexpected document read')},
       getDocsFromServer:async r=>{record(r);return empty},
       onSnapshot:(r,_opts,callback)=>{record(r);queueMicrotask(()=>callback(r.path==='members/fixture-a'?{...empty,data:()=>({enabled:true})}:empty));return ()=>{}}
      }
    ]}
  `});
  return route.continue();
 });
 await page.goto('/?balance=1');
 await expect(page.locator('[data-home-section="budget"]')).toBeVisible();
 await expect(page.locator('#accountBalancePanel')).toHaveCount(0);
 await expect(page.locator('#balanceReadResult')).toHaveCount(0);
 await page.getByRole('button',{name:'口座の推定残高を確認',exact:true}).click();
 await expect(page.locator('#balanceReadResult')).toBeHidden();
 await expect(page.locator('#balanceReadStatus')).toContainText('まだ取得していません');
 const reads=await page.evaluate(()=>window.__fixtureReads??[]);
 expect(reads).toContain('members/fixture-a');
 expect(reads.filter(path=>path.includes('accountBalances'))).toEqual([]);
 await expect(page.getByText('月末残高の予測は未対応です。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'今日の推定残高を取得',exact:true}).click();
 await expect(page.locator('#balanceReadResult')).toContainText('12,345円');
 await expect(page.getByText('月末の入出金シミュレーション（架空・条件付き）',{exact:true})).toHaveCount(0);
 await expect(page.locator('[data-month-end-result]')).toHaveCount(0);
 expect(external).toEqual([]);
});


test('未反映の明細は計算結果と一致し個人・共用を混同しない',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:700});
  await page.goto('/?demo=1&balance=1');
  const section=page.getByRole('region',{name:'残高に未反映の明細'});
  await expect(section.locator('li')).toHaveCount(2);
  await expect(section).toContainText('架空の共用未確定通知');
  await expect(section).toContainText('2,400円');
  await expect(section).toContainText('架空の共用未照合出金');
  await expect(section).toContainText('口座未照合・保留');
  await expect(section).not.toContainText('架空の共用カード利用');
  const build=page.locator('[data-review-build]');
  await expect(build).toHaveCount(1);
  console.log('BALANCE_DEMO_BUILD '+JSON.stringify({width,stamp:await build.textContent()}));
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/ui-review/balance-demo-shared-'+width+'.png',animations:'disabled'});
  await page.locator('[data-mode="personal"]').click();
  await expect(section).toContainText('架空の個人未確定通知');
  await expect(section).toContainText('3,400円');
  await expect(section).not.toContainText('架空の共用');
  await expect(section.locator('li')).toHaveCount(2);
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/ui-review/balance-demo-personal-'+width+'.png',animations:'disabled'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});


test('残高デモの名称は参考残高でも統一し未反映理由ごとの次の行動を示す',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'}),detail=panel.getByRole('region',{name:'残高に未反映の明細'}),scenario=panel.getByRole('region',{name:'カード引落のみ反映した参考残高'});
 await expect(panel.locator('#balanceReadResult > dl')).toContainText('一部反映した推定残高');
 await expect(scenario).toContainText('一部反映した推定残高 140,000円');
 await expect(scenario).not.toContainText('現在の推定残高');
 await expect(detail).toContainText('確定した明細と日付・金額を照合');
 await expect(detail).toContainText('銀行の確定入出金と対象口座を照合');
 await expect(detail.getByText('理由別の確認方法',{exact:true})).toBeVisible();
 await expect(detail.locator('details')).not.toHaveAttribute('open','');
 await detail.getByText('理由別の確認方法',{exact:true}).click();
 await expect(detail.getByText('このデモでは照合・確定操作はできません。',{exact:true})).toBeVisible();
 await expect(panel.getByText('初めて使う場合は',{exact:false})).toHaveCount(0);
 await page.locator('[data-mode="personal"]').click();
 await expect(scenario).toContainText('一部反映した推定残高 205,000円');
 await expect(detail).not.toContainText('架空の共用');
});

test('0円（0件）の見出しでも期限超過の未照合予定を見出し行に出す',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
 await page.goto('/?demo=1&balance=1');
 const panel=page.getByRole('region',{name:'口座の推定残高'});
 const fixed=panel.getByRole('region',{name:'今月の残り固定費候補'});
 await expect(fixed).toContainText('0円（0件） ／ 期限を過ぎた未照合予定');
 const debits=panel.getByRole('region',{name:'今月のカード引落予定（架空請求）'});
 await expect(debits).toContainText('0円（0件） ／ 期限超過の未照合予定 1件');
 await expect(panel.getByRole('button',{name:'明細を開いて直す'})).toHaveCount(0);
});
