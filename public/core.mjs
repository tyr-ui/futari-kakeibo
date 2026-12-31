export const categories = [['housing','住居費'],['food','食費'],['daily','日用品'],['clothing','被服費'],['utilities','光熱費'],['communication','通信費'],['dining','外食'],['medical','医療費'],['beauty','美容'],['education','教育・学習'],['transport','交通費'],['leisure','娯楽'],['travel','旅行'],['social','交際費'],['furniture','家具・家電'],['moving','引っ越し・初期費用'],['insurance','保険'],['tax','税金・社会保険'],['other','その他'],['unknown','未分類']];
export const yen=n=>Number(n).toLocaleString('ja-JP')+'円';
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const normalize=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
// Parse the search once, then reuse it for every row in the displayed month.
export function ledgerSearchPredicate(query){
 // Join only explicit currency tokens; bare numbers in store names remain text.
 const q=normalize(query)
  .replace(/(^| )([-−]?¥) (\d+|\d{1,3}(?:,\d{3})+)(円?)(?= |$)/g,'$1$2$3$4')
  .replace(/(^| )([-−]?¥?(?:\d+|\d{1,3}(?:,\d{3})+)) 円(?= |$)/g,'$1$2円');
 if(!q)return ()=>true;
 const amountToken=/^([-−]?)(¥)?(\d+|\d{1,3}(?:,\d{3})+)(円)?$/;
 const tokenAmount=match=>(match[1]?-1:1)*Number(match[3].replaceAll(',',''));
 const wholeAmount=amountToken.exec(q);
 if(wholeAmount){
  const amount=tokenAmount(wholeAmount);
  return row=>row.amount===amount;
 }
 const amounts=[],dates=[],words=[];
 for(const term of q.split(' ')){
  const amount=amountToken.exec(term);
  if(amount&&(amount[2]||amount[4])){
   amounts.push(tokenAmount(amount));
   continue;
  }
  const date=term.match(/^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})$/)
   ??term.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日$/)
   ??term.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(date)dates.push([date[1]?Number(date[1]):null,Number(date[2]),Number(date[3])]);
  else words.push(term);
 }
 return row=>{
  if(!amounts.every(amount=>row.amount===amount))return false;
  if(dates.length){
   const [year,month,day]=row.date.split('-').map(Number);
   if(!dates.every(([y,m,d])=>(y===null||y===year)&&m===month&&d===day))return false;
  }
  if(!words.length)return true;
  const haystack=normalize([row.store,row.note??'',row.date,transactionTypes[transactionType(row)],paymentMethods[row.paymentMethod??'unknown'],...categories.filter(([key])=>row.parts[key]).map(([,label])=>label)].join(' '));
  return words.every(word=>haystack.includes(word));
 };
}
// A numeric query is an exact signed amount, not a substring of an unrelated field.
export const matchesLedgerSearch=(row,query)=>ledgerSearchPredicate(query)(row);
export const emptyParts=()=>Object.fromEntries(categories.map(([k])=>[k,0]));
export function singleParts(k,n){const p=emptyParts();if(!(k in p))throw Error('費目が不正');p[k]=n;return p}
export function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s&&s>='2000-01-01'&&s<='2099-12-31'}
export const transactionTypes={expense:'支出',refund:'返金',income:'収入',transfer:'振替',contribution:'共用費拠出',settlement:'カード精算',advance:'立替'};
export const paymentMethods={unknown:'未指定',cash:'現金',card:'クレジットカード',debit:'デビットカード',bank:'銀行振込・引落',emoney:'電子マネー',other:'その他'};
export const transactionType=t=>t.kind??(t.amount<0?'refund':'expense');
export const isExpense=t=>['expense','refund'].includes(transactionType(t));
// Registration shortcuts: remember the last chosen payment method (stored on
// the device by the caller) and order the quick category chips by most
// recent use in the current ledger, falling back to the usual four.
export const rememberedPaymentMethod=value=>typeof value==='string'&&value!=='unknown'&&Object.hasOwn(paymentMethods,value)?value:null;
export const quickCategoryFallback=['food','daily','dining','transport'];
export function recentQuickCategories(rows,limit=4){
 const seen=[];
 const sorted=[...(rows??[])].filter(r=>r&&r.status!=='excluded'&&isExpense(r)&&typeof r.date==='string'&&r.parts&&typeof r.parts==='object').sort((a,b)=>b.date.localeCompare(a.date));
 for(const row of sorted)for(const [key] of categories)if(key!=='unknown'&&row.parts[key]&&!seen.includes(key))seen.push(key);
 for(const key of quickCategoryFallback)if(!seen.includes(key))seen.push(key);
 return seen.slice(0,Math.max(0,limit));
}
export function validate(t){if(!validDate(t.date)||!t.store.trim()||t.store.length>120||!Number.isInteger(t.amount)||!t.amount||Math.abs(t.amount)>100000000)throw Error('日付・店名・金額を確認してください（返金はマイナス）');const kind=transactionType(t);if(!Object.hasOwn(transactionTypes,kind)||!Object.hasOwn(paymentMethods,t.paymentMethod??'unknown')||(kind==='refund'?t.amount>=0:kind==='advance'?false:t.amount<=0))throw Error('取引区分・支払い方法・金額の符号を確認してください');if(t.housingSupport!==undefined&&(typeof t.housingSupport!=='boolean'||(t.housingSupport&&kind!=='income')))throw Error('家賃補助は収入として登録してください');const target=isExpense(t)?t.amount:0;if(!t.parts||typeof t.parts!=='object'||Object.keys(t.parts).some(k=>!categories.some(([key])=>key===k))||!categories.every(([k])=>{const v=t.parts[k]??0;return Number.isInteger(v)&&Math.abs(v)<=Math.abs(target)&&Math.sign(v)*Math.sign(target)>=0})||categories.reduce((a,[k])=>a+(t.parts[k]??0),0)!==target)throw Error('費目内訳の合計を支出額に合わせてください');if(t.contributorUid!==undefined&&(kind!=='contribution'||typeof t.contributorUid!=='string'||!t.contributorUid||t.contributorUid.length>128))throw Error('拠出者は共用費拠出にだけ設定できます');if(t.note.length>500)throw Error('メモは500文字以内')}
export function classify(store){const s=normalize(store);if(/家賃|賃貸管理/.test(s))return 'housing';if(/電力|東京ガス|水道局/.test(s))return 'utilities';if(/ニトリ|ikea/.test(s))return 'furniture';if(/マクドナルド|すき家|松屋|吉野家|サイゼリヤ/.test(s))return 'dining';if(/ユニクロ|uniqlo|しまむら/.test(s))return 'clothing';if(/病院|クリニック|歯科|眼科|皮膚科|内科|外科/.test(s))return 'medical';if(/美容室|理容|ヘアサロン/.test(s))return 'beauty';return 'unknown'}
// A local, unsaved suggestion for a wholly unclassified personal mail expense.
function singleExpenseCategory(row){
 if(!Number.isSafeInteger(row?.amount)||row.amount<=0||row.amount>100000000||!row.parts||typeof row.parts!=='object')return null;
 if(Object.keys(row.parts).some(k=>!categories.some(([key])=>key===k)))return null;
 const used=categories.filter(([key])=>(row.parts[key]??0)!==0);
 return used.length===1&&row.parts[used[0][0]]===row.amount?used[0][0]:null;
}
export function personalMerchantSuggestion(row,history,uid){
 if(!uid||row?.ownerUid!==uid||row.status!=='pending'||row.source!=='mail'||transactionType(row)!=='expense'||singleExpenseCategory(row)!=='unknown'||typeof row.store!=='string'||!validDate(row.date))return null;
 const key=normalize(row.store);
 if(!key)return null;
 const seen=new Set();
 for(const prior of history){
  if(prior.id===row.id||prior.ownerUid!==uid||prior.status!=='confirmed'||transactionType(prior)!=='expense'||typeof prior.store!=='string'||!validDate(prior.date)||prior.date>row.date||normalize(prior.store)!==key)continue;
  const category=singleExpenseCategory(prior);
  if(!category||category==='unknown')return null;
  seen.add(category);
  if(seen.size>1)return null;
 }
 if(seen.size===1)return {category:[...seen][0],source:'history'};
 // Narrow restaurant-name hints; do not guess from general retailers or payment processors.
 if(/^(?:マクドナルド|すき家|吉野家|サイゼリヤ|なか卯|そば処|蕎麦処|そば蔵|蕎麦蔵|うどん処)/.test(key)||/^negishi(?:$|[ -])/.test(key))return {category:'dining',source:'merchant'};
 return null;
}
export function totals(rows){const p=emptyParts();let sum=0,pending=0,income=0,transfer=0,contribution=0,settlement=0,advance=0;for(const r of rows){if(r.status==='excluded')continue;if(r.status==='pending')pending++;const kind=transactionType(r);if(kind==='income')income+=r.amount;else if(kind==='transfer')transfer+=r.amount;else if(kind==='contribution')contribution+=r.amount;else if(kind==='settlement')settlement+=r.amount;else if(kind==='advance')advance+=r.amount;else if(isExpense(r)){sum+=r.amount;for(const [k] of categories)p[k]+=r.parts[k]||0;}}return {sum,p,pending,ordinary:sum-p.moving-p.furniture,income,transfer,contribution,settlement,advance}}
// Contributor is explicit only: a missing contributorUid stays 未設定 and is
// never inferred from who created or edited the row.
export function activeMemberUids(members){
 const uids=new Set();
 for(const m of members??[]){
  if(!m||m.enabled!==true||typeof m.id!=='string'||!m.id||m.id.length>128||m.id.includes('/')||m.id==='.'||m.id==='..')continue;
  uids.add(m.id);
 }
 return [...uids].sort();
}
export function contributorCandidates(memberUids,currentUid,selectedUid,membersLoaded=true){
 const options=[{value:'',label:'未設定'}];
 if(currentUid)options.push({value:currentUid,label:'本人'});
 const others=[];
 const seen=new Set(currentUid?[currentUid]:[]);
 for(const uid of memberUids??[]){
  if(typeof uid!=='string'||!uid||uid.length>128||uid.includes('/')||uid==='.'||uid==='..'||seen.has(uid))continue;
  seen.add(uid);
  others.push(uid);
 }
 others.sort();
 others.forEach((uid,index)=>options.push({value:uid,label:others.length===1?'相手':'相手（'+(index+1)+'）'}));
 if(selectedUid&&typeof selectedUid==='string'&&!seen.has(selectedUid)){
  options.push({value:selectedUid,label:membersLoaded?'相手（無効・未確認）':'相手'});
 }
 return options;
}
export const contributorLabel=(row,uid)=>transactionType(row)!=='contribution'?null:!row.contributorUid?'未設定':row.contributorUid===uid?'本人':'相手';
export function contributionBreakdown(rows,uid){
 const result={self:{amount:0,count:0},partner:{amount:0,count:0},unset:{amount:0,count:0}};
 for(const row of rows){
  if(row.status==='excluded'||transactionType(row)!=='contribution')continue;
  const bucket=!row.contributorUid?result.unset:row.contributorUid===uid?result.self:result.partner;
  bucket.amount+=row.amount;bucket.count++;
 }
 return result;
}
export function expenseTimingBreakdown(rows,asOf=today()){
 const result={throughToday:{amount:0,count:0},pendingThroughToday:{amount:0,count:0},future:{amount:0,count:0}};
 for(const row of rows){
  if(row.status==='excluded'||!isExpense(row))continue;
  const bucket=row.date>asOf?result.future:row.status==='pending'?result.pendingThroughToday:result.throughToday;
  bucket.amount+=row.amount;bucket.count++;
 }
 return result;
}
// Explain only the saved row's contribution to the selected month's expenditure.
export function duplicateExpenseImpact(row,month){
 if(row.status==='excluded')return '除外済み・支出に計上しない';
 if(!row.date.startsWith(month+'-'))return '別の月（'+row.date.slice(0,7).replace('-','年')+'月）の明細・表示月の支出に計上しない';
 if(!isExpense(row))return '表示月の支出対象外（'+transactionTypes[transactionType(row)]+'）';
 return '表示月の支出に計上中（'+yen(row.amount)+'）';
}
// Build once per immutable snapshot. Preserve candidate order and exact matching.
export function candidateIndex(rows){
 const buckets=new Map();
 for(const [position,row] of rows.entries()){
  const day=Date.parse(row.date);
  if(row.status==='excluded'||!Number.isFinite(day))continue;
  const key=JSON.stringify([transactionType(row),row.amount,day]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push({row,position});
 }
 return row=>{
  const day=Date.parse(row.date);
  if(!Number.isFinite(day))return [];
  const near=[];
  for(let d=-2;d<=2;d++)near.push(...(buckets.get(JSON.stringify([transactionType(row),row.amount,day+d*86400000]))??[]));
  return near.filter(x=>x.row.id!==row.id&&(x.row.source!==row.source||normalize(x.row.store)===normalize(row.store))).sort((a,b)=>a.position-b.position).map(x=>x.row);
 };
}
export function candidates(row,rows){return rows.filter(r=>r.id!==row.id&&r.status!=='excluded'&&transactionType(r)===transactionType(row)&&r.amount===row.amount&&Math.abs(Date.parse(r.date)-Date.parse(row.date))<=86400000*2&&(r.source!==row.source||normalize(r.store)===normalize(row.store)))}
// Reuse existing candidate matching; this is a review hint, not proof of identity.
export function hasMailManualCandidate(row,matches){
 if(row.status==='excluded'||!['mail','manual'].includes(row.source))return false;
 return matches.some(candidate=>candidate.id!==row.id&&candidate.status!=='excluded'&&
   ((row.source==='mail'&&candidate.source==='manual')||(row.source==='manual'&&candidate.source==='mail')));
}
// Explicit total labels are shared with the item parser so a payment row is never a product.
export const receiptPaymentLabel=/^お?支払[い]?\s*(?:金?額|合計(?:\s*金?額)?|総額)/u;
export function receiptTextReview(text){
 const normalized=text.normalize('NFKC');
 const lines=normalized.split(/\n/).map(s=>s.trim()).filter(Boolean);
 const dates=new Set([...normalized.matchAll(/(?:^|[^\d])(20\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})(?!\d)/g)].map(d=>`${d[1]}-${d[2].padStart(2,'0')}-${d[3].padStart(2,'0')}`));
 const amounts=new Set();
 // Only an explicit payment label may carry a tax annotation. A generic
 // tax-inclusive total can still be a pre-discount subtotal.
 const otherTotalLabel=/^(?:お買上[げ]?合計|合計金額|合計|総合計)/;
 const paymentTaxPrefix=/^(?:\(\s*(?:税込(?:価格)?|内税)\s*\)|税込(?:価格)?(?=\s|[:¥￥\d]|$))\s*/;
 const paymentTaxSuffix=/\s*\(\s*(?:税込(?:価格)?|内税)\s*\)$/;
 const money=/^[¥￥]?\s*(\d+|\d{1,3}(?:,\d{3})+)\s*円?$/;
 for(let i=0;i<lines.length;i++){
  const payment=receiptPaymentLabel.exec(lines[i]);
  const label=payment??otherTotalLabel.exec(lines[i]);
  if(!label)continue;
  const explicitPayment=Boolean(payment);
  let rest=lines[i].slice(label[0].length).trim();
  rest=rest.replace(/^:\s*/,'');
  if(explicitPayment)rest=rest.replace(paymentTaxPrefix,'').replace(/^:\s*/,'');
  const sameLine=rest!=='';
  let value=sameLine?rest:(lines[i+1]??'');
  if(explicitPayment){
   // A standalone tax breakdown can be "(内税) ¥116"; do not adopt it as the payment.
   if(!sameLine&&/^\(\s*内税\s*\)/.test(value))continue;
   value=value.replace(paymentTaxPrefix,'').replace(/^:\s*/,'').replace(paymentTaxSuffix,'');
   // Bare suffixes are supported only on the explicit payment-label line.
   // Do not turn an independent tax-amount line into a payment candidate.
   if(sameLine)value=value.replace(/\s*(?:税込(?:価格)?|内税)$/,'').trim();
  }
  // A separate line must carry a currency marker, not just a number.
  const m=sameLine||/[¥￥円]/.test(value)?money.exec(value):null;
  if(m)amounts.add(Number(m[1].replaceAll(',','')));
 }
 const date=dates.size===1?[...dates][0]:'';
 const validAmounts=[...amounts].filter(amount=>Number.isSafeInteger(amount)&&amount>0&&amount<=100000000);
 const hasInvalidAmount=validAmounts.length!==amounts.size;
 // Preserve the conservative adoption rule: never choose between conflicting totals, even if one is invalid.
 return {date:validDate(date)?date:'',amount:amounts.size===1&&validAmounts.length===1?validAmounts[0]:null,amountCandidateCount:validAmounts.length,hasInvalidAmount};
}
// Keep the existing parser contract for callers that only need the values.
export function receiptText(text){const {date,amount}=receiptTextReview(text);return {date,amount}}
// Preview only; never creates, excludes or merges an entry. The caller supplies
// the active shared OR personal collection, not another person's records.
export function entryCandidates(input,rows){
 if(!validDate(input.date)||!Number.isSafeInteger(input.amount)||!input.amount||Math.abs(input.amount)>100000000||!Object.hasOwn(transactionTypes,input.kind))return [];
 if(input.kind==='refund'?input.amount>=0:input.amount<=0)return [];
 return candidates({...input,source:'manual',id:input.id??''},rows).sort((a,b)=>Number(b.date===input.date)-Number(a.date===input.date)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
// A fresh server lookup can find notices that were absent from the entry preview.
export function needsDuplicateCheck(next,previous){
 return next.status!=='excluded'&&(!previous||previous.status==='excluded'||next.date!==previous.date||next.amount!==previous.amount||transactionType(next)!==transactionType(previous)||normalize(next.store)!==normalize(previous.store));
}
export function duplicateConfirmation(rows,editing=false){
 const clean=value=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,120);
 const status={pending:'未確定',confirmed:'確認済',excluded:'除外'};
 const lines=rows.slice(0,5).map(row=>[
  clean(row.date),clean(row.store),yen(row.amount),
  row.source==='mail'?'メール':'手入力',
  paymentMethods[row.paymentMethod??(row.source==='mail'?'card':'unknown')]??'未指定',
  status[row.status]??'状態不明'
 ].join(' ／ '));
 return ['同額の既存明細候補 '+rows.length+'件があります。',...lines,...(rows.length>5?['ほか '+(rows.length-5)+'件']:[]),'同じ取引なら取消して既存明細を確認してください。',editing?'別の取引として変更を保存しますか？':'別の取引として新規登録しますか？'].join('\n');
}
export function csv(rows){const cell=v=>'"'+(typeof v==='number'?String(v):String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m)).replaceAll('"','""')+'"';return '\ufeff'+[['ID','日付','店舗','金額','取引区分','支払い方法','家賃補助','取得元','状態',...categories.map(c=>c[1]),'メモ'],...rows.map(r=>[r.id,r.date,r.store,r.amount,transactionTypes[transactionType(r)],paymentMethods[r.paymentMethod??'unknown'],r.housingSupport===true?'はい':'',r.source,r.status,...categories.map(([k])=>r.parts[k]),r.note])].map(r=>r.map(cell).join(',')).join('\r\n')}

