import {expect,test} from '@playwright/test';

async function mockFirebase(page,{allowDelayedSave=false,budgetSnapshots=false,entryConflict=false}={}){
 const scripts={
  'firebase-app.js':'export const initializeApp=()=>({});',
  'firebase-auth.js':"const auth={currentUser:{uid:'sample-a'}};export const getAuth=()=>auth;export const setPersistence=async()=>{};export const browserSessionPersistence={};export const getRedirectResult=async()=>null;export const onAuthStateChanged=(a,cb)=>queueMicrotask(()=>cb(a.currentUser));",
  'firebase-firestore.js':`
   export const initializeFirestore=()=>({});
   export const memoryLocalCache=()=>({});
   export const doc=(db,...path)=>({path:path.join('/')});
   export const collection=doc;
   export const where=(...args)=>args;
   export const orderBy=(...args)=>args;
   export const limit=(...args)=>args;
   export const query=(ref,...args)=>({...ref,args});
   const snap=(data,docs=[])=>({metadata:{fromCache:false},exists:()=>data!==undefined,data:()=>data,docs});
   export const getDocFromServer=async()=>snap({enabled:true});
   const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7)+'-15';
   window.ledgerTestSnapshots=new Map();
   window.ledgerTestSnapshotErrors=new Map();
   window.ledgerTestTransactionCalls=0;
   window.ledgerTestBudgetWrites=0;
   window.ledgerTestEntryWrites=0;
   const allowDelayedSave=${allowDelayedSave};
   export const getDocsFromServer=ref=>new Promise((resolve,reject)=>{
    if(allowDelayedSave&&ref.path==='transactions'&&window.failSharedCheck){reject(Object.assign(Error('架空の事前照合エラー'),{code:'unavailable'}));return;}
    if(allowDelayedSave&&ref.path==='transactions'){resolve(snap(undefined,[]));return;}
    if(ref.path==='personalSettings/sample-a/bankCandidates'){
     resolve(snap(undefined,[{id:'bank_'+'a'.repeat(64),data:()=>({ownerUid:'sample-a',scope:'personal',kind:'incoming',date,amount:1234,review:'unreviewed'})}]));
     return;
    }
    if(ref.path==='personalTransactions'){
     window.finishWithoutDuplicate=()=>resolve(snap(undefined,[]));
     window.personalDuplicateQuery=ref.args;
     window.finishPersonalDuplicate=(date,amount)=>resolve(snap(undefined,[{id:'fresh-personal-mail',data:()=>({ownerUid:'sample-a',store:'架空カード通知',date,amount,parts:{unknown:amount},status:'pending',kind:'expense',source:'mail',note:''})}]));
     window.failPersonalDuplicate=()=>reject(Error('架空通信エラー'));
     return;
    }
    window.ledgerTestExportReads=(window.ledgerTestExportReads||0)+1;
    window.finishLedgerExport=()=>resolve(snap(undefined,[{id:'export-test',data:()=>({store:'架空CSV店舗',date,amount:1200,parts:{food:1200},status:'confirmed',kind:'expense',source:'manual',note:''})}]));
   });
   export const serverTimestamp=()=>({isEqual:()=>true});
   export const runTransaction=async(_db,action)=>{
    window.ledgerTestTransactionCalls++;
    if(window.ledgerTestBudgetError)throw Error('架空通信エラー');
    if(window.ledgerTestBudgetServer)return action({
     get:async ref=>snap(window.ledgerTestBudgetServer[ref.path]),
     set:()=>{window.ledgerTestBudgetWrites++}
    });
    if(!allowDelayedSave)throw Error('This fixture does not allow writes');
    const result=await action({
     get:async()=>snap({updatedAt:${entryConflict}?{isEqual:old=>old?.revision===2}:serverTimestamp()}),
     set:(ref,data)=>{window.ledgerTestEntryWrites++;window.applyFakeSave=()=>window.ledgerTestSnapshots.get(ref.path.split('/')[0])([data,'架空の文房具店'],ref.path.split('/')[1]);}
    });
    if(window.holdEntrySave)await new Promise((resolve,reject)=>{window.finishEntrySave=resolve;window.rejectEntrySave=code=>reject(Object.assign(Error('架空の保存応答エラー'),{code}))});
    return result;
   };
   export const onSnapshot=(ref,opts,next,error)=>{
    if(ref.path==='transactions'||ref.path==='personalTransactions'){
     const emit=(stores,firstId)=>next(snap(undefined,stores.map((store,i)=>({id:i===0&&firstId?firstId:String(i),data:()=>({ownerUid:'sample-a',date,amount:900,parts:{food:900},status:'confirmed',kind:'expense',source:'manual',note:'',...(typeof store==='string'?{store}:store)})}))));
     window.ledgerTestSnapshots.set(ref.path,emit);
     window.ledgerTestSnapshotErrors.set(ref.path,error);
     if(ref.path==='personalTransactions'?!window.deferPersonalSnapshot:!window.deferSharedYearSnapshot)queueMicrotask(()=>emit(['架空スーパー本店','架空の文房具店']));
    }else if(${budgetSnapshots}&&(ref.path==='settings/budget'||ref.path==='personalSettings/sample-a')){
     const emit=budget=>next(snap(budget));
     window.ledgerTestSnapshots.set(ref.path,emit);
     queueMicrotask(()=>emit(ref.path==='settings/budget'?{amount:200000,housingSupport:40000}:{amount:80000,housingSupport:0}));
    }else queueMicrotask(()=>next(snap(ref.path.startsWith('members/')?{enabled:true}:undefined)));
    return ()=>{window.ledgerTestSnapshots.delete(ref.path);window.ledgerTestSnapshotErrors.delete(ref.path)};
   };
  `
 };
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://127.0.0.1:4178'){
   if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'demo-test'}});
   return route.continue();
  }
  const script=scripts[url.pathname.split('/').at(-1)];
  return url.hostname==='www.gstatic.com'&&script?route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:script}):route.abort();
 });
}

for(const source of ['transactions','personalTransactions'])test(source+'の同期中も明細検索の入力・カーソルを保持する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 // Capture the default home with loaded synthetic data, before any search or edit.
 if(source==='transactions'){
  await expect(page.locator('[data-home-section]').first()).toBeVisible();
  await expect(page.locator('[data-home-section]').filter({hasText:'1,800円'}).first()).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'test-results/ui-review/home-shared.png',animations:'disabled'});
 }
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search'),entries=page.locator('#results [data-edit]');
 await expect(entries).toHaveCount(2);
 if(source==='transactions'){
  await page.evaluate(()=>window.scrollTo(0,0));
  const first=await entries.first().boundingBox(),nav=await page.locator('#nav').boundingBox();
  expect(first).not.toBeNull();
  expect(nav).not.toBeNull();
  expect(first.y).toBeLessThan(600);
  expect(first.y+first.height).toBeLessThanOrEqual(nav.y);
  await expect(page.locator('#advancedFilters')).not.toHaveAttribute('open','');
  await expect(page.locator('#clearFilters')).toBeHidden();
  console.log('LEDGER_LIST_UI_EVIDENCE '+JSON.stringify({viewport:page.viewportSize(),search:await search.boundingBox(),first:await entries.first().boundingBox(),nav:await page.locator('#nav').boundingBox()}));
  await page.screenshot({path:'test-results/ui-review/list-shared.png',animations:'disabled'});
  await page.locator('#advancedFilters summary').click();
  await page.locator('#statusFilter').selectOption('pending');
  await expect(entries).toHaveCount(0);
  await page.locator('#advancedFilters summary').click();
  await expect(page.locator('#activeFilterSummary')).toContainText('未確定');
  // A snapshot must not reopen an intentionally collapsed active filter.
  const disclosure=await page.locator('#advancedFilters').elementHandle();
  await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー仮店舗','架空の文房具店']),source);
  await expect(entries).toHaveCount(0);
  await expect(page.locator('#advancedFilters')).not.toHaveAttribute('open','');
  expect(await disclosure.evaluate(el=>el.isConnected)).toBe(true);
  await page.locator('#clearFilters').click();
  await expect(entries).toHaveCount(2);
  await expect(entries.filter({hasText:'架空スーパー仮店舗'})).toHaveCount(1);
  await expect(page.locator('#activeFilterSummary')).toHaveText('');
  await page.locator('#advancedFilters summary').click();
  await page.locator('#statusFilter').focus();
  await page.locator('.ledger-subtotal summary').click();
  await page.locator('#statusFilter').focus();
  await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー本店','架空の文房具店']),source);
  await expect(entries.filter({hasText:'架空スーパー本店'})).toHaveCount(1);
  await expect(page.locator('#advancedFilters')).toHaveAttribute('open','');
  await expect(page.locator('#statusFilter')).toBeFocused();
  await expect(page.locator('.ledger-subtotal')).toHaveAttribute('open','');
  await page.locator('#advancedFilters summary').click();
 }
 await search.fill('スーパー');
 await search.evaluate(el=>el.setSelectionRange(1,3));
 await expect(entries).toHaveCount(1);
 await expect(entries).toContainText('架空スーパー本店');
 const input=await search.elementHandle();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー支店','架空の文房具店']),source);
 await expect(entries).toHaveCount(1);
 await expect(entries).toContainText('架空スーパー支店');
 expect(await input.evaluate(el=>el.isConnected)).toBe(true);
 await expect(search).toBeFocused();
 expect(await search.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([1,3]);
});


