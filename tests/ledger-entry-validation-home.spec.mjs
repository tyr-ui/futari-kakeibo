import {test,expect} from '@playwright/test';

async function openDemo(page){
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4178'?route.continue():route.abort());
 await page.goto('/?demo=1&quickReview=1');
}

test('空のまま登録すると未入力の項目を画面内で名指しし、最初の項目へフォーカスする',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await expect(page.locator('#entry')).toHaveAttribute('novalidate','');
 await page.locator('#save').click();
 // 金額・店舗が未入力（利用日は初期値あり）。ブラウザ標準の吹き出しに頼らない
 await expect(page.locator('#formError')).toContainText('合計金額が未入力です');
 await expect(page.locator('#formError')).toContainText('店舗・支払先・入金元が未入力です');
 await expect(page.locator('#entryAmount')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#entryStore')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#entryAmount')).toBeFocused();
 // 金額だけ直すと、その項目の印は消え、残りの未入力だけが残る
 await page.locator('#entryAmount').fill('1200');
 await expect(page.locator('#entryAmount')).not.toHaveAttribute('aria-invalid','true');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('店舗・支払先・入金元が未入力です');
 await expect(page.locator('#formError')).not.toContainText('合計金額が未入力です');
 await expect(page.locator('#entryStore')).toBeFocused();
 // 店舗も直せばエラー文は消える（利用日を空にすると利用日が名指しされる）
 await page.locator('#entryStore').fill('架空商店');
 await expect(page.locator('#formError')).toHaveText('');
 await page.locator('#entryDate').fill('');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('利用日が未入力です');
 await expect(page.locator('#entryDate')).toBeFocused();
});

test('必須項目がそろえば従来どおり登録できる',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1200');
 await page.locator('#entryStore').fill('架空商店');
 await page.locator('#single').selectOption('food');
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('架空商店');
});

test('ホームの前月総額と表示月の未確定は月を明記して分けて出す',async({page})=>{
 await openDemo(page);
 const budget=page.locator('[data-home-section="budget"]');
 await expect(budget).toContainText(/前月（\d{4}年\d{1,2}月）の支出総額/);
 await expect(budget).toContainText(/\d{4}年\d{1,2}月（表示月）の未確定/);
 // 旧来の「前月総額 … ／ 未確定 …件」の並置は残らない
 await expect(budget).not.toContainText(/前月総額 .*／ 未確定/);
});

test('分割費目の差額エラーは内訳を開いて入力済みの費目へ着地し、一括設定で無言で消えない',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryAmount').fill('1000');
 await page.locator('#entryStore').fill('分割店');
 await page.locator('#entryDetails > summary').click();
 await page.locator('#splitDetails summary').click();
 await page.locator('#p_food').fill('600');
 // 内訳を閉じたまま保存しても、エラーで開いて入力済みの費目へフォーカスする
 await page.locator('#splitDetails summary').click();
 await page.locator('#entryDetails > summary').click();
 await page.locator('#save').click();
 await expect(page.locator('#entryCategoryError')).toContainText('費目内訳の合計を支出額に合わせてください');
 await expect(page.locator('#entryDetails')).toHaveJSProperty('open',true);
 await expect(page.locator('#splitDetails')).toHaveJSProperty('open',true);
 await expect(page.locator('#p_food')).toBeFocused();
 await expect(page.locator('#p_food')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#single')).not.toHaveAttribute('aria-invalid','true');
 // よく使う費目チップで部分入力の内訳を置き換えるときは確認し、断れば保持する
 page.once('dialog',dialog=>dialog.dismiss());
 // チップは最近使用順のため、デモでは日用品ではなく光熱費が並ぶ
 await page.locator('[data-quick-category="utilities"]').click();
 await expect(page.locator('#p_food')).toHaveValue('600');
 await expect(page.locator('#p_utilities')).toHaveValue('0');
 // 内訳をそろえればエラーは消えて登録できる
 await page.locator('#p_daily').fill('400');
 await expect(page.locator('#entryCategoryError')).toBeHidden();
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('分割店');
});

