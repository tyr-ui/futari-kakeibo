import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch} from 'firebase/firestore';
import {emptyParts} from '../public/core.mjs';
import {previewBalanceBatch,previewIndividualBalanceReview} from '../experiments/account-balance-batch-review.mjs';
import {estimateFromLedgerSnapshot} from '../experiments/account-balance-ledger-adapter.mjs';
import {loadBalanceEstimateExperiment} from '../experiments/account-balance-read.mjs';
import {readBalanceReview,saveBalanceReviewsExperiment,correctBalanceReviewExperiment} from '../experiments/account-balance-review-transaction.mjs';
import {balanceExperimentProject,saveBalanceBaselineExperiment} from '../experiments/account-balance-baseline-transaction.mjs';

test('基準残高と履歴の原子的保存・権限・競合（試験用Rulesのみ）',async t=>{
 const original=await readFile('experiments/firestore-pre-annual-balance.rules','utf8'),fragment=await readFile('experiments/account-balance-trial.rules','utf8'),marker='  match /{doc=**}';
 assert.equal(original.split(marker).length,2);
 const env=await initializeTestEnvironment({projectId:balanceExperimentProject,firestore:{rules:original.replace(marker,()=>fragment+marker)}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
   for(const [uid,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(ctx.firestore(),'members',uid),{enabled});
  });
  const google={email_verified:true,firebase:{sign_in_provider:'google.com'}};
  const member=uid=>env.authenticatedContext(uid,google).firestore(),a=member('a'),b=member('b');
  const shared=db=>doc(db,'accountBalances/shared'),privateA=db=>doc(db,'personalSettings/a/accountBalances/current');
  const history=(base,revision)=>doc(base,'history','r'+revision);
  const init={expectedRevision:0,next:{date:'2026-12-01',balance:100000},observedToday:'2026-12-08',operation:'initialize'};
  const reconcile={expectedRevision:1,next:{date:'2026-12-08',balance:120000},observedToday:'2026-12-09',operation:'reconcile'};
  const save=(db,uid,scope,change)=>saveBalanceBaselineExperiment(db,uid,scope,change);
  await t.test('初回登録と履歴を同時に作り、本人・共用を分離',async()=>{
   await assertSucceeds(save(a,'a','personal',init));await assertSucceeds(save(a,'a','shared',init));
   assert.equal((await getDoc(privateA(a))).data().balance,100000);
   assert.equal((await getDoc(history(privateA(a),1))).data().previous,null);
   await assertFails(getDoc(privateA(b)));await assertFails(getDoc(history(privateA(b),1)));
   await assertFails(save(b,'a','personal',reconcile));
   for(const db of [member('outside'),member('disabled'),env.unauthenticatedContext().firestore()])await assertFails(getDoc(shared(db)));
   await assertSucceeds(getDoc(shared(b)));
  });
  await t.test('共用の別端末同時更新は一方だけ成功し履歴が一件に確定',async()=>{
   const results=await Promise.allSettled([save(a,'a','shared',reconcile),save(b,'b','shared',{...reconcile,next:{...reconcile.next,balance:130000}})]);
   assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
   assert.equal(results.filter(x=>x.status==='rejected').length,1);
   const state=(await getDoc(shared(a))).data(),event=(await getDoc(history(shared(a),2))).data();
   assert.equal(state.revision,2);assert.equal(event.next.balance,state.balance);assert.equal(event.actorUid,state.updatedBy);
   assert.deepEqual(event.previous,{date:'2026-12-01',balance:100000});
  });
  await t.test('履歴なし更新・履歴単独作成・履歴改変削除を拒否',async()=>{
   const base=shared(a),old=(await getDoc(base)).data();
   await assertFails(updateDoc(base,{revision:3,balance:1,historyId:'r3',updatedBy:'a',updatedAt:serverTimestamp()}));
   await assertFails(setDoc(history(base,3),{scope:'shared',revision:3,operation:'correct',actorUid:'a',previous:{date:old.date,balance:old.balance},next:{date:old.date,balance:1},createdAt:serverTimestamp()}));
   await assertFails(updateDoc(history(base,1),{actorUid:'b'}));await assertFails(deleteDoc(history(base,1)));await assertFails(deleteDoc(base));
   assert.deepEqual((await getDoc(base)).data(),old);assert.equal((await getDoc(history(base,3))).exists(),false);
  });
  await t.test('履歴の内容が一致しないバッチは全体を拒否',async()=>{
   const base=shared(a),old=(await getDoc(base)).data(),batch=writeBatch(a);
   batch.set(base,{...old,revision:3,balance:1,historyId:'r3',updatedBy:'a',updatedAt:serverTimestamp()});
   batch.set(history(base,3),{scope:'shared',revision:3,operation:'correct',actorUid:'a',previous:{date:old.date,balance:999},next:{date:old.date,balance:1},createdAt:serverTimestamp()});
   await assertFails(batch.commit());assert.deepEqual((await getDoc(base)).data(),old);assert.equal((await getDoc(history(base,3))).exists(),false);
  });

  await t.test('口座確認を保存して共用の両端末で再利用し、個人の確認を分離する',async()=>{
   const base=shared(a),bstate=(await getDoc(base)).data();
   const create=async(db,scope,id,amount)=>{const path=scope==='shared'?'transactions':'personalTransactions';const data={date:'2026-12-09',store:id,kind:'income',paymentMethod:'bank',amount,parts:emptyParts(),source:'manual',status:'confirmed',note:'',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),...(scope==='personal'?{ownerUid:'a',visibility:'private'}:{})};await setDoc(doc(db,path,id),data);return {id,...data};};
   const s=await create(a,'shared','review-shared',1000),p=await create(a,'personal','review-personal',2000);
   const ctx=(scope,row,state,uid='a')=>({scope,ownerUid:uid,baseline:{date:state.date,balance:state.balance},asOf:'2026-12-10',snapshot:{scope,viewerUid:uid,ownerUid:uid,allOwnerTransactions:true,year:'2026',complete:true,fromCache:false,hasPendingWrites:false,rows:[row]}});
   const make=c=>previewBalanceBatch(c,{groupKey:'bank:in',selectedIds:[c.snapshot.rows[0].id],choice:'apply'});
   const sc=ctx('shared',s,bstate),pr=make(sc);
   await saveBalanceReviewsExperiment(a,sc,pr,{confirmed:true,expectedRevision:2});
   const saved=(await getDoc(doc(shared(b),'reviews',s.id))).data();
   const adapted=readBalanceReview(saved,s.id,'shared','b',2);
   assert.equal(estimateFromLedgerSnapshot({...ctx('shared',s,bstate,'b'),reviews:[adapted]}).estimatedBalance,bstate.balance+1000);
   await assert.rejects(saveBalanceReviewsExperiment(b,ctx('shared',s,bstate,'b'),make(ctx('shared',s,bstate,'b')),{confirmed:true,expectedRevision:2}),/review-changed/);
   const pc=ctx('personal',p,(await getDoc(privateA(a))).data());
   await saveBalanceReviewsExperiment(a,pc,make(pc),{confirmed:true,expectedRevision:1});
   await assertFails(getDoc(doc(privateA(b),'reviews',p.id)));
   await assertFails(setDoc(doc(privateA(b),'reviews',p.id),saved));
   await assertFails(deleteDoc(doc(shared(a),'reviews',s.id)));
   const changed={...s,amount:1500};
   await updateDoc(doc(a,'transactions',s.id),{amount:1500,updatedBy:'a',updatedAt:serverTimestamp()});
   assert.equal(estimateFromLedgerSnapshot({...ctx('shared',changed,bstate,'b'),reviews:[adapted]}).estimatedBalance,bstate.balance);
   await assert.rejects(saveBalanceReviewsExperiment(a,sc,pr,{confirmed:true,expectedRevision:2}),/transaction-changed/);
   const updated=ctx('shared',changed,bstate);
   await saveBalanceReviewsExperiment(a,updated,make(updated),{confirmed:true,expectedRevision:2});
   assert.equal((await getDoc(doc(base,'reviews',s.id))).data().snapshot.amount,1500);
   // Read the actual stored documents and calculate without injected fixture snapshots.
   const sharedA=await loadBalanceEstimateExperiment(a,{scope:'shared',uid:'a',asOf:'2026-12-10'});
   const sharedB=await loadBalanceEstimateExperiment(b,{scope:'shared',uid:'b',asOf:'2026-12-10'});
   assert.equal(sharedA.result.estimatedBalance,bstate.balance+1500);
   assert.equal(sharedB.result.estimatedBalance,sharedA.result.estimatedBalance);
   const personalA=await loadBalanceEstimateExperiment(a,{scope:'personal',uid:'a',asOf:'2026-12-10'});
   assert.equal(personalA.result.estimatedBalance,102000);
   assert.equal((await loadBalanceEstimateExperiment(b,{scope:'personal',uid:'b',asOf:'2026-12-10'})).result.reason,'baseline-unset');
   assert.equal((await loadBalanceEstimateExperiment(b,{scope:'personal',uid:'a',asOf:'2026-12-10'})).result.estimatedBalance,null);
   // A genuine multi-year server query preserves the existing review across years.
   for(const viewer of [a,b]){
    const across=await loadBalanceEstimateExperiment(viewer,{scope:'shared',uid:viewer===a?'a':'b',asOf:'2028-01-01'});
    assert.equal(across.result.estimatedBalance,bstate.balance+1500);
    assert.equal(across.context.snapshot.range.end,'2028-01-04');
   }
   assert.equal((await loadBalanceEstimateExperiment(member('disabled'),{scope:'shared',uid:'disabled',asOf:'2026-12-10'})).result.estimatedBalance,null);
   const reviewRef=doc(base,'reviews',s.id),latestReview=(await getDoc(reviewRef)).data();
   const correction={scope:'shared',uid:'a',id:s.id,expectedRevision:2,expectedReviewRevision:latestReview.reviewRevision,expectedFingerprint:readBalanceReview(latestReview,s.id,'shared','a',2).fingerprint,impact:'none',confirmed:true};
   await assert.rejects(correctBalanceReviewExperiment(a,{...correction,confirmed:false}),/invalid-correction/);
   await assert.rejects(correctBalanceReviewExperiment(a,{...correction,impact:'out'}),/invalid-impact/);
   await correctBalanceReviewExperiment(a,correction);
   assert.equal((await loadBalanceEstimateExperiment(b,{scope:'shared',uid:'b',asOf:'2026-12-10'})).result.estimatedBalance,bstate.balance);
   await assert.rejects(correctBalanceReviewExperiment(a,correction),/review-changed/);
   await assertFails(updateDoc(reviewRef,{impact:'in',reviewedBy:'a',reviewedAt:serverTimestamp()}));
   await correctBalanceReviewExperiment(b,{...correction,uid:'b',expectedReviewRevision:latestReview.reviewRevision+1,impact:'in'});
   assert.equal((await loadBalanceEstimateExperiment(a,{scope:'shared',uid:'a',asOf:'2026-12-10'})).result.estimatedBalance,bstate.balance+1500);
   assert.equal((await getDoc(reviewRef)).data().reviewRevision,latestReview.reviewRevision+2);
   const transfer={...s,id:'review-transfer',kind:'transfer',amount:2500,store:'架空振替'};
   const {id:transferId,...transferData}=transfer;
   await setDoc(doc(a,'transactions',transferId),transferData);
   const fresh=await loadBalanceEstimateExperiment(a,{scope:'shared',uid:'a',asOf:'2026-12-10'});
   const manual=previewIndividualBalanceReview(fresh.context,{id:transferId,impact:'out'});
   await saveBalanceReviewsExperiment(a,fresh.context,manual,{confirmed:true,expectedRevision:2});
   assert.equal((await loadBalanceEstimateExperiment(b,{scope:'shared',uid:'b',asOf:'2026-12-10'})).result.estimatedBalance,bstate.balance+1500-2500);



  });
 }finally{await env.cleanup()}
});

