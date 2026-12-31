import {expenseTimingBreakdown,activeMemberUids,contributorCandidates,contributorLabel,contributionBreakdown} from '../public/core.mjs';
import {personalMerchantSuggestion} from '../public/core.mjs';
import {duplicateConfirmation,needsDuplicateCheck,previousMonthExpense,hasMailManualCandidate} from '../public/core.mjs';
import {checkReceiptImage,receiptImageType,recognizeReceiptImage,receiptImageAccept,maxOcrBytes} from '../public/receipt-ocr.mjs';
import {mailSyncHealth} from '../public/core.mjs';
import {normalizeLayout,moveLayoutItem} from '../public/core.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import {singleParts,emptyParts,validate,totals,candidates,candidateIndex,receiptText,entryCandidates,parseMealLifeReceipt,mealLifeCandidates,mealLifeParts,parseNewLifePurchase,newLifeParts,csv,validDate,budgetStatus,budgetDailyPace,nextFixedDue,transactionType,isExpense,validateFixedCost,fixedDue,fixedSummary,housingSupportSummary} from '../public/core.mjs';import {readFileSync} from 'node:fs';import vm from 'node:vm';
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
test('予算の1日あたり目安は今月だけ残り日数で割る',()=>{
 assert.deepEqual(budgetDailyPace(31000,'2026-12','2026-12-01'),{daysLeft:31,perDay:1000});
 assert.deepEqual(budgetDailyPace(1000,'2026-12','2026-12-31'),{daysLeft:1,perDay:1000});
 assert.deepEqual(budgetDailyPace(2900,'2028-02','2028-02-01'),{daysLeft:29,perDay:100});
 assert.deepEqual(budgetDailyPace(-500,'2026-12','2026-12-15'),{daysLeft:17,perDay:0});
 assert.equal(budgetDailyPace(1000,'2026-11','2026-12-01'),null);
 assert.equal(budgetDailyPace(1000,'2027-01','2026-12-31'),null);
 assert.equal(budgetDailyPace(1000,'2026-02','2026-02-30'),null);
});
test('次の固定費支払予定は今月の今日以降で明細候補のない最も近い日をまとめる',()=>{
 const item=(name,due,amount,matches=[])=>({name,due,amount,matches});
 const items=[item('家賃','2026-12-01',100000),item('通信費','2026-12-20',3000,[{id:'x'}]),item('保険','2026-12-25',5000),item('動画','2026-12-25',1000),item('年会費','2027-01-05',12000)];
 const next=nextFixedDue(items,'2026-12-20');
 assert.deepEqual({...next,names:[...next.names].sort()},{due:'2026-12-25',daysLeft:5,count:2,total:6000,names:['動画','保険'].sort()});
 assert.equal(nextFixedDue(items,'2026-12-25').daysLeft,0);
 assert.equal(nextFixedDue(items,'2026-12-26'),null);
 assert.equal(nextFixedDue(items,'2026-02-30'),null);
 assert.equal(nextFixedDue(null,'2026-12-20'),null);
});

test('収入・振替・拠出・カード精算を支出に加えない',()=>{const extra=['income','transfer','contribution','settlement'].map((kind,i)=>({...base,id:'extra'+i,kind,paymentMethod:'bank',amount:1000*(i+1),parts:emptyParts(),source:'manual'}));extra.forEach(validate);const t=totals([base,...extra]);assert.equal(t.sum,4200);assert.equal(t.income,1000);assert.equal(t.transfer,2000);assert.equal(t.contribution,3000);assert.equal(t.settlement,4000);assert.equal(t.ordinary,4200);assert.equal(transactionType({...base,amount:-1}),'refund');assert.equal(isExpense(extra[0]),false);assert.equal(candidates(base,[{...base,id:'transfer',kind:'transfer',source:'manual'}]).length,0)});
test('立替は支出に含めず別集計し、返済マイナスで相殺する',()=>{const adv={...base,id:'adv',kind:'advance',amount:8000,parts:emptyParts(),source:'manual'};const back={...adv,id:'adv2',amount:-3000};validate(adv);validate(back);const t=totals([base,adv,back]);assert.equal(t.sum,4200);assert.equal(t.advance,5000);assert.equal(isExpense(adv),false);assert.throws(()=>validate({...adv,parts:singleParts('food',8000)}));assert.throws(()=>validate({...adv,amount:0}))});
test('被服費など追加費目と旧12費目明細の互換',()=>{const cloth={...base,amount:6000,parts:singleParts('clothing',6000)};validate(cloth);assert.equal(totals([cloth]).p.clothing,6000);for(const k of ['medical','beauty','education','travel','social','insurance','tax'])validate({...base,amount:1000,parts:singleParts(k,1000)});const oldParts={housing:0,food:4200,daily:0,utilities:0,communication:0,dining:0,furniture:0,moving:0,transport:0,leisure:0,other:0,unknown:0};validate({...base,parts:oldParts});assert.equal(totals([{...base,parts:oldParts}]).sum,4200);assert.throws(()=>validate({...base,parts:{...oldParts,bogus:0}}))});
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

const transfer={version:1,currency:'JPY',date:'2026-11-24',store:'架空スーパー',receiptTotal:4200,foodSubtotal:3000};
const transferText=p=>p.date+'\n合計 '+p.receiptTotal+'円\nMealLife receipt v1 '+JSON.stringify(p);
test('MealLife v1の受信形式・改行・一致検証',()=>{
 assert.deepEqual(parseMealLifeReceipt(transferText(transfer)),transfer);
 assert.deepEqual(parseMealLifeReceipt(transferText(transfer).replaceAll('\n','\r\n')),transfer);
 for(const p of [{...transfer,extra:1},{...transfer,date:'2026-02-30'},{...transfer,foodSubtotal:4201},{...transfer,foodSubtotal:0},{...transfer,currency:'USD'},{...transfer,store:'x\nz'}])assert.throws(()=>parseMealLifeReceipt(transferText(p)));
 assert.throws(()=>parseMealLifeReceipt(transferText(transfer).replace('合計 4200円','合計 4201円')));
});
test('MealLife候補は別表記の同額手入力も対象にし、個別取引と区分を維持',()=>{
 const rows=[base,{...base,id:'manual',source:'manual',store:'架空スーパー'},{...base,id:'different',source:'manual',store:'表記違い'},{...base,id:'excluded',status:'excluded'},{...base,id:'transfer',kind:'transfer'}];
 assert.deepEqual(mealLifeCandidates(transfer,rows).map(r=>r.id),['manual','different','one']);
});
test('MealLife内訳反映は他費目と総額を維持、競合・除外・金額違いを拒否',()=>{
 const row={...base,parts:{...emptyParts(),food:2000,daily:1000,unknown:1200}};
 const before=JSON.stringify(row);
 assert.deepEqual(mealLifeParts(transfer,row),{...emptyParts(),food:3000,daily:1000,unknown:200});
 assert.equal(JSON.stringify(row),before);
 assert.throws(()=>mealLifeParts({...transfer,foodSubtotal:3300},row));
 assert.throws(()=>mealLifeParts({...transfer,foodSubtotal:1999},row),/食費を減額/);
 assert.deepEqual(mealLifeParts({...transfer,foodSubtotal:2000},row),row.parts);
 assert.throws(()=>mealLifeParts(transfer,{...row,status:'excluded'}));
 assert.throws(()=>mealLifeParts(transfer,{...row,amount:4300}));
});

test('OCR画像の種類・サイズを端末内で検証',()=>{for(const type of ['image/jpeg','image/png','image/webp'])assert.doesNotThrow(()=>checkReceiptImage({type,size:maxOcrBytes}));for(const file of [undefined,{type:'image/heic',size:100},{type:'image/svg+xml',size:100},{type:'image/png',size:0},{type:'image/jpeg',size:maxOcrBytes+1}])assert.throws(()=>checkReceiptImage(file));});

import {receiptItems,receiptCategory,allocateReceiptItems} from '../public/receipt-items.mjs';
test('商品別候補は明記された金額のみ、税・値引き・数量を除外',()=>{
 const text='架空スーパー\n牛乳 ¥２１０\nトイレットペーパー 420円\n未知商品 150円\n税 70円\n値引き 50円\n数量 2個 ¥500\n合計 800円\n電話 999円\nパスタ 1,2円';
 assert.deepEqual(receiptItems(text),[{name:'牛乳',amount:210,category:'food'},{name:'トイレットペーパー',amount:420,category:'daily'},{name:'未知商品',amount:150,category:'unknown'}]);
 assert.equal(receiptCategory('牛乳石鹸'),'unknown');
 assert.throws(()=>receiptItems('牛乳 210円\n'.repeat(81)));
});
test('商品費目の確定前反映は未分類残額と総額を維持',()=>{
 const selected=[{amount:210,category:'food'},{amount:420,category:'daily'}];
 const parts=allocateReceiptItems(selected,800,singleParts('unknown',800));
 assert.deepEqual(parts,{...emptyParts(),food:210,daily:420,unknown:170});
 assert.throws(()=>allocateReceiptItems(selected,800,parts));
 assert.throws(()=>allocateReceiptItems(selected,600,emptyParts()));
 assert.throws(()=>allocateReceiptItems([{amount:100,category:'__proto__'}],800,emptyParts()));
 assert.throws(()=>allocateReceiptItems([],800,emptyParts()));
});

test('新生活ノートの連携v1を厳格に検証',()=>{
 const p={version:1,currency:'JPY',date:'2026-12-02',store:'架空店',receiptTotal:36000,category:'furniture'};
 const text=x=>x.date+'\n合計 '+x.receiptTotal+'円\nNewLife purchase v1 '+JSON.stringify(x);
 assert.deepEqual(parseNewLifePurchase(text(p)),p);
 assert.deepEqual(parseNewLifePurchase(text(p).replaceAll('\n','\r\n')),p);
 for(const invalid of [{...p,category:'food'},{...p,receiptTotal:0},{...p,date:'2026-02-30'},{...p,extra:'x'},{...p,store:'a\nb'}])assert.throws(()=>parseNewLifePurchase(text(invalid)));
 assert.throws(()=>parseNewLifePurchase(text(p).replace('合計 36000円','合計 36001円')));
});
test('新生活ノートの連携は未分類のみ反映し別費目の上書き・返金を拒否',()=>{
 const receipt={date:'2026-12-02',receiptTotal:36000,category:'furniture'};
 const row={...base,date:'2026-12-01',amount:36000,parts:singleParts('unknown',36000)};
 assert.deepEqual(newLifeParts(receipt,row),singleParts('furniture',36000));
 assert.deepEqual(newLifeParts(receipt,{...row,parts:singleParts('furniture',36000)}),singleParts('furniture',36000));
 assert.throws(()=>newLifeParts(receipt,{...row,parts:singleParts('food',36000)}));
 assert.throws(()=>newLifeParts(receipt,{...row,kind:'refund'}));
 assert.throws(()=>newLifeParts(receipt,{...row,status:'excluded'}));
 assert.throws(()=>newLifeParts(receipt,{...row,date:'2026-11-01'}));
});

test('候補索引は日付境界、取引区分、同額、除外、店舗表記の従来照合と一致する',()=>{
 const rows=[base,{...base,id:'a',date:'2026-11-22',source:'manual'},{...base,id:'b',date:'2026-11-26',store:' 西友 '},{...base,id:'c',date:'2026-11-27',source:'manual'},{...base,id:'d',status:'excluded'},{...base,id:'e',kind:'income'},{...base,id:'f',amount:100},{...base,id:'g',date:'2026-12-01',source:'manual'},{...base,id:'h',date:'2026-11-30'}];
 const indexed=candidateIndex(rows);
 for(const row of rows)assert.deepEqual(indexed(row),candidates(row,rows));
 assert.deepEqual(indexed({...base,id:'other',date:'2026-11-25'}),candidates({...base,id:'other',date:'2026-11-25'},rows));
 assert.deepEqual(candidateIndex([])(base),[]);
});

import {ledgerYearWindow,candidateDateWindow} from '../public/core.mjs';
test('共通家計の年単位範囲は前月比較と年末年始の前後2日照合を保持する',()=>{
 assert.deepEqual(ledgerYearWindow('2026-01'),{start:'2025-12-01',end:'2027-01-03'});
 assert.deepEqual(ledgerYearWindow('2026-12'),ledgerYearWindow('2026-01'));
 assert.deepEqual(ledgerYearWindow('2000-01'),{start:'1999-12-01',end:'2001-01-03'});
 assert.deepEqual(ledgerYearWindow('2099-12'),{start:'2098-12-01',end:'2100-01-03'});
 assert.throws(()=>ledgerYearWindow('2026-13'));
 assert.deepEqual(candidateDateWindow('2026-12-31'),{start:'2026-12-29',end:'2027-01-03'});
 assert.deepEqual(candidateDateWindow('2028-03-01'),{start:'2028-02-28',end:'2028-03-04'});
 assert.throws(()=>candidateDateWindow('2026-02-30'));
});

import {adjacentMonth,groupByDate} from '../public/core.mjs';
test('月移動は年境界と利用可能範囲を守る',()=>{assert.equal(adjacentMonth('2026-12',1),'2027-01');assert.equal(adjacentMonth('2027-01',-1),'2026-12');assert.equal(adjacentMonth('2000-01',-1),null);assert.equal(adjacentMonth('2099-12',1),null);assert.throws(()=>adjacentMonth('2026-13',1))});
test('日付グループは降順で取引を失わず同日順を保持する',()=>{const a={id:'a',date:'2026-12-01'},b={id:'b',date:'2026-12-02'},c={id:'c',date:'2026-12-01'};assert.deepEqual(groupByDate([a,b,c]),[['2026-12-02',[b]],['2026-12-01',[a,c]]]);assert.deepEqual(groupByDate([]),[])});