for(const source of ['transactions','personalTransactions'])test(source+'の同期中も編集中の明細を保持し、明示破棄後に最新明細を開ける',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 const entries=page.locator('#results [data-edit]');
 await entries.filter({hasText:'架空スーパー本店'}).click();await page.locator('#beginEntryEdit').click();
 const store=page.locator('#entryStore'),note=page.locator('#entryNote');
 await expect(store).toHaveValue('架空スーパー本店');
 await note.fill('未保存の架空メモ');
 const form=await page.locator('#entry').elementHandle();
 await page.locator('#nav [data-tab="list"]').click();
 const leave=page.getByRole('dialog',{name:'未保存の入力内容があります'});
 await expect(leave).toBeVisible();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー支店','架空の文房具店']),source);
 await expect(leave).toBeVisible();
 await expect(note).toHaveValue('未保存の架空メモ');
 await leave.getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(leave).toHaveCount(0);
 await expect(store).toHaveValue('架空スーパー本店');
 await expect(note).toHaveValue('未保存の架空メモ');
 expect(await form.evaluate(el=>el.isConnected)).toBe(true);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(note).toHaveValue('未保存の架空メモ');
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
 await expect(entries.filter({hasText:'架空スーパー支店'})).toHaveCount(1);
 await entries.filter({hasText:'架空スーパー支店'}).click();await page.locator('#beginEntryEdit').click();
 await expect(store).toHaveValue('架空スーパー支店');
 await expect(note).toHaveValue('');
});


test('個人家計の登録画面は共通カード通知を待つ案内を出さず、金額入力を優先する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.getByText('カード利用のレシート',{exact:true})).toBeVisible();
 await expect(page.getByText('カード通知の明細を優先し、未着の場合は待つか確定明細で欠落を確認してください。',{exact:true})).toBeVisible();
 // Baseline #93: amount top 446.77 CSS px at 390×664; require at least 20 px improvement.
 const sharedAmount=await page.locator('#entryAmount').boundingBox();
 const sharedNav=await page.locator('#nav').boundingBox();
 expect(sharedAmount).not.toBeNull();
 expect(sharedNav).not.toBeNull();
 expect(sharedAmount.y).toBeLessThanOrEqual(426);
 expect(sharedAmount.y+sharedAmount.height).toBeLessThanOrEqual(sharedNav.y);
 await expect(page.getByRole('button',{name:'既存明細を探す',exact:true})).toBeVisible();
 // Firebase is intercepted by mockFirebase; all values are synthetic.
 console.log('ENTRY_UI_EVIDENCE '+JSON.stringify({scope:'shared',viewport:page.viewportSize(),amount:await page.locator('#entryAmount').boundingBox()}));
 await page.screenshot({path:'test-results/ui-review/entry-shared.png',animations:'disabled'});
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.getByText('個人の取引を登録します。',{exact:true})).toBeVisible();
 await expect(page.getByText('カード利用のレシート',{exact:true})).toHaveCount(0);
 await expect(page.locator('#entryAmount')).toBeInViewport({ratio:1});
 await expect(page.locator('#entryVisibility')).toHaveValue('private');
 console.log('ENTRY_UI_EVIDENCE '+JSON.stringify({scope:'personal',viewport:page.viewportSize(),amount:await page.locator('#entryAmount').boundingBox()}));
 await page.screenshot({path:'test-results/ui-review/entry-personal.png',animations:'disabled'});
 await page.getByRole('button',{name:'既存明細を探す',exact:true}).click();
 await expect(page.locator('#search')).toBeVisible();
});


test('費目の詳細を閉じたままでも合計変更後の差額が分かり、修正すれば消える',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.locator('#nav [data-tab="add"]').click();
 const amount=page.locator('#entryAmount'),split=page.locator('#splitDetails'),notice=page.locator('#collapsedDifference');
 await expect(notice).toBeHidden();
 await amount.fill('1000');
 await expect(notice).toContainText('内訳の差額');
 await expect(notice).toBeVisible();
 await page.locator('[data-quick-category="food"]').click();
 await expect(notice).toBeHidden();
 await page.locator('#entryDetails > summary').click();
 await split.locator('summary').click();
 await page.locator('#p_food').fill('600');
 await page.locator('#p_daily').fill('400');
 await expect(notice).toBeHidden();
 await split.locator('summary').click();
 await amount.fill('1100');
 await expect(notice).toBeVisible();
 await expect(notice).toContainText(/100/);
 await notice.scrollIntoViewIfNeeded();
 await page.screenshot({path:'test-results/ui-review/entry-difference.png',animations:'disabled'});
 await split.locator('summary').click();
 await expect(notice).toBeHidden();
 await expect(page.locator('#difference')).toContainText(/100/);
 await page.locator('#p_daily').fill('500');
 await split.locator('summary').click();
 await expect(notice).toBeHidden();
 await amount.fill('1200');
 await expect(notice).toBeVisible();
 await page.locator('#entryKind').selectOption('income');
 await expect(notice).toBeHidden();
});


for(const source of ['transactions','personalTransactions'])test(source+'の同期更新中もバックアップ形式確認を保持し、家計切替では破棄する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="review"]').click();
 await page.locator('#ledgerBackupPanel > summary').click();const panel=page.locator('#ledgerBackupPanel'),file=panel.getByLabel('保存したJSONの形式を確認'),save=panel.getByRole('button',{name:'この家計のJSONを保存'}),status=panel.getByRole('status');
 await expect(panel).toBeVisible();
 if(source==='personalTransactions')await page.locator('#personalMailGuide summary').click();
 // Delay the local file read until after a synthetic remote snapshot arrives.
 await page.evaluate(()=>{File.prototype.text=function(){return new Promise(resolve=>{window.finishBackupRead=()=>resolve('broken')})}});
 await file.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('broken')});
 await expect(status).toHaveText('確認中…');
 await expect(file).toBeDisabled();
 await expect(save).toBeDisabled();
 const previous=await panel.elementHandle();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー支店','架空の文房具店']),source);
 expect(await previous.evaluate(el=>el.isConnected)).toBe(true);
 await expect(status).toHaveText('確認中…');
 if(source==='personalTransactions')await expect(page.locator('#personalMailGuide')).toHaveAttribute('open','');
 await page.evaluate(()=>window.finishBackupRead());
 await expect(status).toContainText('JSONの書式');
 await expect(save).toBeEnabled();
 await expect(file).toBeEnabled();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)(['架空スーパー本店','架空の文房具店']),source);
 await expect(status).toContainText('JSONの書式');
 // Switching scope must not carry a previous result or a pending read.
 await file.setInputFiles({name:'invalid2.json',mimeType:'application/json',buffer:Buffer.from('broken')});
 await expect(status).toHaveText('確認中…');
 await page.getByRole('button',{name:source==='personalTransactions'?'共用家計':'個人家計',exact:true}).click();
 await expect(panel).toBeVisible();
 await expect(status).toHaveText('');
 await page.evaluate(()=>window.finishBackupRead());
 await expect(status).toHaveText('');
 await expect(save).toBeEnabled();
 await expect(file).toBeEnabled();
});


