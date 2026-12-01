import {test} from 'node:test';import assert from 'node:assert/strict';import {singleParts,emptyParts,validate,totals,candidates,receiptText,entryCandidates,csv,validDate,budgetStatus,transactionType,isExpense,validateFixedCost,fixedDue,fixedSummary,housingSupportSummary} from '../public/core.mjs';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const base={id:'one',date:'2026-11-24',store:'西友',amount:4200,parts:{...emptyParts(),food:3000,daily:1200},status:'pending',source:'mail',note:''};
test('内訳分割が合計を増やさない',()=>{validate(base);assert.equal(totals([base]).sum,4200);assert.equal(totals([base]).p.food,3000)});
test('差額拒否',()=>assert.throws(()=>validate({...base,parts:singleParts('food',4000)})));
test('返金と除外',()=>{const refund={...base,id:'two',amount:-1200,parts:singleParts('daily',-1200)};validate(refund);assert.equal(totals([base,refund,{...base,status:'excluded'}]).sum,3000)});
test('符号違反・不正日付',()=>{assert.throws(()=>validate({...base,parts:{...emptyParts(),food:5000,daily:-800}}));assert.equal(validDate('2026-02-30'),false)});
test('重複候補は自動削除しない',()=>{const m={...base,id:'two',source:'manual'};assert.equal(candidates(base,[m]).length,1);assert.equal(totals([m,base]).sum,8400)});
test('端末OCR貼付候補',()=>assert.deepEqual(receiptText('2026年11月24日\n合計 ¥4,200円'),{date:'2026-11-24',amount:4200}));
test('CSV数式注入対策',()=>assert.match(csv([{...base,store:'=HYPERLINK("x")'}]),/"'=HYPERLINK/));
const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8'),ctx);const parse=(s,c='Olive')=>ctx.parseNotice(s,c);const notice='ご利用カード：Olive\n◇利用日：2026/11/24 12:34\n◇ご利用先店名：西友\n◇利用取引：買物\n◇利用金額：4,200円';
test('通知サンプルの解析',()=>assert.equal(JSON.stringify(parse(notice)),JSON.stringify({date:'2026-11-24',store:'西友',amount:4200})));
test('他カード・欠落・返金・複数金額を拒否',()=>{assert.equal(parse(notice,'別カード'),null);assert.equal(parse(notice.replace('西友','')),null);assert.equal(parse(notice.replace('買物','取消')),null);assert.equal(parse(notice+'\n利用金額：100円'),null)});

test('通常生活費予算には家具・引越しを含めない',()=>{const t=totals([base,{...base,id:'f',amount:5000,parts:singleParts('furniture',5000)},{...base,id:'m',amount:2000,parts:singleParts('moving',2000)}]);assert.equal(t.sum,11200);assert.deepEqual(budgetStatus(t,10000),{remaining:5800,percent:42});assert.deepEqual(budgetStatus(t,0),{remaining:-4200,percent:0})});

test('収入・振替・拠出・カード精算を支出に加えない',()=>{const extra=['income','transfer','contribution','settlement'].map((kind,i)=>({...base,id:'extra'+i,kind,paymentMethod:'bank',amount:1000*(i+1),parts:emptyParts(),source:'manual'}));extra.forEach(validate);const t=totals([base,...extra]);assert.equal(t.sum,4200);assert.equal(t.income,1000);assert.equal(t.transfer,2000);assert.equal(t.contribution,3000);assert.equal(t.settlement,4000);assert.equal(t.ordinary,4200);assert.equal(transactionType({...base,amount:-1}),'refund');assert.equal(isExpense(extra[0]),false);assert.equal(candidates(base,[{...base,id:'transfer',kind:'transfer',source:'manual'}]).length,0)});
test('新取引区分の符号・内訳・支払方法の拒否と旧明細の互換',()=>{validate(base);assert.throws(()=>validate({...base,kind:'transfer'}));assert.throws(()=>validate({...base,kind:'refund'}));assert.throws(()=>validate({...base,kind:'income',parts:emptyParts(),paymentMethod:'invalid'}));assert.throws(()=>validate({...base,kind:'invalid'}));assert.throws(()=>validate({...base,kind:'transfer',amount:-10,parts:emptyParts()}));assert.match(csv([{...base,kind:'expense',paymentMethod:'card'}]),/クレジットカード/)});

test('固定費予定は実績を増やさず、月末と照合候補を正しく扱う',()=>{const p={id:'f',name:'西友',amount:4200,day:31,category:'food',active:true};validateFixedCost(p);assert.equal(fixedDue('2028-02',31),'2028-02-29');assert.equal(fixedDue('2026-02',31),'2026-02-28');assert.throws(()=>fixedDue('2026-13',1));assert.throws(()=>validateFixedCost({...p,day:0}));assert.throws(()=>validateFixedCost({...p,amount:0}));assert.throws(()=>validateFixedCost({...p,category:'bad'}));const t=fixedSummary([p,{...p,id:'inactive',active:false}],[base,{...base,id:'settle',kind:'settlement',parts:emptyParts()},{...base,id:'excluded',status:'excluded'}],'2026-11');assert.equal(t.total,4200);assert.equal(t.items.length,1);assert.equal(t.items[0].matches.length,1);assert.equal(t.items[0].due,'2026-11-30');assert.equal(totals([base]).sum,4200)});

test('家賃補助は明示された収入の確認済実績のみ、未確定を別表示し支出を変更しない',()=>{const income={...base,kind:'income',housingSupport:true,amount:50000,parts:emptyParts(),status:'confirmed'};validate(income);const rows=[base,income,{...income,amount:1000,status:'pending'},{...income,amount:2000,status:'excluded'},{...income,housingSupport:false,amount:200000}];assert.deepEqual(housingSupportSummary(rows,60000),{planned:60000,actual:50000,pending:1000,remaining:10000});assert.equal(totals(rows).sum,4200);assert.throws(()=>validate({...base,housingSupport:true}));assert.throws(()=>validate({...income,housingSupport:'yes'}))});

test('レシートの日付・金額は一意の妥当な候補だけ採用する',()=>{
 assert.deepEqual(receiptText('2026/11/24\n合計 4200\nお支払金額 4,200円'),{date:'2026-11-24',amount:4200});
 assert.deepEqual(receiptText('2026/11/24\n2026/11/25\n合計 4200\nお支払金額 4300'),{date:'',amount:null});
 assert.equal(receiptText('合計 4,20').amount,null);assert.equal(receiptText('合計 0').amount,null);assert.equal(receiptText('合計 100000001').amount,null);
});
test('登録前の重複候補は区分・金額・日付と既存状態で判定し自動変更しない',()=>{
 const rows=[base,{...base,id:'late',date:'2026-11-26'},{...base,id:'far',date:'2026-11-27'},{...base,id:'excluded',status:'excluded'},{...base,id:'transfer',kind:'transfer'}];
 const input={date:'2026-11-24',store:'',amount:4200,kind:'expense'};const before=JSON.stringify(rows);
 assert.deepEqual(entryCandidates(input,rows).map(r=>r.id),['one','late']);assert.equal(entryCandidates({...input,amount:0},rows).length,0);assert.equal(entryCandidates({...input,date:'2026-02-30'},rows).length,0);assert.equal(JSON.stringify(rows),before);
});