// A monthly ordinary-living budget must not include initial furniture/moving costs.
export function budgetStatus(t,budget){return {remaining:budget-t.ordinary,percent:budget>0?Math.round(t.ordinary/budget*100):0};}
// Remaining budget spread over the rest of the current month (today included),
// so the home screen can show a per-day pace. Other months have no pace:
// a past month is settled and a future month has not started spending.
export function budgetDailyPace(remaining,month,todayDate){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(todayDate)||month!==todayDate.slice(0,7)||!Number.isFinite(remaining))return null;
 const [y,m]=month.split('-').map(Number),lastDay=new Date(Date.UTC(y,m,0)).getUTCDate(),day=Number(todayDate.slice(8,10));
 if(day>lastDay)return null;
 const daysLeft=lastDay-day+1;
 return {daysLeft,perDay:remaining>0?Math.floor(remaining/daysLeft):0};
}

// Next fixed-cost payment still ahead in the current month, for the home
// card. Items are fixedSummary items (due date plus same-name/same-amount
// ledger candidates); an item that already has a candidate is treated as
// probably paid and skipped, without claiming it is confirmed. Other
// months have no "next" payment relative to today.
export function nextFixedDue(items,todayDate){
 if(!Array.isArray(items)||!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(todayDate))return null;
 const [y,m,day]=todayDate.split('-').map(Number);
 if(day>new Date(Date.UTC(y,m,0)).getUTCDate())return null;
 const upcoming=items.filter(item=>item&&typeof item.due==='string'&&item.due.slice(0,7)===todayDate.slice(0,7)&&item.due>=todayDate&&!(item.matches?.length>0)&&Number.isFinite(item.amount)&&typeof item.name==='string'&&item.name)
  .sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name,'ja'));
 if(!upcoming.length)return null;
 const due=upcoming[0].due,group=upcoming.filter(item=>item.due===due);
 return {due,daysLeft:Number(due.slice(8,10))-day,count:group.length,total:group.reduce((sum,item)=>sum+item.amount,0),names:group.map(item=>item.name)};
}

