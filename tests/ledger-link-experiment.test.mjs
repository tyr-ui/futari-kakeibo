import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch} from 'firebase/firestore';
import {singleParts} from '../public/core.mjs';
import {parseTransferV2,transferLinkKey} from '../experiments/ledger-transfer-v2.mjs';
import {linkReceiptExperiment} from '../experiments/ledger-link-transaction.mjs';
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
  // Excluded or changed transactions remain linked historically, but must not be treated as valid.
  await assertSucceeds(updateDoc(doc(a,'transactions',id),{status:'excluded',updatedBy:'a',updatedAt:serverTimestamp()}));
  await assert.rejects(linkReceiptExperiment(b,'b',p,{mode:'new'}),/review/);
  // MealLife uses the same protocol with a different source and food allocation.
  const meal=receipt('01','mealLife');
  const food=await linkReceiptExperiment(a,'a',meal,{mode:'new'});
  assert.equal((await getDoc(doc(a,'transactions',food.transactionId))).data().parts.food,80);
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
   assert.equal((await getDocs(collection(db,'transferLinks'))).size,5);
   assert.equal((await getDocs(collection(db,'transferLocks'))).size,5);
  });
 }finally{await env.cleanup()}
});