import {validateBudget,checkBudgetConflict} from '../public/core.mjs';
test('予算の整数範囲と別端末変更の競合を検証する',()=>{
 const expected={amount:210000,housingSupport:0};
 validateBudget(expected);
 assert.doesNotThrow(()=>checkBudgetConflict(expected,{...expected}));
 assert.doesNotThrow(()=>checkBudgetConflict({amount:0,housingSupport:0},null));
 assert.throws(()=>checkBudgetConflict(expected,{...expected,housingSupport:50000}),/別の端末/);
 assert.throws(()=>checkBudgetConflict(expected,{...expected,amount:1}),/別の端末/);
 for(const value of [-1,0.5,NaN,Infinity,100000001,'100'])assert.throws(()=>validateBudget({amount:value,housingSupport:0}));
});


import {matchesLedgerSearch,ledgerSearchPredicate} from '../public/core.mjs';
test('明細検索は金額完全一致・メモ・支払方法・複数語を扱う',()=>{
 const row={...base,amount:1234,note:'架空の引越準備',paymentMethod:'card'};
 for(const q of ['１，２３４円','1234','西友 食費','引越準備','クレジットカード','2026-11-24',''])assert.equal(matchesLedgerSearch(row,q),true,q);
 for(const q of ['234','12345','-1234','西友 交通費','架空の別店舗'])assert.equal(matchesLedgerSearch(row,q),false,q);
 assert.equal(matchesLedgerSearch({...row,amount:-500},'-500円'),true);
 assert.equal(matchesLedgerSearch({...row,note:undefined},'西友'),true);
});

test('表示順は欠落・重複・未知の値を補正する',()=>{
 const defaults=normalizeLayout(null);
 assert.deepEqual(normalizeLayout({tabs:['list','bad','list'],home:['recent']}).tabs,['list','home','add','review']);
 assert.deepEqual(normalizeLayout({home:['recent']}).home,['recent',...defaults.home.filter(k=>k!=='recent')]);
 assert.deepEqual(moveLayoutItem(defaults.tabs,'list',-1),['list','home','add','review']);
 assert.deepEqual(moveLayoutItem(defaults.tabs,'home',-1),defaults.tabs);
});

test('メール取込状況は失敗・遅延・不明・正常を区別する',()=>{
 const now=Date.parse('2026-12-03T09:00:00Z'),iso=ms=>new Date(ms).toISOString();
 assert.equal(mailSyncHealth(null,now).warning,false);
 assert.equal(mailSyncHealth({lastSuccess:'invalid'},now).state,'unknown');
 assert.equal(mailSyncHealth({lastSuccess:iso(now+3600000)},now).state,'unknown');
 assert.equal(mailSyncHealth({lastSuccess:iso(now-179*60000)},now).warning,false);
 assert.equal(mailSyncHealth({lastSuccess:iso(now-180*60000)},now).state,'delayed');
 assert.equal(mailSyncHealth({lastSuccess:iso(now-60000),lastRun:iso(now),message:'同期失敗（Apps Scriptの実行履歴を確認）'},now).state,'failed');
 assert.equal(mailSyncHealth({lastRun:iso(now),message:'同期失敗'},now).warning,true);
 assert.equal(mailSyncHealth({lastSuccess:iso(now),lastRun:iso(now),message:'新規 0件／スキップ 0件'},now).state,'recent');
});

test('レシート画像のMIME情報がなくても対応形式を識別し、非対応画像を拒否する',async()=>{
 const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
 const jpeg=Uint8Array.from([255,216,255]);
 const webp=Uint8Array.from([82,73,70,70,0,0,0,0,87,69,66,80]);
 assert.equal(receiptImageType(png),'image/png');
 assert.equal(receiptImageType(jpeg),'image/jpeg');
 assert.equal(receiptImageType(webp),'image/webp');
 assert.equal(receiptImageType(Uint8Array.from([0,0,0,20,102,116,121,112])),'');
 for(const type of ['','application/octet-stream','image/png']){
  assert.doesNotThrow(()=>checkReceiptImage({size:8,type}));
 }
 assert.match(receiptImageAccept,/\.jpeg/);
 assert.throws(()=>checkReceiptImage({type:'image/heic',size:100}));
 assert.throws(()=>checkReceiptImage({type:'image/png',size:maxOcrBytes+1}));
 await assert.rejects(()=>recognizeReceiptImage(new Blob(['not an image'],{type:'image/png'}),new AbortController().signal),/JPEG・PNG・WebP/);
});

test('重複確認に具体的な日付・店舗・金額・取得元を表示する',()=>{
 const row={...base,store:'架空店舗\n別の取引',source:'mail',paymentMethod:'card'};
 const before=JSON.stringify(row);
 const message=duplicateConfirmation([row]);
 assert.match(message,/同額の既存明細候補 1件/);
 assert.match(message,/2026-11-24 ／ 架空店舗 別の取引 ／ 4,200円 ／ メール ／ クレジットカード ／ 未確定/);
 assert.match(message,/取消して既存明細/);
 assert.match(duplicateConfirmation(Array.from({length:6},()=>row)),/ほか 1件/);
 assert.equal(JSON.stringify(row),before);
});


test('前月総額は購読範囲にある前年12月を集計し未取得月と区別する',()=>{
 const yearEnd={...base,date:'2026-12-10'};
 const january={...base,date:'2027-01-03'};
 assert.equal(previousMonthExpense([january,yearEnd],'2027-01','2027'),4200);
 assert.equal(previousMonthExpense([january],'2027-01','2027'),0);
 assert.equal(previousMonthExpense([january],'2027-02','2026'),null);
 assert.equal(previousMonthExpense([yearEnd],'2027-01',''),null);
 assert.equal(previousMonthExpense([yearEnd],'2027-01'),4200);
 assert.equal(previousMonthExpense([],'2027-02','2027'),0);
 assert.equal(previousMonthExpense([january,{...january,status:'excluded'}],'2027-02','2027'),4200);
 assert.equal(previousMonthExpense([],'2000-01'),null);
});

test('明細検索で日付の日本語・スラッシュ表記を表示日と照合する',()=>{
 for(const query of ['11/24','11月24日','２０２６／１１／２４','2026年11月24日','11/24 西友'])assert.equal(matchesLedgerSearch(base,query),true,query);
 for(const query of ['11/2','1/24','11月2日','2025/11/24','11/24 架空店舗'])assert.equal(matchesLedgerSearch(base,query),false,query);
});

test('レシートOCRの合計ラベル直後に分かれた通貨付き金額を候補にする',()=>{
 for(const raw of ['お支払金額\n￥４，２００','合計：\n4,200円','お買上げ合計\n4200円\nお支払金額 4,200円']){
  assert.deepEqual(receiptText('2026/11/24\n'+raw),{date:'2026-11-24',amount:4200});
 }
 for(const raw of ['合計\n4200','小計\n4,200円','合計\nお預り\n4,200円','合計\n4,200円\nお支払金額 4300円','合計\n4,20円']){
  assert.equal(receiptText(raw).amount,null,raw);
 }
});

test('日付・店舗と明示した金額で同じ明細を絞り込める',()=>{
 for(const query of ['西友 11/24 4,200円','西友 ￥４，２００','11月24日 西友 4200円']){
  assert.equal(matchesLedgerSearch(base,query),true,query);
 }
 for(const query of ['西友 11/2 4,200円','西友 420円','西友 4200円 900円','別店舗 4200円']){
  assert.equal(matchesLedgerSearch(base,query),false,query);
 }
 assert.equal(matchesLedgerSearch({...base,store:'ローソン 100'},'ローソン 100'),true);
 assert.equal(matchesLedgerSearch(base,'4,200円'),true);
});

test('固定費は同額候補がない場合のみ同月同名の異額支出を予定日に近い順で案内する',()=>{
 const plan={id:'gas',name:'架空ガス',amount:10000,day:20,category:'utilities',active:true};
 const row=(id,date,amount,changes={})=>({...base,id,date,amount,store:'架空ガス',parts:singleParts('utilities',amount),...changes});
 const entries=[row('first','2026-11-19',9800),row('second','2026-11-22',12500),row('third','2026-11-10',9600),row('outside-top','2026-11-01',9999),row('other-month','2026-10-20',10100),row('other-store','2026-11-20',9980,{store:'架空ガス 別契約'}),row('refund','2026-11-20',9900,{kind:'refund'}),row('excluded','2026-11-20',9900,{status:'excluded'})];
 const result=fixedSummary([plan],entries,'2026-11');
 assert.equal(result.total,10000);
 assert.deepEqual(result.items[0].matches,[]);
 assert.deepEqual(result.items[0].references.map(r=>r.id),['first','second','third']);
 const exact=fixedSummary([plan],[...entries,row('exact','2026-11-23',10000)],'2026-11').items[0];
 assert.deepEqual(exact.matches.map(r=>r.id),['exact']);
 assert.deepEqual(exact.references,[]);
});


test('重複照合は新規・照合キーの変更・除外からの復活時に行う',()=>{
 assert.equal(needsDuplicateCheck(base,null),true);
 assert.equal(needsDuplicateCheck({...base,note:'修正',status:'confirmed'},base),false);
 assert.equal(needsDuplicateCheck({...base,status:'excluded'},base),false);
 for(const change of [{date:'2026-11-25'},{amount:4201},{kind:'transfer'},{store:'別店舗'}])assert.equal(needsDuplicateCheck({...base,...change},base),true);
 assert.equal(needsDuplicateCheck(base,{...base,status:'excluded'}),true);
 assert.match(duplicateConfirmation([base],true),/変更を保存しますか/);
 assert.doesNotMatch(duplicateConfirmation([base],true),/新規登録/);
 assert.equal(candidates({...base},[base]).length,0);
});

test('後着メールと手入力の候補は取得済み明細から識別し、自動除外しない',()=>{
 const manual={...base,id:'manual',source:'manual',status:'confirmed'};
 const mail={...base,id:'mail',source:'mail',status:'pending'};
 const other={...manual,id:'other',amount:4201,parts:singleParts('food',4201)};
 assert.equal(hasMailManualCandidate(manual,candidateIndex([manual,other])(manual)),false);
 const rows=[manual,other,mail],match=candidateIndex(rows);
 assert.equal(hasMailManualCandidate(manual,match(manual)),true);
 assert.equal(hasMailManualCandidate(mail,match(mail)),true);
 assert.equal(hasMailManualCandidate(other,match(other)),false);
 assert.equal(totals(rows).sum,12601);
 const excluded={...mail,status:'excluded'},next=candidateIndex([manual,excluded]);
 assert.equal(hasMailManualCandidate(manual,next(manual)),false);
 assert.equal(hasMailManualCandidate(excluded,next(excluded)),false);
 const manual2={...manual,id:'manual2'};
 assert.equal(hasMailManualCandidate(manual,candidateIndex([manual,manual2])(manual)),false);
});

import {createLedgerBackup,parseLedgerBackup} from '../public/ledger-backup.mjs';
test('家計別JSONは除外明細、返金、固定費、予算と本人の共有設定を保持し、相手の明細を拒否する',()=>{
 const budget={amount:100000,housingSupport:50000};const fixed=[{id:'p',name:'家賃',amount:100000,day:31,category:'housing',active:false}];
 const refund={...base,id:'refund',amount:-200,parts:singleParts('food',-200),status:'excluded'};
 const shared=parseLedgerBackup(createLedgerBackup('shared',[base,refund],fixed,budget,'a'));
 assert.equal(shared.transactions[1].kind,'refund');assert.equal(shared.transactions[1].status,'excluded');assert.deepEqual(shared.fixedCosts,fixed);assert.deepEqual(shared.budget,budget);
 const own={...base,source:'manual',ownerUid:'a',visibility:'private'};
 const personal=parseLedgerBackup(createLedgerBackup('personal',[own],[],budget,'a'));
 assert.equal(personal.transactions[0].visibility,'private');assert.equal(Object.hasOwn(personal.transactions[0],'ownerUid'),false);
 assert.throws(()=>createLedgerBackup('personal',[{...own,ownerUid:'b'}],[],budget,'a'));
 assert.throws(()=>createLedgerBackup('shared',[own],[],budget,'a'));
 assert.throws(()=>parseLedgerBackup(JSON.stringify({...shared,transactions:[shared.transactions[0],shared.transactions[0]]})));
 assert.throws(()=>parseLedgerBackup('broken'));
 assert.throws(()=>parseLedgerBackup(JSON.stringify({...shared,transactions:[{...shared.transactions[0],parts:singleParts('food',1)}]})));
});

import {prepareRecurringBackup} from '../experiments/scoped-recurring-backup.mjs';
const exportMonthly={id:'monthly',name:'架空の固定費',amount:900,active:true,day:31,category:'other'};
const exportAnnual={...exportMonthly,id:'annual',amount:10800,active:false,cycle:'annual',paymentMonth:2};
const exportContext={scope:'shared',uid:'a'};
const exportRead={
 transactions:async()=>[],
 monthly:async()=>[exportMonthly],
 annual:async()=>[exportAnnual],
 budget:async()=>({amount:0,housingSupport:0})
};