// Optional activePeriods records stop/resume month boundaries as
// "from/until[,from/until...]" with 'YYYY-MM' months, '*' for open ends and
// until exclusive. Absent (legacy records) means the active flag applies to
// every month, exactly as before. When present, active mirrors whether the
// last period is open-ended, so current-state lists keep working.
const fixedMonthPattern=/^20\d{2}-(0[1-9]|1[0-2])$/;
export function parseFixedActivePeriods(value){
 if(typeof value!=='string'||!value||value.length>383)throw Error('固定費の有効期間を確認してください');
 const periods=value.split(',').map(part=>{
  const [from,until,...rest]=part.split('/');
  if(rest.length||(from!=='*'&&!fixedMonthPattern.test(from))||(until!=='*'&&!fixedMonthPattern.test(until)))throw Error('固定費の有効期間を確認してください');
  return {from,until};
 });
 if(periods.length>24)throw Error('固定費の有効期間を確認してください');
 periods.forEach((period,index)=>{
  if(period.from==='*'&&index>0)throw Error('固定費の有効期間を確認してください');
  if(period.until==='*'&&index<periods.length-1)throw Error('固定費の有効期間を確認してください');
  if(period.from!=='*'&&period.until!=='*'&&period.from>=period.until)throw Error('固定費の有効期間を確認してください');
  if(index&&periods[index-1].until>=period.from)throw Error('固定費の有効期間を確認してください');
 });
 return periods;
}
export function validateFixedCost(v){
 if(typeof v.name!=='string'||!v.name.trim()||v.name.length>120||!Number.isInteger(v.amount)||v.amount<=0||v.amount>100000000||!Number.isInteger(v.day)||v.day<1||v.day>31||!categories.some(([k])=>k===v.category)||typeof v.active!=='boolean')throw Error('固定費の名称・金額・支払日・費目を確認してください');
 if(Object.hasOwn(v,'activePeriods')){
  const periods=parseFixedActivePeriods(v.activePeriods);
  if(v.active!==(periods.at(-1).until==='*'))throw Error('固定費の有効期間を確認してください');
 }
}
export function fixedActiveInMonth(plan,month){
 if(!fixedMonthPattern.test(month))throw Error('対象月または支払日が不正です');
 if(!Object.hasOwn(plan,'activePeriods'))return plan.active===true;
 return parseFixedActivePeriods(plan.activePeriods).some(({from,until})=>(from==='*'||from<=month)&&(until==='*'||month<until));
}
// Stop/resume take effect from the month they are made in: earlier months
// keep their schedule, and a resumed plan does not refill the stopped gap.
// Returns the next field set; activePeriods is omitted when it would carry
// no information beyond the legacy active flag.
export function withFixedActive(previous,next,month){
 if(!fixedMonthPattern.test(month))throw Error('対象月または支払日が不正です');
 const result={...next};
 delete result.activePeriods;
 if(!previous||previous.active===next.active){
  if(previous&&Object.hasOwn(previous,'activePeriods'))result.activePeriods=previous.activePeriods;
  return result;
 }
 let periods=Object.hasOwn(previous,'activePeriods')?parseFixedActivePeriods(previous.activePeriods)
  :previous.active?[{from:'*',until:'*'}]:[];
 if(next.active){
  const last=periods.at(-1);
  if(last&&last.until!=='*'&&last.until>=month)periods=[...periods.slice(0,-1),{from:last.from,until:'*'}];
  else periods=[...periods,{from:month,until:'*'}];
 }else{
  const last=periods.at(-1);
  if(!last||last.until!=='*')throw Error('固定費の有効期間を確認してください');
  periods=last.from!=='*'&&last.from>=month?periods.slice(0,-1):[...periods.slice(0,-1),{from:last.from,until:month}];
 }
 if(periods.length)result.activePeriods=periods.map(({from,until})=>from+'/'+until).join(',');
 return result;
}
export function fixedDue(month,day){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(day)||day<1||day>31)throw Error('対象月または支払日が不正です');
 const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
 return month+'-'+String(Math.min(day,last)).padStart(2,'0');
}
export function fixedSummary(plans,rows,month){
 const active=plans.filter(p=>fixedActiveInMonth(p,month)).map(p=>({p,due:fixedDue(month,p.day),name:normalize(p.name)}));
 const byName=new Map();
 for(const {p,name} of active){
  let group=byName.get(name);
  if(!group){
   group={rows:[],planCountByAmount:new Map()};
   byName.set(name,group);
  }
  const counts=group.planCountByAmount;
  counts.set(p.amount,(counts.get(p.amount)??0)+1);
 }
 if(byName.size)for(const row of rows){
  if(row.date.startsWith(month)&&row.status!=='excluded'&&transactionType(row)==='expense')byName.get(normalize(row.store))?.rows.push(row);
 }
 const items=active.map(({p,due,name})=>{
  const {rows:sameName,planCountByAmount}=byName.get(name);
  const matches=sameName.filter(r=>r.amount===p.amount);
  const sharedCandidates=matches.length>0&&planCountByAmount.get(p.amount)>1;
  // Variable monthly bills can change amount. Show alternatives separately, never as matched.
  const distance=r=>Math.abs(Number(r.date.slice(8,10))-Number(due.slice(8,10)));
  const references=matches.length?[]:[...sameName].sort((a,b)=>distance(a)-distance(b)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(0,3);
  return {...p,due,matches,references,sharedCandidates};
 }).sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name,'ja'));
 return {items,total:items.reduce((s,p)=>s+p.amount,0)};
}

