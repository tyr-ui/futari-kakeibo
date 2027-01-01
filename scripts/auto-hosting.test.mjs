import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyChanges, hostingOnly, validatePublicConfig, reviewedDevDependencyPatch } from './auto-hosting.mjs'
const css='public/style.css'
test('only an existing stylesheet modification plus optional known docs can publish',()=>{
  assert.equal(classifyChanges('M\0'+css+'\0'),true)
  assert.equal(classifyChanges('M\0README.md\0M\0'+css+'\0'),true)
  for(const path of ['firestore.rules','firestore.indexes.json','package-lock.json','package.json','src/main.jsx','public/app.mjs','.github/workflows/verify.yml','scripts/auto-hosting.mjs','unknown.css']){
    assert.equal(classifyChanges('M\0'+css+'\0M\0'+path+'\0'),false)
  }
  assert.equal(classifyChanges('M\0README.md\0'),false)
  assert.equal(classifyChanges(''),false)
  assert.equal(classifyChanges('D\0'+css+'\0'),false)
  assert.equal(classifyChanges('A\0'+css+'\0'),false)
  assert.throws(()=>classifyChanges('M\0'+css))
})
test('production configuration is pinned and deploy configuration omits rules and hooks',()=>{
  const config={projectId:'futarikakeibo-f281b',appId:'1:934078784519:web:abc123',messagingSenderId:'934078784519',authDomain:'futarikakeibo-f281b.firebaseapp.com',apiKey:'test-only'}
  assert.equal(validatePublicConfig(config),config)
  assert.throws(()=>validatePublicConfig({...config,projectId:'other'}))
  assert.throws(()=>validatePublicConfig({...config,appId:'1:123:web:abc'}))
  const headers=[{source:'**',headers:[{key:'Cache-Control',value:'no-cache'}]}]
  assert.deepEqual(hostingOnly({firestore:{rules:'firestore.rules'},hosting:{public:'public',target:'old',predeploy:'build',postdeploy:'anything',headers}}),{hosting:{public:'public',headers,site:'futarikakeibo-f281b'}})
  assert.throws(()=>hostingOnly({hosting:{public:'wrong'}}))
  assert.throws(()=>hostingOnly({hosting:{public:'public',rewrites:[]}}))
})