test('全期間CSV取得中の同期では操作を維持し、家計切替後の遅延結果は保存しない',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.locator('#nav [data-tab="review"]').click();
 await page.locator('#ledgerExportPanel > summary').click();const panel=page.locator('#ledgerExportPanel'),all=panel.locator('#exportAll'),month=panel.locator('#export'),status=panel.getByRole('status');
 page.once('dialog',d=>d.accept());await all.click();
 await expect(status).toHaveText('CSVを準備中…');
 await expect(all).toBeDisabled();await expect(month).toBeDisabled();
 const original=await panel.elementHandle();
 await page.evaluate(()=>window.ledgerTestSnapshots.get('transactions')(['架空スーパー支店','架空の文房具店']));
 expect(await original.evaluate(el=>el.isConnected)).toBe(true);
 await expect(all).toBeDisabled();await expect(month).toBeDisabled();
 expect(await page.evaluate(()=>window.ledgerTestExportReads)).toBe(1);
 const download=page.waitForEvent('download');
 await page.evaluate(()=>window.finishLedgerExport());
 const result=await download;
 expect(result.suggestedFilename()).toBe('kakeibo-shared-all.csv');
 const csvText=await (await import('node:fs/promises')).readFile(await result.path(),'utf8');
 expect(csvText).toContain('架空CSV店舗');
 await expect(status).toContainText('CSVの保存を開始');
 await expect(all).toBeEnabled();await expect(month).toBeEnabled();
 page.once('dialog',d=>d.accept());await all.click();
 await expect(status).toHaveText('CSVを準備中…');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect(status).toHaveText('');
 const lateDownloads=[];page.on('download',d=>lateDownloads.push(d));
 await page.evaluate(async()=>{window.finishLedgerExport();await Promise.resolve();await Promise.resolve()});
 await expect(status).toHaveText('');
 await expect(all).toBeEnabled();await expect(month).toBeEnabled();
 expect(lateDownloads).toHaveLength(0);
});


test('個人明細の保存前に本人の同額通知をサーバーで再照合し、取消や通信失敗で入力を失わない',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="add"]').click();
 const form=page.locator('#entry'),amount=form.locator('[name="amount"]'),store=form.locator('[name="store"]'),date=await form.locator('[name="date"]').inputValue();
 await store.fill('架空個人レシート');
 await amount.fill('1234');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect.poll(()=>page.evaluate(()=>window.personalDuplicateQuery)).toEqual([['ownerUid','==','sample-a'],['amount','==',1234]]);
 await expect(form).toHaveAttribute('aria-busy','true');
 let message='';
 page.once('dialog',async d=>{message=d.message();await d.dismiss()});
 await page.evaluate(date=>window.finishPersonalDuplicate(date,1234),date);
 await expect(page.locator('#formError')).toContainText('新規登録を取り消しました');
 expect(message).toContain('架空カード通知');
 await expect(store).toHaveValue('架空個人レシート');
 await expect(amount).toHaveValue('1234');
 await expect(form.locator('[name="p_food"]')).toHaveValue('1234');
 await page.locator('#save').click();
 await expect(form).toHaveAttribute('aria-busy','true');
 await page.evaluate(()=>window.failPersonalDuplicate());
 await expect(page.locator('#formError')).toContainText('架空通信エラー');
 await expect(store).toHaveValue('架空個人レシート');
 await expect(amount).toHaveValue('1234');
 await expect(page.locator('#save')).toBeEnabled();
});

test('個人メール明細の費目候補は編集画面だけに入力し、変更や未保存のまま戻る操作を許可する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.ledgerTestSnapshots.has('personalTransactions'))).toBe(true);
 await page.evaluate(()=>window.ledgerTestSnapshots.get('personalTransactions')([
  {store:'架空喫茶店',source:'mail',status:'pending',parts:{unknown:900}},
  {store:'架空喫茶店',parts:{dining:900}},
  {store:'架空百貨店',source:'mail',status:'pending',parts:{unknown:900}}
 ]));
 await page.locator('#nav [data-tab="list"]').click();
 await expect(page.locator('#results [data-edit]')).toHaveCount(3);
 await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 await expect(page.locator('#merchantSuggestion')).toContainText('外食');
 await expect(page.locator('#merchantSuggestion')).toContainText('本人の確認済み明細');
 await expect(page.locator('#single')).toHaveValue('dining');
 await expect(page.locator('#entryStatus')).toHaveValue('pending');
 await page.locator('#nav [data-tab="list"]').click();
 await expect(page.locator('#results [data-edit="0"]')).toContainText('未分類');
 await page.locator('#results [data-edit="2"]').click();await page.locator('#beginEntryEdit').click();
 await expect(page.locator('#merchantSuggestion')).toHaveCount(0);
 await expect(page.locator('#single')).toHaveValue('unknown');
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStore').fill('架空百貨店');
 await expect(page.locator('#single')).toHaveValue('unknown');
 await expect(page.locator('#p_unknown')).toHaveValue('900');
 await expect(page.locator('#p_dining')).toHaveValue('0');
 await expect(page.locator('#merchantSuggestion')).toContainText('解除しました');
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
 await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#single').selectOption('daily');
 await expect(page.locator('#merchantSuggestion')).toBeHidden();
 await page.locator('#entryStore').fill('架空百貨店');
 await expect(page.locator('#p_daily')).toHaveValue('900');
 await expect(page.locator('#p_dining')).toHaveValue('0');
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#entryLeaveDialog').getByRole('button',{name:'破棄して移動',exact:true}).click();
 await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryDate').fill('2026-01-01');
 await expect(page.locator('#single')).toHaveValue('unknown');
 await expect(page.locator('#p_unknown')).toHaveValue('900');
});

test('ヘッダーは個人・共通の両方を含む名称で、操作対象は家計切替と一致する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await expect(page.locator('header .brand small')).toHaveText('共用・個人家計');
 await expect(page.locator('.scope-indicator').first()).toHaveText('操作対象：共用家計');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect(page.locator('header .brand small')).toHaveText('共用・個人家計');
 await expect(page.locator('.scope-indicator').first()).toHaveText('操作対象：個人家計（本人）');
 await expect(page.getByRole('button',{name:'個人家計',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'共用家計',exact:true}).click();
 await expect(page.locator('.scope-indicator').first()).toHaveText('操作対象：共用家計');
});

test('個人の銀行通知照合は本人の同額明細だけをサーバー取得する',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect(page.locator('.scope-indicator').first()).toHaveText('操作対象：個人家計（本人）');
 await page.getByRole('button',{name:'銀行通知を確認',exact:true}).click();
 const panel=page.getByRole('region',{name:'銀行通知の確認候補'});
 await expect(panel.getByText('未確認 1件')).toBeVisible();
 const candidate=panel.getByRole('button',{name:/振込入金/});
 await candidate.click();
 await expect.poll(()=>page.evaluate(()=>window.personalDuplicateQuery)).toEqual([['ownerUid','==','sample-a'],['amount','==',1234]]);
 await page.evaluate(()=>window.finishPersonalDuplicate(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7)+'-15',1234));
 await expect(panel.getByText(/同額・前後2日の既存明細 1件/)).toBeVisible();
 await expect(panel.getByText(/架空カード通知/)).toBeVisible();
});

for(const source of ['transactions','personalTransactions'])test(source+'の同期で同じ明細にフォーカスを保ち、消えた場合だけ検索に戻る',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search'),entry=page.locator('#results [data-edit="0"]');
 await search.fill('スーパー');
 await expect(entry).toContainText('架空スーパー本店');
 await entry.focus();
 const emit=store=>page.evaluate(({source,store})=>window.ledgerTestSnapshots.get(source)([store,'架空の文房具店']),{source,store});
 await emit('架空スーパー支店');
 await expect(entry).toContainText('架空スーパー支店');
 await expect(entry).toBeFocused();
 await emit('架空の食料品店');
 await expect(entry).toHaveCount(0);
 await expect(search).toBeFocused();
 await expect(search).toHaveValue('スーパー');
});

test('絞り込み解除で消えるボタンから明細の件数へ移動する',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search');
 await search.fill('架空の一致しない店舗');
 const clear=page.getByRole('button',{name:'絞り込みを解除'});
 await clear.focus();
 await clear.press('Enter');
 await expect(clear).toBeHidden();
 await expect(page.locator('#results .ledger-count')).toBeFocused();
 await expect(search).toHaveValue('');
});