export function housingSupportSummary(rows,planned){const actual=rows.filter(r=>r.status==='confirmed'&&transactionType(r)==='income'&&r.housingSupport===true).reduce((s,r)=>s+r.amount,0);const pending=rows.filter(r=>r.status==='pending'&&transactionType(r)==='income'&&r.housingSupport===true).reduce((s,r)=>s+r.amount,0);return {planned,actual,pending,remaining:Math.max(0,planned-actual)};}

 
// Explicit copy/paste contract from MealLife LEDGER_TRANSFER.md (v1).
export function parseMealLifeReceipt(text){
 const prefix='MealLife receipt v1 ';
 if(typeof text!=='string'||text.length>2000)throw Error('連携データは2000文字以内です。');
 const lines=text.replace(/\r\n/g,'\n').trim().split('\n');
 if(lines.length!==3||!lines[2].startsWith(prefix))throw Error('MealLife連携形式を確認してください。');
 let p;try{p=JSON.parse(lines[2].slice(prefix.length))}catch{throw Error('連携JSONの形式が不正です。')}
 const keys=['version','currency','date','store','receiptTotal','foodSubtotal'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||!keys.every(k=>Object.hasOwn(p,k))||p.version!==1||p.currency!=='JPY'||typeof p.date!=='string'||!validDate(p.date)||typeof p.store!=='string'||!p.store.trim()||p.store.trim().length>50||/[\x00-\x1f\x7f\u2028\u2029]/.test(p.store)||!Number.isSafeInteger(p.receiptTotal)||!Number.isSafeInteger(p.foodSubtotal)||p.receiptTotal<1||p.receiptTotal>100000000||p.foodSubtotal<1||p.foodSubtotal>p.receiptTotal)throw Error('連携項目・金額を確認してください。');
 if(lines[0]!==p.date||lines[1]!=='合計 '+p.receiptTotal+'円')throw Error('日付または支払総額が一致しません。');
 return {...p,store:p.store.trim()};
}
export function mealLifeCandidates(receipt,rows){
 const sameStore=r=>normalize(r.store)===normalize(receipt.store);
 return rows.filter(r=>r.status!=='excluded'&&transactionType(r)==='expense'&&r.amount===receipt.receiptTotal&&Math.abs(Date.parse(r.date)-Date.parse(receipt.date))<=2*86400000)
 .sort((a,b)=>Number(sameStore(b))-Number(sameStore(a))||Number(b.date===receipt.date)-Number(a.date===receipt.date)||a.id.localeCompare(b.id));
}
// Change only food and unknown. Keep all other confirmed categories and refuse
// ambiguous allocations instead of overwriting them.
export function mealLifeParts(receipt,entry){
 if(transactionType(entry)!=='expense'||entry.status==='excluded'||entry.amount!==receipt.receiptTotal||!validDate(entry.date)||Math.abs(Date.parse(entry.date)-Date.parse(receipt.date))>2*86400000)throw Error('既存明細の日付・支出額・状態が連携データと一致しません。');
 const parts={...entry.parts};
 if(!categories.every(([k])=>Number.isSafeInteger(parts[k])&&parts[k]>=0)||Object.values(parts).reduce((a,b)=>a+b,0)!==entry.amount)throw Error('先に既存の費目内訳を確認してください。');
 if(receipt.foodSubtotal<parts.food)throw Error('既存の食費を減額する連携はできません。内訳を手動で確認してください。');
 const room=parts.food+parts.unknown;
 if(receipt.foodSubtotal>room)throw Error('他の費目と重なります。内訳を手動で確認してください。');
 return {...parts,food:receipt.foodSubtotal,unknown:room-receipt.foodSubtotal};
}

