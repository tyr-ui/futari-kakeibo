import {test,expect} from '@playwright/test';
test('通常版と共通の未反映明細描画: 2範囲・説明の折りたたみ・不完全な情報',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1');
 await page.evaluate(async()=>{
  const {renderUnreflectedDetails}=await import('/account-balance-unreflected.mjs');
  const {createBalanceDemo,readDemoBalance}=await import('/account-balance-review-demo.mjs');
  const data=createBalanceDemo('2026-12-11');
  const container=document.createElement('main');container.id='renderer-fixture';
  document.body.replaceChildren(container);
  for(const scope of ['shared','personal']){
   const panel=document.createElement('div');panel.id='fixture-'+scope;
   const loaded=readDemoBalance(data,scope,data[scope].rows,'2026-12-11');
   // Deliberately exercise the normal, non-demo branch, using only synthetic input.
   renderUnreflectedDetails(panel,loaded,false);
   panel.dataset.expected=String(loaded.result.pending+loaded.result.unresolved);
   const first=loaded.result.unreflected[0];const expectedRow=loaded.context.snapshot.rows.find(r=>r.id===first.id);
   panel.dataset.first=expectedRow.store;
   panel.dataset.excluded=loaded.context.snapshot.rows.filter(r=>!loaded.result.unreflected.some(x=>x.id===r.id)).map(r=>r.store).join('|');
   container.append(panel);
  }
  const missing=document.createElement('div');missing.id='fixture-missing';renderUnreflectedDetails(missing,null,false);container.append(missing);
  const empty=document.createElement('div');empty.id='fixture-empty';renderUnreflectedDetails(empty,{result:{status:'estimated',pending:0,unresolved:0,unreflected:[]},context:{snapshot:{rows:[]}}},false);container.append(empty);
  const malicious=document.createElement('div');malicious.id='fixture-text';renderUnreflectedDetails(malicious,{result:{status:'partial',pending:1,unresolved:0,unreflected:[{id:'x',reason:'pending'}]},context:{snapshot:{rows:[{id:'x',store:'<img src=x onerror=alert(1)>',date:'2026-12-11',amount:1234}]}}},false);container.append(malicious);
 });
 const shared=page.locator('#fixture-shared'),personal=page.locator('#fixture-personal');
 for(const [panel,other] of [[shared,personal],[personal,shared]]){
  await expect(panel.locator('li')).toHaveCount(Number(await panel.getAttribute('data-expected')));
  await expect(panel).toContainText(await panel.getAttribute('data-first'));
  const otherFirst=await other.getAttribute('data-first');if(otherFirst!==await panel.getAttribute('data-first'))await expect(panel).not.toContainText(otherFirst);
  const excluded=(await panel.getAttribute('data-excluded')).split('|').filter(Boolean);for(const name of excluded)await expect(panel.locator('li').filter({hasText:name})).toHaveCount(0);
  await expect(panel.getByText('理由別の確認方法',{exact:true})).toBeVisible();
  await expect(panel.locator('details')).not.toHaveAttribute('open','');
  await panel.getByText('理由別の確認方法',{exact:true}).click();
  await expect(panel.getByText(/未確定：確定した明細/)).toBeVisible();
  await expect(panel.getByText(/このデモでは照合/)).toHaveCount(0);
 }
 await expect(page.locator('#fixture-missing')).toContainText('内訳を確認できません。再計算してください。');
 await expect(page.locator('#fixture-empty')).toContainText('未反映の明細はありません。');
 await expect(page.locator('#fixture-text')).toContainText('<img src=x onerror=alert(1)>');
 await expect(page.locator('#fixture-text img')).toHaveCount(0);
 await expect(page.locator('#fixture-text')).toContainText('1,234');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('未反映が5件超でも全件の確認ができる',async({page})=>{
 await page.goto('/?demo=1');
 await page.evaluate(async()=>{const {renderUnreflectedDetails}=await import('/account-balance-unreflected.mjs');const node=document.createElement('main');node.id='many-fixture';document.body.replaceChildren(node);const rows=Array.from({length:8},(_,i)=>({id:'row-'+i,store:'架空明細'+(i+1),date:'2026-12-11',amount:100+i}));renderUnreflectedDetails(node,{result:{status:'partial',pending:8,unresolved:0,unreflected:rows.map(r=>({id:r.id,reason:'pending'}))},context:{snapshot:{rows}}},true)});
 const node=page.locator('#many-fixture');await expect(node.locator('li:visible')).toHaveCount(5);await expect(node).toContainText('8件。');await node.getByText('残り 3件を表示',{exact:true}).click();await expect(node.locator('li:visible')).toHaveCount(8);await expect(node.getByText(/架空明細8/)).toBeVisible();
});

for(const demo of [false,true]){
 for(const count of [5,6]){
  test(`未反映明細の境界: ${count}件・${demo?'デモ':'通常'}`,async({page})=>{
   await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
   await page.setViewportSize({width:320,height:700});
   await page.goto('/?demo=1');
   await page.evaluate(async({count,demo})=>{
    const {renderUnreflectedDetails}=await import('/account-balance-unreflected.mjs');
    const node=document.createElement('main');node.id='boundary-fixture';document.body.replaceChildren(node);
    const rows=Array.from({length:count},(_,i)=>({id:'row-'+i,store:'架空明細'+(i+1),date:'2026-12-11',amount:100+i}));
    renderUnreflectedDetails(node,{result:{status:'partial',pending:count,unresolved:0,unreflected:rows.map(r=>({id:r.id,reason:'pending'}))},context:{snapshot:{rows}}},demo);
   },{count,demo});
   const node=page.locator('#boundary-fixture');
   await expect(node.locator('li')).toHaveCount(count);
   await expect(node.locator('li:visible')).toHaveCount(5);
   await expect(node).toContainText(count+'件。');
   const more=node.getByText('残り 1件を表示',{exact:true});
   if(count===5){await expect(more).toHaveCount(0);}
   else{
    await expect(more).toBeVisible();
    await expect(node.getByText(/架空明細6/)).toBeHidden();
    await more.click();
    await expect(node.locator('li:visible')).toHaveCount(6);
    await more.click();
    await expect(node.locator('li:visible')).toHaveCount(5);
   }
   await expect(node.getByText('理由別の確認方法',{exact:true})).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
 }
}

test('未反映明細から修正画面を開くボタンが320pxで44px以上のタップ対象になる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1');
 await page.evaluate(async()=>{
  const {renderUnreflectedDetails}=await import('/account-balance-unreflected.mjs');
  const node=document.createElement('main');node.id='open-fixture';document.body.replaceChildren(node);
  window.__openedId=null;
  renderUnreflectedDetails(node,{result:{status:'partial',pending:1,unresolved:0,unreflected:[{id:'row-1',reason:'pending'}]},context:{snapshot:{rows:[{id:'row-1',store:'架空のスーパー長い店舗名テスト',date:'2026-12-11',amount:4280}]}}},false,(id,date)=>{window.__openedId=id;window.__openedDate=date});
 });
 const btn=page.locator('#open-fixture').getByRole('button',{name:'架空のスーパー長い店舗名テスト（2026-12-11）の明細を開いて直す'});
 await expect(btn).toBeVisible();
 expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await btn.click();
 expect(await page.evaluate(()=>window.__openedId)).toBe('row-1');
 expect(await page.evaluate(()=>window.__openedDate)).toBe('2026-12-11');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