for(const source of ['transactions','personalTransactions'])test(source+'の日付が別端末から変更され明細が移動しても、選択中の行が画面内に残る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page);
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 const target=page.locator('#results [data-edit="0"]');
 const period=await page.locator('#month').inputValue();
 const emit=day=>page.evaluate(({source,period,day})=>{
  window.ledgerTestSnapshots.get(source)([
   {store:'架空の選択中明細',date:period+'-'+day},
   ...Array.from({length:12},(_,i)=>({store:'架空の別明細 '+i,date:period+'-'+String(10+i).padStart(2,'0')}))
  ]);
 },{source,period,day});
 const visible=()=>target.evaluate(el=>{
  const r=el.getBoundingClientRect();
  return r.top>=document.querySelector('header').getBoundingClientRect().bottom&&
   r.bottom<=document.querySelector('#nav').getBoundingClientRect().top;
 });
 await emit('28');
 await expect(target).toContainText('架空の選択中明細');
 await target.evaluate(el=>el.scrollIntoView({block:'center'}));
 await target.focus();
 await expect.poll(visible).toBe(true);

 await emit('01');
 await expect(page.locator('#results .date-group h2').last()).toContainText(period.replace('-','/')+'/01');
 await expect(target).toBeFocused();
 await expect.poll(visible).toBe(true);
 const y=await page.evaluate(()=>scrollY);
 await emit('01');
 await expect(target).toBeFocused();
 expect(await page.evaluate(()=>scrollY)).toBe(y);
 await page.evaluate(()=>scrollTo(0,0));
 await expect.poll(visible).toBe(false);
 await emit('01');
 await expect(target).toBeFocused();
 expect(await page.evaluate(()=>scrollY)).toBe(0);
});

for(const interact of [false,true])test('日付保存後の遅い同期でも操作位置を守る: '+(interact?'検索へ移動済み':'明細を確認待ち'),async({page})=>{
 await page.setViewportSize({width:390,height:664});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 await page.locator('#nav [data-tab=list]').click();
 const target=page.locator('#results [data-edit="0"]');
 await target.click();await page.locator('#beginEntryEdit').click();
 const input=page.locator('#entry [name=date]');
 const old=await input.inputValue();
 await input.fill(old.slice(0,7)+'-02');
 await page.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.applyFakeSave));
 const search=page.locator('#search');
 await expect(page.locator('#results .ledger-count')).toBeFocused();
 if(interact)await search.focus();
 await page.evaluate(()=>window.applyFakeSave());
 await expect(target).toContainText(old.slice(0,7)+'-02');
 if(interact)await expect(search).toBeFocused();
 else{
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
 }
});


test('共用予算の最新値を受信しても編集中の入力を保ち、変更なしの保存では通信せずに表示を更新する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{budgetSnapshots:true});
 await page.goto('/');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'), amount=form.locator('#budgetAmount'),support=form.locator('#budgetSupport');
 const save=form.locator('#budgetSave'),status=form.getByRole('status');
 await expect(amount).toHaveValue('200000');
 await amount.fill('210000');
 await page.evaluate(()=>window.ledgerTestSnapshots.get('settings/budget')({amount:220000,housingSupport:45000}));
 await expect(amount).toHaveValue('210000');
 await expect(support).toHaveValue('40000');
 // Undo the local edit without leaving the form. The app already received the remote setting.
 await amount.fill('200000');
 await save.focus();
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('同期済みの最新の予算を表示しました。保存はしていません。',{timeout:2500});
 await expect(save).toBeFocused();
 await expect(amount).toHaveValue('220000');
 await expect(support).toHaveValue('45000');
 // A second no-op sees the updated baseline, and a scope switch needs no discard.
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('予算に変更はありません。');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
 await page.locator('[data-mode="personal"]').click();
 await expect(amount).toHaveValue('80000');
 await expect(support).toHaveValue('0');
});

for(const [scope,path,width,initial,draft,latest,supportValue] of [
 ['共用家計','settings/budget',320,200000,210000,220000,45000],
 ['個人家計','personalSettings/sample-a',390,80000,85000,90000,10000]
])test(scope+'の予算が別の端末で変わったら、入力を残して保存済みの金額を比較できる',async({page})=>{
 await page.setViewportSize({width,height:650});
 await mockFirebase(page,{budgetSnapshots:true});
 await page.goto('/');
 if(scope==='個人家計')await page.getByRole('button',{name:scope,exact:true}).click();
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'),amount=form.locator('#budgetAmount'),support=form.locator('#budgetSupport');
 const save=form.locator('#budgetSave'),status=form.getByRole('status');
 await expect(amount).toHaveValue(String(initial));
 const initialSupport=await support.inputValue();
 await amount.fill(String(draft));
 await page.evaluate(({path,latest,supportValue})=>{
  window.ledgerTestBudgetServer={[path]:{amount:latest,housingSupport:supportValue}};
 },{path,latest,supportValue});
 await amount.focus();
 await page.keyboard.press('Enter');
 await expect(status).toContainText(scope+'の予算が別の端末で変更されました');
 await expect(status).toContainText('保存済み：予算 '+latest.toLocaleString('ja-JP')+'円、家賃補助 '+supportValue.toLocaleString('ja-JP')+'円');
 await expect(status).toContainText('入力は保持しています。保存はしていません。');
 await expect(amount).toHaveValue(String(draft));
 await expect(support).toHaveValue(initialSupport);
 await expect(save).toBeEnabled();
 await expect(amount).toBeFocused();
 expect(await page.evaluate(()=>[window.ledgerTestTransactionCalls,window.ledgerTestBudgetWrites])).toEqual([1,0]);
 await amount.fill(String(draft+1));
 await expect(status).toContainText('保存済み：予算 '+latest.toLocaleString('ja-JP')+'円');
 // Reverting locally without having received a snapshot does not make the server value current.
 await amount.fill(String(initial));
 await page.keyboard.press('Enter');
 await expect(status).toContainText('入力は保持しています。保存はしていません。');
 expect(await page.evaluate(()=>[window.ledgerTestTransactionCalls,window.ledgerTestBudgetWrites])).toEqual([1,0]);
 // Only adopt the synchronized value once the draft is explicitly back to its baseline.
 await amount.fill(String(draft));
 await page.evaluate(({path,latest,supportValue})=>window.ledgerTestSnapshots.get(path)({amount:latest,housingSupport:supportValue}),{path,latest,supportValue});
 await expect(amount).toHaveValue(String(draft));
 await amount.fill(String(initial));
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('同期済みの最新の予算を表示しました。保存はしていません。');
 await expect(amount).toHaveValue(String(latest));
 await expect(support).toHaveValue(String(supportValue));
 expect(await page.evaluate(()=>[window.ledgerTestTransactionCalls,window.ledgerTestBudgetWrites])).toEqual([1,0]);
});

test('予算競合後の再保存エラーは入力再開で古い競合表示に置き換わらない',async({page})=>{
 await page.setViewportSize({width:320,height:650});
 await mockFirebase(page,{budgetSnapshots:true});
 await page.goto('/');
 await page.locator('#nav [data-tab="review"]').click();await page.locator('#budgetSettings > summary').click();
 const form=page.locator('#budget'),amount=form.locator('#budgetAmount'),status=form.getByRole('status');
 await expect(amount).toHaveValue('200000');
 await amount.fill('210000');
 await page.evaluate(()=>window.ledgerTestBudgetServer={'settings/budget':{amount:220000,housingSupport:45000}});
 await amount.press('Enter');
 await expect(status).toContainText('保存済み：予算 220,000円');
 await page.evaluate(()=>window.ledgerTestBudgetError=true);
 await amount.fill('211000');await amount.press('Enter');
 await expect(status).toContainText('保存できません: 架空通信エラー');
 await expect(status).toContainText('前回の競合情報');
 await expect(amount).toBeFocused();
 await amount.fill('212000');
 await expect(status).toContainText('保存できません: 架空通信エラー');
 await expect(status).toContainText('保存済み：予算 220,000円');
 expect(await page.evaluate(()=>[window.ledgerTestTransactionCalls,window.ledgerTestBudgetWrites])).toEqual([2,0]);
 await page.evaluate(()=>window.ledgerTestBudgetError=false);
 await amount.press('Enter');
 await expect(status).toContainText('保存済み：予算 220,000円');
 await expect(status).not.toContainText('架空通信エラー');
 expect(await page.evaluate(()=>[window.ledgerTestTransactionCalls,window.ledgerTestBudgetWrites])).toEqual([3,0]);
});