export function parseNewLifePurchase(text){
 const prefix='NewLife purchase v1 ';
 if(typeof text!=='string'||text.length>2000)throw Error('連携データは2000文字以内です。');
 const lines=text.replace(/\r\n/g,'\n').trim().split('\n');
 if(lines.length!==3||!lines[2].startsWith(prefix))throw Error('新生活ノート連携形式を確認してください。');
 let p;try{p=JSON.parse(lines[2].slice(prefix.length))}catch{throw Error('連携JSONの形式が不正です。')}
 const keys=['version','currency','date','store','receiptTotal','category'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||!keys.every(k=>Object.hasOwn(p,k))||p.version!==1||p.currency!=='JPY'||typeof p.date!=='string'||!validDate(p.date)||typeof p.store!=='string'||!p.store.trim()||p.store.trim().length>50||/[\x00-\x1f\x7f\u2028\u2029]/.test(p.store)||!Number.isSafeInteger(p.receiptTotal)||p.receiptTotal<1||p.receiptTotal>100000000||!['furniture','moving','daily','other'].includes(p.category))throw Error('新生活ノートの連携項目・費目・金額を確認してください。');
 if(lines[0]!==p.date||lines[1]!=='合計 '+p.receiptTotal+'円')throw Error('日付または支払総額が一致しません。');
 return {...p,store:p.store.trim()};
}
export function newLifeParts(receipt,entry){
 if(transactionType(entry)!=='expense'||entry.status==='excluded'||entry.amount!==receipt.receiptTotal||!validDate(entry.date)||Math.abs(Date.parse(entry.date)-Date.parse(receipt.date))>2*86400000)throw Error('既存明細の日付・支出額・状態が連携データと一致しません。');
 if(!['furniture','moving','daily','other'].includes(receipt.category))throw Error('費目が不正です。');
 const parts=entry.parts;
 if(!categories.every(([k])=>Number.isSafeInteger(parts[k])&&parts[k]>=0)||Object.values(parts).reduce((a,b)=>a+b,0)!==entry.amount||categories.some(([k])=>k!=='unknown'&&k!==receipt.category&&parts[k]!==0))throw Error('既存の費目と重なります。内訳を手動で確認してください。');
 return singleParts(receipt.category,receipt.receiptTotal);
}