import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
test('actual git baseline gate stops inactive, risky, and non-ancestor revisions',()=>{
  const dir=mkdtempSync(join(tmpdir(),'auto-hosting-test-'))
  try{
    const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
    const script=fileURLToPath(new URL('./auto-hosting.mjs',import.meta.url))
    git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid')
    mkdirSync(dirname(join(dir,css)),{recursive:true})
    writeFileSync(join(dir,css),'body{}')
    writeFileSync(join(dir,'package.json'),'{}')
    writeFileSync(join(dir,'package-lock.json'),'{}')
    git('add','.');git('commit','-qm','baseline')
    const base=git('rev-parse','HEAD'),out=join(dir,'.output')
    const gate=()=>{writeFileSync(out,'');execFileSync(process.execPath,[script,'gate'],{cwd:dir,env:{...process.env,GITHUB_SHA:git('rev-parse','HEAD'),GITHUB_OUTPUT:out},stdio:['ignore','pipe','pipe']});return readFileSync(out,'utf8')}
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    assert.match(gate(),/^eligible=false/)
    writeFileSync(join(dir,css),'body{margin:0}');git('add',css);git('commit','-qm','css')
    assert.match(gate(),/^eligible=true/)
    const unrelated=git('commit-tree',git('rev-parse','HEAD^{tree}'),'-m','unrelated')
    git('update-ref','refs/remotes/origin/hosting-approved-base',unrelated)
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    writeFileSync(join(dir,'firestore.rules'),'fixture');git('add','firestore.rules');git('commit','-qm','rules')
    assert.match(gate(),/^eligible=false/)
    // An explicit approval must not bypass a production Rules change.
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('rm','firestore.rules');git('commit','-qm','restore rules baseline')
    writeFileSync(join(dir,'public','fixture.mjs'),'export const fixture=1');git('add','public/fixture.mjs');git('commit','-qm','reviewed feature')
    // An exact tree approval permits a reviewed application change.
    const reviewed=git('rev-parse','HEAD')
    git('update-ref','refs/remotes/origin/hosting-approved-release',reviewed)
    assert.match(gate(),/^eligible=true/)
    assert.match(gate(),new RegExp('approved_release='+reviewed))
    writeFileSync(join(dir,css),'body{color:red}');git('add',css);git('commit','-qm','unreviewed')
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=true/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',unrelated)
    assert.match(gate(),/^eligible=false/)
    git('update-ref','refs/remotes/origin/hosting-approved-base',base)
    // Arbitrary changes to development dependencies must still be rejected.
    writeFileSync(join(dir,'package.json'),'{"scripts":{}}');git('add','package.json');git('commit','-qm','unapproved package')
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('checkout',base,'--','package.json');git('commit','-qm','restore package')
    writeFileSync(join(dir,'package-lock.json'),'{"changed":true}');git('add','package-lock.json');git('commit','-qm','unapproved lock')
    git('update-ref','refs/remotes/origin/hosting-approved-release',git('rev-parse','HEAD'))
    assert.match(gate(),/^eligible=false/)
    git('checkout',base,'--','package-lock.json');git('commit','-qm','restore lock')
    git('rm','package-lock.json');git('commit','-qm','remove lock')
    assert.match(gate(),/^eligible=false/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('only exact reviewed Firestore development dependency blobs pass the new package check',()=>{
  const reviewed=["173a1bc9420af418d1064ce475bde99490124be1","eea47e9e89193f0abb98e787ec18a62ade345461","32f5c2f79ff67088371d6ab3ab2b7cd7c5827872","fba581d28d4ec33d188a8068c547bc75b9db177d"];
  assert.equal(reviewedDevDependencyPatch(...reviewed),true);
  for(let i=0;i<reviewed.length;i++){const altered=[...reviewed];altered[i]='0'.repeat(40);assert.equal(reviewedDevDependencyPatch(...altered),false)}
  assert.equal(reviewedDevDependencyPatch(...reviewed.slice(0,3)),false);
  assert.equal(reviewedDevDependencyPatch(reviewed[2],reviewed[3],reviewed[0],reviewed[1]),false);
});

import { inspectRulesRelease } from './check-deployed-rules.mjs'
test('deployed rules check reads the current release twice and compares exact source hashes',async()=>{
 const release='projects/futarikakeibo-f281b/releases/cloud.firestore',name='projects/futarikakeibo-f281b/rulesets/sample-1',local='rules_version = \'2\';\n';
 const calls=[];
 const get=async path=>{calls.push(path);return path===release?{rulesetName:name}:{name,source:{files:[{name:'firestore.rules',content:local}]}}};
 const report=await inspectRulesRelease(get,local);
 assert.equal(report.match,true);assert.equal(report.localSha256,report.deployedSha256);assert.match(report.localSha256,/^[a-f0-9]{64}$/);
 assert.deepEqual(calls,[release,name,release]);
 const mismatch=await inspectRulesRelease(get,local+'// change');
 assert.equal(mismatch.match,false);assert.notEqual(mismatch.localSha256,mismatch.deployedSha256);
 assert.deepEqual(Object.keys(report).sort(),['deployedSha256','localSha256','match']);
});
test('deployed rules check rejects cross-project, changed release and ambiguous source',async()=>{
 const name='projects/futarikakeibo-f281b/rulesets/sample';
 let calls=0;
 await assert.rejects(inspectRulesRelease(async()=>{calls++;return {rulesetName:'projects/other/rulesets/sample'}},'local'),/Unexpected/);
 assert.equal(calls,1);
 await assert.rejects(inspectRulesRelease(async path=>path.includes('/releases/')?{rulesetName:name}:{name,source:{files:[{content:'a'},{content:'b'}]}},'local'),/single/);
 let reads=0;
 await assert.rejects(inspectRulesRelease(async path=>path.includes('/releases/')?{rulesetName:++reads===1?name:name+'-new'}:{name,source:{files:[{content:'a'}]}},'local'),/changed/);
});

test('manual Hosting-only publication requires explicit SHA, successful main CI, and exact Rules',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy-firebase.yml',import.meta.url),'utf8');
  const gate=workflow.match(/name: Verify explicit Hosting-only approval[^\n]*\n[\s\S]*?run: \|\n([\s\S]*?)(?=\n      - run: npm ci)/)?.[1];
  assert.ok(gate);
  const command=gate.replace(/^ {10}/gm,'');
  const dir=mkdtempSync(join(tmpdir(),'manual-hosting-test-'));
  try {
    const sha='a'.repeat(40);
    const git=join(dir,'git'),gh=join(dir,'gh');
    writeFileSync(git,'#!/bin/bash\nprintf "%s\\n" "$MOCK_CHECKOUT"\n',{mode:0o700});
    writeFileSync(gh,'#!/bin/bash\nif [[ "$*" == *git/ref/heads/main* ]]; then printf "%s\\n" "$MOCK_MAIN"; else printf "%s\\n" "$MOCK_CI"; fi\n',{mode:0o700});
    const env={...process.env,PATH:dir+':'+process.env.PATH,DEPLOY:'true',APPROVED_MAIN:sha,GITHUB_SHA:sha,GITHUB_REPOSITORY:'tyr-ui/futari-kakeibo',FIREBASE_PROJECT_NUMBER:'934078784519',MOCK_CHECKOUT:sha,MOCK_MAIN:sha,MOCK_CI:'success'};
    const run=overrides=>execFileSync('bash',['-c',command],{env:{...env,...overrides},stdio:'ignore'});
    run({});
    for(const failure of [{DEPLOY:'false'},{APPROVED_MAIN:''},{APPROVED_MAIN:'b'.repeat(40)},{MOCK_CHECKOUT:'b'.repeat(40)},{MOCK_MAIN:'b'.repeat(40)},{MOCK_CI:'failure'},{MOCK_CI:''},{FIREBASE_PROJECT_NUMBER:'0'}]){
      assert.throws(()=>run(failure));
    }
  } finally {rmSync(dir,{recursive:true,force:true})}
  assert.match(workflow,/Require exact live Firestore Rules match[\s\S]*?checkDeployedRules\(\)\)\.match/);
  assert.match(workflow,/if: inputs\.deploy == true && inputs\.hosting_only == true\n\s+run: [^\n]*--config \.firebase-manual-hosting\.json --only hosting --non-interactive/);
  assert.match(workflow,/if: inputs\.deploy == true && inputs\.hosting_only == false\n\s+run: [^\n]*--only firestore:rules,hosting --non-interactive/);
});
