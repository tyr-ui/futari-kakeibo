export const categories = [['housing','住居費'],['food','食費'],['daily','日用品'],['utilities','光熱費'],['communication','通信費'],['dining','外食'],['furniture','家具・家電'],['moving','引っ越し・初期費用'],['transport','交通費'],['leisure','娯楽'],['other','その他'],['unknown','未分類']];
export const yen=n=>Number(n).toLocaleString('ja-JP')+'円';
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const normalize=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export const emptyParts=()=>Object.fromEntries(categories.map(([k])=>[k,0]));
export function singleParts(k,n){const p=emptyParts();if(!(k in p))throw Error('費目が不正');p[k]=n;return p}
export function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s&&s>='2000-01-01'&&s<='2099-12-31'}
export const transactionTypes={expense:'支出',refund:'返金',income:'収入',transfer:'振替',contribution:'共用費拠出',settlement:'カード精算'};
export const paymentMethods={unknown:'未指定',cash:'現金',card:'クレジットカード',debit:'デビットカード',bank:'銀行振込・引落',emoney:'電子マネー',other:'その他'};
export const transactionType=t=>t.kind??(t.amount<0?'refund':'expense');
export const isExpense=t=>['expense','refund'].includes(transactionType(t));
export function validate(t){if(!validDate(t.date)||!t.store.trim()||t.store.length>120||!Number.isInteger(t.amount)||!t.amount||Math.abs(t.amount)>100000000)throw Error('日付・店名・金額を確認してください（返金はマイナス）');const kind=transactionType(t);if(!Object.hasOwn(transactionTypes,kind)||!Object.hasOwn(paymentMethods,t.paymentMethod??'unknown')||(kind==='refund'?t.amount>=0:t.amount<=0))throw Error('取引区分・支払い方法・金額の符号を確認してください');if(t.housingSupport!==undefined&&(typeof t.housingSupport!=='boolean'||(t.housingSupport&&kind!=='income')))throw Error('家賃補助は収入として登録してください');const target=isExpense(t)?t.amount:0;if(Object.keys(t.parts).length!==categories.length||!categories.every(([k])=>Number.isInteger(t.parts[k])&&Math.abs(t.parts[k])<=Math.abs(target)&&Math.sign(t.parts[k])*Math.sign(target)>=0)||Object.values(t.parts).reduce((a,b)=>a+b,0)!==target)throw Error('費目内訳の合計を支出額に合わせてください');if(t.note.length>500)throw Error('メモは500文字以内')}
export function classify(store){const s=normalize(store);if(/家賃|賃貸管理/.test(s))return 'housing';if(/電力|東京ガス|水道局/.test(s))return 'utilities';if(/ニトリ|ikea/.test(s))return 'furniture';if(/マクドナルド|すき家|松屋|吉野家|サイゼリヤ/.test(s))return 'dining';return 'unknown'}
export function totals(rows){const p=emptyParts();let sum=0,pending=0,income=0,transfer=0,contribution=0,settlement=0;for(const r of rows){if(r.status==='excluded')continue;if(r.status==='pending')pending++;const kind=transactionType(r);if(kind==='income')income+=r.amount;else if(kind==='transfer')transfer+=r.amount;else if(kind==='contribution')contribution+=r.amount;else if(kind==='settlement')settlement+=r.amount;else if(isExpense(r)){sum+=r.amount;for(const [k] of categories)p[k]+=r.parts[k]||0;}}return {sum,p,pending,ordinary:sum-p.moving-p.furniture,income,transfer,contribution,settlement}}
export function candidates(row,rows){return rows.filter(r=>r.id!==row.id&&r.status!=='excluded'&&transactionType(r)===transactionType(row)&&r.amount===row.amount&&Math.abs(Date.parse(r.date)-Date.parse(row.date))<=86400000*2&&(r.source!==row.source||normalize(r.store)===normalize(row.store)))}
export function receiptText(text){
 const normalized=text.normalize('NFKC');
 const lines=normalized.split(/\n/).map(s=>s.trim()).filter(Boolean);
 const dates=new Set([...normalized.matchAll(/(20\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})/g)].map(d=>`${d[1]}-${d[2].padStart(2,'0')}-${d[3].padStart(2,'0')}`));
 const amounts=new Set();
 for(const l of lines){
  const m=l.match(/^(?:お買上[げ]?合計|お支払[い]?金額|合計金額|合計|総合計)\s*[:：]?\s*[¥￥]?\s*(\d+|\d{1,3}(?:,\d{3})+)\s*円?\s*$/);
  if(m)amounts.add(Number(m[1].replaceAll(',','')));
 }
 const date=dates.size===1?[...dates][0]:'';
 const amount=amounts.size===1?[...amounts][0]:null;
 return {date:validDate(date)?date:'',amount:Number.isSafeInteger(amount)&&amount>0&&amount<=100000000?amount:null};
}
// Preview only; never creates, excludes or merges an entry. The caller supplies
// the active shared OR personal collection, not another person's records.
export function entryCandidates(input,rows){
 if(!validDate(input.date)||!Number.isSafeInteger(input.amount)||!input.amount||Math.abs(input.amount)>100000000||!Object.hasOwn(transactionTypes,input.kind))return [];
 if(input.kind==='refund'?input.amount>=0:input.amount<=0)return [];
 return candidates({...input,source:'manual',id:input.id??''},rows).sort((a,b)=>Number(b.date===input.date)-Number(a.date===input.date)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
export function csv(rows){const cell=v=>'"'+(typeof v==='number'?String(v):String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m)).replaceAll('"','""')+'"';return '\ufeff'+[['ID','日付','店舗','金額','取引区分','支払い方法','家賃補助','取得元','状態',...categories.map(c=>c[1]),'メモ'],...rows.map(r=>[r.id,r.date,r.store,r.amount,transactionTypes[transactionType(r)],paymentMethods[r.paymentMethod??'unknown'],r.housingSupport===true?'はい':'',r.source,r.status,...categories.map(([k])=>r.parts[k]),r.note])].map(r=>r.map(cell).join(',')).join('\r\n')}

// A monthly ordinary-living budget must not include initial furniture/moving costs.
export function budgetStatus(t,budget){return {remaining:budget-t.ordinary,percent:budget>0?Math.round(t.ordinary/budget*100):0};}

export function validateFixedCost(v){
 if(typeof v.name!=='string'||!v.name.trim()||v.name.length>120||!Number.isInteger(v.amount)||v.amount<=0||v.amount>100000000||!Number.isInteger(v.day)||v.day<1||v.day>31||!categories.some(([k])=>k===v.category)||typeof v.active!=='boolean')throw Error('固定費の名称・金額・支払日・費目を確認してください');
}
export function fixedDue(month,day){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(day)||day<1||day>31)throw Error('対象月または支払日が不正です');
 const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
 return month+'-'+String(Math.min(day,last)).padStart(2,'0');
}
export function fixedSummary(plans,rows,month){
 const items=plans.filter(p=>p.active).map(p=>({...p,due:fixedDue(month,p.day),matches:rows.filter(r=>r.date.startsWith(month)&&r.status!=='excluded'&&transactionType(r)==='expense'&&r.amount===p.amount&&normalize(r.store)===normalize(p.name))})).sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name,'ja'));
 return {items,total:items.reduce((s,p)=>s+p.amount,0)};
}

export function housingSupportSummary(rows,planned){const actual=rows.filter(r=>r.status==='confirmed'&&transactionType(r)==='income'&&r.housingSupport===true).reduce((s,r)=>s+r.amount,0);const pending=rows.filter(r=>r.status==='pending'&&transactionType(r)==='income'&&r.housingSupport===true).reduce((s,r)=>s+r.amount,0);return {planned,actual,pending,remaining:Math.max(0,planned-actual)};}
