import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceReviewGroups,previewBalanceBatch,confirmBalanceBatch,previewIndividualBalanceReview,confirmIndividualBalanceReview,balanceBatchLimit,individualBalanceCandidates} from '../experiments/account-balance-batch-review.mjs';
import {estimateFromLedgerSnapshot,balanceReviewFingerprint} from '../experiments/account-balance-ledger-adapter.mjs';
const uid='a',row=(id,kind,amount,extra={})=>({id,kind,amount,date:'2027-01-02',store:id,source:'manual',status:'confirmed',paymentMethod:'bank',ownerUid:uid,...extra});
const a=row('salary','income',50000),b=row('refund','refund',-1000),c=row('bill','expense',3000),d=row('card-settlement','settlement',8000);
const rows=[a,b,c,d,row('card','expense',8000,{paymentMethod:'card'}),row('transfer','transfer',5000),row('unknown','expense',3000,{paymentMethod:'unknown'}),row('pending','expense',2000,{status:'pending'})];
const ctx=(r=rows,extra={})=>({scope:'personal',ownerUid:uid,baseline:{date:'2026-12-31',balance:100000},asOf:'2027-01-03',snapshot:{scope:'personal',viewerUid:uid,ownerUid:uid,allOwnerTransactions:true,complete:true,fromCache:false,hasPendingWrites:false,rows:r},...extra});
const preview=(context=ctx(),choice='apply')=>previewBalanceBatch(context,{groupKey:'bank:in',selectedIds:['salary','refund'],choice});
test('口座未確認の銀行入出金を方向別に並べ、カード利用と振替などを一括候補に混ぜない',()=>{
 const r=balanceReviewGroups(ctx());
 assert.equal(r.status,'ready');assert.deepEqual(r.groups.map(g=>[g.key,g.items.map(x=>x.id)]),[['bank:in',['salary','refund']],['bank:out',['bill','card-settlement']]]);
 assert.equal(r.manualCount,2);assert.equal(estimateFromLedgerSnapshot(ctx()).estimatedBalance,100000);
});
test('選択した表示明細だけ明示確認し、個別確認済み明細を自動変更しない',()=>{
 const context=ctx(),p=preview(context);
 assert.equal(p.total,51000);
 assert.throws(()=>confirmBalanceBatch(context,p));
 const changes=confirmBalanceBatch(context,p,{confirmed:true});
 assert.equal(changes.length,2);assert.equal(estimateFromLedgerSnapshot({...context,reviews:changes}).estimatedBalance,151000);
 assert.equal(balanceReviewGroups({...context,reviews:changes}).groups.some(g=>g.key==='bank:in'),false);
 const excluded=confirmBalanceBatch(context,preview(context,'none'),{confirmed:true});
 assert.equal(estimateFromLedgerSnapshot({...context,reviews:excluded}).estimatedBalance,100000);
});
test('確認画面を開いた後の変更や重複候補追加、他の担当者による確認を拒否',()=>{
 const p=preview();
 for(const context of [ctx([{...a,amount:60000},...rows.slice(1)]),ctx([...rows,row('same','income',50000,{store:'salary',source:'mail'})]),ctx(rows,{reviews:[{scope:'personal',viewerUid:uid,id:a.id,fingerprint:balanceReviewFingerprint(a),impact:'in'}]})]){
  assert.throws(()=>confirmBalanceBatch(context,p,{confirmed:true}));
 }
});
test('取得失敗・対象家計・基準日変更・空選択・対象外IDを拒否',()=>{
 const context=ctx(),p=preview();
 assert.throws(()=>confirmBalanceBatch({...context,baseline:{...context.baseline,balance:1}},p,{confirmed:true}),/context-changed/);
 assert.throws(()=>confirmBalanceBatch({...context,ownerUid:'b'},p,{confirmed:true}),/context-changed/);
 assert.throws(()=>confirmBalanceBatch({...context,snapshot:{...context.snapshot,fromCache:true}},p,{confirmed:true}),/history-unavailable/);
 for(const selectedIds of [[],['salary','salary'],['salary','transfer'],['card']])assert.throws(()=>previewBalanceBatch(context,{groupKey:'bank:in',selectedIds,choice:'apply'}));
});

test('一括確認は実際の保存上限と一致する',()=>{
 const many=Array.from({length:6},(_,i)=>row('income-'+i,'income',i+1));
 assert.equal(balanceBatchLimit,5);
 assert.throws(()=>previewBalanceBatch(ctx(many),{groupKey:'bank:in',selectedIds:many.map(r=>r.id),choice:'apply'}),/invalid-selection/);
});
test('振替・不明な方法は個別に明示確認し、重複や方向矛盾を拒否する',()=>{
 const c=ctx(),p=previewIndividualBalanceReview(c,{id:'transfer',impact:'out'});
 const reviews=confirmIndividualBalanceReview(c,p,{confirmed:true});
 assert.equal(estimateFromLedgerSnapshot({...c,reviews}).estimatedBalance,95000);
 assert.throws(()=>confirmIndividualBalanceReview(c,p));
 assert.throws(()=>previewIndividualBalanceReview(c,{id:'unknown',impact:'in'}),/invalid-impact/);
 assert.throws(()=>previewIndividualBalanceReview(c,{id:'card',impact:'out'}),/not-account-transaction/);
 const duplicate=ctx([...rows,row('same-transfer','transfer',5000,{source:'mail'})]);
 assert.throws(()=>confirmIndividualBalanceReview(duplicate,p,{confirmed:true}),/duplicate-review-required/);
});

test('個別候補の一覧は同じ検証条件を使い、重複や確認済み明細を除く',()=>{
 const context=ctx([...rows,row('duplicate-transfer','transfer',5000,{source:'mail'})],{reviews:[{scope:'personal',viewerUid:uid,id:a.id,fingerprint:balanceReviewFingerprint(a),impact:'in'}]});
 const candidates=individualBalanceCandidates(context);
 assert.ok(candidates.every(({row})=>!['salary','card','pending','transfer','duplicate-transfer'].includes(row.id)));
 for(const {row,allowed} of candidates){assert.ok(allowed.includes('none'));for(const impact of allowed)assert.equal(previewIndividualBalanceReview(context,{id:row.id,impact}).items[0].id,row.id)}
 assert.deepEqual(individualBalanceCandidates({...context,snapshot:{...context.snapshot,fromCache:true}}),[]);
});

import {balanceCorrectionCandidates} from '../public/account-balance-batch-review.mjs';
test('訂正候補は現在の確認済み取引だけを表示し、方向・変更・重複を検証する',()=>{
 const review={scope:'personal',viewerUid:uid,id:a.id,fingerprint:balanceReviewFingerprint(a),impact:'in',reviewRevision:2};
 const context=ctx(rows,{reviews:[review]});
 const found=balanceCorrectionCandidates(context);
 assert.deepEqual(found.map(c=>[c.row.id,c.allowed,c.review.reviewRevision]),[['salary',['in','none'],2]]);
 assert.equal(estimateFromLedgerSnapshot({...context,reviews:[{...review,impact:'none'}]}).estimatedBalance,100000);
 for(const altered of [ctx([{...a,amount:60000},...rows.slice(1)],{reviews:[review]}),ctx([...rows,row('duplicate','income',50000,{store:'salary',source:'mail'})],{reviews:[review]}),ctx(rows,{reviews:[{...review,reviewRevision:0}]}),ctx(rows,{reviews:[{...review,impact:'out'}]}),{...context,snapshot:{...context.snapshot,fromCache:true}}])assert.deepEqual(balanceCorrectionCandidates(altered),[]);
});
