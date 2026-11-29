import { test, before, after } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { singleParts } from '../public/core.mjs';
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