test('年払い対応の書き出しは両周期の取得後にのみシリアライズし、確認済み0件を許可する',async()=>{
 const calls=[];
 let finishAnnual;
 const annual=new Promise(resolve=>{finishAnnual=resolve});
 const serialize=(...args)=>{calls.push(args);return 'JSON'};
 const preparing=prepareRecurringBackup(exportContext,{...exportRead,annual:()=>annual},()=>true,serialize);
 await Promise.resolve();
 assert.equal(calls.length,0);
 finishAnnual([exportAnnual]);
 assert.equal(await preparing,'JSON');
 assert.deepEqual(calls,[['shared',[],[exportMonthly,exportAnnual],{amount:0,housingSupport:0},'a']]);
 await prepareRecurringBackup(exportContext,{...exportRead,annual:async()=>[]},()=>true,serialize);
 assert.deepEqual(calls[1][2],[exportMonthly]);
});

test('年払いの取得失敗・欠落・周期違いではバックアップを組み立てない',async()=>{
 const failed=Error('年払いの読取に失敗');
 const unexpected=()=>assert.fail('不完全な取得でシリアライズされた');
 await assert.rejects(prepareRecurringBackup(exportContext,{
  ...exportRead,annual:async()=>{throw failed}
 },()=>true,unexpected),error=>error===failed);
 for(const annual of [undefined,[exportMonthly]]){
  await assert.rejects(prepareRecurringBackup(exportContext,{
   ...exportRead,annual:async()=>annual
  },()=>true,unexpected),/年払いの固定費の取得/);
 }
 for(const monthly of [undefined,[exportAnnual]]){
  await assert.rejects(prepareRecurringBackup(exportContext,{
   ...exportRead,monthly:async()=>monthly,annual:()=>assert.fail('月払いが未取得または不正なのに年払いを読み込んだ')
  },()=>true,unexpected),/月払いの固定費の取得/);
 }
});

test('年払い取得中に家計が切り替わると遅れて届いた取得結果を破棄する',async()=>{
 let current=true,finishAnnual,announceAnnual;
 const annualStarted=new Promise(resolve=>{announceAnnual=resolve});
 const annual=new Promise(resolve=>{finishAnnual=resolve});
 const preparing=prepareRecurringBackup(exportContext,{...exportRead,annual:()=>{
  announceAnnual();
  return annual;
 }},()=>current,()=>assert.fail('以前の家計をシリアライズした'));
 await annualStarted;
 current=false;
 finishAnnual([exportAnnual]);
 await assert.rejects(preparing,/家計や画面が切り替わりました/);
});

import {previewFixedCostRestore,recheckFixedCostRestore} from '../experiments/fixed-cost-restore-preview.mjs';
const restoreFields={name:'架空の固定費',amount:900,day:31,category:'other',active:true};
const restoreMonthly={...restoreFields,id:'monthly'};
const restoreAnnual={...restoreFields,id:'annual',amount:10800,active:false,cycle:'annual',paymentMonth:2};

test('固定費復元の試案では旧形式を月払いに限定し、復元先が未取得なら止める',()=>{
 const legacy=parseLedgerBackup(createLedgerBackup('shared',[],[restoreMonthly],{amount:0,housingSupport:0},'a'));
 const destination={scope:'shared',monthly:[],annual:[restoreAnnual]};
 const before=structuredClone(destination);
 const preview=previewFixedCostRestore(legacy,destination);
 assert.equal(preview.annualCoverage,'unknown');
 assert.deepEqual(preview.additions,[{target:'monthly',id:restoreMonthly.id,record:restoreFields}]);
 assert.deepEqual(preview.conflicts,[]);
 assert.deepEqual(destination,before);
 assert.throws(()=>previewFixedCostRestore(legacy,{...destination,annual:undefined}),/取得が完了/);
 assert.throws(()=>previewFixedCostRestore(legacy,{...destination,scope:'personal'}),/家計が一致/);
});

test('固定費復元の試案は両周期を保持し、再試行で追加候補が重複しない',()=>{
 const backup={format:'futari-ledger-recurring-backup-v2',scope:'personal',fixedCosts:[{...restoreMonthly,cycle:'monthly'},restoreAnnual]};
 const destination={scope:'personal',monthly:[],annual:[]};
 assert.deepEqual(previewFixedCostRestore(backup,destination),{
  scope:'personal',annualCoverage:'included',conflicts:[],
  additions:[
   {target:'monthly',id:restoreMonthly.id,record:restoreFields},
   {target:'annual',id:restoreAnnual.id,record:{...restoreFields,amount:10800,active:false,cycle:'annual',paymentMonth:2}}
  ]
 });
 assert.deepEqual(previewFixedCostRestore(backup,{
  ...destination,monthly:[restoreMonthly],annual:[restoreAnnual]
 }).additions,[]);
});

test('固定費復元の試案は内容・周期の競合があれば追加候補を確定しない',()=>{
 const backup={format:'futari-ledger-recurring-backup-v2',scope:'shared',fixedCosts:[restoreMonthly,restoreAnnual,{...restoreMonthly,id:'new'}]};
 const result=previewFixedCostRestore(backup,{
  scope:'shared',monthly:[{...restoreMonthly,amount:901},{...restoreMonthly,id:restoreAnnual.id}],annual:[]
 });
 assert.deepEqual(result.conflicts,[
  {id:restoreMonthly.id,reason:'different-details'},
  {id:restoreAnnual.id,reason:'different-cycle'}
 ]);
 assert.deepEqual(result.additions,[]);
 assert.throws(()=>previewFixedCostRestore({...backup,fixedCosts:[restoreMonthly,restoreMonthly]},{
  scope:'shared',monthly:[],annual:[]
 }),/同じID/);
});

test('復元確認後に同じIDの予定が追加された場合は同じ内容でも再確認する',async()=>{
 const backup={format:'futari-ledger-recurring-backup-v2',scope:'shared',fixedCosts:[restoreMonthly,restoreAnnual]};
 const destination={scope:'shared',monthly:[],annual:[]};
 const confirmed=previewFixedCostRestore(backup,destination);
 for(const newer of [
  {...destination,annual:[restoreAnnual]},
  {...destination,annual:[{...restoreAnnual,paymentMonth:3}]},
  {...destination,monthly:[{...restoreMonthly,id:restoreAnnual.id}]}
 ]){
  await assert.rejects(recheckFixedCostRestore(backup,confirmed,async()=>newer,()=>true),/復元候補が変わりました/);
 }
 const updated=previewFixedCostRestore(backup,{...destination,annual:[restoreAnnual]});
 assert.deepEqual(updated.additions.map(item=>item.id),[restoreMonthly.id]);
});

test('最新の復元候補が同じ場合だけ確認を引き継ぎ、関係のない更新は許容する',async()=>{
 const backup={format:'futari-ledger-recurring-backup-v2',scope:'shared',fixedCosts:[restoreMonthly,restoreAnnual]};
 const destination={scope:'shared',monthly:[],annual:[]};
 const confirmed=previewFixedCostRestore(backup,destination);
 const latest=await recheckFixedCostRestore(backup,confirmed,async()=>({
  ...destination,monthly:[{...restoreMonthly,id:'unrelated',amount:2000}]
 }),()=>true);
 assert.deepEqual(latest,confirmed);
 const changed={...backup,fixedCosts:[restoreMonthly,{...restoreAnnual,amount:12000}]};
 await assert.rejects(recheckFixedCostRestore(changed,confirmed,async()=>destination,()=>true),/復元候補が変わりました/);
});

test('復元先の取得失敗・取得漏れ・家計の切り替えでは確認を引き継がない',async()=>{
 const backup={format:'futari-ledger-recurring-backup-v2',scope:'shared',fixedCosts:[restoreAnnual]};
 const destination={scope:'shared',monthly:[],annual:[]};
 const confirmed=previewFixedCostRestore(backup,destination);
 const failed=Error('復元先の取得失敗');
 await assert.rejects(recheckFixedCostRestore(backup,confirmed,async()=>{throw failed},()=>true),error=>error===failed);
 await assert.rejects(recheckFixedCostRestore(backup,confirmed,async()=>({
  ...destination,annual:undefined
 }),()=>true),/取得が完了/);
 let current=true,finishRead;
 const deferred=new Promise(resolve=>{finishRead=resolve});
 const pending=recheckFixedCostRestore(backup,confirmed,()=>deferred,()=>current);
 current=false;
 finishRead(destination);
 await assert.rejects(pending,/家計や画面が切り替わりました/);
});

import {transferValuesMatch} from '../public/core.mjs';
test('連携内容の一致は日付・店舗・総額・費目の一致だけを示す',()=>{
 const receipt={date:'2026-12-02',store:'架空店',receiptTotal:36000,category:'furniture'};
 const row={...base,date:receipt.date,store:receipt.store,amount:36000,parts:singleParts('furniture',36000)};
 assert.equal(transferValuesMatch(receipt,row),true);
 for(const change of [{date:'2026-12-01'},{store:'別店舗'},{amount:35999},{parts:singleParts('unknown',36000)},{status:'excluded'},{kind:'refund'}])assert.equal(transferValuesMatch(receipt,{...row,...change}),false);
 const food={date:receipt.date,store:receipt.store,receiptTotal:36000,foodSubtotal:30000};
 assert.equal(transferValuesMatch(food,{...row,parts:{...emptyParts(),food:30000,daily:6000}}),true);
 assert.equal(transferValuesMatch(food,{...row,parts:{...emptyParts(),food:29000,unknown:7000}}),false);
});

import {parseTransferV2,transferLinkKey,sameTransferV2,inspectTransferLink} from '../experiments/ledger-transfer-v2.mjs';
const receiptUuid='12345678-1234-4123-8123-123456789abc';
const newV2={version:2,currency:'JPY',date:'2026-12-02',store:'架空店',receiptTotal:36000,category:'furniture',receiptId:receiptUuid};
const mealV2={version:2,currency:'JPY',date:'2026-12-02',store:'架空店',receiptTotal:36000,foodSubtotal:30000,receiptId:receiptUuid};
const v2Text=(p,prefix='NewLife purchase v2 ')=>p.date+'\n合計 '+p.receiptTotal+'円\n'+prefix+JSON.stringify(p);
test('実験v2: 厳格な形式と会計UUID、v1受信の独立性',()=>{
 const n=parseTransferV2(v2Text(newV2)),m=parseTransferV2(v2Text(mealV2,'MealLife receipt v2 '));
 assert.deepEqual(n,{...newV2,source:'newLife'});
 assert.deepEqual(m,{...mealV2,source:'mealLife'});
 assert.deepEqual(parseTransferV2(v2Text(newV2).replaceAll('\n','\r\n')),n);
 assert.equal(transferLinkKey(n),'newLife_'+receiptUuid);
 assert.notEqual(transferLinkKey(n),transferLinkKey(m));
 assert.throws(()=>parseTransferV2(v2Text(newV2,'NewLife purchase v1 ')));
 assert.throws(()=>parseNewLifePurchase(v2Text(newV2)));
 for(const p of [{...newV2,receiptId:'x'},{...newV2,receiptId:receiptUuid.toUpperCase()},{...newV2,receiptId:receiptUuid.replace('-4123-','-1123-')},{...newV2,version:1},{...newV2,source:'newLife'},{...newV2,category:'food'},{...newV2,date:'2026-02-30'},{...newV2,currency:'USD'},{...newV2,receiptTotal:0},{...newV2,store:'x\nz'}])assert.throws(()=>parseTransferV2(v2Text(p)));
 assert.throws(()=>parseTransferV2(v2Text({...mealV2,foodSubtotal:36001},'MealLife receipt v2 ')));
 assert.throws(()=>parseTransferV2(v2Text(newV2).replace('合計 36000円','合計 1円')));
 assert.throws(()=>parseTransferV2(v2Text(newV2)+' '.repeat(2000)));
});
test('実験v2: 同額別会計・変更・欠落・除外・個人明細を区別する',()=>{
 const n=parseTransferV2(v2Text(newV2));
 const row={...base,id:'linked-row',date:n.date,store:n.store,amount:n.receiptTotal,parts:singleParts('furniture',n.receiptTotal)};
 const link={id:transferLinkKey(n),receipt:n,transactionId:row.id};
 assert.equal(inspectTransferLink(n,null,null),'unlinked');
 assert.equal(inspectTransferLink(n,undefined,null),'review');
 assert.equal(inspectTransferLink(n,link,row),'linked');
 assert.equal(sameTransferV2(n,{...n,store:' 架空店 '}),true);
 const other={...n,receiptId:'12345678-1234-4123-8123-123456789abd'};
 assert.notEqual(transferLinkKey(n),transferLinkKey(other));
 assert.equal(inspectTransferLink(other,link,row),'review');
 assert.equal(inspectTransferLink({...n,receiptTotal:35000},link,row),'review');
 for(const changed of [null,{...row,id:'another'},{...row,status:'excluded'},{...row,store:'別店舗'},{...row,date:'2026-12-01'},{...row,parts:singleParts('unknown',36000)},{...row,ownerUid:'sample'}])assert.equal(inspectTransferLink(n,link,changed),'review');
 assert.equal(inspectTransferLink(n,{...link,receipt:{...n,extra:true}},row),'review');
});

