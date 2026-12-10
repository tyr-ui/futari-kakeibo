import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stampSource} from '../scripts/stamp-build.mjs';
test('stamp only the unique static entry marker and reject malformed revisions',()=>{
 const source="const buildRevision = ''; // build-stamp\nother();\n";
 const sha='0123456789abcdef0123456789abcdef01234567';
 const stamped=stampSource(source,sha);
 assert.equal(stamped,"const buildRevision = '0123456789ab'; // build-stamp\nother();\n");
 assert.equal(stampSource(stamped,sha),stamped);
 assert.equal(stampSource(stamped,'invalid'),source);
 assert.throws(()=>stampSource(source+source,sha));
 assert.throws(()=>stampSource('other();',sha));
});

test('untracked or modified public sources never claim a clean revision, ignored generated OCR is allowed',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'ledger-stamp-test-'));
 const moduleUrl=new URL('../scripts/stamp-build.mjs',import.meta.url).href;
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const stamp=()=>execFileSync(process.execPath,['--input-type=module','-e','import {stampCheckedOutBuild} from '+JSON.stringify(moduleUrl)+'; stampCheckedOutBuild()'],{cwd:dir});
 const path=join(dir,'public','app.mjs');
 const value=()=>readFileSync(path,'utf8').match(/^const buildRevision = '([a-f0-9]*)';/m)?.[1];
 try{
  git('init','-q');git('config','user.name','Synthetic test');git('config','user.email','test@example.invalid');
  mkdirSync(join(dir,'public'));
  writeFileSync(path,"const buildRevision = ''; // build-stamp\n");
  writeFileSync(join(dir,'.gitignore'),'public/ocr/\n');
  git('add','.');git('commit','-qm','fixture');
  const sha=git('rev-parse','HEAD').slice(0,12);
  stamp();assert.equal(value(),sha);
  mkdirSync(join(dir,'public','ocr'));writeFileSync(join(dir,'public','ocr','generated.txt'),'fixture');
  stamp();assert.equal(value(),sha);
  writeFileSync(join(dir,'public','extra.html'),'fixture');stamp();assert.equal(value(),'');
  rmSync(join(dir,'public','extra.html'));stamp();assert.equal(value(),sha);
  writeFileSync(path,readFileSync(path,'utf8')+'// dirty\n');stamp();assert.equal(value(),'');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
