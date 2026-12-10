// The static app has no bundler. Stamp the actual entry module, not a separate live version endpoint.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
const marker=/^const buildRevision = '(?:[a-f0-9]{12})?'; \/\/ build-stamp$/gm;
export function stampSource(source,sha){
 const value=/^[a-f0-9]{40}$/.test(sha)?sha.slice(0,12):'';
 if([...source.matchAll(marker)].length!==1)throw Error('Expected one build stamp marker');
 return source.replace(marker,"const buildRevision = '"+value+"'; // build-stamp");
}
export function stampCheckedOutBuild(){
 const path='public/app.mjs',source=readFileSync(path,'utf8');
 const clean=stampSource(source,'');
 let sha='';
 try{
  const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']});
  const head=git(['rev-parse','HEAD']).trim();
  const committed=git(['show','HEAD:'+path]);
  // Repeated preparation is allowed, but a modified tracked source must not claim HEAD.
  git(['diff','--quiet','HEAD','--','.',':!'+path]);
  // Untracked, non-ignored deployable files also make the public tree different from HEAD.
  const extraPublic=git(['ls-files','--others','--exclude-standard','--','public/']);
  if(!extraPublic&&committed===clean&&/^[a-f0-9]{40}$/.test(head))sha=head;
 }catch{ /* A source archive or dirty build must be labelled unknown. */ }
 writeFileSync(path,stampSource(clean,sha));
}