import {createLinkedBackup,parseLinkedBackup} from '../experiments/linked-backup-v2.mjs';
test('実験v2バックアップ: 双方向の会計参照を保持し、変更済み明細を要確認として残す',()=>{
 const receipt=parseTransferV2(v2Text(newV2)),id=transferLinkKey(receipt);
 const row={...base,id:'backup-row',date:receipt.date,store:receipt.store,amount:receipt.receiptTotal,parts:singleParts('furniture',receipt.receiptTotal)};
 const link={id,transactionId:row.id,receipt},lock={id:row.id,linkId:id};
 const make=rows=>createLedgerBackup('shared',rows,[],{amount:0,housingSupport:0},'a');
 const text=createLinkedBackup(make([row]),[link],[lock]);
 const result=parseLinkedBackup(text);
 assert.deepEqual(result.backup.links,[link]);assert.deepEqual(result.backup.locks,[lock]);assert.deepEqual(result.reviewLinkIds,[]);
 assert.deepEqual(result.backup.ledger,parseLedgerBackup(make([row])));
 for(const changed of [{...row,status:'excluded'},{...row,store:'別店舗'},{...row,parts:singleParts('unknown',row.amount)}]){
  const saved=parseLinkedBackup(createLinkedBackup(make([changed]),[link],[lock]));
  assert.deepEqual(saved.reviewLinkIds,[id]);assert.deepEqual(saved.backup.links,[link]);
 }
 // Existing v1 reader is intentionally unchanged; no assumption that v1 means zero links.
 assert.throws(()=>parseLinkedBackup(make([row])));assert.throws(()=>parseLedgerBackup(text));
 const otherReceipt={...receipt,receiptId:'12345678-1234-4123-8123-123456789abd'},other={...link,id:transferLinkKey(otherReceipt),receipt:otherReceipt};
 for(const changes of [
  {links:[link,link],locks:[lock,lock]},
  {links:[link,other],locks:[lock,{id:row.id,linkId:other.id}]},
  {locks:[]},{links:[]},{locks:[{...lock,linkId:'missing'}]},
  {links:[{...link,transactionId:'missing'}]},{links:[{...link,id:'bad'}]},
  {links:[{...link,createdBy:'private-uid'}]},{locks:[{...lock,createdAt:0}]},
  {ledger:{...result.backup.ledger,scope:'personal'}},
 ])assert.throws(()=>parseLinkedBackup(JSON.stringify({...result.backup,...changes})));
 const held={...link,reviewHold:{reason:'wrong-receipt',at:'2026-12-04T07:00:00.000Z'}};
 const heldBackup=parseLinkedBackup(createLinkedBackup(make([row]),[held],[lock]));
 assert.deepEqual(heldBackup.backup.links,[held]);assert.deepEqual(heldBackup.reviewLinkIds,[id]);
 for(const reviewHold of [null,{reason:'bad',at:held.reviewHold.at},{reason:'other',at:'invalid'},{...held.reviewHold,by:'private-uid'}])assert.throws(()=>createLinkedBackup(make([row]),[{...link,reviewHold}],[lock]));
 assert.throws(()=>createLinkedBackup(make([]),[link],[lock]));
 assert.throws(()=>createLinkedBackup(createLedgerBackup('personal',[{...row,source:'manual',ownerUid:'a',visibility:'private'}],[],{amount:0,housingSupport:0},'a'),[],[]));
});

test('同じ検索条件を複数明細に使い、金額・日付・店舗・費目を判定する',()=>{
 const row=(id,day,store,amount,category)=>({...base,id,date:'2026-12-'+day,store,amount,parts:singleParts(category,amount)});
 const items=[row('early','02','西友',4200,'food'),row('late','20','西友',4200,'food'),row('daily','20','西友',4200,'daily'),row('other','20','ローソン 100',4200,'food'),row('otherSum','20','西友',420,'food'),row('refund','20','西友',-500,'food')];
 const cases=[
  ['',items.map(r=>r.id)],
  ['12/2',['early']],
  ['１２月２０日 西友 ￥４，２００ 食費',['late']],
  ['2026/12/20 4,200円',['late','daily','other']],
  ['2025/12/20',[]],
  ['4,200円',['early','late','daily','other']],
  ['-500円',['refund']],
  ['西友 420円 4,200円',[]],
  ['ローソン 100',['other']]
 ];
 for(const [query,expected] of cases)assert.deepEqual(items.filter(ledgerSearchPredicate(query)).map(r=>r.id),expected,query);
});

test('日付や金額だけで判定できる場合は店舗・メモ・費目の検索用テキストを組み立てない',()=>{
 let reads=0;
 const row={...base,get store(){reads++;return '西友'},get note(){reads++;return ''}};
 assert.equal(ledgerSearchPredicate('11/24 4,200円')(row),true);
 assert.equal(ledgerSearchPredicate('11/2 西友')(row),false);
 assert.equal(reads,0);
 assert.equal(ledgerSearchPredicate('11/24 西友')(row),true);
 assert.equal(reads,2);
});

test('同じ店舗の固定費が複数あっても照合順は変えず、取引を店舗ごとに一度だけ分類する',()=>{
 const plan=(id,name,day,amount)=>({id,name,day,amount,category:'utilities',active:true});
 const row=(id,day,amount,extra={})=>({...base,id,date:'2026-12-'+day,store:'架空 Ａガス',amount,parts:singleParts('utilities',amount),...extra});
 let reads=0;
 const rows=[
  row('late','26',810),row('exact-late','24',900),row('exact-early','07',900),row('early','03',820),
  row('excluded','02',900,{status:'excluded'}),row('refund','03',-900,{kind:'refund'}),
  row('other-month','20',900,{date:'2026-11-20'}),row('other-store','03',900,{store:'別のガス'})
 ];
 for(const r of rows){const value=r.store;Object.defineProperty(r,'store',{enumerable:true,get(){reads++;return value}})}
 const result=fixedSummary([plan('early','架空 aガス',3,1000),plan('exact','架空 Ａガス',15,900),plan('late','架空 Aガス',26,1000)],rows,'2026-12');
 assert.deepEqual(result.items.map(p=>[p.id,p.matches.map(r=>r.id),p.references.map(r=>r.id)]),[
  ['early',[],['early','exact-early','exact-late']],
  ['exact',['exact-late','exact-early'],[]],
  ['late',[],['late','exact-late','exact-early']]
 ]);
 assert.equal(reads,5);
});

import {classifyPersonalMail,previewPersonalNotice} from '../experiments/personal-mail-routing.mjs';
test('仮メール宛先の完全一致と送信者・件名・カード識別が揃うときだけ個人プレビュー',()=>{
 const config={personalAlias:'private@example.invalid',sharedAliases:['shared@example.invalid'],allowedSenders:['notice@card.example.invalid'],subjectText:'利用通知',expectedCard:'架空カード個人'};
 const header=(to='private@example.invalid',from='notice@card.example.invalid',subject='利用通知')=>[{name:'To',value:to},{name:'From',value:from},{name:'Subject',value:subject}];
 const check=(h,c=config,card='架空カード個人')=>classifyPersonalMail(h,c,card);
 assert.equal(check(header('名前 <PRIVATE@example.invalid>')),'personal-preview');
 assert.equal(check(header('shared@example.invalid')),'shared-excluded');
 assert.equal(check(header('private@example.invalid.other.invalid')),'recipient-mismatch');
 assert.equal(check(header('private@example.invalid, shared@example.invalid')),'unverified');
 assert.equal(check(header('private@example.invalid','relay@apple.example.invalid')),'sender-mismatch');
 assert.equal(check(header('private@example.invalid','notice@card.example.invalid','本人確認')),'subject-mismatch');
 assert.equal(check(header(),config,'架空カード個人追加'),'card-mismatch');
 assert.equal(check(header(),{...config,sharedAliases:[]}),'invalid-config');
 assert.equal(check(header(),{...config,sharedAliases:['PRIVATE@example.invalid']}),'invalid-config');
 assert.equal(check(header().concat({name:'to',value:'shared@example.invalid'})),'unverified');
 assert.equal(check(header('receiver@gmail.example.invalid').concat({name:'X-Original-To',value:config.personalAlias})),'recipient-mismatch');
 assert.equal(check(header('receiver@gmail.example.invalid').concat({name:'Delivered-To',value:config.personalAlias})),'recipient-mismatch');
});

test('個人通知プレビューは既存金額解析を再利用し、宛先・カード・件名不一致を拒否する',()=>{
 const config={personalAlias:'private@example.invalid',sharedAliases:['shared@example.invalid'],allowedSenders:['notice@card.example.invalid'],subjectText:'利用通知',expectedCard:'Olive'};
 const headers=[{name:'To',value:config.personalAlias},{name:'From',value:config.allowedSenders[0]},{name:'Subject',value:config.subjectText}];
 let calls=0;
 const check=(body=notice,h=headers)=>previewPersonalNotice(h,body,config,(text,card)=>{calls++;return parse(text,card)});
 const candidate=check();
 assert.deepEqual(candidate,{status:'personal-preview',candidate:{date:'2026-11-24',store:'西友',amount:4200}});
 assert.equal(calls,1);
 assert.equal(check(notice.replace('Olive','Olive共通')).status,'card-mismatch');
 assert.equal(check(notice+'\nカード名：Olive').status,'card-mismatch');
 assert.equal(check(notice,headers.map(h=>h.name==='Subject'?{...h,value:'利用通知 本人確認'}:h)).status,'subject-mismatch');
 assert.equal(check(notice,headers.map(h=>h.name==='To'?{...h,value:config.sharedAliases[0]}:h)).status,'shared-excluded');
 assert.equal(check(notice+'\n認証コード：123456').status,'unsupported-notice');
 assert.equal(check(notice+'\n取引区分：取消').status,'unsupported-notice');
 assert.equal(check(notice.replace('◇利用取引：買物\n','')).status,'unsupported-notice');
 assert.equal(calls,1);
 assert.equal(check(notice+'\n利用金額：100円').status,'unsupported-notice');
 assert.equal(calls,2);
});

import {buildPersonalMailPreview} from '../scripts/build-personal-mail-preview.mjs';
test('個人専用Gmailプレビューは共通解析器を再利用し、DB権限やトリガーなしで件数だけ返す',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const code=read('../gas-personal/Code.gs');
 assert.equal(code,buildPersonalMailPreview(read('../gas/Code.gs'),read('../experiments/personal-mail-routing.mjs')));
 assert.deepEqual(JSON.parse(read('../gas-personal/appsscript.json')).oauthScopes,['https://www.googleapis.com/auth/gmail.readonly']);
 const props={PERSONAL_RECIPIENT:'personal@example.invalid',SHARED_RECIPIENTS:'shared@example.invalid',ALLOWED_SENDERS:'notice@example.invalid',SUBJECT_TEXT:'利用通知',CARD_TEXT:'Olive'};
 const calls=[],logs=[];
 const message=(id,format)=>{
  calls.push([id,format]);
  const headers=[{name:'To',value:id==='shared'?'shared@example.invalid':props.PERSONAL_RECIPIENT},{name:'From',value:props.ALLOWED_SENDERS},{name:'Subject',value:props.SUBJECT_TEXT}];
  return {payload:{headers,mimeType:'text/plain',body:{data:Buffer.from(id==='bad'?notice+'\n認証コード：123456':notice).toString('base64url')}}};
 };
 const sandbox=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:key=>props[key]})},
  Gmail:{Users:{Messages:{list:(owner,args)=>{assert.equal(owner,'me');assert.equal(args.q,'label:personal-card newer_than:30d');assert.equal(args.maxResults,30);return {messages:[{id:'good'},{id:'shared'},{id:'bad'}],nextPageToken:'more'}},get:(_,id,args)=>message(id,args.format)}}},
  Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')})},
  console:{log:s=>logs.push(s)}});
 vm.runInContext(code,sandbox);
 assert.deepEqual(JSON.parse(JSON.stringify(sandbox.previewPersonalImport())),{checked:3,candidates:1,excluded:1,unsupported:1,truncated:true});
 assert.deepEqual(calls,[['good','metadata'],['good','full'],['shared','metadata'],['bad','metadata'],['bad','full']]);
 assert.deepEqual(logs,['{"checked":3,"candidates":1,"excluded":1,"unsupported":1,"truncated":true}']);
 props.SHARED_RECIPIENTS=props.PERSONAL_RECIPIENT;
 assert.throws(()=>sandbox.previewPersonalImport(),/必須プロパティ/);
 assert.equal(calls.length,5);
});

import {buildPersonalNoticeDraft} from '../scripts/build-personal-mail-preview.mjs';
import {personalNoticeDraft} from '../public/personal-notice-draft.mjs';
test('個人通知の入力補助は共通解析器から生成し、買物通知だけを候補にする',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 assert.equal(read('../public/personal-notice-draft.mjs'),buildPersonalNoticeDraft(read('../gas/Code.gs')));
 const notice='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/04\n利用店名：架空店舗\n利用金額：1,234円';
 assert.deepEqual(personalNoticeDraft(notice),{date:'2026-12-04',store:'架空店舗',amount:1234});
 for(const bad of [notice+'\n認証コード：123456',notice+'\n利用金額：999円',notice.replace('買物','取消'),notice.replace('2026/12/04','2026/02/30')])assert.throws(()=>personalNoticeDraft(bad));
});