test('個人明細の一時的な同期エラーと再試行で編集中の入力を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page);
 await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit]').filter({hasText:'架空スーパー本店'}).click();await page.locator('#beginEntryEdit').click();
 const entry=page.locator('#entry'),note=entry.locator('[name="note"]');
 await note.fill('架空の編集中メモ');
 const mounted=await entry.elementHandle();
 await page.evaluate(()=>window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'unavailable'}));
 await expect(note).toHaveValue('架空の編集中メモ',{timeout:2500});
 await expect(note).toBeFocused();
 await expect(entry.getByRole('status').filter({hasText:'入力は保持しています'})).toBeVisible();
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('同期を再試行');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
 const retry=entry.getByRole('button',{name:'個人明細の同期を再試行'});
 await expect(retry).toBeInViewport({ratio:1});
 await expect(retry).toBeFocused();
 expect(await retry.evaluate(el=>{const rect=el.getBoundingClientRect();return rect.top>=document.querySelector('header').getBoundingClientRect().bottom&&rect.bottom<=document.querySelector('#nav').getBoundingClientRect().top})).toBe(true);
 await retry.press('Enter');
 const status=entry.getByRole('status').filter({hasText:'同期しました'});
 await expect(status).toBeVisible();
 await expect(status).toBeFocused();
 await expect(note).toHaveValue('架空の編集中メモ');
 expect(await mounted.evaluate(el=>el.isConnected)).toBe(true);
});

test('個人明細へのアクセス失敗では編集画面を閉じる従来の動作を保つ',async({page})=>{
 await mockFirebase(page);
 await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryStore').fill('架空の下書き');
 await page.evaluate(()=>window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'permission-denied'}));
 await expect(page.locator('#entry')).toHaveCount(0);
 await expect(page.getByRole('alert')).toContainText('本人の明細を取得できませんでした');
 await expect(page.getByRole('alert')).toContainText('アクセス権または認証を確認できないため');
 await expect(page.getByRole('alert')).toContainText('未保存の入力を破棄しました');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
 await page.getByRole('button',{name:'再試行',exact:true}).click();
 await expect(page.locator('.scope-indicator').first()).toContainText('個人家計');
 await expect(page.locator('#entry')).toHaveCount(0);
});


test('個人明細の初回同期タイムアウトを案内し、編集中の再試行タイムアウトでも下書きを保持する',async({page})=>{
 await page.clock.install();
 await page.setViewportSize({width:390,height:650});
 await mockFirebase(page);
 await page.goto('/');
 await expect(page.locator('.scope-indicator').first()).toContainText('共用家計');
 await page.evaluate(()=>window.deferPersonalSnapshot=true);
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'本人の明細を同期中'})).toBeVisible();
 await page.clock.fastForward(12001);
 await expect(page.getByRole('alert')).toContainText('同期が12秒以内に完了しませんでした');
 await expect(page.locator('#entry')).toHaveCount(0);
 await page.evaluate(()=>window.deferPersonalSnapshot=false);
 await page.getByRole('button',{name:'再試行',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit]').filter({hasText:'架空スーパー本店'}).click();await page.locator('#beginEntryEdit').click();
 const form=page.locator('#entry'),note=form.locator('[name="note"]'),mounted=await form.elementHandle();
 await note.fill('架空の未保存メモ');
 await page.evaluate(()=>{window.deferPersonalSnapshot=true;window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'unavailable'})});
 const retry=form.getByRole('button',{name:'個人明細の同期を再試行'});
 await retry.click();
 await page.clock.fastForward(12001);
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('同期が12秒以内に完了しませんでした');
 await expect(note).toHaveValue('架空の未保存メモ');
 await form.locator('#save').click();
 await expect(form.locator('#formError')).toContainText('同期を再試行');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
 await page.evaluate(()=>window.deferPersonalSnapshot=false);
 await retry.click();
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('同期しました');
 await expect(note).toHaveValue('架空の未保存メモ');
 expect(await mounted.evaluate(el=>el.isConnected)).toBe(true);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
});


test('除外保存後の一覧同期が遅れても、確認操作で検索・絞り込みを失わず再試行できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search'),filter=page.locator('#filter'),status=page.locator('#statusFilter');
 await search.fill('スーパー');
 await page.locator('#advancedFilters summary').click();
 await filter.selectOption('food');
 const target=page.locator('#results [data-edit="0"]');
 await target.click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryStatus').selectOption('excluded');
 await page.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.applyFakeSave));
 const reveal=page.getByRole('button',{name:'除外した明細を確認'});
 await expect(reveal).toBeVisible();
 await reveal.click();
 const lookup=page.locator('#excludedEntryLookup');
 await expect(lookup).toContainText('対象の除外済み明細を確認できません');
 await expect(lookup).toBeFocused();
 await expect(search).toHaveValue('スーパー');
 await expect(filter).toHaveValue('food');
 await expect(status).toHaveValue('');
 await page.evaluate(()=>window.applyFakeSave());
 await expect(target).toHaveCount(0);
 await reveal.click();
 await expect(status).toHaveValue('excluded');
 await expect(search).toHaveValue('スーパー');
 await expect(filter).toHaveValue('food');
 await expect(target).toBeFocused();
 await expect(target).toContainText('除外');
 await expect(lookup).toHaveCount(0);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});


test('除外確認で対象が別状態なら、明示操作で通常一覧へ戻り検索・費目を保持する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 await page.locator('#nav [data-tab="list"]').click();
 const search=page.locator('#search'),filter=page.locator('#filter'),status=page.locator('#statusFilter');
 await search.fill('スーパー');
 await page.locator('#advancedFilters summary').click();
 await filter.selectOption('food');await status.selectOption('confirmed');
 const target=page.locator('#results [data-edit="0"]');
 await target.click();await page.locator('#beginEntryEdit').click();await page.locator('#entryStatus').selectOption('excluded');await page.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.applyFakeSave));
 const reveal=page.getByRole('button',{name:'除外した明細を確認'}),normal=page.getByRole('button',{name:'通常の明細一覧で確認',exact:true});
 await expect(reveal).toBeVisible();await expect(normal).toBeHidden();
 await page.evaluate(()=>window.ledgerTestSnapshots.get('transactions')([{store:'架空スーパー本店',status:'pending'},'架空の文房具店']));
 await expect(target).toHaveCount(0);
 await reveal.click();await expect(normal).toBeVisible();await expect(status).toHaveValue('confirmed');
 await normal.click();await expect(status).toHaveValue('');await expect(search).toHaveValue('スーパー');await expect(filter).toHaveValue('food');
 await expect(target).toBeFocused();await expect(target).toContainText('未確定');await expect(reveal).toHaveCount(0);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});


test('個人明細の保存中にアクセス権を失った場合は保存結果を断定せず、旧画面を復活させない',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{allowDelayedSave:true});await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 await page.locator('#entryNote').fill('架空の保存中メモ');
 await page.evaluate(()=>{window.holdEntrySave=true});
 await page.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.finishEntrySave));
 await page.evaluate(()=>window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'permission-denied'}));
 const error=page.getByRole('alert');await expect(page.locator('#entry')).toHaveCount(0);
 await expect(error).toContainText('保存処理の結果は確認できません');await expect(error).not.toContainText('保存はしていません');
 await expect(error).toContainText('保存内容が反映されていない場合だけ再入力');
 await page.evaluate(()=>window.finishEntrySave());
 await expect(page.locator('#entry')).toHaveCount(0);await expect(error).toContainText('保存処理の結果は確認できません');
 await page.getByRole('button',{name:'再試行',exact:true}).click();
 await expect(page.locator('.scope-indicator').first()).toContainText('個人家計');
 await expect(page.locator('#entry')).toHaveCount(0);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});