// Evidence of matching values, not proof of the same payment or a saved handoff.
export function transferValuesMatch(receipt,row){
 if(!receipt||!row||row.date!==receipt.date||normalize(row.store)!==normalize(receipt.store))return false;
 try{
  const next=Object.hasOwn(receipt,'category')?newLifeParts(receipt,row):mealLifeParts(receipt,row);
  return categories.every(([k])=>next[k]===row.parts[k]);
 }catch{return false}
}

export function ledgerYearWindow(month){
 if(typeof month!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('表示月は2000〜2099年で選択してください。');
 const year=Number(month.slice(0,4));
 return {start:String(year-1)+'-12-01',end:String(year+1)+'-01-03'};
}
export function candidateDateWindow(date){
 if(!validDate(date))throw Error('照合日付が不正です。');
 const time=Date.parse(date);
 return {start:new Date(time-2*86400000).toISOString().slice(0,10),end:new Date(time+3*86400000).toISOString().slice(0,10)};
}

// Navigation is bounded by the supported date range; no local-time conversion.
export function adjacentMonth(month,delta){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(delta)||Math.abs(delta)>1200)throw Error('表示月が不正です');
  const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);const next=d.toISOString().slice(0,7);
  return /^\d{4}-\d{2}$/.test(next)&&next>='2000-01'&&next<='2099-12'?next:null;
}
// The shared subscription includes the entire preceding December for
// duplicate checks. Only show a total when the whole month was retrieved.
export function previousMonthExpense(rows,month,availableYear=null){
  const previous=adjacentMonth(month,-1);
  if(!previous)return null;
  if(availableYear!==null){
    if(typeof availableYear!=='string'||!/^20\d{2}$/.test(availableYear))return null;
    const {start,end}=ledgerYearWindow(availableYear+'-01');
    if(previous+'-01'<start||month+'-01'>end)return null;
  }
  return totals(rows.filter(row=>row.date.startsWith(previous))).sum;
}
export function groupByDate(records){
  const groups=new Map();for(const record of records){if(!groups.has(record.date))groups.set(record.date,[]);groups.get(record.date).push(record)}
  return [...groups].sort(([a],[b])=>b.localeCompare(a));
}