import {buildPersonalMailSync} from '../scripts/build-personal-mail-preview.mjs';
import {createHash} from 'node:crypto';
test('管理権限の個人同期は対象本人だけにcreate-only書込みを行い重複を上書きしない',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),code=read('../gas-personal-sync/Code.gs');
 assert.equal(code,buildPersonalMailSync(read('../gas/Code.gs'),read('../experiments/personal-mail-routing.mjs')));
 const props={OWNER_UID:'a',START_DATE:'2026-11-01',PERSONAL_RECIPIENT:'personal@example.invalid'};
 const calls=[],stored=new Map(),logs=[];let profile=props.PERSONAL_RECIPIENT,enabled=true;
 const message=(id,format)=>{
  const headers=[{name:'To',value:id==='shared'?'shared@example.invalid':props.PERSONAL_RECIPIENT},{name:'From',value:id==='bank'?'SMBC_kakunin@dn.smbc.co.jp':id==='fake'?'notice@vpass.ne.jp.example.invalid':'statement@vpass.ne.jp'},{name:'Subject',value:id==='otp'?'ご利用通知 本人確認':id==='bank'?'振込入金通知':id==='othercard'?'カードご利用通知':'ご利用のお知らせ【三井住友カード】'},{name:'Message-ID',value:'<'+id+'> '}];
  return {payload:{headers,mimeType:'text/plain',body:{data:Buffer.from(id==='bad'?notice+'\n認証コード：123456':id==='othercard'?notice.replace('Olive','別カード'):notice).toString('base64url')}}};
 };
 const sandbox=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-04T12:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v}})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
  Gmail:{Users:{getProfile:()=>({emailAddress:profile}),Messages:{list:(_,args)=>{assert.match(args.q,/from:vpass\.ne\.jp/);assert.ok(!args.q.includes('label:'));return {messages:['good','shared','bad','bank','fake','otp','othercard'].map(id=>({id}))}},get:(_,id,args)=>{if(['bank','shared','fake','otp'].includes(id))assert.equal(args.format,'metadata');return message(id,args.format)}}}},
  Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},
  ScriptApp:{getOAuthToken:()=> 'test-only'},UrlFetchApp:{fetch:(url,opt)=>{calls.push([url,opt.method]);const response=(code,data)=>({getResponseCode:()=>code,getContentText:()=>JSON.stringify(data)});if(url.endsWith('/members/a')&&opt.method==='get')return response(200,{fields:{enabled:{booleanValue:enabled}}});assert.match(url,/\/personalTransactions\?documentId=personal_mail_[a-f0-9]{64}$/);assert.equal(opt.method,'post');if(stored.has(url))return response(409,{});stored.set(url,JSON.parse(opt.payload).fields);return response(200,{})}},console:{log:s=>logs.push(s)}});
 vm.runInContext(code,sandbox);
 assert.throws(()=>sandbox.syncPersonalMail(),/無効/);assert.equal(calls.length,0);
 props.ENABLE_PERSONAL_SYNC='YES';profile='wrong@example.invalid';assert.throws(()=>sandbox.syncPersonalMail(),/一致/);assert.equal(calls.length,0);
 profile=props.PERSONAL_RECIPIENT;enabled=false;assert.throws(()=>sandbox.syncPersonalMail(),/有効/);assert.equal(stored.size,0);
 enabled=true;const result=()=>JSON.parse(JSON.stringify(sandbox.syncPersonalMail()));
 const before=calls.length;assert.deepEqual(JSON.parse(JSON.stringify(sandbox.previewPersonalImport())),{checked:7,candidates:2,bankReview:1,excluded:3,unsupported:1,truncated:false});assert.equal(calls.length,before);
 assert.deepEqual(result(),{checked:7,added:2,duplicate:0,excluded:3,bankReview:1,unsupported:1});const v=[...stored.values()][0];
 assert.equal(v.ownerUid.stringValue,'a');assert.equal(v.visibility.stringValue,'shared');assert.equal(v.source.stringValue,'mail');assert.equal(v.parts.mapValue.fields.unknown.integerValue,'4200');
 assert.deepEqual(result(),{checked:7,added:0,duplicate:2,excluded:3,bankReview:1,unsupported:1});assert.equal(stored.size,2);assert.equal(logs.length,3);
});
test('本人のメール由来明細も個人JSONバックアップで保持できる',()=>{
 const row={...base,id:'personal-mail-test',ownerUid:'a',visibility:'private',source:'mail'};
 assert.equal(parseLedgerBackup(createLedgerBackup('personal',[row],[],{amount:0,housingSupport:0},'a')).transactions[0].source,'mail');
});

test('共用GASは500件超過時に明細を取得・登録せず、開始日も検証する',()=>{
 const props={PROJECT_ID:'test-project',MAIL_QUERY:'label:card',ALLOWED_SENDERS:'notice@example.invalid',SUBJECT_TEXT:'利用通知',CARD_TEXT:'Olive',START_DATE:'2026-11-01'};
 let pages=0,gets=0,writes=0;
 const ctx=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-04T12:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:()=>{throw Error('cursor advanced')}})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},Gmail:{Users:{Messages:{list:()=>{pages++;return {messages:Array.from({length:100},(_,i)=>({id:pages+'-'+i})),nextPageToken:String(pages)}},get:()=>{gets++;throw Error('unexpected get')}}}},ScriptApp:{getOAuthToken:()=> 'test'},UrlFetchApp:{fetch:(url,opt)=>{assert.match(url,/sync\/status/);assert.equal(opt.method,'patch');writes++;return {getResponseCode:()=>200,getContentText:()=> '{}'}}},console:{log:()=>{}}});
 vm.runInContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8'),ctx);
 assert.throws(()=>ctx.syncMail(),/500件超/);assert.equal(pages,6);assert.equal(gets,0);assert.equal(writes,1);
 props.START_DATE='2026-02-30';assert.throws(()=>ctx.previewImport(),/開始日/);assert.equal(pages,6);
 props.START_DATE='2026-11-01';props.LAST_SUCCESS_MS='invalid';assert.throws(()=>ctx.previewImport(),/同期時刻/);assert.equal(pages,6);
});

test('共用専用受信箱は旧設定不要、宛先不一致と銀行通知の本文取得を拒否する',()=>{
 const props={SHARED_RECIPIENT:'shared@example.invalid',START_DATE:'2026-11-01'};
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},Gmail:{Users:{getProfile:()=>({emailAddress:'shared@example.invalid'})}}});
 vm.runInContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8'),ctx);
 const c=ctx.config();assert.equal(c.project,'futarikakeibo-f281b');
 const m=(to,from,subject)=>({payload:{headers:[{name:'To',value:to},{name:'From',value:from},{name:'Subject',value:subject}]}});
 assert.equal(ctx.sharedNoticeType(m(props.SHARED_RECIPIENT,'notice@vpass.ne.jp','ご利用通知'),c),'card');
 assert.equal(ctx.sharedNoticeType(m('personal@example.invalid','notice@vpass.ne.jp','ご利用通知'),c),'excluded');
 assert.equal(ctx.sharedNoticeType(m(props.SHARED_RECIPIENT,'smbc_kakunin@dn.smbc.co.jp','振込入金通知'),c),'bank-review');
 assert.equal(ctx.sharedNoticeType(m(props.SHARED_RECIPIENT,'notice@vpass.ne.jp.example.invalid','ご利用通知'),c),'excluded');
 assert.equal(ctx.sharedNoticeType(m(props.SHARED_RECIPIENT,'notice@vpass.ne.jp','ご利用通知 本人確認'),c),'excluded');
 props.SHARED_RECIPIENT='personal@example.invalid';assert.throws(()=>ctx.config(),/共用専用Gmail/);
});

test('銀行通知は公式件名と送信元・宛先の組で分類し、金額と日付だけを抽出する',()=>{
 const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8'),ctx);
 const alias='shared@example.invalid',headers=(s,from='SMBC_kakunin@dn.smbc.co.jp',to=alias)=>[{name:'To',value:to},{name:'From',value:from},{name:'Subject',value:'〖三井住友銀行〗'+s}];
 for(const [s,k] of [['振込入金のお知らせ','incoming'],['口座出金通知のお知らせ','outgoing'],['口座引き落としの事前お知らせ','debitPlanned'],['口座引き落とし未済のお知らせ','debitFailed']])assert.equal(ctx.bankNoticeKind(headers(s),alias),k);
 assert.equal(ctx.bankNoticeKind(headers('振込受付完了のお知らせ','SMBC_service@dn.smbc.co.jp'),alias),'transferReceipt');
 assert.equal(ctx.bankNoticeKind(headers('振込受付完了のお知らせ'),alias),'unknown');
 assert.equal(ctx.bankNoticeKind(headers('振込入金のお知らせ','SMBC_kakunin@dn.smbc.co.jp.evil.example'),alias),'excluded');
 assert.equal(ctx.bankNoticeKind(headers('振込入金のお知らせ',undefined,'personal@example.invalid'),alias),'excluded');
 assert.equal(ctx.bankNoticeKind(headers('認証コードのお知らせ'),alias),'excluded');
 assert.equal(ctx.bankNoticeKind(headers('constructor'),alias),'unknown');
 const incoming='入金口座：架空口座1234567\n入金日：2026年12月4日\n金額：12,345円\n内容：振込 架空依頼人';
 const plainResult=(k,s)=>JSON.parse(JSON.stringify(ctx.bankNoticeDetails(k,s)));
 assert.deepEqual(plainResult('incoming',incoming),{kind:'incoming',date:'2026-12-04',amounts:[12345]});
 assert.deepEqual(plainResult('outgoing','出金日：2026年12月4日\n出金額：1,000円\n内容：カード'),{kind:'outgoing',date:'2026-12-04',amounts:[1000]});
 assert.deepEqual(plainResult('debitPlanned','口座引落予定日：2026年12月7日\n引落金額：1,000円\n内容：架空カード\n引落金額：2,000円\n内容：架空電話'),{kind:'debitPlanned',date:'2026-12-07',amounts:[1000,2000]});
 assert.deepEqual(plainResult('debitFailed','口座引落日：2026年12月4日\n引落金額：1,000円\n再引落日：2026年12月7日'),{kind:'debitFailed',date:'2026-12-04',amounts:[1000]});
 for(const bad of ['入金がありました',incoming+'\n金額：1円',incoming.replace('12月4日','2月30日'),incoming.replace('12,345円','12,34円'),incoming+'\n認証コード：123456'])assert.equal(ctx.bankNoticeDetails('incoming',bad),null);
 assert.equal(ctx.bankNoticeDetails('transferReceipt',incoming),null);
});
test('共用・個人の銀行プレビューは同一解析器で件数のみ返し、DB書込やカーソル更新なし',()=>{
 for(const mode of ['shared','personal']){
  const alias=mode+'@example.invalid',props={SHARED_RECIPIENT:alias,PERSONAL_RECIPIENT:alias,OWNER_UID:'a',START_DATE:'2026-12-01',ENABLE_PERSONAL_SYNC:'NO'};
  const logs=[],gets=[];
  const ctx=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-05T00:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:()=>{throw Error('unexpected write')}})},Gmail:{Users:{getProfile:()=>({emailAddress:alias}),Messages:{list:(_,args)=>{assert.match(args.q,/from:smbc_service@dn.smbc.co.jp/);return {messages:['good','receipt','unknown','other','missing'].map(id=>({id}))}},get:(_,id,args)=>{gets.push([id,args.format]);const subject={good:'振込入金のお知らせ',receipt:'振込受付完了のお知らせ',unknown:'別の通知',other:'振込入金のお知らせ',missing:'口座出金通知のお知らせ'}[id];const headers=[{name:'To',value:id==='other'?'wrong@example.invalid':alias},{name:'From',value:id==='receipt'?'SMBC_service@dn.smbc.co.jp':'SMBC_kakunin@dn.smbc.co.jp'},{name:'Subject',value:'【三井住友銀行】'+subject}];return {payload:{headers,mimeType:'text/plain',body:{data:Buffer.from(id==='good'?'入金日：2026年12月4日\n金額：1,234円\n入金口座：秘密の架空番号':'詳細なし').toString('base64url')}}}}}}},Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')})},console:{log:s=>logs.push(s)}});
  vm.runInContext(readFileSync(new URL(mode==='shared'?'../gas/Code.gs':'../gas-personal-sync/Code.gs',import.meta.url),'utf8'),ctx);
  const result=JSON.parse(JSON.stringify(ctx.previewBankNotices()));
  assert.deepEqual(result,{checked:5,incoming:1,outgoing:1,debitPlanned:0,debitFailed:0,transferReceipt:1,unknown:1,excluded:1,detailsAvailable:1,detailsMissing:1,truncated:false});
  assert.deepEqual(gets.filter(x=>x[1]==='full').map(x=>x[0]),['good','missing']);assert.deepEqual(logs,[JSON.stringify(result)]);
 }
});

import {validateBankCandidate,bankCandidateMatches,bankCandidateDraft} from '../public/bank-candidates.mjs';
test('銀行通知候補は明示確認前に取引に変換せず、収入・支出・振替・精算を区別する',()=>{
 const row={id:'bank_'+'a'.repeat(64),scope:'personal',ownerUid:'a',kind:'incoming',date:'2026-12-04',amount:4200,review:'unreviewed'};
 const confirm={confirmedActual:true,store:'架空銀行',kind:'income'};
 assert.equal(validateBankCandidate(row),row);
 const {draft}=bankCandidateDraft(row,confirm,'personal','a');assert.equal(draft.visibility,'shared');assert.equal(draft.source,'manual');assert.equal(draft.kind,'income');assert.deepEqual(draft.parts,emptyParts());
 const out={...row,kind:'outgoing'};
 for(const kind of ['transfer','contribution','settlement'])assert.deepEqual(bankCandidateDraft(out,{...confirm,kind},'personal','a').draft.parts,emptyParts());
 assert.equal(bankCandidateDraft(out,{...confirm,kind:'expense'},'personal','a').draft.parts.unknown,4200);
 assert.deepEqual(bankCandidateDraft(out,{...confirm,kind:'expense',category:'utilities'},'personal','a').draft.parts,singleParts('utilities',4200));
 for(const category of ['invalid','constructor','__proto__'])assert.throws(()=>bankCandidateDraft(out,{...confirm,kind:'expense',category},'personal','a'),/費目/);
 assert.deepEqual(bankCandidateDraft(out,{...confirm,kind:'settlement',category:'utilities'},'personal','a').draft.parts,emptyParts());
 for(const bad of [{...row,kind:'debitPlanned'},{...row,kind:'debitFailed'},{...row,kind:'transferReceipt'},{...row,review:'registered'},{...row,date:'2026-02-30'}])assert.throws(()=>bankCandidateDraft(bad,confirm,'personal','a'));
 assert.throws(()=>bankCandidateDraft(row,{...confirm,confirmedActual:false},'personal','a'));
 assert.throws(()=>bankCandidateDraft(row,confirm,'personal','b'));assert.throws(()=>bankCandidateDraft(row,confirm,'shared','a'));
 const rows=[{...draft,id:'same'},{...draft,id:'card',kind:'expense',paymentMethod:'card'},{...draft,id:'other',ownerUid:'b'},{...draft,id:'late',date:'2026-12-08'},{...draft,id:'excluded',status:'excluded'}];
 assert.deepEqual(bankCandidateMatches(row,rows,'personal','a').map(r=>r.id),['same','card']);
 assert.deepEqual(totals([]),totals([ {...draft,status:'excluded'} ]));
});

