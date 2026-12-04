import {expect,test} from '@playwright/test';

test('相手の共有明細はサーバー未応答時に再試行でき、古い購読からの応答を無視する',async({page})=>{
 await page.clock.install();
 const scripts={
  'firebase-app.js':'export const initializeApp=()=>({});',
  'firebase-auth.js':"const auth={currentUser:{uid:'sample-a'}};export const getAuth=()=>auth;export const setPersistence=async()=>{};export const browserSessionPersistence={};export const getRedirectResult=async()=>null;export const onAuthStateChanged=(a,cb)=>queueMicrotask(()=>cb(a.currentUser));",
  'firebase-firestore.js':"export const initializeFirestore=()=>({});export const memoryLocalCache=()=>({});export const doc=(db,...path)=>({path:path.join('/')});export const collection=doc;export const where=(...args)=>args;export const orderBy=(...args)=>args;export const query=(ref,...args)=>({...ref,args});const snap=(data,docs=[],fromCache=false)=>({metadata:{fromCache},exists:()=>data!==undefined,data:()=>data,docs});export const getDocFromServer=async()=>snap({enabled:true});window.visibleSubscriptions=[];export const onSnapshot=(ref,opts,next,error)=>{if(ref.path==='personalTransactions'){const s={closed:false,send:(cached=false,empty=false)=>next(snap(undefined,empty?[]:[{id:'other',data:()=>({ownerUid:'sample-b',store:'架空共有店',date:'2026-12-04',amount:100,status:'confirmed',kind:'expense',note:''})}],cached))};window.visibleSubscriptions.push(s);queueMicrotask(()=>s.send(true));return()=>{s.closed=true}}queueMicrotask(()=>next(snap(ref.path.startsWith('members/')?{enabled:true}:undefined)));return()=>{}};"
 };
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://127.0.0.1:4178'){
   if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'demo-test'}});
   return route.continue();
  }
  const script=scripts[url.pathname.split('/').at(-1)];
  return url.hostname==='www.gstatic.com'&&script?route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:script}):route.abort();
 });
 await page.goto('/');
 await page.getByRole('button',{name:'相手の共有明細',exact:true}).click();
 await expect(page.getByText('共有明細を取得中…')).toBeVisible();
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 await page.clock.fastForward(12001);
 await expect(page.getByRole('alert')).toContainText('共有明細を取得できませんでした');
 expect(await page.evaluate(()=>window.visibleSubscriptions[0].closed)).toBe(true);
 await page.getByRole('button',{name:'再試行'}).click();
 await expect(page.getByText('共有明細を取得中…')).toBeVisible();
 await page.evaluate(()=>window.visibleSubscriptions[0].send());
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 await page.evaluate(()=>window.visibleSubscriptions[1].send());
 await expect(page.getByText('架空共有店')).toBeVisible();
 await page.clock.fastForward(12001);
 await expect(page.getByText('架空共有店')).toBeVisible();
 await page.evaluate(()=>window.visibleSubscriptions[1].send(true));
 await expect(page.getByText('共有明細を取得中…')).toBeVisible();
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 await page.evaluate(()=>window.visibleSubscriptions[1].send(false,true));
 await expect(page.getByText('共有明細を取得中…')).toHaveCount(0);
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 await page.evaluate(()=>window.visibleSubscriptions[1].send());
 await expect(page.getByText('架空共有店')).toBeVisible();
 await page.evaluate(()=>window.visibleSubscriptions[1].send(true));
 await page.clock.fastForward(6000);
 await page.evaluate(()=>window.visibleSubscriptions[1].send(true));
 await page.clock.fastForward(6001);
 await expect(page.getByRole('alert')).toContainText('共有明細を取得できませんでした');
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 expect(await page.evaluate(()=>window.visibleSubscriptions[1].closed)).toBe(true);
 await page.getByRole('button',{name:'再試行'}).click();
 await page.evaluate(()=>window.visibleSubscriptions[2].send());
 await expect(page.getByText('架空共有店')).toBeVisible();
 await page.getByRole('button',{name:'共通家計',exact:true}).click();
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 await page.evaluate(()=>window.visibleSubscriptions[2].send());
 await expect(page.getByText('架空共有店')).toHaveCount(0);
 expect(await page.evaluate(()=>window.visibleSubscriptions[2].closed)).toBe(true);
});