test('個人明細の保存中に一時同期障害が起きても、成功応答があれば再入力不要と案内する',async({page})=>{
 await page.setViewportSize({width:390,height:664});await mockFirebase(page,{allowDelayedSave:true});await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();await page.locator('#nav [data-tab="list"]').click();await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 const form=page.locator('#entry');await form.locator('#entryNote').fill('架空の保存中メモ');
 await page.evaluate(()=>{window.holdEntrySave=true});await form.locator('#save').click();await page.waitForFunction(()=>Boolean(window.finishEntrySave));
 await page.evaluate(()=>window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'unavailable'}));
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('保存処理の結果はまだ確認できません');await expect(form.locator('#entryNote')).toHaveValue('架空の保存中メモ');
 await page.evaluate(()=>window.finishEntrySave());await expect(form).toHaveCount(0);
 await expect(page.getByRole('alert')).toContainText('明細は保存されましたが、一覧を同期できません');await expect(page.getByRole('alert')).toContainText('再入力は不要です');
 await page.getByRole('button',{name:'再試行',exact:true}).click();await expect(page.locator('.scope-indicator').first()).toContainText('個人家計');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});


test('個人明細の保存応答エラーと同期障害が重なった場合、同期復旧後も再保存を止める',async({page})=>{
 await page.setViewportSize({width:320,height:568});await mockFirebase(page,{allowDelayedSave:true});await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();await page.locator('#nav [data-tab="list"]').click();await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 const form=page.locator('#entry'),note=form.locator('#entryNote'),save=form.locator('#save');await note.fill('架空の保存結果不明メモ');
 await page.evaluate(()=>{window.holdEntrySave=true});await save.click();await page.waitForFunction(()=>Boolean(window.rejectEntrySave));
 await page.evaluate(()=>{window.ledgerTestSnapshotErrors.get('personalTransactions')({code:'unavailable'});window.rejectEntrySave()});
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('保存結果を確認できません');await expect(note).toHaveValue('架空の保存結果不明メモ');
 await form.getByRole('button',{name:'個人明細の同期を再試行'}).click();
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('前回の保存結果は不明');await expect(note).toHaveValue('架空の保存結果不明メモ');
 await save.click();await expect(form.locator('#formError')).toContainText('二重登録を防ぐため');await expect(note).toHaveValue('架空の保存結果不明メモ');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});

test('個人明細の保存応答だけが時間切れでも、そのまま再保存しない',async({page})=>{
 await page.setViewportSize({width:320,height:568});await mockFirebase(page,{allowDelayedSave:true});await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();await page.locator('#nav [data-tab="list"]').click();await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 const form=page.locator('#entry'),note=form.locator('#entryNote'),save=form.locator('#save');await note.fill('架空の時間切れメモ');
 await page.evaluate(()=>{window.holdEntrySave=true});await save.click();await page.waitForFunction(()=>Boolean(window.rejectEntrySave));
 await page.evaluate(()=>window.rejectEntrySave('deadline-exceeded'));
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('保存結果を確認できません',{timeout:2000});
 await expect(note).toHaveValue('架空の時間切れメモ');
 await save.click();await expect(form.locator('#formError')).toContainText('二重登録を防ぐため');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});