test('銀行候補同期は独立パスにcreate-onlyで保存し、再実行・異常終了・権限不一致から保護する',()=>{
 for(const scope of ['shared','personal']){
  const alias=scope+'@example.invalid',props={SHARED_RECIPIENT:alias,PERSONAL_RECIPIENT:alias,OWNER_UID:'a',START_DATE:'2026-12-01',ENABLE_PERSONAL_SYNC:'NO',LAST_SUCCESS_MS:'123'};
  const logs=[],records=new Map(),requests=[];let profile=alias,memberEnabled=true,fail=false,limit=false;
  const subjects={good:'振込入金のお知らせ',planned:'口座引き落としの事前お知らせ',receipt:'振込受付完了のお知らせ',unknown:'別通知',wrong:'振込入金のお知らせ',missing:'口座出金通知のお知らせ'};
  const bodies={good:'入金日：2026年12月4日\n金額：1,234円\n入金口座：架空番号',planned:'口座引落予定日：2026年12月7日\n引落金額：500円\n引落金額：500円',missing:'詳細なし'};
  const response=(code,data={})=>({getResponseCode:()=>code,getContentText:()=>JSON.stringify(data)});
  const ctx=vm.createContext({
   Date:class extends Date{static now(){return Date.parse('2026-12-05T00:00:00Z')}},
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v}})},
   LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
   Gmail:{Users:{getProfile:()=>({emailAddress:profile}),Messages:{
    list:()=>({messages:(limit?Array.from({length:501},(_,i)=>String(i)):Object.keys(subjects)).map(id=>({id}))}),
    get:(_,id,args)=>{
     if(['receipt','unknown','wrong'].includes(id))assert.equal(args.format,'metadata');
     const headers=[{name:'To',value:id==='wrong'?'other@example.invalid':alias},{name:'From',value:id==='receipt'?'SMBC_service@dn.smbc.co.jp':'SMBC_kakunin@dn.smbc.co.jp'},{name:'Subject',value:'【三井住友銀行】'+subjects[id]},{name:'Message-ID',value:'<'+id+'>'}];
     return {payload:{headers,mimeType:'text/plain',body:{data:Buffer.from(bodies[id]||'').toString('base64url')}}};
    }
   }}},
   Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:v=>({getDataAsString:()=>v.toString('utf8')}),computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},
   ScriptApp:{getOAuthToken:()=> 'test-only'},
   UrlFetchApp:{fetch:(url,opt)=>{
    requests.push([url,opt.method]);
    if(url.endsWith('/members/a'))return response(200,{fields:{enabled:{booleanValue:memberEnabled}}});
    assert.match(url,scope==='personal'?/\/personalSettings\/a\/bankCandidates\?documentId=bank_[a-f0-9]{64}$/:/\/documents\/bankCandidates\?documentId=bank_[a-f0-9]{64}$/);
    assert.equal(opt.method,'post');
    if(fail)return response(503);
    if(records.has(url))return response(409);
    records.set(url,JSON.parse(opt.payload).fields);return response(200);
   }},
   console:{log:s=>logs.push(s)}
  });
  vm.runInContext(readFileSync(new URL(scope==='shared'?'../gas/Code.gs':'../gas-personal-sync/Code.gs',import.meta.url),'utf8'),ctx);
  const run=()=>JSON.parse(JSON.stringify(ctx.syncBankCandidates()));
  if(scope==='personal'){
   assert.throws(run,/無効/);assert.equal(requests.length,0);
   props.ENABLE_PERSONAL_SYNC='YES';memberEnabled=false;assert.throws(run,/有効なメンバー/);memberEnabled=true;
  }
  profile='wrong@example.invalid';assert.throws(run,/Gmail/);profile=alias;
  limit=true;assert.throws(run,/500件超/);limit=false;assert.equal(records.size,0);
  fail=true;assert.throws(run,/503/);fail=false;assert.ok(!Object.keys(props).some(k=>k.startsWith('BANK_LAST_')));
  assert.deepEqual(run(),{checked:6,added:3,duplicate:0,excluded:2,missingDetails:1,receipt:1});
  assert.equal(records.size,3);
  const first=[...records.values()][0];
  assert.equal(first.scope.stringValue,scope);assert.equal(first.review.stringValue,'unreviewed');assert.equal(first.amount.integerValue,'1234');
  assert.equal(Boolean(first.ownerUid),scope==='personal');if(first.ownerUid)assert.equal(first.ownerUid.stringValue,'a');
  first.review.stringValue='registered';
  assert.deepEqual(run(),{checked:6,added:0,duplicate:3,excluded:2,missingDetails:1,receipt:1});
  assert.equal(first.review.stringValue,'registered');assert.equal(props.LAST_SUCCESS_MS,'123');
  assert.equal(logs.length,2);assert.ok(logs.every(s=>!s.includes(alias)&&!s.includes('1234')&&!s.includes('架空')));
  assert.equal(Object.keys(props).filter(k=>k.startsWith('BANK_LAST_')).length,1);
 }
});

test('専用GASは両方の手動同期後だけ統合トリガーを作成し、片方の失敗も独立して扱う',()=>{
 for(const scope of ['shared','personal']){
  const alias=scope+'@example.invalid',now=Date.parse('2026-12-05T01:00:00Z'),props={SHARED_RECIPIENT:alias,PERSONAL_RECIPIENT:alias,OWNER_UID:'a',START_DATE:'2026-12-01',ENABLE_PERSONAL_SYNC:'NO',LAST_SUCCESS_MS:String(now-1000)};
  const legacy=scope==='personal'?'syncPersonalMail':'syncMail',logs=[],calls=[],triggers=[];
  const trigger=name=>({getHandlerFunction:()=>name});
  const ctx=vm.createContext({Date:class extends Date{static now(){return now}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},Gmail:{Users:{getProfile:()=>({emailAddress:alias})}},Utilities:{computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},ScriptApp:{getProjectTriggers:()=>[...triggers],deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),newTrigger:name=>({timeBased:()=>({everyMinutes:n=>({create:()=>{assert.equal(n,30);triggers.push(trigger(name))}})})})},console:{log:s=>logs.push(s)}});
  vm.runInContext(readFileSync(new URL(scope==='shared'?'../gas/Code.gs':'../gas-personal-sync/Code.gs',import.meta.url),'utf8'),ctx);
  ctx[legacy]=()=>{calls.push('card');return 'ok'};
  ctx.syncBankCandidates=()=>{calls.push('bank');return {}};
  if(scope==='personal'){assert.throws(()=>ctx.syncAllMail(),/無効/);assert.throws(()=>ctx.installCombinedTrigger(),/無効/);assert.equal(calls.length,0);props.ENABLE_PERSONAL_SYNC='YES'}
  const c=scope==='personal'?ctx.personalSyncConfig():ctx.config();
  const key=scope==='personal'?ctx.personalCursor(c):ctx.sharedCardCursor(c);
  if(scope==='shared'){assert.notEqual(key,'LAST_SUCCESS_MS');assert.notEqual(key,ctx.sharedCardCursor({...c,start:'2026-12-02'}));assert.equal(ctx.sharedCardCursor({}),'LAST_SUCCESS_MS')}
  const bankKey=ctx.bankCursorKey(c,scope,alias);
  assert.throws(()=>ctx.installCombinedTrigger(),/手動同期/);props[key]=String(now);assert.throws(()=>ctx.installCombinedTrigger(),/手動同期/);
  props[bankKey]=String(now);
  triggers.push(trigger('unrelated'),trigger(legacy));assert.throws(()=>ctx.installCombinedTrigger(),/旧同期/);
  ctx.stopCombinedTrigger();assert.deepEqual(triggers.map(t=>t.getHandlerFunction()),['unrelated']);
  assert.equal(ctx.installCombinedTrigger(),'installed');assert.equal(ctx.installCombinedTrigger(),'already-installed');assert.equal(calls.length,0);
  assert.deepEqual(triggers.map(t=>t.getHandlerFunction()),['unrelated','syncAllMail']);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.syncAllMail())),{card:'ok',bank:'ok'});assert.deepEqual(calls,['card','bank']);
  ctx[legacy]=()=>{calls.push('card-failed');throw Error('secret body')};
  assert.throws(()=>ctx.syncAllMail(),/一部に失敗/);assert.deepEqual(calls.slice(-2),['card-failed','bank']);assert.ok(!logs.join('').includes('secret body'));
  ctx[legacy]=()=>undefined;assert.throws(()=>ctx.syncAllMail(),/一部に失敗/);
  ctx[scope==='personal'?'stopPersonalTrigger':'stopTrigger']();assert.deepEqual(triggers.map(t=>t.getHandlerFunction()),['unrelated']);
 }
});


test('レシートの商品候補から明示された送料・手数料と不正な金額を除外する',()=>{
 const text=['送料 550円','決 済 手 数 料 110円','配送料: ￥330','配送費（税込） 220円','手数料 ¥110','豆腐 12.5円','豆腐 1,20円','豆腐 98円','牛乳 200ml 198円','送料込み洗剤 420円'].join('\n');
 assert.deepEqual(receiptItems(text),[{name:'豆腐',amount:98,category:'food'},{name:'牛乳 200ml',amount:198,category:'food'},{name:'送料込み洗剤',amount:420,category:'daily'}]);
 for(const raw of ['合計 12.5円','合計 1,20円','合計\n￥12.5'])assert.equal(receiptText(raw).amount,null);
});


test('個人Oliveの利用通知は単一の明示された買物だけを解析し、HTMLのみは診断する',()=>{
 const code=readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8');
 const props={OWNER_UID:'a',START_DATE:'2026-12-01',PERSONAL_RECIPIENT:'personal@example.invalid',ENABLE_PERSONAL_SYNC:'YES'};
 const sample='Ｏｌｉｖｅ／クレジットについてカードの利用内容をお知らせします。\nご利用内容\nご利用日時：2026/12/05 12:34\n架空店舗（\n買物）\n1,234円\n正式明細をご確認ください。';
 const invalid=[sample.replace('買物','返金'),sample.replace('12/05','02/30'),sample.replace('12:34','24:34'),sample+'\n利用金額：500円',sample+'\nご利用日時：2026/12/05 12:35',sample.replace('1,234円','1,23円'),sample.replace('1,234円','0円'),sample.replace('Ｏｌｉｖｅ','別カード'),sample.replace('買物','買物） 999円（買物')];
 const ids=['olive','html','noPlain','ambiguous','wrongSender',...invalid.map((_,i)=>'bad'+i)];
 const calls=[],logs=[],stored=new Map(),queries=[];
 const part=(mimeType,body)=>({mimeType,body:{data:Buffer.from(body).toString('base64url')}});
 const ctx=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-06T12:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v}})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
 Gmail:{Users:{getProfile:()=>({emailAddress:props.PERSONAL_RECIPIENT}),Messages:{list:(_,args)=>{queries.push(args.q);return {messages:ids.map(id=>({id}))}},get:(_,id,args)=>{
  const headers=[{name:'To',value:props.PERSONAL_RECIPIENT},{name:'From',value:id==='wrongSender'?'other@vpass.ne.jp':'statement@vpass.ne.jp'},{name:'Subject',value:'ご利用のお知らせ'},{name:'Message-ID',value:'<'+id+'>'}];
  const payload=id==='html'?part('text/html','<p>架空</p>'):id==='noPlain'?part('text/plain',''):id==='ambiguous'?{mimeType:'multipart/alternative',parts:[part('text/plain',sample),part('text/plain',sample)]}:part('text/plain',id.startsWith('bad')?invalid[Number(id.slice(3))]:sample);
  return {payload:{...payload,headers}};
 }}}},
 Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},
 ScriptApp:{getOAuthToken:()=> 'test-only'},UrlFetchApp:{fetch:(url,opt)=>{calls.push([url,opt.method]);const response=(code,data)=>({getResponseCode:()=>code,getContentText:()=>JSON.stringify(data)});if(url.endsWith('/members/a'))return response(200,{fields:{enabled:{booleanValue:true}}});assert.match(url,/\/personalTransactions\?documentId=personal_mail_[a-f0-9]{64}$/);assert.equal(opt.method,'post');if(stored.has(url))return response(409,{});stored.set(url,JSON.parse(opt.payload).fields);return response(200,{})}},console:{log:s=>logs.push(s)}});
 vm.runInContext(code,ctx);
 const json=x=>JSON.parse(JSON.stringify(x));
 assert.deepEqual(json(ctx.previewPersonalImport()),{checked:ids.length,candidates:1,bankReview:0,excluded:0,unsupported:ids.length-1,truncated:false});
 assert.deepEqual(json(ctx.diagnosePersonalMail()),{checked:ids.length,candidates:1,excluded:0,bankReview:0,htmlOnly:1,noPlain:1,plainUnsupported:invalid.length+1,ambiguous:1,decodeFailed:0,truncated:false});
 assert.equal(calls.length,0);assert.equal(Object.keys(props).length,4);
 const result=json(ctx.syncPersonalMail());
 assert.equal(result.added,1);assert.equal(stored.size,1);
 const entry=[...stored.values()][0];
 assert.equal(entry.amount.integerValue,'1234');assert.equal(entry.ownerUid.stringValue,'a');assert.equal(entry.visibility.stringValue,'shared');
 assert.deepEqual(json(ctx.recoverPersonalMail()),{checked:ids.length,added:0,duplicate:1,excluded:0,bankReview:0,unsupported:ids.length-1});
 assert.equal(stored.size,1);assert.match(queries.at(-1),new RegExp('after:'+Date.parse('2026-12-01T00:00:00+09:00')/1000));
 assert.ok(logs.every(line=>!line.includes('架空店舗')&&!line.includes('personal@example.invalid')));
});


