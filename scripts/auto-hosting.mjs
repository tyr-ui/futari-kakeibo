import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import process from 'node:process'
import console from 'node:console'

const project = 'futarikakeibo-f281b'
const number = '934078784519'
const css = 'public/style.css'
const docs = new Set(['README.md', 'README.md'])
const baseRef = 'refs/remotes/origin/hosting-approved-base'
const releaseRef = 'refs/remotes/origin/hosting-approved-release'
const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)

// Deliberately narrow: do not infer that a JS/TS change is presentation-only.
// Exact, one-time reviewed Firestore development dependency patch.
export function reviewedDevDependencyPatch(beforePackage,beforeLock,afterPackage,afterLock) {
  return beforePackage==='173a1bc9420af418d1064ce475bde99490124be1' && beforeLock==='eea47e9e89193f0abb98e787ec18a62ade345461' &&
    afterPackage==='32f5c2f79ff67088371d6ab3ab2b7cd7c5827872' && afterLock==='fba581d28d4ec33d188a8068c547bc75b9db177d'
}

export function classifyChanges(raw) {
  if (typeof raw !== 'string') throw Error('Invalid git diff')
  const fields = raw === '' ? [] : raw.split('\0')
  if (fields.length && fields.pop() !== '') throw Error('Incomplete git diff')
  if (fields.length % 2) throw Error('Unexpected git diff record')
  let changed = false
  for (let i = 0; i < fields.length; i += 2) {
    const [status, path] = fields.slice(i, i + 2)
    if (status !== 'M' || (path !== css && !docs.has(path))) return false
    if (path === css) changed = true
  }
  return changed
}