test('費目未設定の保存エラーは費目欄に案内し、修正で解除する',async({page})=>{
 for(const width of [320,390]){
  await page.setViewportSize({width,height:664});await page.goto('/?demo=1');
  await page.getByRole('button',{name:'個人家計',exact:true}).click();
  await expect(page.getByText('共用家計は表示年を中心に取得します。',{exact:true})).toHaveCount(0);
  await page.locator('#nav [data-tab="add"]').click();
  const form=page.locator('#entry'),category=form.locator('#single');await form.locator('[name="store"]').fill('架空の店');await form.locator('[name="amount"]').fill('1234');
  await form.locator('#save').click();await expect(category).toBeFocused();await expect(category).toHaveAttribute('aria-invalid','true');await expect(category).toHaveAccessibleDescription('費目を選択してください');await expect(form.locator('#entryCategoryError')).toBeInViewport({ratio:1});
  const split=form.locator('#splitDetails');await form.locator('#entryDetails > summary').click();await split.locator('summary').click();await expect(category).toHaveAccessibleDescription('費目内訳の合計を支出額に合わせてください');
  await form.locator('[name="p_food"]').fill('1000');await split.locator('summary').click();await expect(category).toHaveAccessibleDescription('費目内訳の合計を支出額に合わせてください');
  page.once('dialog',dialog=>dialog.accept());await category.selectOption('food');await expect(category).not.toHaveAttribute('aria-invalid','true');await expect(form.locator('#entryCategoryError')).toBeHidden();
  await form.locator('#save').click();await expect(form).toHaveCount(0);
  await page.getByRole('button',{name:'共用家計',exact:true}).click();await page.locator('#nav [data-tab="home"]').click();await expect(page.getByText('共用家計は表示年を中心に取得します。',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});

test('個人明細の保存応答がunavailableでも同期状態によらず再保存を止める',async({page})=>{
 await page.setViewportSize({width:320,height:568});await mockFirebase(page,{allowDelayedSave:true});await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();await page.locator('#nav [data-tab="list"]').click();await page.locator('#results [data-edit="0"]').click();await page.locator('#beginEntryEdit').click();
 const form=page.locator('#entry'),note=form.locator('#entryNote'),save=form.locator('#save');await note.fill('架空の通信障害メモ');
 await page.evaluate(()=>{window.holdEntrySave=true});await save.click();await page.waitForFunction(()=>Boolean(window.rejectEntrySave));
 await page.evaluate(()=>window.rejectEntrySave('unavailable'));
 await expect(form.locator('#personalEntrySyncStatus')).toContainText('保存結果を確認できません');await expect(note).toHaveValue('架空の通信障害メモ');
 await save.click();await expect(form.locator('#formError')).toContainText('二重登録を防ぐため');expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});

for(const scope of ['shared','personal'])for(const dismissEarly of [false,true])test(scope+' 新規登録の同期が遅れても登録結果の操作位置を保つ：'+(dismissEarly?'閉じた後':'閉じるボタンを選択中'),async({page})=>{
 await page.setViewportSize(scope==='shared'?{width:320,height:568}:{width:390,height:844});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 if(scope==='personal'){
  await page.locator('[data-mode=personal]').click();
  await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 }
 await page.locator('#nav [data-tab=add]').click();
 await page.locator('#entryStore').fill('架空の新規登録');
 await page.locator('#entry [name=amount]').fill('1234');
 await page.locator('#single').selectOption('daily');
 await page.locator('#save').click();
 if(scope==='personal'){
  await page.waitForFunction(()=>Boolean(window.finishWithoutDuplicate),null,{timeout:3500});
  await page.evaluate(()=>window.finishWithoutDuplicate());
 }
 const notice=page.locator('#newEntryReceipt'),dismiss=page.getByRole('button',{name:'登録結果を閉じる',exact:true});
 await expect(notice).toContainText('現在の一覧に表示されていません');
 await dismiss.focus();
 if(dismissEarly)await dismiss.click();
 await page.evaluate(()=>window.applyFakeSave());
 const row=page.locator('#results [data-edit]').filter({hasText:'架空の新規登録'});
 await expect(row).toHaveCount(1);
 if(dismissEarly){
  await expect(notice).toHaveCount(0);
  await expect(page.locator('#results .ledger-count')).toBeFocused();
 }else{
  await expect(notice).not.toContainText('現在の一覧に表示されていません');
  await expect(dismiss).toBeFocused();
  await expect(dismiss).toBeInViewport();
  await dismiss.press('Enter');
  await expect(notice).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
 }
});

for(const [code,width,height] of [['deadline-exceeded',320,568],['unavailable',390,844]])test('共用の新規明細の保存応答が不明なら入力を保持し、そのまま再送しない '+code,async({page})=>{
 await page.setViewportSize({width,height});
 await page.emulateMedia({colorScheme:width===320?'dark':'light'});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 await page.evaluate(()=>document.documentElement.style.fontSize='125%');
 await page.locator('#nav [data-tab=add]').click();
 const form=page.locator('#entry'),store=form.locator('#entryStore'),amount=form.locator('[name=amount]'),save=form.locator('#save'),message=form.locator('#formError');
 await store.fill('架空の共用新規店舗');
 await amount.fill('1234');
 await form.locator('#single').selectOption('daily');
 await page.evaluate(()=>{window.holdEntrySave=true});
 await save.click();
 await page.waitForFunction(()=>Boolean(window.rejectEntrySave),null,{timeout:4000});
 await page.evaluate(code=>{window.holdEntrySave=false;window.rejectEntrySave(code)},code);
 await expect(save).toBeEnabled();
 await expect(message).toContainText('共用家計の保存結果を確認できません');
 await expect(message).toBeFocused();
 const box=await message.boundingBox(),nav=await page.locator('#nav').boundingBox();
 expect(box.y+box.height).toBeLessThanOrEqual(nav.y);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 // Even if a late snapshot arrives, never treat a second submit as a new transaction.
 const check=form.getByRole('button',{name:'入力を残して登録結果を確認'}),view=form.getByRole('button',{name:'登録済みの明細を見る'});
 expect((await check.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await check.click();
 await expect(view).toHaveCount(0);
 await expect(form.getByText(/未登録とは限らない/)).toBeVisible();
 await expect(store).toHaveValue('架空の共用新規店舗');
 await expect(amount).toHaveValue('1234');
 if(code==='unavailable'){
  await page.evaluate(()=>window.applyFakeSave());
  await check.click();
  await expect(form.getByText(/今回の明細は共用家計に反映されています/)).toBeVisible();
  await expect(view).toBeVisible();
  expect((await view.boundingBox()).height).toBeGreaterThanOrEqual(44);
 }
 await save.click();
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
 await expect(message).toContainText('二重登録を防ぐため');
 await expect(message).toBeFocused();
 await expect(message).toBeInViewport();
 await expect(store).toHaveValue('架空の共用新規店舗');
 await expect(amount).toHaveValue('1234');
 await expect(page.locator('#newEntryReceipt')).toHaveCount(0);
 await page.locator('[data-mode=personal]').click();
 await expect(page.locator('#draftLeaveNotice')).toBeVisible();
 await expect(page.locator('[data-mode=shared]')).toHaveAttribute('aria-pressed','true');
 await expect(store).toHaveValue('架空の共用新規店舗');
 if(code==='unavailable'){
  // Changes made after the failed response are not silently discarded.
  await store.fill('架空の変更済み店舗');
  await view.click();
  const warning=form.getByRole('region',{name:'登録済み明細を開く前の確認'});
  await expect(warning).toContainText('入力変更は保存されません');
  await warning.getByRole('button',{name:'入力に戻る'}).click();
  await expect(warning).toBeHidden();
  await expect(store).toHaveValue('架空の変更済み店舗');
  await store.fill('架空の共用新規店舗');
  let unexpectedDialog=false;
  page.once('dialog',async d=>{unexpectedDialog=true;await d.dismiss()});
  await view.click();
  expect(unexpectedDialog).toBe(false);
  await expect(form).toHaveCount(0);
  const row=page.locator('#results [data-edit]').filter({hasText:'架空の共用新規店舗'});
  await expect(row).toHaveCount(1);
  await expect(row).toBeFocused();
  expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
 }
});

test('共用の新規登録前の照合失敗では保存をロックせず、通信回復後に一度登録できる',async({page})=>{
 await mockFirebase(page,{allowDelayedSave:true});
 await page.goto('/');
 await page.locator('#nav [data-tab=add]').click();
 await page.locator('#entryStore').fill('架空の照合再試行');
 await page.locator('#entry [name=amount]').fill('1234');
 await page.locator('#single').selectOption('daily');
 await page.evaluate(()=>{window.failSharedCheck=true});
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('架空の事前照合エラー');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
 await page.evaluate(()=>{window.failSharedCheck=false});
 await page.locator('#save').click();
 await expect(page.locator('#newEntryReceipt')).toBeVisible();
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});

test('共用保存済み確認後の離脱はOCR中止と未保存変更を区別し、取消で読み取りを継続する',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'text/javascript',body:`
  window.ocrTerminated=0;
  window.Tesseract={createWorker:async()=>({recognize:()=>new Promise(resolve=>{window.finishReceipt=()=>resolve({data:{text:"架空レシート\\n合計 900円"}})}),terminate:async()=>{window.ocrTerminated++}})};
 `}));
 await page.goto('/');
 await page.locator('#nav [data-tab=add]').click();
 const form=page.locator('#entry');
 await form.locator('#entryStore').fill('架空のOCR中止店舗');
 await form.locator('[name=amount]').fill('1234');
 await form.locator('#single').selectOption('daily');
 await page.evaluate(()=>{window.holdEntrySave=true});
 await form.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.rejectEntrySave));
 await page.evaluate(()=>{window.holdEntrySave=false;window.rejectEntrySave('unavailable')});
 await expect(form.locator('#formError')).toContainText('共用家計の保存結果を確認できません');
 await page.evaluate(()=>window.applyFakeSave());
 await form.getByRole('button',{name:'入力を残して登録結果を確認'}).click();
 const view=form.getByRole('button',{name:'登録済みの明細を見る'});
 await expect(view).toBeVisible();
 await form.locator('#receipt-tools summary').click();
 await form.locator('#receiptImage').setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 await form.locator('#readImage').click();
 await page.waitForFunction(()=>typeof window.finishReceipt==='function');
 const warning=form.getByRole('region',{name:'登録済み明細を開く前の確認'});
 await view.click();
 await expect(warning).toContainText('入力変更は保存されません');
 await expect(warning).toContainText('処理中の読み取りは中止されます');
 const keep=warning.getByRole('button',{name:'入力に戻る'});
 await expect(keep).toBeFocused();
 await keep.press('Escape');
 await expect(warning).toBeHidden();
 await expect(view).toBeFocused();
 await expect(form.locator('#imageStatus')).toContainText('読み取り中');
 expect(await page.evaluate(()=>window.ocrTerminated)).toBe(0);
 await expect(form.locator('[name=amount]')).toHaveValue('1234');
 await view.click();
 // A change after displaying the warning requires a fresh confirmation.
 await form.locator('[name=amount]').fill('1235');
 const discard=warning.getByRole('button',{name:'破棄して明細を開く'});
 await discard.click();
 await expect(keep).toBeFocused();
 await expect(form.locator('[name=amount]')).toHaveValue('1235');
 expect(await page.evaluate(()=>window.ocrTerminated)).toBe(0);
 await discard.click();
 await expect(form).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.ocrTerminated)).toBe(1);
 const row=page.locator('#results [data-edit]').filter({hasText:'架空のOCR中止店舗'});
 await expect(row).toHaveCount(1);await expect(row).toBeFocused();
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});

for(const variant of ['changed','ocr','both'])test('ブラウザーの確認なしでも理由を画面内に表示する '+variant,async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await mockFirebase(page,{allowDelayedSave:true});
 await page.route('**/ocr/tesseract.min.js',route=>route.fulfill({contentType:'text/javascript',body:`
  window.ocrTerminated=0;
  window.Tesseract={createWorker:async()=>({recognize:()=>new Promise(resolve=>{window.finishReceipt=()=>resolve({data:{text:"架空レシート\\n合計 900円"}})}),terminate:async()=>{window.ocrTerminated++}})};
 `}));
 await page.goto('/');
 await page.locator('#nav [data-tab=add]').click();
 const form=page.locator('#entry');
 await form.locator('#entryStore').fill('架空のOCR中止店舗');
 await form.locator('[name=amount]').fill('1234');
 await form.locator('#single').selectOption('daily');
 await page.evaluate(()=>{window.holdEntrySave=true});
 await form.locator('#save').click();
 await page.waitForFunction(()=>Boolean(window.rejectEntrySave));
 await page.evaluate(()=>{window.holdEntrySave=false;window.rejectEntrySave('unavailable')});
 await expect(form.locator('#formError')).toContainText('共用家計の保存結果を確認できません');
 await page.evaluate(()=>window.applyFakeSave());
 await form.getByRole('button',{name:'入力を残して登録結果を確認'}).click();
 const view=form.getByRole('button',{name:'登録済みの明細を見る'});
 await expect(view).toBeVisible();

 if(variant==='changed')await form.locator('#entryStore').fill('架空の変更中店舗');
 if(variant!=='changed'){
 await form.locator('#receipt-tools summary').click();
 await form.locator('#receiptImage').setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgo=','base64')});
 await form.locator('#readImage').click();
 await page.waitForFunction(()=>typeof window.finishReceipt==='function');

   if(variant==='ocr')await form.locator('#receiptImage').setInputFiles([]);
 }
 await page.evaluate(()=>{window.confirmWithoutDialog=[];window.confirm=message=>{window.confirmWithoutDialog.push(message);return false}});
 await view.click();
 expect(await page.evaluate(()=>window.confirmWithoutDialog)).toEqual([]);
 const warning=form.getByRole('region',{name:'登録済み明細を開く前の確認'});
 const status=warning.getByRole('status');
 await expect(warning).toBeVisible();
 const message=await status.textContent();
 expect(message.includes('入力変更は保存されません')).toBe(variant!=='ocr');
 expect(message.includes('処理中の読み取りは中止されます')).toBe(variant!=='changed');
 const keep=warning.getByRole('button',{name:'入力に戻る'});
 await expect(keep).toBeFocused();await keep.click();
 await expect(warning).toBeHidden();
 await expect(view).toBeFocused();
 await expect(form.locator('[name=amount]')).toHaveValue('1234');
 expect(await page.evaluate(()=>window.ocrTerminated??0)).toBe(0);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(1);
});