test('個人MIME追加診断は曖昧な本文の原因を件数だけ返し書込みを行わない',()=>{
 const code=readFileSync(new URL('../scripts/personal-mime-diagnostic.gs',import.meta.url),'utf8');
 const props={OWNER_UID:'a',START_DATE:'2026-12-01',PERSONAL_RECIPIENT:'personal@example.invalid'};
 const sample='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/05\n利用店名：架空診断店舗\n利用金額：1,234円';
 const part=(mimeType,body)=>({mimeType,body:{data:Buffer.from(body).toString('base64url')}});
 const plain=part('text/plain',sample),html=part('text/html','<p>架空</p>');
 const mixed=(...parts)=>({mimeType:'multipart/alternative',parts});
 const payloads={external:mixed(plain,{mimeType:'text/html',body:{attachmentId:'fake'}}),large:mixed(plain,{mimeType:'text/html',body:{data:'x'.repeat(300001)}}),multiple:mixed(plain,plain,html,html),normal:plain};
 const logs=[];
 const ctx=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-06T12:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:()=>{throw Error('unexpected write')}})},Gmail:{Users:{getProfile:()=>({emailAddress:props.PERSONAL_RECIPIENT}),Messages:{list:()=>({messages:Object.keys(payloads).map(id=>({id}))}),get:(_,id)=>({payload:{...payloads[id],headers:[{name:'To',value:props.PERSONAL_RECIPIENT},{name:'From',value:'statement@vpass.ne.jp'},{name:'Subject',value:'ご利用のお知らせ'}]}})}}},Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')})},console:{log:s=>logs.push(s)}});
 vm.runInContext(readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8')+'\n'+code,ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.diagnosePersonalMime())),{checked:4,ambiguous:3,multiplePlain:1,multipleHtml:1,plainExternal:0,htmlExternal:1,plainOversize:0,htmlOversize:1,structureLimit:0,invalidData:0,plainDecodable:3,plainParsable:3,plainAgreement:3,truncated:false});
 assert.equal(logs.length,1);assert.ok(!logs[0].includes('架空診断店舗')&&!logs[0].includes('personal@example.invalid')&&!logs[0].includes('1,234'));
});

test('個人MIMEのデータ型とpadding診断は件数だけを返し候補を検証する',()=>{
 const code=readFileSync(new URL('../scripts/personal-mime-diagnostic.gs',import.meta.url),'utf8');
 const props={OWNER_UID:'a',START_DATE:'2026-12-01',PERSONAL_RECIPIENT:'personal@example.invalid'};
 let sample='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/05\n利用店名：架空診断店舗\n利用金額：1,234円';
 while(Buffer.byteLength(sample)%3===0)sample+=' ';
 const bytes=Buffer.from(sample),str=bytes.toString('base64url');
 const part=(data,size=bytes.length)=>({mimeType:'text/plain',body:{data,size}});
 const payloads={string:part(str),array:part(Array.from(bytes,n=>n>127?n-256:n)),unknown:part({}),wrong:part(str,bytes.length+1),bad:part('!')};
 const logs=[];
 const ctx=vm.createContext({Date:class extends Date{static now(){return Date.parse('2026-12-06T12:00:00Z')}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:()=>{throw Error('unexpected write')}})},Gmail:{Users:{getProfile:()=>({emailAddress:props.PERSONAL_RECIPIENT}),Messages:{list:()=>({messages:Object.keys(payloads).map(id=>({id}))}),get:(_,id)=>({payload:{...payloads[id],headers:[{name:'To',value:props.PERSONAL_RECIPIENT},{name:'From',value:'statement@vpass.ne.jp'},{name:'Subject',value:'ご利用のお知らせ'}]}})}}},Utilities:{base64DecodeWebSafe:s=>{if(s.length%4)throw Error('padding');return Buffer.from(s,'base64url')},base64EncodeWebSafe:b=>Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')})},console:{log:s=>logs.push(s)}});
 vm.runInContext(readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8')+'\n'+code,ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.diagnosePersonalEncoding())),{checked:5,card:5,stringData:3,byteArray:1,otherType:1,invalidEncoding:1,decodeError:0,sizeMismatch:1,oversize:0,paddingAdded:2,recoveredCandidate:2,stillUnsupported:3,truncated:false});
 assert.equal(logs.length,1);assert.ok(!logs[0].includes('架空診断店舗')&&!logs[0].includes('1,234'));
});

test('個人カードMIMEのbyte配列とBase64URL ASCII配列はサイズが一致する場合だけ解析する',()=>{
 const code=readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8');
 const ctx=vm.createContext({Utilities:{base64DecodeWebSafe:s=>{assert.equal(s.length%4,0);return Buffer.from(s,'base64url')},newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString('utf8')})}});
 vm.runInContext(code,ctx);
 const sample='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/05\n利用店名：架空診断店舗\n利用金額：1,234円';
 const bytes=Buffer.from(sample),encoded=bytes.toString('base64url'),ascii=Array.from(Buffer.from(encoded));
 const result=(data,size)=>JSON.parse(JSON.stringify(ctx.personalCardBody({mimeType:'text/plain',body:{data,size}},[])));
 const expected={candidate:{date:'2026-12-05',store:'架空診断店舗',amount:1234}};
 for(const data of [encoded,Array.from(bytes,n=>n>127?n-256:n),Array.from(bytes),ascii])assert.deepEqual(result(data,bytes.length),expected);
 assert.deepEqual(result(ascii,String(bytes.length)),expected);
 for(const [data,size] of [[ascii,bytes.length+1],[ascii,undefined],[ascii,'bad'],[ascii.concat(256),bytes.length],[ascii.concat(33),bytes.length],[encoded,bytes.length+1],[new Array(300001).fill(65),bytes.length]])assert.deepEqual(result(data,size),{reason:'ambiguous'});
 const mixed={mimeType:'multipart/alternative',parts:[{mimeType:'text/plain',body:{data:ascii,size:bytes.length}},{mimeType:'text/plain',body:{data:ascii,size:bytes.length}}]};
 assert.equal(ctx.personalCardBody(mixed,[]).reason,'ambiguous');
});

test('個人カードは非文字列の本文解析失敗時のみ公式RESTのJSONで再取得し通知識別子を維持する',()=>{
 const code=readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8');
 const sample='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/05\n利用店名：架空店舗\n利用金額：1,234円';
 const bytes=Buffer.from(sample),headers=[{name:'To',value:'personal@example.invalid'},{name:'From',value:'statement@vpass.ne.jp'},{name:'Subject',value:'ご利用のお知らせ'},{name:'Message-ID',value:'<test-message>'}];
 const c={personalAlias:'personal@example.invalid',uid:'a',start:'2026-12-01'};
 const part=(data,size=bytes.length,h=headers)=>({mimeType:'text/plain',headers:h,body:{data,size}});
 const standard=part(bytes.toString('base64url')),bad=part([0,1,2]);
 let advanced=bad,rest={id:'abc',payload:standard},status=200;
 const calls=[];
 const ctx=vm.createContext({
  Gmail:{Users:{Messages:{get:()=>({payload:advanced})}}},
  Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString('utf8')}),computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},
  ScriptApp:{getOAuthToken:()=> 'test-token'},UrlFetchApp:{fetch:(url,options)=>{calls.push([url,options]);return {getResponseCode:()=>status,getContentText:()=>JSON.stringify(rest)}}}
 });
 vm.runInContext(code,ctx);
 const result=()=>JSON.parse(JSON.stringify(ctx.personalCandidate(c,'abc')));
 const recovered=result();assert.equal(recovered.type,'card');assert.equal(recovered.candidate.amount,1234);assert.equal(calls.length,1);
 assert.equal(calls[0][0],'https://gmail.googleapis.com/gmail/v1/users/me/messages/abc?format=full');
 assert.equal(calls[0][1].method,'get');assert.equal(calls[0][1].followRedirects,false);
 advanced=standard;assert.deepEqual(result(),recovered);assert.equal(calls.length,1);
 advanced=bad;rest={id:'abc',payload:part(bytes.toString('base64url'),bytes.length,headers.map(h=>h.name==='Message-ID'?{...h,value:'<different>'}:h))};
 assert.deepEqual(result(),{type:'unsupported',reason:'ambiguous'});
 rest={id:'different',payload:standard};assert.deepEqual(result(),{type:'unsupported',reason:'decodeFailed'});
 status=403;assert.deepEqual(result(),{type:'unsupported',reason:'decodeFailed'});
 status=200;rest={id:'abc',payload:{mimeType:'multipart/alternative',headers,parts:[standard,standard]}};assert.deepEqual(result(),{type:'unsupported',reason:'ambiguous'});
 advanced=part('not-a-valid-body');const before=calls.length;assert.notEqual(result().type,'card');assert.equal(calls.length,before);
});

test('個人カードの検証済みREST本文はサイズメタデータ不一致でも実バイト上限と厳格な解析を維持する',()=>{
 const code=readFileSync(new URL('../gas-personal-sync/Code.gs',import.meta.url),'utf8');
 const sample='利用カード：個人カード\n利用取引：買物\n利用日：2026/12/05\n利用店名：架空店舗\n利用金額：1,234円';
 const bytes=Buffer.from(sample),headers=[{name:'To',value:'personal@example.invalid'},{name:'From',value:'statement@vpass.ne.jp'},{name:'Subject',value:'ご利用のお知らせ'},{name:'Message-ID',value:'<test-message>'}];
 const c={personalAlias:'personal@example.invalid',uid:'a',start:'2026-12-01'};
 const part=(data,size=bytes.length+2,mimeType='text/plain')=>({mimeType,body:{data,size}});
 const payload=(...parts)=>({mimeType:'multipart/alternative',headers,parts});
 const encoded=bytes.toString('base64url'),html=Buffer.from('<p>架空</p>').toString('base64url');
 const plain=part(encoded),htmlPart=part(html,99,'text/html');
 let advanced=payload(part([0,1,2]),part([0,1],99,'text/html'));
 let rest={id:'abc',payload:payload(plain,htmlPart)};
 const ctx=vm.createContext({
  Gmail:{Users:{Messages:{get:()=>({payload:advanced})}}},
  Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString('utf8')}),computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'}},
  ScriptApp:{getOAuthToken:()=> 'test-token'},UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(rest)})}
 });
 vm.runInContext(code,ctx);
 const result=()=>JSON.parse(JSON.stringify(ctx.personalCandidate(c,'abc')));
 assert.equal(ctx.personalCardBody(rest.payload,headers).reason,'ambiguous');
 const recovered=result();assert.equal(recovered.type,'card');assert.equal(recovered.candidate.amount,1234);
 advanced=payload(part(encoded,bytes.length));assert.deepEqual(result(),recovered);
 advanced=payload(part([0,1,2]));
 for(const invalid of [part('!'),part('A'.repeat(300001)),part([0,1,2]),{mimeType:'text/html',body:{attachmentId:'external'}}]){
  rest={id:'abc',payload:payload(plain,invalid)};assert.notEqual(result().type,'card');
 }
 rest={id:'abc',payload:payload(plain,plain)};assert.equal(result().reason,'ambiguous');
 rest={id:'abc',payload:payload(part(Buffer.from(sample+'\n利用金額：500円').toString('base64url')))};assert.equal(result().reason,'plainUnsupported');
 rest={id:'different',payload:payload(plain)};assert.equal(result().reason,'decodeFailed');
 rest={id:'abc',payload:{...payload(plain),headers:headers.map(h=>h.name==='Message-ID'?{...h,value:'<different>'}:h)}};assert.equal(result().reason,'ambiguous');
});