test('支払予定の試験用Rules: 作成・取消の競合・権限・基準残高の変更を検証',async()=>{
 const {saveTrialSchedule,trialStatementId,claimTrialSettlement,releaseTrialSettlement}=await import('../experiments/payment-schedule-transaction.mjs');
 const original=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/payment-schedule.rules.fragment','utf8'),marker='  match /{doc=**}';
 assert.equal(original.split(marker).length,2);
 const env=await initializeTestEnvironment({projectId:'demo-kakeibo-schedule',firestore:{rules:original.replace(marker,()=>fragment+marker)}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(db,'members',uid),{enabled});
   await setDoc(doc(db,'accountBalances/shared'),{scope:'shared',revision:1,date:'2026-12-01',balance:100000});
   await setDoc(doc(db,'personalSettings/a/accountBalances/current'),{scope:'personal',ownerUid:'a',revision:1,date:'2026-12-01',balance:200000});
  });
  const google={email_verified:true,firebase:{sign_in_provider:'google.com'}},member=uid=>env.authenticatedContext(uid,google).firestore();
  const a=member('a'),b=member('b'),ctx={scope:'shared',uid:'a',accountId:'shared-current',baselineRevision:1};
  const record={version:1,id:'card-a_2026-12',scope:'shared',accountId:'shared-current',revision:1,kind:'cardStatement',label:'架空請求',due:'2026-12-27',amount:32000,status:'scheduled'};
  const save=(db,context,rec,operation,expectedRevision,cardKey='card-a')=>saveTrialSchedule(db,context,{record:rec,cardKey,operation,expectedRevision,isCurrent:()=>true});
  const ref=db=>doc(db,'accountBalances/shared/paymentScheduleTrial/card-a_2026-12');
  const created=await Promise.allSettled([save(a,ctx,record,'create',0),save(b,{...ctx,uid:'b'},record,'create',0)]);
  assert.equal(created.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await getDoc(ref(b))).data().record.amount,32000);
  assert.equal(trialStatementId('card-a','2026-12-28'),record.id);
  // Different labels, amounts, and withdrawal dates cannot create a second bill for the same card/month.
  await assert.rejects(save(b,{...ctx,uid:'b'},{...record,label:'別名',amount:33000,due:'2026-12-28'},'create',0),/schedule-changed/);
  await assert.rejects(save(a,ctx,{...record,id:'arbitrary'},'create',0),/statement-id-mismatch/);
  const stored=(await getDoc(ref(a))).data();
  await assertFails(setDoc(doc(a,'accountBalances/shared/paymentScheduleTrial/arbitrary'),{...stored,record:{...record,id:'arbitrary'},actorUid:'a',updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(a,'accountBalances/shared/paymentScheduleTrial/card-b_2026-02'),{...stored,cardKey:'card-b',record:{...record,id:'card-b_2026-02',due:'2026-02-30'},actorUid:'a',updatedAt:serverTimestamp()}));
  // Different explicitly chosen card identities may have the same amount and date.
  await assertSucceeds(save(a,ctx,{...record,id:'card-b_2026-12'},'create',0,'card-b'));
  // Use a past fixture date so request.time is always after the synthetic settlement.
  const past={...record,id:'card-a_2026-11',due:'2026-11-27'};
  const pastOther={...past,id:'card-b_2026-11'};
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   await updateDoc(doc(db,'accountBalances/shared'),{date:'2026-11-01'});
   const row={date:past.due,amount:past.amount,status:'confirmed',kind:'settlement',paymentMethod:'bank',store:'架空精算',source:'manual'};
   await setDoc(doc(db,'transactions','settle-trial'),row);
   await setDoc(doc(db,'accountBalances/shared/reviews/settle-trial'),{scope:'shared',baselineRevision:1,reviewRevision:1,impact:'out',snapshot:row});
  });
  await save(a,ctx,past,'create',0);
  await save(b,{...ctx,uid:'b'},pastOther,'create',0,'card-b');
  const claim=(db,context,rec,cardKey)=>claimTrialSettlement(db,context,{record:rec,cardKey,transactionId:'settle-trial',expectedRevision:1,isCurrent:()=>true});
  const basePath='accountBalances/shared';
  const trialClaimRef=doc(a,basePath+'/settlementClaimsTrial/settle-trial');
  const reverseRef=doc(a,basePath+'/statementClaimsTrial/'+past.id);
  const statementRef=doc(a,basePath+'/paymentScheduleTrial/'+past.id);
  const claimValue={claimId:'syntheticClaimId0001',statementId:past.id,transactionId:'settle-trial',baselineRevision:1,statementRevision:1,reviewRevision:1,actorUid:'a',createdAt:serverTimestamp()};
  // Direct writes must not bypass the adapter's atomicity.
  await assertFails(setDoc(trialClaimRef,claimValue));
  await assertFails(setDoc(reverseRef,claimValue));
  const mixed=writeBatch(a);
  mixed.set(trialClaimRef,claimValue);
  mixed.set(reverseRef,claimValue);
  mixed.update(statementRef,{'record.status':'cancelled','record.revision':2,actorUid:'a',updatedAt:serverTimestamp()});
  await assertFails(mixed.commit());
  assert.equal((await getDoc(trialClaimRef)).exists(),false);
  assert.equal((await getDoc(reverseRef)).exists(),false);
  assert.equal((await getDoc(statementRef)).data().record.status,'scheduled');
  const claims=await Promise.allSettled([claim(a,ctx,past,'card-a'),claim(b,{...ctx,uid:'b'},pastOther,'card-b')]);
  assert.equal(claims.filter(x=>x.status==='fulfilled').length,1);
  const winner=claims[0].status==='fulfilled'?past:pastOther;
  const claimRef=doc(a,'accountBalances/shared/settlementClaimsTrial/settle-trial');
  assert.equal((await getDoc(claimRef)).data().statementId,winner.id);
  assert.equal((await getDoc(doc(a,'accountBalances/shared/statementClaimsTrial',winner.id))).data().transactionId,'settle-trial');
  await assertFails(deleteDoc(claimRef));
  await assert.rejects(save(a,ctx,winner,'cancel',1,winner===past?'card-a':'card-b'));
  assert.equal((await getDoc(doc(a,'accountBalances/shared/paymentScheduleTrial',winner.id))).data().record.status,'scheduled');
  // The other direction: two separate eligible bank settlements cannot reserve the same statement.
  const free=winner.id===past.id?pastOther:past;
  const freeCard=free.id===past.id?'card-a':'card-b';
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   const row={date:free.due,amount:free.amount,status:'confirmed',kind:'settlement',paymentMethod:'bank',store:'架空精算',source:'manual'};
   for(const id of ['settle-second','settle-third']){
    await setDoc(doc(db,'transactions',id),row);
    await setDoc(doc(db,basePath+'/reviews/'+id),{scope:'shared',baselineRevision:1,reviewRevision:1,impact:'out',snapshot:row});
   }
  });
  const claimFree=(db,context,id)=>claimTrialSettlement(db,context,{record:free,cardKey:freeCard,transactionId:id,expectedRevision:1,isCurrent:()=>true});
  const competing=await Promise.allSettled([claimFree(a,ctx,'settle-second'),claimFree(b,{...ctx,uid:'b'},'settle-third')]);
  assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
  const reserved=(await getDoc(doc(a,basePath+'/statementClaimsTrial/'+free.id))).data().transactionId;
  assert.equal(reserved,competing[0].status==='fulfilled'?'settle-second':'settle-third');
  const rejected=reserved==='settle-second'?'settle-third':'settle-second';
  assert.equal((await getDoc(doc(a,basePath+'/settlementClaimsTrial/'+rejected))).exists(),false);
  assert.equal((await getDoc(doc(a,basePath+'/settlementClaimsTrial/'+reserved))).data().statementId,free.id);
  assert.equal((await getDoc(doc(a,basePath+'/paymentScheduleTrial/'+free.id))).data().record.status,'scheduled');
  const privateCtx={...ctx,scope:'personal',accountId:'personal-current'},privateRecord={...record,scope:'personal',ownerUid:'a',accountId:'personal-current'};
  await assertSucceeds(save(a,privateCtx,privateRecord,'create',0));
  const privatePast={...privateRecord,id:'card-a_2026-11',due:past.due};
  const privateBase='personalSettings/a/accountBalances/current',privateId='settle-private';
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   await updateDoc(doc(db,privateBase),{date:'2026-11-01'});
   const row={date:privatePast.due,amount:privatePast.amount,status:'confirmed',kind:'settlement',paymentMethod:'bank',store:'架空個人精算',source:'manual'};
   await setDoc(doc(db,'personalTransactions',privateId),{...row,ownerUid:'a',visibility:'private'});
   await setDoc(doc(db,privateBase+'/reviews/'+privateId),{scope:'personal',ownerUid:'a',baselineRevision:1,reviewRevision:1,impact:'out',snapshot:row});
  });
  await assertSucceeds(save(a,privateCtx,privatePast,'create',0));
  await assertSucceeds(claimTrialSettlement(a,privateCtx,{record:privatePast,cardKey:'card-a',transactionId:privateId,expectedRevision:1,isCurrent:()=>true}));
  const ownClaim=doc(a,privateBase+'/settlementClaimsTrial/'+privateId);
  const ownReverse=doc(a,privateBase+'/statementClaimsTrial/'+privatePast.id);
  assert.equal((await getDoc(ownClaim)).data().statementId,privatePast.id);
  assert.equal((await getDoc(ownReverse)).data().transactionId,privateId);
  await assertFails(getDoc(doc(b,ownClaim.path)));
  await assertFails(getDoc(doc(b,ownReverse.path)));
  await assertFails(deleteDoc(doc(b,ownClaim.path)));
  assert.equal((await getDoc(doc(a,basePath+'/settlementClaimsTrial/'+privateId))).exists(),false);

  // Both directions must be released together; stale and unauthorized views cannot release a new pair.
  const expected=(await getDoc(claimRef)).data();
  const winnerReverse=doc(a,basePath+'/statementClaimsTrial/'+winner.id);
  await assertFails(deleteDoc(winnerReverse));
  const history=doc(a,basePath+'/claimReleaseHistoryTrial/'+expected.claimId);
  const incomplete=writeBatch(a);incomplete.delete(claimRef);incomplete.delete(winnerReverse);
  await assertFails(incomplete.commit());
  await assertFails(setDoc(history,{claim:expected,releasedBy:'a',releasedAt:serverTimestamp()}));
  const release=(db,context,value)=>releaseTrialSettlement(db,context,{expected:value,isCurrent:()=>true});
  const releases=await Promise.allSettled([release(a,ctx,expected),release(b,{...ctx,uid:'b'},expected)]);
  assert.equal(releases.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await getDoc(claimRef)).exists(),false);
  assert.equal((await getDoc(winnerReverse)).exists(),false);
  const archived=(await getDoc(history)).data();
  assert.deepEqual(archived.claim,expected);
  assert.equal(archived.releasedBy,releases[0].status==='fulfilled'?'a':'b');
  assert.ok(archived.releasedAt);
  await assertFails(updateDoc(history,{releasedBy:'b'}));
  await assertFails(deleteDoc(history));
  assert.equal((await getDoc(doc(a,basePath+'/paymentScheduleTrial/'+winner.id))).data().record.status,'scheduled');
  await assertSucceeds(claim(a,ctx,winner,winner===past?'card-a':'card-b'));
  assert.notEqual((await getDoc(claimRef)).data().claimId,expected.claimId);
  await assert.rejects(release(a,ctx,expected),/claim-changed/);
  assert.equal((await getDoc(claimRef)).exists(),true);
  const ownExpected=(await getDoc(ownClaim)).data();
  const unauthorized=writeBatch(b);unauthorized.delete(doc(b,ownClaim.path));unauthorized.delete(doc(b,ownReverse.path));
  await assertFails(unauthorized.commit());
  await assertFails(deleteDoc(ownClaim));
  await assertSucceeds(release(a,privateCtx,ownExpected));
  const ownHistory=doc(a,privateBase+'/claimReleaseHistoryTrial/'+ownExpected.claimId);
  assert.deepEqual((await getDoc(ownHistory)).data().claim,ownExpected);
  await assertFails(getDoc(doc(b,ownHistory.path)));
  await assertFails(deleteDoc(ownHistory));
  assert.equal((await getDoc(doc(a,basePath+'/claimReleaseHistoryTrial/'+ownExpected.claimId))).exists(),false);
  assert.equal((await getDoc(ownClaim)).exists(),false);
  assert.equal((await getDoc(ownReverse)).exists(),false);
  assert.equal((await getDoc(doc(a,'personalTransactions/'+privateId))).exists(),true);
  assert.equal((await getDoc(doc(a,privateBase+'/reviews/'+privateId))).exists(),true);

  const personal=db=>doc(db,'personalSettings/a/accountBalances/current/paymentScheduleTrial/card-a_2026-12');
  await assertFails(getDoc(personal(b)));await assertFails(getDoc(ref(member('outside'))));await assertFails(getDoc(ref(member('disabled'))));
  await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())));
  await assertFails(updateDoc(ref(a),{'record.amount':1,'record.revision':2,actorUid:'a',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(a),{'record.status':'paid','record.revision':2,actorUid:'a',updatedAt:serverTimestamp()}));
  const cancelled=await Promise.allSettled([save(a,ctx,record,'cancel',1),save(b,{...ctx,uid:'b'},record,'cancel',1)]);
  assert.equal(cancelled.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await getDoc(ref(a))).data().record.status,'cancelled');
  await assertFails(deleteDoc(ref(a)));
  await assert.rejects(save(a,ctx,record,'create',0),/schedule-changed/);
  assert.equal((await getDoc(personal(a))).data().record.status,'scheduled');
  await env.withSecurityRulesDisabled(async c=>updateDoc(doc(c.firestore(),'accountBalances/shared'),{revision:2}));
  await assert.rejects(save(a,ctx,{...record,id:'card-a_2027-01',due:'2027-01-27'},'create',0),/baseline-changed/);
  await assert.rejects(saveTrialSchedule(a,{...ctx,baselineRevision:2},{record:{...record,id:'card-a_2027-01',due:'2027-01-27'},cardKey:'card-a',operation:'create',expectedRevision:0,isCurrent:()=>false}),/context-changed/);
  assert.equal((await getDoc(doc(a,'accountBalances/shared'))).data().balance,100000);
 }finally{await env.cleanup()}
});
