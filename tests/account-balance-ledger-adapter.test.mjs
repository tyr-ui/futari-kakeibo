import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateFromLedgerSnapshot,balanceReviewFingerprint,balanceHistoryWindow} from '../public/account-balance-ledger-adapter.mjs';
const uid='demo-owner',baseline={date:'2026-12-31',balance:100000},asOf='2027-01-03';
const row=(id,kind,amount,more={})=>({id,date:'2027-01-02',kind,amount,store:id,source:'manual',status:'confirmed',paymentMethod:'bank',ownerUid:uid,...more});
const review=(r,impact,more={})=>({id:r.id,scope:'personal',viewerUid:uid,fingerprint:balanceReviewFingerprint(r),impact,...more});
const run=(rows,reviews=[],overrides={})=>estimateFromLedgerSnapshot({baseline,asOf,scope:'personal',ownerUid:uid,snapshot:{scope:'personal',viewerUid:uid,ownerUid:uid,allOwnerTransactions:true,complete:true,fromCache:false,hasPendingWrites:false,rows},reviews,...overrides});
test('既存の銀行明細から口座を推測せず、別途確認した入出金だけ反映',()=>{
 const a=row('salary','income',50000),b=row('bill','expense',5000),c=row('other','expense',10000,{accountMatch:true,accountImpact:'out'}),card=row('card','expense',10000,{paymentMethod:'card'});
 const r=run([a,b,c,card],[review(a,'in'),review(b,'out')]);
 assert.equal(r.estimatedBalance,145000);assert.equal(r.unresolved,1);assert.equal(r.nonAccount,1);assert.equal(r.status,'partial');
});
test('金額変更・日付変更・支払方法変更で過去の確認を再利用しない',()=>{
 const a=row('salary','income',50000),v=review(a,'in');
 for(const changed of [{...a,amount:60000},{...a,date:'2027-01-01'},{...a,paymentMethod:'debit'},{...a,status:'pending'}]){
  assert.equal(run([changed],[v]).estimatedBalance,100000);
 }
 assert.equal(run([a],[v]).estimatedBalance,150000);
});
test('異なる利用者・家計やキャッシュ・未確定書込の取得結果を拒否',()=>{
 const a=row('income','income',1000);const snapshot={scope:'personal',viewerUid:uid,ownerUid:uid,allOwnerTransactions:true,complete:true,fromCache:false,hasPendingWrites:false,rows:[a]};
 for(const changed of [{...snapshot,viewerUid:'other'},{...snapshot,fromCache:true},{...snapshot,hasPendingWrites:true},{...snapshot,allOwnerTransactions:false}]){
  assert.equal(run([a],[],{snapshot:changed}).estimatedBalance,null);
 }
 assert.equal(run([{...a,ownerUid:'other'}]).reason,'scope-mismatch');
 assert.equal(run([a],[review(a,'in',{viewerUid:'other'})]).reason,'invalid-reviews');
});
test('共用の表示年と候補照合期間が足りない場合は残高を表示しない',()=>{
 const snapshot={scope:'shared',viewerUid:uid,year:'2027',complete:true,fromCache:false,hasPendingWrites:false,rows:[]};
 const common={scope:'shared',snapshot};
 assert.equal(run([],[],common).estimatedBalance,100000);
 assert.equal(run([],[],{...common,baseline:{date:'2026-11-30',balance:100000}}).reason,'incomplete-history');
 assert.equal(run([],[],{...common,asOf:'2028-01-01'}).reason,'incomplete-history');
});
test('取得期間内の重複候補を自動確定せず、基準日境界付近も照合する',()=>{
 const a=row('same-a','expense',5000,{store:'店'}),b=row('same-b','expense',5000,{store:'店',source:'mail',date:'2026-12-31'});
 const r=run([a,b],[review(a,'out')]);assert.equal(r.estimatedBalance,100000);assert.equal(r.unresolved,1);
 assert.equal(run([a,{...b,status:'excluded'}],[review(a,'out')]).estimatedBalance,95000);
});

test('必要期間と重複確認の余裕を年越し・うるう日・対応年の端でも確保する',()=>{
 assert.deepEqual(balanceHistoryWindow('2026-11-30','2028-02-29'),{start:'2026-11-29',end:'2028-03-03'});
 assert.deepEqual(balanceHistoryWindow('2000-01-01','2099-12-31'),{start:'2000-01-01',end:'2100-01-01'});
 assert.equal(balanceHistoryWindow('2028-02-30','2028-03-01'),null);
 assert.equal(balanceHistoryWindow('2028-03-01','2028-02-29'),null);
});
test('複数年の範囲証拠と両端の重複候補を検証し、不足・混入を拒否する',()=>{
 const base={date:'2026-12-31',balance:100000},end='2028-02-29';
 const sharedRow=(id,date,amount,source='manual')=>({id,date,amount,kind:'income',store:'架空入金',status:'confirmed',source,paymentMethod:'bank'});
 const a=sharedRow('a','2027-01-01',5000),b=sharedRow('b','2028-02-29',7000);
 const early=sharedRow('early','2026-12-30',5000,'mail'),late=sharedRow('late','2028-03-02',7000,'mail');
 const reviews=[a,b].map(r=>({id:r.id,scope:'shared',viewerUid:uid,fingerprint:balanceReviewFingerprint(r),impact:'in'}));
 const range=balanceHistoryWindow(base.date,end);
 const calc=(rows,patch={})=>estimateFromLedgerSnapshot({baseline:base,asOf:end,scope:'shared',ownerUid:uid,reviews,snapshot:{scope:'shared',viewerUid:uid,range,complete:true,fromCache:false,hasPendingWrites:false,rows,...patch}});
 assert.equal(calc([a,b]).estimatedBalance,112000);
 assert.equal(calc([early,a,b,late]).estimatedBalance,100000);
 assert.equal(calc([early,a,b,late]).unresolved,2);
 for(const patch of [{range:{...range,start:'2026-12-31'}},{range:{...range,end:'2028-03-02'}},{range:null},{fromCache:true},{hasPendingWrites:true},{complete:false}])assert.equal(calc([a,b],patch).estimatedBalance,null);
 assert.equal(calc([a,b,{...early,date:'2026-12-29'}]).reason,'invalid-snapshot');
 assert.equal(calc([a,a,b]).reason,'invalid-snapshot');
 assert.equal(calc([a,{...b,ownerUid:'another'}]).reason,'scope-mismatch');
});
