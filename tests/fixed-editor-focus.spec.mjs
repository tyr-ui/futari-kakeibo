import {expect,test} from '@playwright/test';

test('固定費一覧の下から編集しても見出しへ移動し、入力欄をすぐ確認できる',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'固定費を管理'}).click();
 const form=page.locator('#fixedForm'), add=page.locator('#fixedNew');
 for(let i=0;i<8;i++){
  await add.click();
  if(i===0)await expect(form.getByRole('heading',{name:'固定費を追加'})).toBeFocused();
  await form.locator('[name=name]').fill('架空固定費 '+i);
  await form.locator('[name=amount]').fill('750');
  await form.locator('[name=day]').fill(String(i+21));
  await form.locator('#fixedSave').click();
  await expect(form).toHaveCount(0);
 }
 const last=page.locator('article.item').filter({hasText:'架空固定費 7'}).getByRole('button',{name:'編集',exact:true});
 await last.evaluate(el=>el.scrollIntoView({block:'center'}));
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
 await last.click();
 const heading=form.getByRole('heading',{name:'固定費を編集'});
 await expect(heading).toBeFocused();
 await expect(form.locator('[name=name]')).toHaveValue('架空固定費 7');
 await expect.poll(()=>heading.evaluate(el=>{
  const rect=el.getBoundingClientRect();
  return rect.top>=document.querySelector('header').getBoundingClientRect().bottom&&rect.bottom<window.innerHeight/2;
 })).toBe(true);
});

test('固定費編集を閉じたら元の行へ、追加を閉じたら追加ボタンへ戻る',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/?demo=1&annualFixed=1&fixed=1');
 const form=page.locator('#fixedForm');
 const fixed=page.locator('article.item').filter({hasText:'架空の共用年払いサービス'});
 const edit=fixed.getByRole('button',{name:'編集',exact:true});
 await edit.click();
 await expect(form.getByRole('heading',{name:'固定費を編集'})).toBeFocused();
 await form.locator('[name=name]').fill('架空の未保存名称');
 const close=form.getByRole('button',{name:'閉じる',exact:true});
 page.once('dialog',dialog=>dialog.dismiss());
 await close.click();
 await expect(form.locator('[name=name]')).toHaveValue('架空の未保存名称');
 page.once('dialog',dialog=>dialog.accept());
 await close.click();
 await expect(form).toHaveCount(0);
 await expect(edit).toBeFocused();
 await expect(edit).toBeInViewport();

 const add=page.getByRole('button',{name:'＋ 固定費を追加',exact:true});
 await add.click();
 await form.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(form).toHaveCount(0);
 await expect(add).toBeFocused();
 await expect(add).toBeInViewport();

 const inactive=page.locator('.fixed-inactive');
 await inactive.locator('summary').click();
 const stoppedEdit=inactive.locator('.item').filter({hasText:'架空の停止中契約'}).getByRole('button',{name:'編集・再開',exact:true});
 await stoppedEdit.click();
 await form.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(inactive).toHaveAttribute('open','');
 await expect(stoppedEdit).toBeFocused();
 await expect(stoppedEdit).toBeInViewport();
});

for(const [scope,width,annual] of [['shared',320,true],['personal',390,true],['shared',390,false]]){
 test('固定費の追加・保存・停止・再開・削除の後も操作位置を見失わない: '+[scope,width,annual].join('/'),async({page})=>{
  await page.setViewportSize({width,height:568});
  await page.goto(annual?'/?demo=1&annualFixed=1&fixed=1':'/?demo=1');
  if(!annual){
   await page.locator('#nav [data-tab="review"]').click();
   await page.getByRole('button',{name:'固定費を管理'}).click();
  }
  if(scope==='personal')await page.getByRole('button',{name:'個人家計',exact:true}).click();
  const form=page.locator('#fixedForm'),name='架空の着地確認固定費';
  const add=page.locator('#fixedNew'),inactive=page.locator('.fixed-inactive');
  const activeRow=page.locator('article.item').filter({hasText:name});
  const activeEdit=activeRow.getByRole('button',{name:'編集',exact:true});
  const stoppedEdit=inactive.locator('.item').filter({hasText:name}).getByRole('button',{name:'編集・再開',exact:true});
  const save=form.locator('#fixedSave');
  const expectLanding=async button=>{
   await expect(form).toHaveCount(0);
   await expect(button).toBeFocused();
   await expect(button).toBeInViewport();
  };

  await add.click();
  await form.locator('[name=name]').fill(name);
  await form.locator('[name=amount]').fill('980');
  await save.click();
  await expectLanding(activeEdit);

  await activeEdit.click();
  await form.locator('[name=amount]').fill('1040');
  await save.click();
  await expectLanding(activeEdit);
  await expect(activeRow).toContainText('1,040');

  await activeEdit.click();
  page.once('dialog',dialog=>dialog.accept());
  await form.locator('#fixedStop').click();
  await expectLanding(stoppedEdit);
  await expect(inactive).toHaveAttribute('open','');
  await expect(activeRow).toHaveCount(0);

  await stoppedEdit.click();
  await form.locator('[name=active]').check();
  await save.click();
  await expectLanding(activeEdit);
  await expect(stoppedEdit).toHaveCount(0);

  await activeEdit.click();
  page.once('dialog',dialog=>dialog.dismiss());
  await form.locator('#fixedDelete').click();
  await expect(form).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await form.locator('#fixedDelete').click();
  await expectLanding(add);
  await expect(activeRow).toHaveCount(0);
 });
}