test('0円・符号違い・空白だけの店舗は項目を名指しして着地し、直すと消える',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 await page.locator('#entryStore').fill('検証店');
 await page.locator('#single').selectOption('food');
 // 0円はブラウザ検証を通るため、従来は汎用文だけが出て項目が分からなかった
 await page.locator('#entryAmount').fill('0');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('合計金額は0円では登録できません');
 await expect(page.locator('#entryAmount')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#entryAmount')).toBeFocused();
 // 支出にマイナスは符号の直し方を名指しする
 await page.locator('#entryAmount').fill('-500');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('「支出」は合計金額をプラスで入力してください');
 await expect(page.locator('#entryAmount')).toBeFocused();
 // 取引区分を返金に変えると、その場でエラーが消える
 await page.locator('#entryKind').selectOption('refund');
 await expect(page.locator('#formError')).toHaveText('');
 await expect(page.locator('#entryAmount')).not.toHaveAttribute('aria-invalid','true');
 // 返金にプラスはマイナス入力を案内する
 await page.locator('#entryAmount').fill('500');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('返金は合計金額をマイナスで入力してください');
 await expect(page.locator('#entryAmount')).toBeFocused();
 // 空白だけの店舗も名指しして店舗欄へ着地する
 await page.locator('#entryKind').selectOption('expense');
 await page.locator('#entryAmount').fill('500');
 await page.locator('#entryStore').fill('   ');
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('店舗・支払先・入金元は空白だけでは登録できません');
 await expect(page.locator('#entryStore')).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('#entryStore')).toBeFocused();
 // 直せば登録できる
 await page.locator('#entryStore').fill('検証店');
 await expect(page.locator('#formError')).toHaveText('');
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('検証店');
});

test('明細を複製して新規登録でき、元の明細は変わらない',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="list"]').click();
 await page.locator('button').filter({hasText:'東京ガス'}).first().click();
 await expect(page.getByRole('heading',{name:'明細を確認・修正'})).toBeVisible();
 await page.getByRole('button',{name:'複製して登録'}).click();
 await expect(page.getByRole('heading',{name:'取引を登録'})).toBeVisible();
 await expect(page.locator('#app')).toContainText('「東京ガス」を複製しました');
 await expect(page.locator('#app')).toContainText('未保存です');
 await expect(page.locator('#entryStore')).toHaveValue('東京ガス');
 await expect(page.locator('#entryAmount')).toHaveValue('14500');
 await expect(page.locator('#entryStatus')).toHaveValue('pending');
 await expect(page.locator('#single')).toHaveValue('utilities');
 await expect(page.locator('#entryNote')).toHaveValue('');
 // 金額を変えて登録すると新規明細になり、元の明細も残る
 await page.locator('#entryAmount').fill('14600');
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('7件');
 await expect(page.locator('#results')).toContainText('14,600円');
 await expect(page.locator('#results')).toContainText('14,500円');
});

test('同じ店舗の確認済み明細が単一費目でそろえば費目候補を入力し、手動選択は上書きしない',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 // 金額より先に店舗を入れても候補が入り、金額入力で内訳へ反映される
 await page.locator('#entryStore').fill('サミット');
 await expect(page.locator('#single')).toHaveValue('food');
 await expect(page.locator('#storeCategoryNotice')).toContainText('費目候補「食費」を入力しました');
 await expect(page.locator('#storeCategoryNotice')).toContainText('未保存です');
 await page.locator('#entryAmount').fill('1234');
 await expect(page.locator('#p_food')).toHaveValue('1234');
 // 候補が特定できない店舗へ変えると候補は解除される
 await page.locator('#entryStore').fill('西友');
 await expect(page.locator('#single')).toHaveValue('');
 await expect(page.locator('#storeCategoryNotice')).toContainText('候補を解除しました');
 // 手動で選んだ費目は、店舗を変えても上書きされない
 await page.locator('#entryStore').fill('サミット');
 await expect(page.locator('#single')).toHaveValue('food');
 await page.locator('#single').selectOption('daily');
 await page.locator('#entryStore').fill('東京ガス');
 await expect(page.locator('#single')).toHaveValue('daily');
});

test('今月から2か月以上離れた利用日は保存前に確認し、断れば入力を保持する',async({page})=>{
 await openDemo(page);
 await page.locator('#nav [data-tab="add"]').click();
 const today=await page.locator('#entryDate').inputValue();
 const [y,m,d]=today.split('-').map(Number);
 const far=`${y+1}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
 await page.locator('#entryAmount').fill('777');
 await page.locator('#entryStore').fill('未来店');
 await page.locator('#single').selectOption('food');
 await page.locator('#entryDate').fill(far);
 let accept=false;const messages=[];
 page.on('dialog',async dialog=>{messages.push(dialog.message());accept?await dialog.accept():await dialog.dismiss();});
 await page.locator('#save').click();
 await expect(page.locator('#formError')).toContainText('保存を取り消しました。利用日を確認してください');
 await expect(page.locator('#entryStore')).toHaveValue('未来店');
 await expect(page.locator('#entryDate')).toBeFocused();
 expect(messages[0]).toContain('今月から12か月先');
 // 承認すれば従来どおり登録できる
 accept=true;
 await page.locator('#save').click();
 await expect(page.locator('#results')).toContainText('未来店');
});
