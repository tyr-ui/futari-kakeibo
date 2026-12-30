import {test,expect} from '@playwright/test';

test('明細一覧の空状態は理由と次の操作を示し、絞り込み解除で全件に戻る',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
 const results=page.locator('#results');
 await expect(results.locator('[data-edit]').first()).toBeVisible();
 await page.locator('#search').fill('存在しない明細');
 await expect(results).toContainText('該当する明細はありません');
 await expect(results).toContainText('検索・絞り込み条件に合う明細が表示月にありません');
 await results.getByRole('button',{name:'条件を外して全件表示'}).click();
 await expect(page.locator('#search')).toHaveValue('');
 await expect(results.locator('[data-edit]').first()).toBeVisible();
});

test('表示月に明細がない場合は登録への導線を示す',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="list"]').click();
 await page.getByRole('button',{name:'前月'}).click();
 const results=page.locator('#results');
 await expect(results).toContainText('表示月の明細はまだありません');
 await results.getByRole('button',{name:'＋ 取引を登録'}).click();
 await expect(page.getByRole('heading',{name:'取引を登録'})).toBeVisible();
});

test('要確認の絞り込みで0件の場合は全件数と戻し方を示す',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 const queue=page.locator('#reviewQueue');
 await expect(queue.locator('#reviewFilter')).toBeVisible();
 await queue.locator('#reviewFilter').selectOption('duplicate');
 await expect(queue).toContainText(/この絞り込みでは対象なし（要確認は全\d+件）/);
 await queue.getByRole('button',{name:'すべて表示に戻す'}).click();
 await expect(queue.locator('#reviewFilter')).toHaveValue('');
 await expect(queue).not.toContainText('この絞り込みでは対象なし');
});

test('要確認が本当に0件の場合はその旨を示す',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.locator('#nav [data-tab="review"]').click();
 await page.getByRole('button',{name:'前月'}).click();
 const queue=page.locator('#reviewQueue');
 await expect(queue).toContainText('対象なし。表示月の要確認はありません。');
 await expect(queue.getByRole('button',{name:'すべて表示に戻す'})).toHaveCount(0);
});

test('相手の共有明細が0件の場合は共有の仕方と個人家計への導線を示す',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo');
 await page.getByRole('button',{name:'相手の共有明細',exact:true}).click();
 // 0件時は「共有明細はありません」だけで、どうすれば表示されるか
 // 分からなかった
 await expect(page.locator('#app')).toContainText('共有明細はまだありません');
 await expect(page.locator('#app')).toContainText('相手が個人家計で共有するとここに表示されます');
 await expect(page.locator('#app')).toContainText('自分の明細は個人家計で公開範囲を変更できます');
 await expect(page.locator('#app')).toContainText('相手の個人明細のうち共有中のものを表示');
 await expect(page.locator('#app')).toContainText('共用家計や自分の家計には計上しません');
 await expect(page.locator('#app')).toContainText('編集できるのは本人だけです');
 // 共用明細が相手の共有明細へ漏れない
 await expect(page.locator('#app')).not.toContainText('サミット');
 await page.getByRole('button',{name:'個人家計の明細を開く ›'}).click();
 await expect(page.getByRole('heading',{name:'取引明細'})).toBeVisible();
 await expect(page.locator('#app')).toContainText('操作対象：個人家計（本人）');
 await expect(page.locator('#results')).toContainText('0件');
 await expect(page.locator('#results')).not.toContainText('42,000円');
});