test('個人メール費目候補は本人の確定済み同一店舗を優先し曖昧な履歴では推定しない',()=>{
 const row={...base,id:'target',ownerUid:'sample-a',date:'2026-12-05',store:'蕎麦処 架空店',amount:1000,parts:singleParts('unknown',1000),kind:'expense',source:'mail',status:'pending'};
 const prior={...row,id:'prior',date:'2026-12-04',status:'confirmed',store:'蕎麦処　架空店',amount:1200,parts:singleParts('food',1200)};
 assert.deepEqual(personalMerchantSuggestion(row,[],'sample-a'),{category:'dining',source:'merchant'});
 assert.deepEqual(personalMerchantSuggestion(row,[prior],'sample-a'),{category:'food',source:'history'});
 assert.equal(personalMerchantSuggestion(row,[prior,{...prior,id:'another',parts:singleParts('daily',1200)}],'sample-a'),null);
 assert.equal(personalMerchantSuggestion(row,[{...prior,parts:{...emptyParts(),food:600,daily:600}}],'sample-a'),null);
 assert.equal(personalMerchantSuggestion(row,[{...prior,parts:singleParts('unknown',1200)}],'sample-a'),null);
 for(const ignored of [{...prior,ownerUid:'sample-b'},{...prior,status:'pending'},{...prior,status:'excluded'},{...prior,date:'2026-12-06'},{...prior,kind:'transfer'},{...prior,store:'蕎麦処 架空別店'}])assert.deepEqual(personalMerchantSuggestion(row,[ignored],'sample-a'),{category:'dining',source:'merchant'});
 for(const invalid of [{...row,source:'manual'},{...row,status:'confirmed'},{...row,ownerUid:'sample-b'},{...row,kind:'refund'},{...row,parts:singleParts('dining',1000)},{...row,parts:{...emptyParts(),unknown:500,food:500}}])assert.equal(personalMerchantSuggestion(invalid,[prior],'sample-a'),null);
 assert.equal(personalMerchantSuggestion({...row,store:'架空百貨店'},[],'sample-a'),null);
 assert.equal(personalMerchantSuggestion({...row,store:'Amazon'},[],'sample-a'),null);
 assert.equal(personalMerchantSuggestion({...row,store:'松屋銀座'},[],'sample-a'),null);
 assert.equal(row.parts.unknown,1000);
});

import {categoryComposition} from '../public/core.mjs';
test('費目別円グラフは既存支出・未分類を保持し、負値とゼロと不整合を拒否する',()=>{
 const t=totals([base]);const c=categoryComposition(t);assert.equal(c.reason,'');assert.deepEqual(c.entries.map(e=>[e.key,e.amount]),[['food',3000],['daily',1200]]);assert.ok(Math.abs(c.entries.reduce((n,e)=>n+e.percent,0)-100)<1e-9);
 const small=categoryComposition({sum:10001,p:{...emptyParts(),food:10000,unknown:1}});assert.ok(small.entries[1].percent<0.1);assert.equal(small.entries[1].key,'unknown');
 assert.equal(categoryComposition(totals([])).reason,'empty');assert.equal(categoryComposition({sum:0,p:{...emptyParts(),food:20,daily:-20}}).reason,'negative');assert.equal(categoryComposition({sum:50,p:{...emptyParts(),food:100,daily:-50}}).reason,'negative');assert.equal(categoryComposition({sum:10,p:{...emptyParts(),food:9}}).reason,'inconsistent');
});

test('同じ明細が複数の有効な固定費に一致するときだけ候補の重なりを示す',()=>{
 const first={id:'first',name:'架空 Ａガス',amount:900,day:3,category:'utilities',active:true};
 const second={...first,id:'second',name:'架空 aガス',day:25};
 const row={...base,id:'invoice',date:'2026-12-24',store:'架空 Aガス',amount:900,parts:singleParts('utilities',900)};
 const month='2026-12';
 const summary=fixedSummary([first,second],[row],month);
 assert.equal(summary.total,1800);
 assert.deepEqual(summary.items.map(p=>[p.id,p.sharedCandidates,p.matches.map(r=>r.id)]),[
  ['first',true,['invoice']],['second',true,['invoice']]
 ]);
 assert.equal(fixedSummary([first,{...second,active:false}],[row],month).items[0].sharedCandidates,false);
 assert.equal(fixedSummary([first,{...second,amount:910}],[row],month).items[0].sharedCandidates,false);
 assert.ok(fixedSummary([first,second],[{...row,status:'excluded'}],month).items.every(p=>!p.sharedCandidates));
 assert.equal(totals([row]).sum,900);
});

import {assertFixedWriteScope,assertFixedWriteTarget} from '../public/fixed-cost-save.mjs';
test('固定費の保存は本人・家計・更新時刻を確認し、新規IDの衝突を拒否する',()=>{
 assert.doesNotThrow(()=>assertFixedWriteScope('personal','demo','personal','demo'));
 assert.doesNotThrow(()=>assertFixedWriteScope('shared','demo','shared','demo'));
 for(const [scope,uid,currentScope,currentUid] of [['personal','demo','shared','demo'],['shared','demo','shared','other'],['shared','demo','shared',undefined],['visible','demo','visible','demo'],['shared','','shared','']]){
  assert.throws(()=>assertFixedWriteScope(scope,uid,currentScope,currentUid),/家計が切り替わりました/);
 }
 const stamp=n=>({isEqual:other=>other?.n===n,n});
 const old={updatedAt:stamp(1)};
 assert.doesNotThrow(()=>assertFixedWriteTarget(old,{updatedAt:stamp(1)}));
 assert.throws(()=>assertFixedWriteTarget(old,{updatedAt:stamp(2)}),/他の端末/);
 assert.throws(()=>assertFixedWriteTarget(old,undefined),/他の端末/);
 // Incomplete or malformed timestamps must fail closed with an actionable error, not a TypeError.
 for(const malformed of [undefined,null,'2026-12-14',{}, {isEqual:true}]){
  assert.throws(()=>assertFixedWriteTarget(old,{updatedAt:malformed}),/更新時刻を確認できません/);
  assert.throws(()=>assertFixedWriteTarget({updatedAt:malformed},{updatedAt:stamp(1)}),/更新時刻を確認できません/);
 }
 assert.doesNotThrow(()=>assertFixedWriteTarget(null,undefined));
 assert.throws(()=>assertFixedWriteTarget(null,{updatedAt:stamp(1)}),/同じID/);
});

test('明示した通貨の空白を許容し、ISO日付をメモや店舗名で誤照合しない',()=>{
 const row={...base,note:'架空 2026-11-25',store:'西友'};
 for(const query of ['西友 4,200 円','西友 ￥ ４，２００','¥ 4200','2026-11-24 西友 4,200 円','２０２６－１１－２４']){
  assert.equal(matchesLedgerSearch(row,query),true,query);
 }
 for(const query of ['西友 420 円','西友 ¥ 420','2026-11-25','2026-11-25 西友','2026-11-24 2026-11-25']){
  assert.equal(matchesLedgerSearch(row,query),false,query);
 }
 assert.equal(matchesLedgerSearch({...row,store:'ローソン 100'},'ローソン 100'),true);
 assert.equal(matchesLedgerSearch({...row,amount:-500},'西友 -500 円'),true);
 assert.equal(matchesLedgerSearch({...row,amount:-500},'西友 -¥ 500'),true);
});

import {duplicateExpenseImpact} from '../public/core.mjs';
test('重複候補の表示月支出への影響を取引区分と除外状態で区別する',()=>{
 const row={date:'2026-12-31',amount:4280,status:'pending',kind:'expense'};
 assert.equal(duplicateExpenseImpact(row,'2026-12'),'表示月の支出に計上中（4,280円）');
 assert.equal(duplicateExpenseImpact(row,'2027-01'),'別の月（2026年12月）の明細・表示月の支出に計上しない');
 assert.equal(duplicateExpenseImpact({...row,kind:'income'},'2026-12'),'表示月の支出対象外（収入）');
 assert.equal(duplicateExpenseImpact({...row,status:'excluded'},'2026-12'),'除外済み・支出に計上しない');
 assert.equal(duplicateExpenseImpact({...row,amount:-4280,kind:'refund'},'2026-12'),'表示月の支出に計上中（-4,280円）');
});

// Timing labels partition existing net expenditure without changing its definition.
test('支出の日付・確認状態の内訳は重複せず、返金・除外・振替を正しく扱う',()=>{
 const row=(date,amount,status='confirmed',kind='expense')=>({...base,date,amount,status,kind,parts:kind==='expense'||kind==='refund'?singleParts('food',amount):emptyParts()});
 const rows=[row('2026-12-16',1000),row('2026-12-17',-100,'confirmed','refund'),row('2026-12-17',300,'pending'),row('2026-12-18',400),row('2026-12-19',500,'pending'),row('2026-12-17',900,'excluded'),row('2026-12-17',800,'confirmed','income'),row('2026-12-18',700,'pending','transfer')];
 const before=JSON.stringify(rows);
 const actual=expenseTimingBreakdown(rows,'2026-12-17');
 assert.deepEqual(actual,{throughToday:{amount:900,count:2},pendingThroughToday:{amount:300,count:1},future:{amount:900,count:2}});
 assert.equal(Object.values(actual).reduce((sum,bucket)=>sum+bucket.amount,0),totals(rows).sum);
 assert.equal(JSON.stringify(rows),before);
 assert.deepEqual(expenseTimingBreakdown(rows,'2026-12-31'),{throughToday:{amount:1300,count:3},pendingThroughToday:{amount:800,count:2},future:{amount:0,count:0}});
});

test('共用費拠出の拠出者は明示のみで未設定を推測しない',()=>{
 const rows=[
  {...base,id:'c1',kind:'contribution',amount:50000,parts:emptyParts(),source:'manual',status:'confirmed',contributorUid:'a'},
  {...base,id:'c2',kind:'contribution',amount:30000,parts:emptyParts(),source:'manual',status:'confirmed',contributorUid:'b'},
  {...base,id:'c3',kind:'contribution',amount:10000,parts:emptyParts(),source:'manual',status:'pending'},
  {...base,id:'c4',kind:'contribution',amount:9999,parts:emptyParts(),source:'manual',status:'excluded',contributorUid:'a'},
 ];
 rows.forEach(validate);
 assert.equal(contributorLabel(rows[0],'a'),'本人');
 assert.equal(contributorLabel(rows[1],'a'),'相手');
 assert.equal(contributorLabel(rows[2],'a'),'未設定');
 assert.equal(contributorLabel(base,'a'),null);
 assert.deepEqual(contributionBreakdown(rows,'a'),{self:{amount:50000,count:1},partner:{amount:30000,count:1},unset:{amount:10000,count:1}});
 assert.throws(()=>validate({...base,contributorUid:'a'}));
 assert.throws(()=>validate({...rows[0],contributorUid:''}));
 assert.throws(()=>validate({...rows[0],contributorUid:'x'.repeat(129)}));
});

test('拠出者候補は有効メンバー一覧から本人・相手を常に生成し、無効・不正UIDを除外する',()=>{
 const members=[
  {id:'b',enabled:true},
  {id:'a',enabled:true},
  {id:'disabled',enabled:false},
  {id:'missing',enabled:undefined},
  {id:'bad/id',enabled:true},
  {id:'.',enabled:true},
  {id:'..',enabled:true},
  {id:'x'.repeat(129),enabled:true},
  {id:'',enabled:true},
 ];
 const active=activeMemberUids(members);
 assert.deepEqual(active,['a','b']);
 assert.deepEqual(contributorCandidates(active,'a',undefined,true),[
  {value:'',label:'未設定'},
  {value:'a',label:'本人'},
  {value:'b',label:'相手'},
 ]);
 assert.deepEqual(contributorCandidates(active,'b',null,true),[
  {value:'',label:'未設定'},
  {value:'b',label:'本人'},
  {value:'a',label:'相手'},
 ]);
 // Preserves an existing historical contributor UID when disabled or not yet loaded.
 assert.deepEqual(contributorCandidates(active,'a','disabled',true),[
  {value:'',label:'未設定'},
  {value:'a',label:'本人'},
  {value:'b',label:'相手'},
  {value:'disabled',label:'相手（無効・未確認）'},
 ]);
 assert.deepEqual(contributorCandidates([],'a','old-partner',false),[
  {value:'',label:'未設定'},
  {value:'a',label:'本人'},
  {value:'old-partner',label:'相手'},
 ]);
 // Multiple partners get distinct labels instead of colliding.
 assert.deepEqual(contributorCandidates(['a','b','c'],'a','c',true),[
  {value:'',label:'未設定'},
  {value:'a',label:'本人'},
  {value:'b',label:'相手（1）'},
  {value:'c',label:'相手（2）'},
 ]);
});
import {rememberedPaymentMethod,recentQuickCategories} from '../public/core.mjs';
test('支払い方法の前回記憶は有効な値だけ受け付ける',()=>{
 assert.equal(rememberedPaymentMethod('card'),'card');
 assert.equal(rememberedPaymentMethod('emoney'),'emoney');
 assert.equal(rememberedPaymentMethod('unknown'),null);
 assert.equal(rememberedPaymentMethod('bogus'),null);
 assert.equal(rememberedPaymentMethod(null),null);
 assert.equal(rememberedPaymentMethod(42),null);
});
test('費目クイックは最近使った順で未分類・除外・非支出を除く',()=>{
 const row=(date,k,extra={})=>({date,amount:1000,kind:'expense',status:'confirmed',parts:singleParts(k,1000),...extra});
 const rows=[row('2026-12-01','housing'),row('2026-12-20','medical'),row('2026-12-10','food'),row('2026-12-25','unknown'),row('2026-12-26','travel',{status:'excluded'}),row('2026-12-27','social',{kind:'income'})];
 assert.deepEqual(recentQuickCategories(rows),['medical','food','housing','daily']);
 assert.deepEqual(recentQuickCategories([]),['food','daily','dining','transport']);
 assert.deepEqual(recentQuickCategories(null),['food','daily','dining','transport']);
 assert.deepEqual(recentQuickCategories(rows,2),['medical','food']);
});