for(const stay of [true,false])test('共用家計の年またぎ同期で月ボタンのキーボード操作を継続する '+(stay?'継続':'途中移動'),async({page})=>{
 await mockFirebase(page);
 await page.setViewportSize({width:320,height:568});
 await page.clock.setFixedTime(new Date('2027-01-15T08:00:00Z'));
 await page.goto('/');
 const previous=page.getByRole('button',{name:'前月',exact:true});
 const month=page.getByLabel('表示月',{exact:true});
 await expect(month).toHaveValue('2027-01');
 await page.evaluate(()=>{window.deferSharedYearSnapshot=true;window.oldYearEmit=window.ledgerTestSnapshots.get('transactions')});
 await previous.focus();
 await page.keyboard.press('Enter');
 const syncing=page.getByText('表示年の共用明細を同期中…',{exact:true});
 await expect(syncing).toBeFocused({timeout:2500});
 await page.evaluate(()=>window.oldYearEmit([]));
 await expect(syncing).toBeVisible();
 const outside=page.locator('#logout');
 if(!stay){await outside.focus();await expect(outside).toBeFocused()}
 await page.evaluate(()=>window.ledgerTestSnapshots.get('transactions')([]));
 await expect(month).toHaveValue('2026-12');
 if(stay){await expect(previous).toBeFocused();await page.keyboard.press('Enter');await expect(month).toHaveValue('2026-11')}
 else await expect(outside).toBeFocused();
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
});

for(const outcome of ['timeout','error'])for(const stay of [true,false])test('年またぎ同期の'+outcome+'でフォーカスを守る '+(stay?'継続':'途中移動'),async({page})=>{
 await mockFirebase(page);
 await page.setViewportSize({width:320,height:568});
 await page.clock.install({time:new Date('2027-01-15T08:00:00Z')});
 await page.goto('/');
 const previous=page.getByRole('button',{name:'前月',exact:true});
 const month=page.getByLabel('表示月',{exact:true});
 await expect(month).toHaveValue('2027-01');
 await page.evaluate(()=>{window.deferSharedYearSnapshot=true});
 await previous.focus();await page.keyboard.press('Enter');
 const syncing=page.getByText('表示年の共用明細を同期中…',{exact:true});
 await expect(syncing).toBeFocused();
 const outside=page.locator('#logout');
 if(!stay){await outside.focus();await expect(outside).toBeFocused()}
 if(outcome==='timeout'){
  await page.clock.fastForward(12001);
  const message=page.getByText('同期に時間がかかっています。通信を確認して再読み込みしてください。',{exact:true});
  await expect(message).toBeVisible();
  await expect(page.getByRole('button',{name:'再読み込み',exact:true})).toBeVisible();
  if(stay)await expect(message).toBeFocused();else await expect(outside).toBeFocused();
  await page.evaluate(()=>window.ledgerTestSnapshots.get('transactions')([]));
  await expect(month).toHaveValue('2026-12');
  if(stay)await expect(previous).toBeFocused();else await expect(outside).toBeFocused();
 }else{
  await page.evaluate(()=>window.ledgerTestSnapshotErrors.get('transactions')({code:'unavailable'}));
  const message=page.getByText(/共有データを取得できません。再読み込みしてアクセスを確認してください。/);
  await expect(message).toBeVisible();
  if(stay){await expect(message).toBeFocused();await expect(message).toHaveAttribute('role','alert')}
  else await expect(message).not.toBeFocused();
 }
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
});

for(const source of ['transactions','personalTransactions'])test(source+'の離脱確認中に他端末更新があっても継続した古い明細の保存を拒否する',async({page})=>{
 await mockFirebase(page,{allowDelayedSave:true,entryConflict:true});
 await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)([{store:'架空更新前店舗',updatedAt:{revision:1}},'架空の文房具店']),source);
 await page.locator('#results [data-edit]').filter({hasText:'架空更新前店舗'}).click();await page.locator('#beginEntryEdit').click();
 const note=page.locator('#entryNote'),store=page.locator('#entryStore');
 await note.fill('架空の未保存メモ');
 await page.locator('#nav [data-tab="list"]').click();
 const dialog=page.getByRole('dialog',{name:'未保存の入力内容があります'});
 await expect(dialog).toBeVisible();
 await page.evaluate(key=>window.ledgerTestSnapshots.get(key)([{store:'架空更新後店舗',updatedAt:{revision:2}},'架空の文房具店']),source);
 await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:'編集を続ける',exact:true}).click();
 await expect(note).toHaveValue('架空の未保存メモ');
 await expect(store).toHaveValue('架空更新前店舗');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('他の端末で変更されました');
 await expect(note).toHaveValue('架空の未保存メモ');
 expect(await page.evaluate(()=>({transactions:window.ledgerTestTransactionCalls,writes:window.ledgerTestEntryWrites}))).toEqual({transactions:1,writes:0});
 await page.locator('#nav [data-tab="list"]').click();
 await dialog.getByRole('button',{name:'破棄して移動',exact:true}).click();
 await expect(page.locator('#results [data-edit]').filter({hasText:'架空更新後店舗'})).toBeVisible();
});


for(const source of ['transactions','personalTransactions'])for(const outcome of ['deleted','other-month'])test(source+' 閲覧中の対象消失 '+outcome+' は新規登録に遷移しない',async({page})=>{
 await mockFirebase(page);await page.goto('/');
 if(source==='personalTransactions')await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('#search').fill('スーパー');
 await page.locator('#results [data-edit="0"]').click();
 await expect(page.locator('#beginEntryEdit')).toBeVisible();
 await page.evaluate(({source,outcome})=>window.ledgerTestSnapshots.get(source)(outcome==='deleted'?[]:[{store:'架空スーパー本店',date:'2000-01-15'}]),{source,outcome});
 await expect(page.getByRole('heading',{name:'明細を確認できません'})).toBeFocused();
 await expect(page.getByRole('alert')).toContainText('明細が削除されたか、表示月の対象外');
 await expect(page.locator('#entry')).toHaveCount(0);
 await expect(page.locator('#save')).toHaveCount(0);
 await expect(page.locator('#beginEntryEdit')).toHaveCount(0);
 await page.getByRole('button',{name:'明細一覧へ戻る',exact:true}).click();
 await expect(page.locator('#search')).toHaveValue('スーパー');
 await expect(page.locator('#results [data-edit="0"]')).toHaveCount(0);
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
});

test('個人の費目推定は閲覧では保存値を維持し編集開始後のみ未保存候補として明示',async({page})=>{
 await mockFirebase(page);await page.goto('/');
 await page.getByRole('button',{name:'個人家計',exact:true}).click();
 await page.locator('#nav [data-tab="list"]').click();
 await page.evaluate(()=>window.ledgerTestSnapshots.get('personalTransactions')([{store:'マクドナルド 架空店',status:'pending',source:'mail',parts:{unknown:900}}]));
 await page.locator('#results [data-edit="0"]').click();
 await expect(page.locator('[name="p_unknown"]')).toHaveValue('900');
 await expect(page.locator('[name="p_dining"]')).toHaveValue('0');
 await expect(page.locator('#merchantSuggestion')).toHaveCount(0);
 await page.locator('#beginEntryEdit').click();
 await expect(page.locator('[name="p_dining"]')).toHaveValue('900');
 await expect(page.locator('#merchantSuggestion')).toContainText('店舗名から推定');
 await expect(page.locator('#merchantSuggestion')).toContainText('未保存');
 expect(await page.evaluate(()=>window.ledgerTestTransactionCalls)).toBe(0);
});
