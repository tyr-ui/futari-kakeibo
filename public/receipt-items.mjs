// Candidate extraction only: never infer quantities, tax allocation or discounts.
import {categories,emptyParts,receiptPaymentLabel} from './core.mjs';
export function receiptCategory(name){
 const food=/牛乳|豆乳|ヨーグルト|卵|たまご|豆腐|納豆|食パン|白米|精米|鶏むね|鶏もも|豚肉|牛肉|鮭|さけ|キャベツ|白菜|大根|人参|にんじん|玉ねぎ|トマト|きゅうり|バナナ|りんご|味噌|みそ|醤油|しょうゆ|うどん|そば|パスタ|冷凍食品|食用油/.test(name);
 const daily=/洗剤|柔軟剤|ティッシュ|トイレットペーパー|キッチンペーパー|シャンプー|歯ブラシ|歯磨き|歯みがき|スポンジ|ゴミ袋|ごみ袋|ラップ|アルミホイル|石鹸|石けん|ハンドソープ/.test(name);
 return food===daily?'unknown':food?'food':'daily';
}
export function receiptItems(text){
 if(typeof text!=='string'||text.length>20000)throw Error('認識テキストは20000文字以内です。');
 const result=[];
 for(const raw of text.normalize('NFKC').split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.length>160||/合計|小計|税|値引|割引|クーポン|釣銭|お預|お釣|お支払|ポイント|レジ|領収|電話|TEL|カード|現金|MealLife receipt|返品|返金|数量|単価|[×*]/i.test(line))continue;
  // Shipping and service charges are not purchased products. Keep these
  // amounts in the unallocated remainder for manual classification.
  if(/^(?:送料|配送料|配送費|決済手数料|取扱手数料|サービス手数料|手数料)(?:\(税込\))?(?=[:¥0-9]|$)/u.test(line.replace(/\s/g,'')))continue;
  // A yen prefix separates a price even when OCR removes adjacent whitespace.
  const m=line.match(/^(.+?)(?:\s*[¥￥]\s*(\d+|\d{1,3}(?:,\d{3})+)(?:円)?|\s+(\d+|\d{1,3}(?:,\d{3})+)円)$/);
  if(!m)continue;
  const name=m[1].trim(),amount=Number((m[2]??m[3]).replaceAll(',',''));
  if(!/[ぁ-んァ-ヶ一-龯]/.test(name)||/[¥￥]|(?:^|\s)\d+\s*$/.test(name)||!Number.isSafeInteger(amount)||amount<=0||amount>100000000)continue;
  // Payment totals and explicitly labeled breakdowns are receipt metadata, not products.
  const payment=receiptPaymentLabel.exec(name);
  if(payment&&/^\s*(?:(?:の\s*)?(?:内訳|明細))?\s*:?$/.test(name.slice(payment[0].length)))continue;
  // Without a visible boundary, do not interpret multipacks, per-unit or
  // store labels as a product/price pair.
  if(!/\s/.test(line.slice(name.length,name.length+1))&&/[¥￥]/.test(line)&&(/店名|店舗|(?:単価|あたり|当たり)$/.test(name)||/\d+\s*(?:個|点|本|袋|枚|パック|組)(?:入り?)?$/.test(name)))continue;
  result.push({name,amount,category:receiptCategory(name)});
  if(result.length>80)throw Error('商品候補が80件を超えました。手入力で内訳を確認してください。');
 }
 return result;
}
// Only an unallocated receipt may be classified. A second application or
// already classified transaction requires manual review, never overwrites.
export function allocateReceiptItems(selected,total,existing){
 if(!Number.isSafeInteger(total)||total<=0||total>100000000)throw Error('正しい支払総額を入力してください。');
 if(!categories.every(([k])=>Number.isSafeInteger(existing[k])&&existing[k]>=0)||categories.some(([k])=>k!=='unknown'&&existing[k]!==0)||(existing.unknown!==0&&existing.unknown!==total))throw Error('分類済み内訳があります。既存の内訳は手動で修正してください。');
 if(!Array.isArray(selected)||selected.length<1||selected.length>80)throw Error('確認した商品候補を選んでください。');
 const next=emptyParts();
 for(const item of selected){
  if(!Number.isSafeInteger(item.amount)||item.amount<=0||item.amount>total||!Object.hasOwn(next,item.category))throw Error('商品金額または費目を確認してください。');
  next[item.category]+=item.amount;
 }
 const sum=Object.values(next).reduce((a,b)=>a+b,0);
 if(sum>total)throw Error('商品の合計が支払総額を超えています。税・値引き・数量を確認してください。');
 next.unknown+=total-sum;
 return next;
}
