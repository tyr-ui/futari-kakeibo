import { spawnSync } from 'node:child_process';
const project = 'futarikakeibo-f281b';
function read(args) {
  const r=spawnSync(process.execPath,['node_modules/firebase-tools/lib/bin/firebase.js',...args,'--project',project,'--non-interactive','--json'],{encoding:'utf8'});
  if(r.status!==0||r.error) throw new Error('Firebase check failed: '+args[0]);
  const response=JSON.parse(r.stdout);
  if(response.status!=='success')throw new Error('Firebase check failed: '+args[0]);
  return response.result;
}
const apps=read(['apps:list','WEB']);
if(!Array.isArray(apps)||apps.length!==1||!apps[0].appId)throw new Error('Expected one registered Web app');
const config=read(['apps:sdkconfig','WEB',apps[0].appId])?.sdkConfig;
if(config?.projectId!==project||config.appId!==apps[0].appId||!config.apiKey)throw new Error('Firebase configuration mismatch');
const db=read(['firestore:databases:list']).find(d=>d.name==='projects/'+project+'/databases/(default)');
if(!db||db.type!=='FIRESTORE_NATIVE'||![undefined,'DATABASE_EDITION_UNSPECIFIED','STANDARD'].includes(db.databaseEdition))throw new Error('Expected default Standard Firestore');
const sites=read(['hosting:sites:list'])?.sites;
if(!Array.isArray(sites)||!sites.some(s=>s.name?.endsWith('/sites/'+project)||s.site===project||s.siteId===project))throw new Error('Expected default Hosting site');
console.log('Dedicated Firebase project, Web app, Firestore and Hosting checked.');

// This also runs when manual deploy is unchecked. Only GET calls; no source or token logging.
const {checkDeployedRules}=await import('./check-deployed-rules.mjs');
const rulesReport=await checkDeployedRules();
// The explicitly approved transition may start only from a previously verified
// production source, or from the already deployed candidate (safe rerun).
// 70f696...: pre-annual-balance production source.
// 86a48c...: annual-balance candidate deployed to production before the
// contributorUid addition (#328); without it the gate rejects the current
// production Rules as unexpected and blocks publishing the reviewed update.
// 7c3482...: contributorUid candidate on main (#328 / 5d373ba) prior to
// members list read and active-member contributor validation.
const verifiedProductionRules=new Set([
 '70f6966c132b4a41c3d327452bbf0abdfc40bbdec8c1065dc945a46da158a2b2',
 '86a48cdcb32288d9f6ed3fcbd45d3209e6a21261abb8b0f167bf06b1a5ddb86b',
 '7c348202da5f97571f44e843e351da0b886df65c04537c98988b7b780934f77f',
 // 8a839b...: main Rules before the bank-candidate visibility change
 // (personal bank candidates may register as shared by default).
 '8a839b234928d5d1f3e28d9c8ebadf688e2584ee65c3cce3a470ad076ef992bd',
 // 9d230a...: main Rules after the bank-candidate visibility change (#336),
 // deployed to production before the advance kind and added categories.
 '9d230aa1aacc6476ec1a6490547d8e4eee4e140c8ee4fbbaab98887d529e7237',
 // 3934f7...: main Rules before optional fixed-cost activePeriods
 // (stop/resume month boundaries), deployed to production.
 '3934f704ce5450c8ee160c95dfd445da0f40fc36031f3f6b0db0bd9a4f1f67a6',
]);
if(!rulesReport.match&&!verifiedProductionRules.has(rulesReport.deployedSha256))throw Error('Unexpected deployed Rules: stop before publishing and review the difference.');

