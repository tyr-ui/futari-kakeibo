import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, serverTimestamp, deleteDoc, collection, query, where, getDocs, updateDoc, runTransaction, writeBatch } from 'firebase/firestore';
import { singleParts, emptyParts, normalize } from '../public/core.mjs';
import {recurringFixedStore} from '../public/recurring-fixed-store.mjs';
import {getDocsFromServer,getDocFromServer,orderBy,limit} from 'firebase/firestore';
import {loadBalanceReviewArchive} from '../public/account-balance-archive-read.mjs';
import {parseBalanceReviewArchive,createBalanceReviewArchive} from '../public/account-balance-review-archive.mjs';
import {createBalanceArchive} from '../public/account-balance-archive.mjs';
import {planBaselineChange} from '../public/account-balance-baseline.mjs';
import {initializeBalanceFromArchive} from '../public/account-balance-recovery.mjs';
import {loadBalanceEstimate} from '../public/account-balance-read.mjs';
import {saveBalanceReviews} from '../public/account-balance-review-store.mjs';
import {previewIndividualBalanceReview} from '../public/account-balance-batch-review.mjs';
import {convertMonthlyFixedCost,fixedCostConversionProject} from '../experiments/fixed-cost-conversion.mjs';
import {previewFixedCostRestore} from '../experiments/fixed-cost-restore-preview.mjs';
import {createLedgerBackup,parseLedgerBackup} from '../public/ledger-backup.mjs';
import {restoreFixedCostsExperiment} from '../experiments/fixed-cost-restore-transaction.mjs';
import {writeLedgerTransaction} from '../public/ledger-transaction-save.mjs';
import {planQuickReview,quickReviewWritePayload} from '../public/quick-review-demo.mjs';
let env;
const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const member = uid => env.authenticatedContext(uid, google).firestore();
const tx = (uid) => ({ date: '2026-11-01', store: '架空店舗', amount: 100, parts: singleParts('food', 100), source:'manual', status:'confirmed', note:'', createdBy:uid, updatedBy:uid, createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
before(async()=>{
  env = await initializeTestEnvironment({projectId:'demo-kakeibo',firestore:{rules:await readFile('firestore.rules','utf8')}});
  await env.withSecurityRulesDisabled(async ctx=>{
    for(const [id,enabled] of [['a',true],['b',true],['disabled',false]]) await setDoc(doc(ctx.firestore(),'members',id),{enabled});
  });
});
after(async()=>{await env?.cleanup()});
test('許可された2人は共有できるが、停止・未登録・未認証は読書不可', async()=>{
  await assertSucceeds(setDoc(doc(member('a'),'transactions/demo'),tx('a')));
  await assertSucceeds(getDoc(doc(member('b'),'transactions/demo')));
  for(const db of [member('disabled'),member('outside'),env.unauthenticatedContext().firestore(),env.authenticatedContext('a',{...google,email_verified:false}).firestore()]){
    await assertFails(getDoc(doc(db,'transactions/demo')));
    await assertFails(setDoc(doc(db,'transactions/no'),tx('outside')));
  }
});
test('自己登録・削除・他人名義の書き込みを拒否',async()=>{
  const db=member('a');
  await assertFails(setDoc(doc(db,'members/a'),{enabled:true,admin:true}));
  await assertFails(setDoc(doc(member('outside'),'members/outside'),{enabled:true}));
  await assertFails(setDoc(doc(db,'transactions/forged'),tx('b')));
  await assertFails(deleteDoc(doc(db,'transactions/demo')));
  await assertFails(setDoc(doc(db,'transactions/mail'),{...tx('a'),source:'mail'}));
});

test('個人明細は本人のみ。明示共有したものは相手が閲覧のみ可能、解除で再び拒否', async()=>{
  const a=member('a'),b=member('b'),out=member('outside'),path='personalTransactions/personal-a';
  const d=doc(a,path);
  await assertSucceeds(setDoc(d,{...tx('a'),ownerUid:'a',visibility:'private'}));
  await assertSucceeds(getDoc(d));
  await assertFails(getDoc(doc(b,path)));
  await assertFails(getDoc(doc(out,path)));
  await assertFails(getDocs(collection(b,'personalTransactions')));
  await assertSucceeds(getDocs(query(collection(a,'personalTransactions'),where('ownerUid','==','a'))));
  await assertFails(getDocs(query(collection(b,'personalTransactions'),where('ownerUid','==','a'))));
  const visible=db=>getDocs(query(collection(db,'personalTransactions'),where('visibility','==','shared')));
  const before=await assertSucceeds(visible(b));assert.equal(before.size,0);
  await assertFails(setDoc(doc(b,'personalTransactions/forged'),{...tx('b'),ownerUid:'a',visibility:'private'}));
  await assertFails(setDoc(doc(a,'personalTransactions/no-visibility'),{...tx('a'),ownerUid:'a'}));
  await assertFails(setDoc(doc(a,'personalTransactions/mail'),{...tx('a'),source:'mail',ownerUid:'a',visibility:'private'}));
  await assertFails(setDoc(doc(a,'transactions/with-personal-fields'),{...tx('a'),ownerUid:'a',visibility:'private'}));
  await assertSucceeds(updateDoc(d,{visibility:'shared',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(b,path)));
  const shared=await assertSucceeds(visible(b));assert.equal(shared.size,1);
  await assertFails(visible(out));
  await assertFails(updateDoc(doc(b,path),{visibility:'private',updatedBy:'b',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(d,{ownerUid:'b',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(d,{visibility:'private',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assertFails(getDoc(doc(b,path)));
  assert.equal((await assertSucceeds(visible(b))).size,0);
});
test('本人のみ明細の一括共有は本人のbatch更新だけ許可し相手は閲覧のみ',async()=>{
 const a=member('a'),b=member('b');
 for(const id of ['bulk-1','bulk-2'])await assertSucceeds(setDoc(doc(a,'personalTransactions',id),{...tx('a'),ownerUid:'a',visibility:'private'}));
 const forged=writeBatch(b);
 for(const id of ['bulk-1','bulk-2'])forged.update(doc(b,'personalTransactions',id),{visibility:'shared',updatedBy:'b',updatedAt:serverTimestamp()});
 await assertFails(forged.commit());
 const batch=writeBatch(a);
 for(const id of ['bulk-1','bulk-2'])batch.update(doc(a,'personalTransactions',id),{visibility:'shared',updatedBy:'a',updatedAt:serverTimestamp()});
 await assertSucceeds(batch.commit());
 for(const id of ['bulk-1','bulk-2']){
  const data=(await getDoc(doc(b,'personalTransactions',id))).data();
  assert.equal(data.visibility,'shared');assert.equal(data.amount,tx('a').amount);assert.equal(data.store,tx('a').store);
 }
});
test('個人予算は本人のみアクセスできる',async()=>{
  const a=member('a'),b=member('b');
  await assertSucceeds(setDoc(doc(a,'personalSettings/a'),{amount:1000,housingSupport:0}));
  await assertSucceeds(getDoc(doc(a,'personalSettings/a')));
  await assertFails(getDoc(doc(b,'personalSettings/a')));
  await assertFails(setDoc(doc(b,'personalSettings/a'),{amount:2000,housingSupport:0}));
});

test('取引区分と支払い方法の検証、旧形式の消失防止',async()=>{const db=member('a');const d=doc(db,'transactions/new-type');await assertSucceeds(setDoc(d,{...tx('a'),kind:'transfer',paymentMethod:'bank',parts:emptyParts()}));await assertFails(setDoc(doc(db,'transactions/bad-transfer'),{...tx('a'),kind:'transfer'}));await assertFails(setDoc(doc(db,'transactions/bad-refund'),{...tx('a'),kind:'refund'}));await assertFails(setDoc(doc(db,'transactions/bad-method'),{...tx('a'),paymentMethod:'invalid'}));await assertFails(setDoc(doc(db,'transactions/bad-kind'),{...tx('a'),kind:'other'}));const snap=await getDoc(d);const old=snap.data();const {kind,paymentMethod,...rest}=old;await assertFails(setDoc(d,{...rest,parts:singleParts('food',100),updatedAt:serverTimestamp()}));await assertSucceeds(updateDoc(d,{kind:'expense',parts:singleParts('food',100),updatedAt:serverTimestamp()}));await assertSucceeds(setDoc(doc(db,'personalTransactions/transfer-a'),{...tx('a'),kind:'contribution',parts:emptyParts(),ownerUid:'a',visibility:'private'}));await assertFails(getDoc(doc(member('b'),'personalTransactions/transfer-a')));
 await assertSucceeds(setDoc(doc(db,'transactions/advance-out'),{...tx('a'),kind:'advance',amount:8000,parts:emptyParts()}));
 await assertSucceeds(setDoc(doc(db,'transactions/advance-back'),{...tx('a'),kind:'advance',amount:-3000,parts:emptyParts()}));
 await assertFails(setDoc(doc(db,'transactions/advance-parts'),{...tx('a'),kind:'advance',amount:8000}));
 await assertSucceeds(setDoc(doc(db,'transactions/clothing'),{...tx('a'),parts:singleParts('clothing',100)}));
 const oldParts={housing:0,food:100,daily:0,utilities:0,communication:0,dining:0,furniture:0,moving:0,transport:0,leisure:0,other:0,unknown:0};
 await assertSucceeds(setDoc(doc(db,'transactions/old-parts'),{...tx('a'),parts:oldParts}));
 await assertFails(setDoc(doc(db,'transactions/bogus-parts'),{...tx('a'),parts:{...oldParts,bogus:0}}));});

test('固定費予定の共有・個人の権限分離と値検証',async()=>{const a=member('a'),b=member('b'),out=member('outside');const p={name:'架空家賃',amount:100,day:31,category:'housing',active:true,createdBy:'a',createdAt:serverTimestamp(),updatedBy:'a',updatedAt:serverTimestamp()};await assertSucceeds(setDoc(doc(a,'fixedCosts/shared'),p));await assertSucceeds(getDoc(doc(b,'fixedCosts/shared')));await assertFails(getDoc(doc(out,'fixedCosts/shared')));await assertFails(setDoc(doc(a,'fixedCosts/bad'),{...p,day:32}));await assertFails(setDoc(doc(a,'fixedCosts/badamount'),{...p,amount:-1}));const path='personalSettings/a/fixedCosts/private';await assertSucceeds(setDoc(doc(a,path),p));await assertSucceeds(getDocs(collection(a,'personalSettings/a/fixedCosts')));await assertFails(getDocs(collection(b,'personalSettings/a/fixedCosts')));await assertFails(getDoc(doc(b,path)));await assertFails(setDoc(doc(b,path),{...p,updatedBy:'b'}));await assertSucceeds(updateDoc(doc(a,path),{active:false,updatedAt:serverTimestamp()}));await assertFails(deleteDoc(doc(b,path)));await assertFails(deleteDoc(doc(out,path)));await assertSucceeds(deleteDoc(doc(a,path)));await assertSucceeds(updateDoc(doc(b,'fixedCosts/shared'),{active:false,updatedBy:'b',updatedAt:serverTimestamp()}));await assertFails(deleteDoc(doc(out,'fixedCosts/shared')));await assertSucceeds(deleteDoc(doc(b,'fixedCosts/shared')));
 // Optional stop/resume month boundaries: well-formed periods pass, malformed fail.
 await assertSucceeds(setDoc(doc(a,'fixedCosts/stopped'),{...p,active:false,activePeriods:'*/2026-12'}));
 await assertSucceeds(setDoc(doc(a,'fixedCosts/resumed'),{...p,activePeriods:'*/2026-12,2027-03/*'}));
 await assertFails(setDoc(doc(a,'fixedCosts/badperiod'),{...p,activePeriods:'2026-13/*'}));
 await assertFails(setDoc(doc(a,'fixedCosts/badperiod2'),{...p,activePeriods:'x'}));
 await assertFails(setDoc(doc(a,'fixedCosts/badperiod3'),{...p,activePeriods:202612}));
 await assertSucceeds(deleteDoc(doc(a,'fixedCosts/stopped')));await assertSucceeds(deleteDoc(doc(a,'fixedCosts/resumed')));});


test('固定費の周期変更と復元では試験用コレクションに原子的に保存する',async t=>{
 const marker='  match /{doc=**}';
 const rules=await readFile('experiments/firestore-pre-annual-balance.rules','utf8');
 assert.equal(rules.split(marker).length,2);
 // The annual paths are enabled only in this emulator project.
 const annualRules=`
  function annualConversionCreate() {
   let d = request.resource.data;
   let fields = ['name','amount','day','category','active','cycle','paymentMonth','createdBy','createdAt','updatedBy','updatedAt'];
   return d.keys().hasAll(fields) && d.keys().hasOnly(fields)
    && d.cycle == 'annual' && d.paymentMonth is int && d.paymentMonth >= 1 && d.paymentMonth <= 12
    && d.name is string && d.name.size() > 0 && d.name.size() <= 120
    && d.amount is int && d.amount > 0 && d.amount <= 100000000
    && d.day is int && d.day >= 1 && d.day <= 31 && d.active is bool
    && d.category in ['housing','food','daily','utilities','communication','dining','furniture','moving','transport','leisure','other','unknown']
    && d.createdBy == request.auth.uid && d.updatedBy == request.auth.uid
    && d.createdAt == request.time && d.updatedAt == request.time;
  }
  match /annualFixedCosts/{id} {
   allow read: if member();
   allow create: if member() && id != 'restore-denied' && annualConversionCreate();
  }
  match /personalSettings/{uid}/annualFixedCosts/{id} {
   allow read: if member() && request.auth.uid == uid;
   allow create: if member() && request.auth.uid == uid && annualConversionCreate();
  }
 `;
 const conversionEnv=await initializeTestEnvironment({
  projectId:fixedCostConversionProject,
  firestore:{rules:rules.replace(marker,annualRules+marker)}
 });
 try{
  await conversionEnv.clearFirestore();
  await conversionEnv.withSecurityRulesDisabled(async ctx=>{
   await setDoc(doc(ctx.firestore(),'members/a'),{enabled:true});
   await setDoc(doc(ctx.firestore(),'members/b'),{enabled:true});
  });
  const a=conversionEnv.authenticatedContext('a',google).firestore();
  const b=conversionEnv.authenticatedContext('b',google).firestore();
  const monthly=doc(a,'fixedCosts','sample'),annual=doc(a,'annualFixedCosts','sample');
  const personalMonthly=doc(a,'personalSettings/a/fixedCosts/sample');
  const personalAnnual=doc(a,'personalSettings/a/annualFixedCosts/sample');
  const stamp=serverTimestamp();
  const plan={name:'架空の会費',amount:1000,day:31,category:'other',active:true,
   createdAt:stamp,updatedAt:stamp,createdBy:'a',updatedBy:'a'};
  await setDoc(monthly,plan);
  await setDoc(personalMonthly,{...plan,active:false});
  const before=(await getDoc(monthly)).data();
  const choices={id:'sample',expectedUpdatedAt:before.updatedAt,annualAmount:10500,paymentMonth:2};

  // Reads and deletion of the monthly document are allowed. The forged actor
  // causes the annual creation to fail at commit time, rolling back the deletion.
  await assertFails(convertMonthlyFixedCost(a,'b','shared',choices));
  assert.deepEqual((await getDoc(monthly)).data(),before);
  assert.equal((await getDoc(annual)).exists(),false);

  await updateDoc(doc(b,'fixedCosts','sample'),{amount:1200,updatedAt:serverTimestamp(),updatedBy:'b'});
  const afterEdit=(await getDoc(monthly)).data();
  await assert.rejects(convertMonthlyFixedCost(a,'a','shared',choices),/別の端末で変更/);
  assert.deepEqual((await getDoc(monthly)).data(),afterEdit);
  assert.equal((await getDoc(annual)).exists(),false);

  await convertMonthlyFixedCost(a,'a','shared',{...choices,expectedUpdatedAt:afterEdit.updatedAt});
  assert.equal((await getDoc(monthly)).exists(),false);
  const converted=(await getDoc(annual)).data();
  assert.deepEqual(
   [converted.name,converted.amount,converted.day,converted.category,converted.active,converted.cycle,converted.paymentMonth],
   ['架空の会費',10500,31,'other',true,'annual',2]
  );
  await assert.rejects(convertMonthlyFixedCost(a,'a','shared',choices),/見つからない/);
  assert.deepEqual((await getDoc(annual)).data(),converted);

  await setDoc(monthly,plan);
  const replacement=(await getDoc(monthly)).data();
  await assert.rejects(convertMonthlyFixedCost(a,'a','shared',{...choices,expectedUpdatedAt:replacement.updatedAt}),/同じID/);
  assert.deepEqual((await getDoc(monthly)).data(),replacement);
  assert.deepEqual((await getDoc(annual)).data(),converted);

  const privateBefore=(await getDoc(personalMonthly)).data();
  await assertFails(convertMonthlyFixedCost(b,'a','personal',{...choices,expectedUpdatedAt:privateBefore.updatedAt}));
  assert.deepEqual((await getDoc(personalMonthly)).data(),privateBefore);
  assert.equal((await getDoc(personalAnnual)).exists(),false);
  await convertMonthlyFixedCost(a,'a','personal',{...choices,expectedUpdatedAt:privateBefore.updatedAt});
  assert.equal((await getDoc(personalMonthly)).exists(),false);
  assert.equal((await getDoc(personalAnnual)).data().active,false);
  await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts/sample')));
  assert.deepEqual((await getDoc(monthly)).data(),replacement);
  assert.deepEqual((await getDoc(annual)).data(),converted);

  await t.test('通常画面用の保存モジュールは両周期を確認し、周期変更・拒否・家計分離を原子的に扱う',async()=>{
   const api={doc,collection,getDocsFromServer,runTransaction,serverTimestamp};
   let current=true;
   const shared=recurringFixedStore(api,a,{scope:'shared',uid:'a',isCurrent:()=>current});
   const personal=recurringFixedStore(api,a,{scope:'personal',uid:'a',isCurrent:()=>current});
   const id='screen-recurring',monthly={name:'架空年会費',amount:1000,day:31,category:'other',active:true};
   const yearly={...monthly,amount:12000,cycle:'annual',paymentMonth:6};
   await shared.save(id,monthly);
   const old={...(await getDoc(doc(a,'fixedCosts',id))).data(),id};
   await assert.rejects(shared.save(id,monthly),/同じID/);
   await personal.save(id,yearly);
   await shared.save(id,yearly,old);
   assert.equal((await getDoc(doc(a,'fixedCosts',id))).exists(),false);
   const annualRef=doc(a,'annualFixedCosts',id);
   const saved={...(await getDoc(annualRef)).data(),id};
   assert.equal(saved.paymentMonth,6);
   // An outdated monthly form cannot recreate the old path.
   await assert.rejects(shared.save(id,monthly,old),/同じID/);
   const own=(await personal.load()).annual.find(x=>x.id===id);
   assert.equal(own.amount,12000);
   await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts',id)));
   current=false;
   await assert.rejects(shared.save('screen-cancelled',yearly),/家計が切り替わりました/);
   current=true;
   // A denied delete must also roll back the new monthly document.
   await assertFails(shared.save(id,monthly,saved));
   assert.equal((await getDoc(doc(a,'fixedCosts',id))).exists(),false);
   assert.equal((await getDoc(annualRef)).data().amount,12000);
   // Existing test rules permit annual creation only; update/delete are tested
   // separately when the production-compatible rules candidate is integrated.
  });

  const makeBackup=(scope,fixedCosts)=>({format:'futari-ledger-recurring-backup-v2',scope,fixedCosts});
  const confirm=backup=>previewFixedCostRestore(backup,{scope:backup.scope,monthly:[],annual:[]});
  const monthlyPlan=id=>({id,name:'架空の定期費',amount:900,day:31,category:'other',active:true});
  const annualPlan=id=>({...monthlyPlan(id),cycle:'annual',paymentMonth:2,amount:10800,active:false});
  const restore=(db,uid,backup,preview=confirm(backup))=>
   restoreFixedCostsExperiment(db,uid,backup.scope,backup,preview,()=>true);

  await t.test('年払いの作成が拒否されると同じ復元の月払いも保存されない',async()=>{
   const m=doc(a,'fixedCosts','restore-uncommitted'),an=doc(a,'annualFixedCosts','restore-denied');
   const backup=makeBackup('shared',[monthlyPlan(m.id),annualPlan(an.id)]);
   await assertFails(restore(a,'a',backup));
   assert.equal((await getDoc(m)).exists(),false);
   assert.equal((await getDoc(an)).exists(),false);
  });

  await t.test('プレビュー後に別端末が同じIDを登録すると既存予定と追加候補を変更しない',async()=>{
   const conflict=doc(b,'fixedCosts','restore-concurrent'),fresh=doc(a,'fixedCosts','restore-other');
   const backup=makeBackup('shared',[annualPlan(conflict.id),monthlyPlan(fresh.id)]);
   const preview=confirm(backup);
   await setDoc(conflict,{...plan,createdBy:'b',updatedBy:'b'});
   const original=(await getDoc(conflict)).data();
   await assert.rejects(restore(a,'a',backup,preview),/復元候補が変わりました/);
   assert.deepEqual((await getDoc(conflict)).data(),original);
   assert.equal((await getDoc(doc(a,'annualFixedCosts',conflict.id))).exists(),false);
   assert.equal((await getDoc(fresh)).exists(),false);
  });

  await t.test('2端末が同じIDを別周期で復元しても片方の復元だけが完了する',async()=>{
   const bothId='restore-race',leftId='restore-left',rightId='restore-right';
   const requests=[
    [a,'a',makeBackup('shared',[monthlyPlan(bothId),annualPlan(leftId)])],
    [b,'b',makeBackup('shared',[annualPlan(bothId),monthlyPlan(rightId)])]
   ];
   const outcomes=await Promise.allSettled(requests.map(([db,uid,backup])=>restore(db,uid,backup)));
   assert.equal(outcomes.filter(result=>result.status==='fulfilled').length,1);
   const monthlyWon=outcomes[0].status==='fulfilled';
   assert.equal(outcomes[monthlyWon?0:1].value,2);
   assert.equal((await getDoc(doc(a,'fixedCosts',bothId))).exists(),monthlyWon);
   assert.equal((await getDoc(doc(a,'annualFixedCosts',bothId))).exists(),!monthlyWon);
   assert.equal((await getDoc(doc(a,'annualFixedCosts',leftId))).exists(),monthlyWon);
   assert.equal((await getDoc(doc(a,'fixedCosts',rightId))).exists(),!monthlyWon);
  });

  await t.test('個人家計の復元で停止中の年払いを保持し、再試行で重複しない',async()=>{
   const m='restore-personal-monthly',an='restore-personal-annual';
   const backup=makeBackup('personal',[monthlyPlan(m),annualPlan(an)]);
   const monthlyRef=doc(a,'personalSettings/a/fixedCosts',m);
   const annualRef=doc(a,'personalSettings/a/annualFixedCosts',an);
   await assertFails(restore(b,'a',backup));
   const confirmed=confirm(backup);
   assert.equal(await restore(a,'a',backup,confirmed),2);
   await assert.rejects(restore(a,'a',backup,confirmed),/復元候補が変わりました/);
   const monthly=(await getDoc(monthlyRef)).data(),annual=(await getDoc(annualRef)).data();
   assert.equal(Object.hasOwn(monthly,'cycle'),false);
   assert.deepEqual([annual.cycle,annual.amount,annual.paymentMonth,annual.active],['annual',10800,2,false]);
   const current=previewFixedCostRestore(backup,{
    scope:'personal',monthly:[{...monthly,id:m}],annual:[{...annual,id:an}]
   });
   assert.equal(await restore(a,'a',backup,current),0);
   assert.equal((await getDoc(doc(a,'fixedCosts',m))).exists(),false);
   await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts',an)));
  });

  await t.test('旧クライアントの読取・編集と旧バックアップは移動済みの年払いを月払いに戻さない',async()=>{
   const id='legacy-cycle-moved';
   const oldRef=doc(b,'fixedCosts',id),annualRef=doc(a,'annualFixedCosts',id);
   await setDoc(doc(a,'fixedCosts',id),plan);
   const stale=await getDoc(oldRef);
   const exportLegacy=async()=>{
    const snapshot=await getDocs(collection(b,'fixedCosts'));
    const monthly=snapshot.docs.map(d=>({...d.data(),id:d.id}));
    return parseLedgerBackup(createLedgerBackup('shared',[],monthly,{amount:0,housingSupport:0},'b'));
   };
   const archive=await exportLegacy();
   assert.ok(archive.fixedCosts.some(item=>item.id===id));
   await convertMonthlyFixedCost(a,'a','shared',{id,expectedUpdatedAt:stale.data().updatedAt,annualAmount:10800,paymentMonth:2});
   const current=await exportLegacy();
   assert.equal(current.format,'futari-ledger-backup-v1');
   assert.ok(current.fixedCosts.length>0);
   assert.equal(current.fixedCosts.some(item=>item.id===id),false);

   // Match the existing editor's stale snapshot check before writing.
   await assert.rejects(runTransaction(b,async tx=>{
    const fresh=await tx.get(oldRef);
    if(!fresh.exists()||!fresh.data().updatedAt.isEqual(stale.data().updatedAt))throw Error('開き直してください');
    tx.update(oldRef,{amount:950,updatedAt:serverTimestamp(),updatedBy:'b'});
   }),/開き直してください/);
   const stored=(await getDoc(annualRef)).data();
   const destination={scope:'shared',monthly:current.fixedCosts,annual:[{id,...stored}]};
   const preview=previewFixedCostRestore(archive,destination);
   assert.deepEqual(preview.conflicts,[{id,reason:'different-cycle'}]);
   assert.deepEqual(preview.additions,[]);
   assert.equal((await getDoc(oldRef)).exists(),false);
   assert.equal((await getDoc(annualRef)).data().amount,10800);
  });

 }finally{
  await conversionEnv.cleanup();
 }
});

test('家賃補助の収入限定と旧フィールド省略拒否',async()=>{const a=member('a'),d=doc(a,'transactions/housing-support');await assertSucceeds(setDoc(d,{...tx('a'),kind:'income',housingSupport:true,parts:emptyParts()}));await assertFails(setDoc(doc(a,'transactions/bad-support'),{...tx('a'),housingSupport:true}));await assertFails(setDoc(doc(a,'transactions/bad-support2'),{...tx('a'),kind:'income',parts:emptyParts(),housingSupport:'yes'}));const {housingSupport,...rest}=(await getDoc(d)).data();await assertFails(setDoc(d,{...rest,updatedAt:serverTimestamp()}));});

test('本人の明細取得はownerUidで限定し、別年を含む全期間の本人記録だけを返す',async()=>{
 const a=member('a'),b=member('b');
 await assertSucceeds(setDoc(doc(a,'personalTransactions/lazy-a-previous'),{...tx('a'),date:'2025-12-31',ownerUid:'a',visibility:'private'}));
 await assertSucceeds(setDoc(doc(a,'personalTransactions/lazy-a-current'),{...tx('a'),date:'2026-12-02',ownerUid:'a',visibility:'private'}));
 await assertSucceeds(setDoc(doc(b,'personalTransactions/lazy-b-current'),{...tx('b'),date:'2026-12-02',ownerUid:'b',visibility:'private'}));
 const own=(db,uid)=>getDocs(query(collection(db,'personalTransactions'),where('ownerUid','==',uid)));
 const result=await assertSucceeds(own(a,'a'));
 assert.ok(result.docs.some(d=>d.id==='lazy-a-previous'));
 assert.ok(result.docs.some(d=>d.id==='lazy-a-current'));
 assert.ok(result.docs.every(d=>d.data().ownerUid==='a'));
 await assertFails(own(b,'a'));
 await assertFails(own(member('disabled'),'a'));
 const ownAmount=(db,uid,amount)=>getDocs(query(collection(db,'personalTransactions'),where('ownerUid','==',uid),where('amount','==',amount)));
 const equal=await assertSucceeds(ownAmount(a,'a',100));
 assert.ok(equal.docs.some(d=>d.id==='lazy-a-current'));
 assert.ok(equal.docs.every(d=>d.data().ownerUid==='a'&&d.data().amount===100));
 assert.equal((await assertSucceeds(ownAmount(a,'a',987654))).size,0);
 await assertFails(ownAmount(b,'a',100));
 await assertFails(ownAmount(member('disabled'),'a',100));
});

// Isolated experiment uses a separate demo project and test-only rules.
import './ledger-link-experiment.test.mjs';

test('管理者取込済みの個人メールは本人だけ編集でき、一般クライアントは作成や取得元変更不可',async()=>{
 const a=member('a'),b=member('b'),path='personalTransactions/admin-import-test';
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),path),{...tx('a'),source:'mail',ownerUid:'a',visibility:'private',createdBy:'importer',updatedBy:'importer',kind:'expense',paymentMethod:'card'}));
 await assertSucceeds(getDoc(doc(a,path)));await assertFails(getDoc(doc(b,path)));
 await assertSucceeds(updateDoc(doc(a,path),{status:'confirmed',updatedBy:'a',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(a,path),{source:'manual',updatedBy:'a',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(a,path),{ownerUid:'b',updatedBy:'a',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(b,path),{status:'excluded',updatedBy:'b',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(a,'personalTransactions/client-mail'),{...tx('a'),source:'mail',ownerUid:'a',visibility:'private'}));
});

test('銀行通知候補は取引と別のコレクションに隔離し、個人は本人のみ、クライアント書込は拒否',async()=>{
 const shared='bankCandidates/bank-test',personal='personalSettings/a/bankCandidates/bank-test';
 await env.withSecurityRulesDisabled(async ctx=>{for(const path of [shared,personal])await setDoc(doc(ctx.firestore(),path),{kind:'incoming',date:'2026-12-04',amount:1234,review:'unreviewed'})});
 const a=member('a'),b=member('b');
 await assertSucceeds(getDoc(doc(a,shared)));await assertSucceeds(getDoc(doc(b,shared)));
 await assertSucceeds(getDocs(collection(a,'bankCandidates')));await assertSucceeds(getDoc(doc(a,personal)));
 await assertSucceeds(getDocs(collection(a,'personalSettings/a/bankCandidates')));
 await assertFails(getDoc(doc(b,personal)));await assertFails(getDocs(collection(b,'personalSettings/a/bankCandidates')));
 for(const db of [member('disabled'),member('outside'),env.unauthenticatedContext().firestore()]){
  await assertFails(getDoc(doc(db,shared)));await assertFails(getDoc(doc(db,personal)));
 }
 for(const [db,path] of [[a,shared],[b,shared],[a,personal]]){
  await assertFails(updateDoc(doc(db,path),{review:'registered'}));await assertFails(deleteDoc(doc(db,path)));await assertFails(setDoc(doc(db,path+'-forged'),{review:'unreviewed'}));
 }
 assert.equal((await getDoc(doc(a,'transactions/bank-test'))).exists(),false);
});

import {resolveBankCandidate,bankCandidateDraft} from '../public/bank-candidates.mjs';
test('銀行候補の確認・取引作成は原子的に一度だけ許可し、予定や改ざんを拒否する',async()=>{
 const a=member('a'),b=member('b'),id=n=>'bank_'+n.repeat(64);
 const make=(n,scope,kind='incoming')=>({id:id(n),scope,kind,date:'2026-12-04',amount:1234,review:'unreviewed',...(scope==='personal'?{ownerUid:'a'}:{})});
 const rows=[make('1','shared'),make('2','personal'),make('3','shared','debitPlanned'),make('4','shared','outgoing'),make('5','personal'),make('6','personal')];
 const path=r=>r.scope==='personal'?'personalSettings/a/bankCandidates/'+r.id:'bankCandidates/'+r.id;
 await env.withSecurityRulesDisabled(async ctx=>{for(const row of rows){const {id,...data}=row;await setDoc(doc(ctx.firestore(),path(row)),data)}});
 const api={doc,runTransaction,serverTimestamp};
 const decision={confirmedActual:true,kind:'income',store:'架空銀行'};
 const resolve=(db,row,d=decision,uid='a')=>resolveBankCandidate({api,db,row,scope:row.scope,uid,decision:d});
 const review={review:'registered',reviewedBy:'a',reviewedAt:serverTimestamp()};
 const draft=(r,d=decision)=>({...bankCandidateDraft(r,d,r.scope,'a').draft,createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
 const s=rows[0],personal=rows[1],planned=rows[2],out=rows[3],privateDismiss=rows[4];
 await assertFails(setDoc(doc(a,'transactions',s.id),draft(s)));
 await assertFails(updateDoc(doc(a,path(s)),review));
 const forged=writeBatch(a);forged.set(doc(a,'transactions',s.id),{...draft(s),amount:999});forged.update(doc(a,path(s)),review);await assertFails(forged.commit());
 const race=await Promise.allSettled([resolve(a,s),resolve(a,s)]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 const registered=(await getDoc(doc(a,'transactions',s.id))).data();assert.equal(registered.amount,1234);assert.equal(registered.kind,'income');assert.equal((await getDoc(doc(a,path(s)))).data().review,'registered');
 await assertFails(updateDoc(doc(a,path(s)),{review:'unreviewed',reviewedBy:'a',reviewedAt:serverTimestamp()}));
 await assertFails(getDoc(doc(b,path(personal))));
 await assertFails(setDoc(doc(b,'personalTransactions',personal.id),{...tx('b'),ownerUid:'b',visibility:'private'}));
 await assertSucceeds(resolve(a,personal));assert.equal((await getDoc(doc(a,'personalTransactions',personal.id))).data().visibility,'shared');await assertSucceeds(getDoc(doc(b,'personalTransactions',personal.id)));
 const privateEntry=rows[5];await assertSucceeds(resolve(a,privateEntry,{...decision,visibility:'private'}));assert.equal((await getDoc(doc(a,'personalTransactions',privateEntry.id))).data().visibility,'private');await assertFails(getDoc(doc(b,'personalTransactions',privateEntry.id)));
 const invalid=writeBatch(a);invalid.set(doc(a,'transactions',planned.id),{...tx('a'),date:planned.date,amount:planned.amount,parts:singleParts('unknown',planned.amount)});invalid.update(doc(a,path(planned)),review);await assertFails(invalid.commit());
 await assertSucceeds(resolve(a,planned,{dismiss:true}));assert.equal((await getDoc(doc(a,path(planned)))).data().review,'dismissed');assert.equal((await getDoc(doc(a,'transactions',planned.id))).exists(),false);
 const settle={...decision,kind:'settlement'};await assertSucceeds(resolve(a,out,settle));assert.equal((await getDoc(doc(a,'transactions',out.id))).data().kind,'settlement');
 await assertSucceeds(resolve(a,privateDismiss,{dismiss:true}));assert.equal((await getDoc(doc(a,path(privateDismiss)))).data().review,'dismissed');
});

test('年払いの公開候補Rulesで登録・更新・停止・再開・逆方向の周期変更・削除と本人の権限を検証する',async()=>{
 const base=await readFile('experiments/firestore-pre-annual-balance.rules','utf8'),candidate=await readFile('experiments/annual-fixed-production-candidate.rules','utf8');
 const start=candidate.indexOf('  function validAnnualFixed(d) {'),end=candidate.indexOf('  match /members/{uid} {',start);
 assert.ok(start>=0&&end>start);
 assert.equal(candidate.slice(0,start)+candidate.slice(end),base);
 const trial=await initializeTestEnvironment({projectId:'demo-kakeibo-annual-candidate',firestore:{rules:candidate}});
 try{
  await trial.clearFirestore();
  await trial.withSecurityRulesDisabled(async ctx=>{for(const [id,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(ctx.firestore(),'members',id),{enabled})});
  const a=trial.authenticatedContext('a',google).firestore(),b=trial.authenticatedContext('b',google).firestore();
  const api={doc,collection,getDocsFromServer,runTransaction,serverTimestamp};
  const shared=recurringFixedStore(api,a,{scope:'shared',uid:'a',isCurrent:()=>true});
  const partner=recurringFixedStore(api,b,{scope:'shared',uid:'b',isCurrent:()=>true});
  const own=recurringFixedStore(api,a,{scope:'personal',uid:'a',isCurrent:()=>true});
  const monthly={name:'架空会費',amount:1000,day:31,category:'other',active:true};
  const annual={...monthly,amount:12000,cycle:'annual',paymentMonth:2};
  await shared.save('annual',annual);
  await own.save('annual',annual);
  const path=doc(a,'annualFixedCosts','annual'),original={...(await getDoc(path)).data(),id:'annual'};
  assert.equal((await partner.load()).annual.length,1);
  await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts/annual')));
  await assertFails(getDocs(collection(b,'personalSettings/a/annualFixedCosts')));
  for(const db of [trial.authenticatedContext('outside',google).firestore(),trial.authenticatedContext('disabled',google).firestore(),trial.unauthenticatedContext().firestore()]){
   await assertFails(getDoc(doc(db,'annualFixedCosts','annual')));
   await assertFails(deleteDoc(doc(db,'annualFixedCosts','annual')));
  }
  await assertFails(updateDoc(doc(b,'annualFixedCosts','annual'),{paymentMonth:13,updatedBy:'b',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(b,'annualFixedCosts','annual'),{createdBy:'b',updatedBy:'b',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(b,'annualFixedCosts','annual'),{cycle:'monthly',updatedBy:'b',updatedAt:serverTimestamp()}));
  await partner.save('annual',{...annual,active:false},original);
  const stopped={...(await getDoc(path)).data(),id:'annual'};
  assert.equal(stopped.active,false);assert.equal(stopped.createdBy,'a');
  await assert.rejects(shared.save('annual',annual,original),/他の端末/);
  await shared.save('annual',annual,stopped);
  const resumed={...(await getDoc(path)).data(),id:'annual'};assert.equal(resumed.active,true);
  await shared.save('annual',monthly,resumed);
  assert.equal((await getDoc(path)).exists(),false);
  const converted=(await shared.load()).monthly.find(x=>x.id==='annual');
  assert.equal(converted.amount,1000);assert.equal(Object.hasOwn(converted,'cycle'),false);
  await shared.remove(converted);assert.equal((await shared.load()).monthly.length,0);
  const personal=(await own.load()).annual[0];await own.remove(personal);assert.equal((await own.load()).annual.length,0);
  const backup={format:'futari-ledger-recurring-backup-v2',scope:'personal',fixedCosts:[{id:'restore-month',...monthly},{id:'restore-year',...annual}]};
  const preview=previewFixedCostRestore(backup,{scope:'personal',...(await own.load())});
  assert.equal(await own.restore(backup,preview),2);
  assert.equal((await own.load()).annual[0].id,'restore-year');
  assert.equal((await own.load()).monthly[0].id,'restore-month');
  await assert.rejects(own.restore(backup,preview),/復元候補が変わりました/);
  await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts/restore-year')));
  const bad={...backup,fixedCosts:[{id:'restore-new',...annual},{id:'restore-year',...annual,amount:999}]};
  const conflict=previewFixedCostRestore(bad,{scope:'personal',...(await own.load())});
  assert.equal(conflict.conflicts.length,1);await assert.rejects(own.restore(bad,conflict),/競合のない/);
  assert.equal((await getDoc(doc(a,'personalSettings/a/annualFixedCosts/restore-new'))).exists(),false);
 }finally{await trial.cleanup()}
});

import {saveBalanceBaseline} from '../public/account-balance-baseline-store.mjs';
test('統合公開候補Rulesで固定費・基準残高の権限分離とサーバー時刻の基準日制約を検証する',async()=>{
 const base=await readFile('experiments/firestore-pre-annual-balance.rules','utf8'),annual=await readFile('experiments/annual-fixed-production-candidate.rules','utf8'),trial=await readFile('experiments/account-balance-trial.rules','utf8'),candidate=await readFile('experiments/annual-balance-production-candidate.rules','utf8');
 const marker='  match /{doc=**}',start=annual.indexOf('  function validAnnualFixed(d) {'),end=annual.indexOf('  match /members/{uid} {',start);
 assert.equal(annual.slice(0,start)+annual.slice(end),base);
 const inserted=candidate.slice(annual.indexOf(marker),candidate.indexOf(marker));
 assert.equal(candidate.replace(inserted,''),annual);
 const withoutGuard=inserted.replace(/  \/\/ A baseline represents a completed JST day,[\s\S]*?(?=  function baselineFields)/,'').replace(' && completedBalanceDay(d.date)','').replace('  // Balance candidate paths; deployment requires separate approval.','  // Trial paths only. Injected by the emulator test, never deployed.');
 assert.equal(withoutGuard,trial);
 const production=await readFile('firestore.rules','utf8');
 assert.equal(production,candidate,'Approved production Rules must equal the tested candidate');
 const env=await initializeTestEnvironment({projectId:'demo-kakeibo-combined-candidate',firestore:{rules:production}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{for(const [uid,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(ctx.firestore(),'members',uid),{enabled})});
  const a=env.authenticatedContext('a',google).firestore(),b=env.authenticatedContext('b',google).firestore();
  const api={doc,collection,getDocsFromServer,runTransaction,serverTimestamp};
  const current=()=>true;
  const now=new Date(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
  const prior=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const init={expectedRevision:0,next:{date:prior,balance:100000},observedToday:today,operation:'initialize'};
  await assertSucceeds(saveBalanceBaseline(api,a,'a','shared',init,current));
  await assertSucceeds(saveBalanceBaseline(api,a,'a','personal',init,current));
  const baseRef=doc(a,'accountBalances/shared'),privateRef=doc(a,'personalSettings/a/accountBalances/current');
  const original=(await getDoc(baseRef)).data();
  // Bypass the client validation deliberately; the Rules must reject these atomic writes.
  for(const date of [today,tomorrow,'2024-02-30','2025-02-29']){
   const batch=writeBatch(a);
   batch.set(baseRef,{...original,date,balance:1,revision:2,historyId:'r2',updatedBy:'a',updatedAt:serverTimestamp()});
   batch.set(doc(baseRef,'history','r2'),{scope:'shared',revision:2,operation:'correct',actorUid:'a',previous:{date:original.date,balance:original.balance},next:{date,balance:1},createdAt:serverTimestamp()});
   await assertFails(batch.commit());
   assert.equal((await getDoc(baseRef)).data().revision,1);
   assert.equal((await getDoc(doc(baseRef,'history','r2'))).exists(),false);
  }
  const fixed=recurringFixedStore(api,a,{scope:'shared',uid:'a',isCurrent:current});
  const own=recurringFixedStore(api,a,{scope:'personal',uid:'a',isCurrent:current});
  const plan={name:'架空年会費',amount:12000,day:1,category:'other',active:true,cycle:'annual',paymentMonth:12};
  await fixed.save('sample',plan);await own.save('sample',plan);
  assert.equal((await fixed.load()).annual[0].amount,12000);
  assert.equal((await getDoc(baseRef)).data().balance,100000);
  await assertSucceeds(getDoc(doc(b,'accountBalances/shared')));
  await assertSucceeds(getDoc(doc(b,'annualFixedCosts/sample')));
  await assertFails(getDoc(doc(b,'personalSettings/a/accountBalances/current')));
  await assertFails(getDoc(doc(b,'personalSettings/a/annualFixedCosts/sample')));
  await assertFails(updateDoc(doc(b,'personalSettings/a/accountBalances/current'),{balance:1}));
  await assertFails(deleteDoc(doc(b,'personalSettings/a/annualFixedCosts/sample')));
  for(const db of [env.authenticatedContext('disabled',google).firestore(),env.authenticatedContext('outside',google).firestore(),env.unauthenticatedContext().firestore()]){
   await assertFails(getDoc(doc(db,'accountBalances/shared')));
   await assertFails(getDoc(doc(db,'annualFixedCosts/sample')));
  }
  assert.equal((await getDoc(privateRef)).data().balance,100000);
 }finally{await env.cleanup()}
});

test('現行Rulesと公開用残高処理で復旧・照合・出力・本人分離を一連で検証する',async()=>{
 const integration=await initializeTestEnvironment({projectId:'demo-kakeibo-balance-recovery',firestore:{rules:await readFile('firestore.rules','utf8')}});
 try{
  await integration.clearFirestore();
  await integration.withSecurityRulesDisabled(async ctx=>{
   for(const [uid,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(ctx.firestore(),'members',uid),{enabled});
  });
  const member=uid=>integration.authenticatedContext(uid,google).firestore();
  const a=member('a'),b=member('b'),api={doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp},isCurrent=()=>true;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const next={date:'2026-12-01',balance:100000};
  const source=scope=>{
   const plan=planBaselineChange({scope,actorUid:'a',current:null,expectedRevision:0,next,observedToday:today,operation:'initialize'});
   return createBalanceReviewArchive(createBalanceArchive({scope,uid:'a',baseline:plan.next,history:[plan.history],complete:true,fromCache:false,hasPendingWrites:false}),[],scope,'a');
  };
  const options=(scope,uid)=>({sourceText:source(scope),scope,uid,approvedNext:next,sourceConfirmed:true,observedToday:()=>today,isCurrent});
  const concurrent=await Promise.allSettled([initializeBalanceFromArchive(api,a,options('shared','a')),initializeBalanceFromArchive(api,b,options('shared','b'))]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(concurrent.filter(r=>r.status==='rejected').length,1);
  await assertSucceeds(initializeBalanceFromArchive(api,a,options('personal','a')));
  await assert.rejects(initializeBalanceFromArchive(api,b,options('personal','b')));
  await assert.rejects(initializeBalanceFromArchive(api,a,options('shared','a')));
  const sharedRef=doc(a,'accountBalances/shared');
  assert.equal((await getDoc(sharedRef)).data().revision,1);
  assert.equal((await getDocs(collection(sharedRef,'history'))).size,1);
  const addIncome=async(scope,id,amount)=>{
   const data={date:'2026-12-02',store:id,kind:'income',paymentMethod:'bank',amount,parts:emptyParts(),source:'manual',status:'confirmed',note:'',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),...(scope==='personal'?{ownerUid:'a',visibility:'private'}:{})};
   await setDoc(doc(a,scope==='personal'?'personalTransactions':'transactions',id),data);
  };
  await addIncome('shared','shared-in',1000);
  await addIncome('personal','private-in',2000);
  for(const [scope,id,expected] of [['shared','shared-in',101000],['personal','private-in',102000]]){
   const read=()=>loadBalanceEstimate(api,a,{scope,uid:'a',asOf:'2026-12-10',isCurrent});
   const first=await read();
   assert.equal(first.revision,1);
   const preview=previewIndividualBalanceReview(first.context,{id,impact:'in'});
   await assertSucceeds(saveBalanceReviews(api,a,first.context,preview,{confirmed:true,expectedRevision:1,isCurrent}));
   assert.equal((await read()).result.estimatedBalance,expected);
   const archive=parseBalanceReviewArchive(await loadBalanceReviewArchive(api,a,{scope,uid:'a',isCurrent}),scope,'a');
   assert.equal(archive.baselineArchive.history.length,1);
   assert.deepEqual(archive.reviews.map(r=>r.id),[id]);
  }
  assert.equal((await loadBalanceEstimate(api,b,{scope:'shared',uid:'b',asOf:'2026-12-10',isCurrent})).result.estimatedBalance,101000);
  await assert.rejects(loadBalanceReviewArchive(api,b,{scope:'personal',uid:'a',isCurrent}));
  await assert.rejects(loadBalanceReviewArchive(api,member('disabled'),{scope:'shared',uid:'disabled',isCurrent}));
  await assertFails(deleteDoc(doc(sharedRef,'history','r1')));
 }finally{await integration.cleanup()}
});


test('除外直後の再取得では本人の別端末による同一内容の更新を識別できない',async()=>{
 const a=member('a'),second=member('a');
 for(const [scope,path] of [['shared','transactions/exclusion-version-proof'],['personal','personalTransactions/exclusion-version-proof']]){
  const ref=doc(a,path),other=doc(second,path);
  await assertSucceeds(setDoc(ref,{...tx('a'),...(scope==='personal'?{ownerUid:'a',visibility:'private'}:{})}));
  await assertSucceeds(updateDoc(ref,{status:'excluded',updatedBy:'a',updatedAt:serverTimestamp()}));
  const own=(await getDocFromServer(ref)).data();
  await assertSucceeds(updateDoc(other,{note:'別端末の編集',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(other,{note:own.note,updatedBy:'a',updatedAt:serverTimestamp()}));
  const later=(await getDocFromServer(ref)).data();
  const {updatedAt:ownVersion,...ownFields}=own,{updatedAt:laterVersion,...laterFields}=later;
  assert.deepEqual(laterFields,ownFields);
  assert.equal(laterVersion.isEqual(ownVersion),false);
  // A version known to belong to the exclusion must reject a later edit even with identical fields.
  await assert.rejects(runTransaction(a,async tr=>{
   const fresh=(await tr.get(ref)).data();
   if(!fresh.updatedAt.isEqual(ownVersion))throw Error('revision conflict');
   tr.update(ref,{status:'confirmed',updatedBy:'a',updatedAt:serverTimestamp()});
  }),/revision conflict/);
  assert.equal((await getDocFromServer(ref)).data().status,'excluded');
  // Current rules disallow adding a per-write identifier; do not smuggle it into another field.
  await assertFails(updateDoc(ref,{operationId:'test-only',updatedBy:'a',updatedAt:serverTimestamp()}));
 }
});


test('クイック費目変更・除外の実保存は競合を拒否し共用学習と個人明細を分離する',async()=>{
 const a=member('a'),b=member('b'),api={doc,serverTimestamp,runTransaction};
 const hash=async store=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalize(store)))),x=>x.toString(16).padStart(2,'0')).join('');
 const read=async ref=>{const snap=await getDocFromServer(ref);return {id:snap.id,...snap.data()}};
 const seed={...tx('a'),kind:'expense',paymentMethod:'card',housingSupport:false,parts:singleParts('unknown',100),status:'pending',note:'架空メモ'};
 const shared=doc(a,'transactions/quick-review-live-shared');
 await assertSucceeds(setDoc(shared,{...seed,store:'架空クイック共用店舗'}));
 const before=await read(shared);
 const after=planQuickReview(before,'category','daily');
 const save=(db,scope,uid,old,next,learn)=>writeLedgerTransaction({api,db,scope,uid,id:old.id,obj:quickReviewWritePayload(next,scope,uid),old,learn});
 await assertSucceeds(save(b,'shared','b',before,after,'daily'));
 const changed=await read(shared);
 assert.deepEqual(changed.parts,singleParts('daily',100));
 for(const key of ['date','store','amount','kind','paymentMethod','housingSupport','source','status','note','createdBy'])assert.equal(changed[key],before[key],key);
 assert.ok(changed.createdAt.isEqual(before.createdAt));
 assert.equal(changed.updatedBy,'b');
 const rule=doc(a,'merchantRules',await hash(before.store));
 assert.deepEqual((await getDocFromServer(rule)).data(),{key:normalize(before.store),category:'daily'});
 await assert.rejects(save(a,'shared','a',before,planQuickReview(before,'category','food'),'food'),/他の端末で変更/);
 assert.deepEqual((await read(shared)).parts,singleParts('daily',100));
 assert.equal((await getDocFromServer(rule)).data().category,'daily');
 await assertSucceeds(save(a,'shared','a',changed,planQuickReview(changed,'exclude'),null));
 const excluded=await read(shared);
 assert.equal(excluded.status,'excluded');
 assert.deepEqual(excluded.parts,changed.parts);
 assert.equal(excluded.note,changed.note);
 const personal=doc(a,'personalTransactions/quick-review-live-personal');
 await assertSucceeds(setDoc(personal,{...seed,store:'架空クイック個人店舗',ownerUid:'a',visibility:'private'}));
 const own=await read(personal),next=planQuickReview(own,'category','food');
 await assertSucceeds(save(a,'personal','a',own,next,'food'));
 const ownChanged=await read(personal);
 assert.equal(ownChanged.ownerUid,'a');assert.equal(ownChanged.visibility,'private');
 assert.equal(ownChanged.status,'pending');assert.deepEqual(ownChanged.parts,singleParts('food',100));
 assert.equal((await getDocFromServer(doc(a,'merchantRules',await hash(own.store)))).exists(),false);
 await assertFails(getDocFromServer(doc(b,'personalTransactions',own.id)));
 await assertFails(save(b,'personal','b',ownChanged,planQuickReview(ownChanged,'exclude'),null));
});

test('有効メンバー同士のみ有効members一覧を読めるが、無効・非メンバー・未認証・全件・書込は拒否',async()=>{
 const a=member('a'),b=member('b'),disabled=member('disabled'),outside=member('outside');
 const activeQuery=db=>query(collection(db,'members'),where('enabled','==',true));
 for(const db of [a,b]){
  const snap=await assertSucceeds(getDocs(activeQuery(db)));
  assert.deepEqual(snap.docs.map(d=>d.id).sort(),['a','b']);
 }
 await assertFails(getDocs(collection(a,'members')));
 await assertFails(getDocs(query(collection(a,'members'),where('enabled','==',false))));
 for(const db of [disabled,outside,env.unauthenticatedContext().firestore(),env.authenticatedContext('a',{...google,email_verified:false}).firestore()]){
  await assertFails(getDocs(activeQuery(db)));
 }
 // Existing self get remains allowed (including for a disabled account); reading another doc stays denied.
 await assertSucceeds(getDoc(doc(a,'members/a')));
 await assertSucceeds(getDoc(doc(disabled,'members/disabled')));
 await assertFails(getDoc(doc(a,'members/b')));
 await assertFails(getDoc(doc(disabled,'members/a')));
 await assertFails(setDoc(doc(a,'members/c'),{enabled:true}));
});

test('拠出者は共用費拠出にだけ保存でき、有効メンバー・null・未指定を許可し無効・非メンバー・不正値を拒否',async()=>{
 const db=member('a');
 const contribution={...tx('a'),kind:'contribution',parts:emptyParts(),contributorUid:'b'};
 await assertSucceeds(setDoc(doc(db,'transactions/contribution-with-contributor'),contribution));
 await assertSucceeds(setDoc(doc(db,'transactions/contribution-self-contributor'),{...contribution,contributorUid:'a'}));
 await assertSucceeds(getDoc(doc(member('b'),'transactions/contribution-with-contributor')));
 await assertSucceeds(setDoc(doc(db,'transactions/contribution-null-contributor'),{...contribution,contributorUid:null}));
 await assertSucceeds(setDoc(doc(db,'transactions/contribution-unset'),{...tx('a'),kind:'contribution',parts:emptyParts()}));
 await assertFails(setDoc(doc(db,'transactions/contribution-disabled-contributor'),{...contribution,contributorUid:'disabled'}));
 await assertFails(setDoc(doc(db,'transactions/contribution-outside-contributor'),{...contribution,contributorUid:'outside'}));
 await assertFails(setDoc(doc(db,'transactions/contribution-empty-contributor'),{...contribution,contributorUid:''}));
 await assertFails(setDoc(doc(db,'transactions/contribution-long-contributor'),{...contribution,contributorUid:'x'.repeat(129)}));
 await assertFails(setDoc(doc(db,'transactions/contribution-slash-contributor'),{...contribution,contributorUid:'a/b'}));
 await assertFails(setDoc(doc(db,'transactions/contribution-dot-contributor'),{...contribution,contributorUid:'.'}));
 await assertFails(setDoc(doc(db,'transactions/contribution-dotdot-contributor'),{...contribution,contributorUid:'..'}));
 await assertFails(setDoc(doc(db,'transactions/expense-with-contributor'),{...tx('a'),contributorUid:'a'}));
 await assertFails(setDoc(doc(db,'transactions/expense-null-contributor'),{...tx('a'),contributorUid:null}));
 await assertFails(setDoc(doc(db,'personalTransactions/contribution-with-contributor'),{...contribution,ownerUid:'a',visibility:'private'}));
 await assertFails(setDoc(doc(db,'personalTransactions/contribution-null-contributor'),{...contribution,contributorUid:null,ownerUid:'a',visibility:'private'}));
});
