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