export function validatePublicConfig(config) {
  if (!config || config.projectId !== project ||
      typeof config.appId !== 'string' || !new RegExp('^1:' + number + ':web:[a-f0-9]+$', 'i').test(config.appId) ||
      config.messagingSenderId !== number ||
      config.authDomain !== project + '.firebaseapp.com' ||
      typeof config.apiKey !== 'string' || !config.apiKey.trim()) throw Error('Published Firebase web configuration does not match the dedicated project')
  return config
}
export function hostingOnly(config) {
  const h = config?.hosting
  if (!h || typeof h !== 'object' || Array.isArray(h) || h.public !== 'public' ||
      h.rewrites || h.redirects || h.frameworksBackend || h.source || h.site && h.site !== project) throw Error('Unexpected Hosting configuration; use manual release')
  const staticHosting = {...h}
  for (const key of Object.keys(staticHosting)) {
    if (!['public','ignore','headers','site','target','predeploy','postdeploy'].includes(key)) throw Error('Unexpected Hosting option; use manual release')
  }
  delete staticHosting.target
  delete staticHosting.predeploy
  delete staticHosting.postdeploy
  // Retain the established headers/cache settings; never deploy rules or indexes.
  return {hosting:{...staticHosting,site:project}}
}
function git(args, optional=false) {
  const r=spawnSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024})
  if(r.error || r.status!==0){if(optional && !r.error && r.status===1)return null;throw Error('Git safety check failed')}
  return r.stdout
}
function gate() {
  const head=process.env.GITHUB_SHA
  if(!validSha(head)||git(['rev-parse','HEAD']).trim()!==head)throw Error('Unexpected checkout')
  const finish=(eligible,base,reason,approvedRelease='')=>{
    if(!process.env.GITHUB_OUTPUT)throw Error('Missing GitHub output')
    writeFileSync(process.env.GITHUB_OUTPUT,'eligible='+eligible+'\nbase='+base+'\napproved_release='+approvedRelease+'\n',{flag:'a'})
    console.log(reason)
  }
  const ref=git(['rev-parse','--verify','--quiet',baseRef],true)
  if(!ref)return finish(false,'','Auto Hosting inactive: approved baseline branch is absent.')
  const base=ref.trim()
  if(!validSha(base))throw Error('Invalid approved baseline')
  const ancestor=spawnSync('git',['merge-base','--is-ancestor',base,head])
  if(ancestor.status===1)return finish(false,base,'Approved baseline is not an ancestor. Manual review required.')
  if(ancestor.error||ancestor.status!==0)throw Error('Cannot verify approved baseline')
  if(!existsSync('package-lock.json'))return finish(false,base,'Committed npm lockfile required; manual release remains available.')
  const raw=git(['diff','--name-status','--no-renames','-z',base,head,'--'])
  if(classifyChanges(raw))return finish(true,base,'CSS-only release approved by cumulative diff.')
  // A separately reviewed commit can approve one exact source tree, not an open-ended path.
  // The baseline remains required and cannot be advanced before a confirmed deployment.
  // These changes require a separately reviewed manual release even with an exact tree approval.
  const protectedPaths=['firestore.rules','firestore.indexes.json','firebase.json','firebase.production.example.json','.firebaserc','src/firebase.js','vite.config.js','.github/workflows/deploy-firebase.yml','scripts/deploy-production.mjs','scripts/setup-github-wif.sh','scripts/setup-auto-hosting-wif.sh']
  const fields=raw.split('\0')
  if(fields.some((field,i)=>i%2===1&&protectedPaths.includes(field)))return finish(false,base,'Protected production configuration changed; use manual release.')
  // One reviewed migration: PR #19 added only Playwright development tools and test:ui.
  // All 715 previous dependency entries are unchanged. Exact old/new blobs are required.
  // Once the deployed baseline includes these files, this exception is inactive.
  if(fields.some((field,i)=>i%2===1&&(field==='package-lock.json'||field==='package.json'))){
    const blob=(ref,path)=>git(['rev-parse','--verify',ref+':'+path]).trim()
    const reviewedDevTooling=blob(base,'package.json')==='3fafd90f6dbf5de5d03ce5fa46aa1f1b2d22f7a9' &&
      blob(base,'package-lock.json')==='6ddec197c07d49b808d48e40e6a43a6baa8e3f91' &&
      blob(head,'package.json')==='173a1bc9420af418d1064ce475bde99490124be1' &&
      blob(head,'package-lock.json')==='eea47e9e89193f0abb98e787ec18a62ade345461'
    const reviewedGrpcPatch=reviewedDevDependencyPatch(blob(base,'package.json'),blob(base,'package-lock.json'),blob(head,'package.json'),blob(head,'package-lock.json'))
    if(!reviewedDevTooling&&!reviewedGrpcPatch)return finish(false,base,'Dependency or package configuration changed; use manual release.')
  }
  const approved=git(['rev-parse','--verify','--quiet',releaseRef],true)?.trim()
  if(raw&&approved){
    if(!validSha(approved))throw Error('Invalid reviewed release ref')
    const tree=ref=>git(['rev-parse',ref+'^{tree}']).trim()
    if(tree(approved)===tree(head))return finish(true,base,'Exact reviewed source tree approved for Hosting only.',approved)
  }
  return finish(false,base,'Manual review required: non-CSS changes do not match an approved release tree.')
}
async function build() {
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REF!=='refs/heads/main')throw Error('This build is restricted to main CI')
  const response=await globalThis.fetch('https://futarikakeibo-f281b.web.app/__/firebase/init.json',{redirect:'error',signal:globalThis.AbortSignal.timeout(20000),cache:'no-store'})
  if(!response.ok)throw Error('Published Firebase configuration unavailable; use manual release')
  const config=validatePublicConfig(await response.json())
  const env={...process.env,VITE_FIREBASE_API_KEY:config.apiKey,VITE_FIREBASE_APP_ID:config.appId,VITE_FIREBASE_PROJECT_ID:project,VITE_FIREBASE_AUTH_DOMAIN:'futarikakeibo-f281b.firebaseapp.com',VITE_FIREBASE_HOUSEHOLD_ID:'meal-life-beta',VITE_MEALLIFE_EMULATORS:'',VITE_USE_EMULATORS:''}
  const result=spawnSync('npm',['run','prepare:ocr'],{env,stdio:'inherit'})
  if(result.error||result.status!==0)throw Error('Hosting build failed')
  writeFileSync('.firebase-auto-hosting.json',JSON.stringify(hostingOnly(JSON.parse(readFileSync('firebase.json','utf8')))),{flag:'wx'})
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  if(process.argv[2]==='gate')gate()
  else if(process.argv[2]==='build')await build()
  else throw Error('Use gate or build')
}
