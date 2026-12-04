import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch} from 'firebase/firestore';
import {singleParts} from '../public/core.mjs';
import {parseTransferV2,transferLinkKey} from '../experiments/ledger-transfer-v2.mjs';
import {linkReceiptExperiment} from '../experiments/ledger-link-transaction.mjs';
import {holdReceiptLinkExperiment} from '../experiments/ledger-link-hold.mjs';
const google={email_verified:true,firebase:{sign_in_provider:'google.com'}};
const receipt=(suffix,source='newLife')=>{
 const p={version:2,currency:'JPY',date:'2026-12-02',store:'架空店',receiptTotal:100,receiptId:'12345678-1234-4123-8123-123456789a'+suffix,...(source==='newLife'?{category:'furniture'}:{foodSubtotal:80})};
 return parseTransferV2(p.date+'\n合計 '+p.receiptTotal+'円\n'+(source==='newLife'?'NewLife purchase v2 ':'MealLife receipt v2 ')+JSON.stringify(p));
};
test('実験v2: 同時受信・逆方向一意性・原子性・既存明細・権限をエミュレーターで検証',async()=>{
 // Explicit emulator project; never load experimental rules into a production project.
 const rules=await readFile('firestore.rules','utf8'),fragment=await readFile('experiments/ledger-link.rules.fragment','utf8');
 const marker='  match /{doc=**}';
 assert.equal(rules.split(marker).length,2);
 const env=await initializeTestEnvironment({projectId:'demo-kakeibo-link-v2',firestore:{rules:rules.replace(marker,fragment+'\n'+marker)}});
 try{
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const [id,enabled] of [['a',true],['b',true],['disabled',false]])await setDoc(doc(db,'members',id),{enabled});
  });
  const member=uid=>env.authenticatedContext(uid,google).firestore();
  const a=member('a'),b=member('b'),out=member('outside');
  const initial=await linkReceiptExperiment(a,'a',receipt('00'),{mode:'new'});
  assert.equal(initial.state,'created','single receipt registration must succeed before testing contention');
  assert.equal((await getDocs(collection(a,'transactions'))).size,1);
  const p=receipt('01'),key=transferLinkKey(p);
  const results=await Promise.all([linkReceiptExperiment(a,'a',p,{mode:'new'}),linkReceiptExperiment(b,'b',p,{mode:'new'})]);
  assert.deepEqual(results.map(r=>r.state).sort(),['created','linked']);
  assert.equal(results[0].transactionId,results[1].transactionId);
  const id=results[0].transactionId;
  assert.equal((await getDocs(collection(a,'transactions'))).size,2);
  assert.equal((await getDoc(doc(a,'transferLocks',id))).data().linkId,key);
  assert.equal((await linkReceiptExperiment(b,'b',p,{mode:'new'})).transactionId,id);
  await assert.rejects(linkReceiptExperiment(a,'a',{...p,receiptTotal:101},{mode:'new'}),/review/);
  await assert.rejects(linkReceiptExperiment(b,'b',receipt('02'),{mode:'existing',transactionId:id}),/already linked/);
  assert.equal((await getDocs(collection(a,'transactions'))).size,2);
  assert.equal((await getDoc(doc(a,'transferLinks',transferLinkKey(receipt('02'))))).exists(),false);
  // A distinct real receipt may have identical values.
  const distinct=await linkReceiptExperiment(a,'a',receipt('02'),{mode:'new'});
  assert.notEqual(distinct.transactionId,id);
  // Link a pre-existing shared record without adding another transaction.
  const existing=doc(a,'transactions','existing-sample');
  await assertSucceeds(setDoc(existing,{date:p.date,store:p.store,amount:100,parts:singleParts('furniture',100),source:'manual',status:'confirmed',note:'keep',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  const before=(await getDocs(collection(a,'transactions'))).size;
  assert.equal((await linkReceiptExperiment(b,'b',receipt('03'),{mode:'existing',transactionId:existing.id})).transactionId,existing.id);
  assert.equal((await getDocs(collection(a,'transactions'))).size,before);
  assert.equal((await getDoc(existing)).data().note,'keep');
  const priorExisting=(await getDoc(existing)).data(),holdReceipt=receipt('03'),holdKey=transferLinkKey(holdReceipt);
  await assert.rejects(holdReceiptLinkExperiment(out,'outside',holdReceipt,existing.id,'wrong-receipt'));
  await assert.rejects(holdReceiptLinkExperiment(a,'a',holdReceipt,id,'wrong-receipt'),/changed/);
  assert.equal(await holdReceiptLinkExperiment(b,'b',holdReceipt,existing.id,'wrong-receipt'),'held');
  assert.equal(await holdReceiptLinkExperiment(a,'a',holdReceipt,existing.id,'other'),'already-held');
  assert.deepEqual((await getDoc(existing)).data(),priorExisting);
  assert.equal((await getDoc(doc(a,'transferLocks',existing.id))).data().linkId,holdKey);
  const heldRef=doc(a,'transferLinks',holdKey);
  assert.equal((await getDoc(heldRef)).data().reviewHold.reason,'wrong-receipt');
  assert.equal((await getDoc(heldRef)).data().reviewHold.by,'b');
  await assert.rejects(linkReceiptExperiment(a,'a',holdReceipt,{mode:'new'}),/review hold/);
  await assert.rejects(linkReceiptExperiment(a,'a',receipt('11'),{mode:'existing',transactionId:existing.id}),/already linked/);
  await assertFails(updateDoc(heldRef,{reviewHold:{reason:'other',by:'a',at:serverTimestamp()}}));
  await assertFails(deleteDoc(heldRef));
  assert.equal((await getDocs(collection(a,'transactions'))).size,before);
  // Excluded or changed transactions remain linked historically, but must not be treated as valid.
  await assertSucceeds(updateDoc(doc(a,'transactions',id),{status:'excluded',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assert.rejects(linkReceiptExperiment(b,'b',p,{mode:'new'}),/review/);
  // MealLife uses the same protocol with a different source and food allocation.
  const meal=receipt('01','mealLife');
  const food=await linkReceiptExperiment(a,'a',meal,{mode:'new'});
  assert.equal((await getDoc(doc(a,'transactions',food.transactionId))).data().parts.food,80);
  // An explicitly confirmed allocation changes only the unclassified balance.
  const target=doc(a,'transactions','allocation-sample');
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'transactions',target.id),{date:p.date,store:p.store,amount:100,parts:{...singleParts('unknown',100),unknown:90,daily:10},source:'mail',status:'confirmed',note:'keep allocation note',paymentMethod:'card',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  const original=(await getDoc(target)).data(),alloc=receipt('06','mealLife');
  await assert.rejects(linkReceiptExperiment(b,'b',alloc,{mode:'existing',transactionId:target.id}),/review/);
  await assertSucceeds(updateDoc(target,{note:'updated note',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assert.rejects(linkReceiptExperiment(b,'b',alloc,{mode:'existing',transactionId:target.id,applyParts:true,expectedUpdatedAt:original.updatedAt}),/changed/);
  const current=(await getDoc(target)).data();
  const count=(await getDocs(collection(a,'transactions'))).size;
  await linkReceiptExperiment(b,'b',alloc,{mode:'existing',transactionId:target.id,applyParts:true,expectedUpdatedAt:current.updatedAt});
  const after=(await getDoc(target)).data();
  assert.deepEqual(after.parts,{...current.parts,food:80,unknown:10});
  for(const field of ['date','store','amount','source','status','note','paymentMethod','createdBy','createdAt'])assert.deepEqual(after[field],current[field]);
  assert.equal((await getDocs(collection(a,'transactions'))).size,count);
  assert.equal((await linkReceiptExperiment(a,'a',alloc,{mode:'new'})).transactionId,target.id);
  const blocked=doc(a,'transactions','classified-sample');
  await assertSucceeds(setDoc(blocked,{date:p.date,store:p.store,amount:100,parts:singleParts('food',100),source:'manual',status:'confirmed',note:'',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  const blockedBefore=(await getDoc(blocked)).data(),blockedReceipt=receipt('07','mealLife');
  await assert.rejects(linkReceiptExperiment(a,'a',blockedReceipt,{mode:'existing',transactionId:blocked.id,applyParts:true,expectedUpdatedAt:blockedBefore.updatedAt}),/食費を減額|classified/);
  assert.deepEqual((await getDoc(blocked)).data().parts,blockedBefore.parts);
  assert.equal((await getDoc(doc(a,'transferLinks',transferLinkKey(blockedReceipt)))).exists(),false);
  // Bypass the experimental client: Rules must reject destructive allocations themselves.
  const direct=async(target,receipt,patch)=>{
   const key=transferLinkKey(receipt),batch=writeBatch(a);
   batch.update(target,{...patch,updatedBy:'a',updatedAt:serverTimestamp()});
   batch.set(doc(a,'transferLinks',key),{receipt,transactionId:target.id,createdBy:'a',createdAt:serverTimestamp()});
   batch.set(doc(a,'transferLocks',target.id),{linkId:key,createdBy:'a',createdAt:serverTimestamp()});
   await assertFails(batch.commit());
   assert.equal((await getDoc(doc(a,'transferLinks',key))).exists(),false);
   assert.equal((await getDoc(doc(a,'transferLocks',target.id))).exists(),false);
  };
  await direct(blocked,receipt('08','mealLife'),{parts:{...singleParts('unknown',100),unknown:20,food:80}});
  assert.deepEqual((await getDoc(blocked)).data().parts,blockedBefore.parts);
  const directTarget=doc(a,'transactions','direct-attack-sample');
  await assertSucceeds(setDoc(directTarget,{date:p.date,store:p.store,amount:100,parts:singleParts('unknown',100),source:'manual',status:'confirmed',note:'keep',createdBy:'a',updatedBy:'a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  await direct(directTarget,receipt('09','mealLife'),{parts:{...singleParts('unknown',100),unknown:20,food:80},note:'overwrite'});
  await direct(directTarget,receipt('10','mealLife'),{parts:{...singleParts('unknown',100),unknown:10,food:80,daily:10}});
  assert.equal((await getDoc(directTarget)).data().note,'keep');
  assert.deepEqual((await getDoc(directTarget)).data().parts,singleParts('unknown',100));
  // Reject orphan links, orphan reverse locks and out-of-scope access.
  const orphan=receipt('04'),orphanKey=transferLinkKey(orphan);
  await assertFails(setDoc(doc(a,'transferLinks',orphanKey),{receipt:orphan,transactionId:existing.id,createdBy:'a',createdAt:serverTimestamp()}));
  await assertFails(setDoc(doc(a,'transferLocks','orphan'),{linkId:orphanKey,createdBy:'a',createdAt:serverTimestamp()}));
  const wrong=receipt('05');
  const batch=writeBatch(a);
  batch.set(doc(a,'transferLinks',transferLinkKey(wrong)),{receipt:wrong,transactionId:'missing',createdBy:'a',createdAt:serverTimestamp()});
  batch.set(doc(a,'transferLocks','missing'),{linkId:transferLinkKey(wrong),createdBy:'a',createdAt:serverTimestamp()});
  await assertFails(batch.commit());
  assert.equal((await getDoc(doc(a,'transferLinks',transferLinkKey(wrong)))).exists(),false);
  for(const db of [out,member('disabled'),env.unauthenticatedContext().firestore()]){
   await assertFails(getDoc(doc(db,'transferLinks',key)));
   await assertFails(getDoc(doc(db,'transferLocks',id)));
  }
  await assertFails(getDocs(collection(a,'transferLinks')));
  await assertFails(updateDoc(doc(a,'transferLinks',key),{transactionId:'another'}));
  await assertFails(deleteDoc(doc(a,'transferLocks',id)));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   assert.equal((await getDocs(collection(db,'transferLinks'))).size,6);
   assert.equal((await getDocs(collection(db,'transferLocks'))).size,6);
  });
 }finally{await env.cleanup()}
});
