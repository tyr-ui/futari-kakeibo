import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyParts,ledgerSearchPredicate} from '../public/core.mjs';

const data=(store,amount,date='2026-12-16')=>({store,amount,date,parts:emptyParts()});
const refund=data('架空ストア 47',-1280),expense=data('架空ストア 47',1280),other=data('架空ストア 48',-1280,'2026-12-17');
const rows=[refund,expense,other];
test('明細の金額検索は円記号・円の併記や別のマイナス記号を読んでも符号を保つ',()=>{
 for(const query of ['−1,280','−1,280円','−￥　１，２８０ 円','-¥1,280円','−¥ 1,280','－１，２８０ 円']){
  assert.deepEqual(rows.filter(ledgerSearchPredicate(query)),[refund,other],query);
 }
 for(const query of ['＋1,280円','−¥12,80円','−¥12.80円'])assert.deepEqual(rows.filter(ledgerSearchPredicate(query)),[],query);
 assert.deepEqual(rows.filter(ledgerSearchPredicate('￥ １，２８０ 円')),[expense]);
});
test('店名の数字はそのまま検索し、金額・日付との組み合わせを維持する',()=>{
 assert.deepEqual(rows.filter(ledgerSearchPredicate('架空ストア 47')),[refund,expense]);
 assert.deepEqual(rows.filter(ledgerSearchPredicate('架空ストア 47 −￥　１，２８０ 円 12/16')),[refund]);
 assert.deepEqual(rows.filter(ledgerSearchPredicate('架空ストア −1,280円 12/17')),[other]);
 assert.deepEqual(rows.filter(ledgerSearchPredicate('架空ストア 47 −¥1280円 ¥1280円')),[]);
});