// Compare the two budget fields against the values shown when editing began.
export function validateBudget(value){
 if(!value||!['amount','housingSupport'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=100000000))throw Error('予算・家賃補助は0〜100,000,000円の整数で入力してください。');
}
export class BudgetConflict extends Error{
 constructor(saved){
  super('別の端末で予算が変更されました。');
  this.saved={amount:saved.amount,housingSupport:saved.housingSupport};
 }
}
export function checkBudgetConflict(expected,current){
 const fresh=current??{amount:0,housingSupport:0};
 validateBudget(expected);validateBudget(fresh);
 if(expected.amount!==fresh.amount||expected.housingSupport!==fresh.housingSupport)throw new BudgetConflict(fresh);
}

export const layoutTabs={home:'ホーム',list:'明細',add:'登録',review:'確認'};
export const layoutHome={actions:'登録・要確認',budget:'月間支出・予算',fixed:'毎月の固定費予定',recent:'最近の取引',categories:'費目別の支出',annual:'年間支出推移',income:'収入・資金移動'};
export function normalizeLayout(value){
 const order=(raw,labels)=>{const keys=Object.keys(labels),known=Array.isArray(raw)?[...new Set(raw.filter(k=>keys.includes(k)))]:[];return [...known,...keys.filter(k=>!known.includes(k))]};
 return {tabs:order(value?.tabs,layoutTabs),home:order(value?.home,layoutHome)};
}
export function moveLayoutItem(order,key,direction){
 const i=order.indexOf(key),next=i+direction;
 if(i<0||next<0||next>=order.length||Math.abs(direction)!==1)return order;
 const result=[...order];[result[i],result[next]]=[result[next],result[i]];return result;
}

