import {test} from 'node:test';import assert from 'node:assert/strict';import {singleParts,emptyParts,validate,totals,candidates,receiptText,csv,validDate,budgetStatus} from '../public/core.mjs';import {readFileSync} from 'node:fs';import vm from 'node:vm';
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
