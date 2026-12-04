import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {firebaseSdkBase,firebaseSdkVersion} from '../public/firebase-sdk.mjs';

test('公開ブラウザSDKはRules試験と同じ固定版で必要APIを読込できる',async({page})=>{
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
 expect(firebaseSdkVersion).toBe(pkg.devDependencies.firebase);
 expect(firebaseSdkVersion).toBe(lock.packages['node_modules/firebase'].version);
 // Permit only the fixture and immutable public SDK assets. No auth, database, or production project requests.
 await page.route('**/*',route=>{
  const url=route.request().url();
  return new URL(url).origin==='http://127.0.0.1:4178'||url.startsWith(firebaseSdkBase)?route.continue():route.abort();
 });
 await page.goto('/?demo');
 const result=await page.evaluate(async()=>{
  const {loadFirebaseSdk}=await import('/firebase-sdk.mjs');
  const [app,auth,db]=await loadFirebaseSdk();
  return {version:app.SDK_VERSION,app:['initializeApp'].every(k=>typeof app[k]==='function'),
   auth:['getAuth','setPersistence','getRedirectResult','onAuthStateChanged','signInWithRedirect','signOut','GoogleAuthProvider'].every(k=>typeof auth[k]==='function'),
   db:['initializeFirestore','memoryLocalCache','getDocFromServer','getDocsFromServer','onSnapshot','runTransaction','doc','collection','query','where','orderBy','serverTimestamp'].every(k=>typeof db[k]==='function'),
   sessionPersistence:Boolean(auth.browserSessionPersistence)};
 });
 expect(result).toEqual({version:firebaseSdkVersion,app:true,auth:true,db:true,sessionPersistence:true});
});