// The importer runs every 30 minutes when installed; a delay alone is not proof of failure.
export function mailSyncHealth(sync,now=Date.now()){
 if(!sync)return {state:'unknown',label:'未接続・実行状況未確認',warning:false};
 const time=value=>typeof value==='string'&&value.trim()?Date.parse(value):NaN;
 const success=time(sync.lastSuccess),run=time(sync.lastRun);
 if(Number.isFinite(run)&&(!Number.isFinite(success)||run>success)&&typeof sync.message==='string'&&sync.message.startsWith('同期失敗'))return {state:'failed',label:'メール取込の失敗が記録されています',warning:true};
 if(!Number.isFinite(success)||success>now+300000)return {state:'unknown',label:'最終成功日時を確認できません',warning:false};
 if(now-success>=3*3600000)return {state:'delayed',label:'メール取込の成功記録が3時間以上更新されていません',warning:true};
 return {state:'recent',label:'最近の取込成功記録あり',warning:false};
}


// Presentation only: preserve signed totals and refuse misleading proportions.
export function categoryComposition(t){
 const entries=categories.map(([key,label])=>({key,label,amount:t.p[key]})).filter(e=>e.amount!==0);
 if(entries.some(e=>!Number.isSafeInteger(e.amount)))return {reason:'inconsistent',entries:[]};
 if(entries.some(e=>e.amount<0))return {reason:'negative',entries:[]};
 if(t.sum===0&&entries.length===0)return {reason:'empty',entries:[]};
 if(!Number.isSafeInteger(t.sum)||t.sum<=0||entries.reduce((n,e)=>n+e.amount,0)!==t.sum)return {reason:'inconsistent',entries:[]};
 return {reason:'',entries:entries.map(e=>({...e,percent:e.amount/t.sum*100}))};
}
