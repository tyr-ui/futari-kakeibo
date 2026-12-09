import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const project='futarikakeibo-f281b';
const acceptedProjects=new Set([project,'934078784519']);
const releaseName='projects/'+project+'/releases/cloud.firestore';
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');

// Read-only comparison of the current default Firestore release, not all stored rulesets.
// A mismatch is not an approval to deploy. Never return source text or auth data.
export async function inspectRulesRelease(get,localRules){
 if(typeof localRules!=='string'||!localRules.trim())throw Error('Local Firestore rules missing');
 const release=await get(releaseName);
 const match=/^projects\/([^/]+)\/rulesets\/([A-Za-z0-9_-]+)$/.exec(release?.rulesetName??'');
 if(!match||!acceptedProjects.has(match[1]))throw Error('Unexpected Firestore ruleset reference');
 const ruleset=await get(release.rulesetName);
 if(ruleset?.name!==release.rulesetName)throw Error('Unexpected Firestore ruleset response');
 const files=ruleset.source?.files;
 if(!Array.isArray(files)||files.length!==1||typeof files[0].content!=='string'||!files[0].content.trim())throw Error('Expected a single Firestore rules source');
 // Reject a changed release between the two reads rather than compare stale source.
 const fresh=await get(releaseName);
 if(fresh?.rulesetName!==release.rulesetName)throw Error('Firestore rules release changed during check');
 const localSha256=hash(localRules),deployedSha256=hash(files[0].content);
 return {match:localSha256===deployedSha256,localSha256,deployedSha256};
}

export async function checkDeployedRules(){
 // Reuse the workflow's existing ADC; no new grants, keys or deployment.
 const result=spawnSync('gcloud',['auth','application-default','print-access-token','--quiet'],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
 const token=result.stdout?.trim();
 if(result.status!==0||result.error||!token||/\s/.test(token))throw Error('Unable to obtain existing ADC access token');
 const get=async name=>{
  const response=await fetch('https://firebaserules.googleapis.com/v1/'+name,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)}).catch(()=>{throw Error('Firestore Rules read failed')});
  if(!response.ok)throw Error('Firestore Rules read failed (HTTP '+response.status+')');
  try{return await response.json()}catch{throw Error('Invalid Firestore Rules response')}
 };
 const report=await inspectRulesRelease(get,readFileSync(new URL('../firestore.rules',import.meta.url),'utf8'));
 console.log('Deployed Firestore rules SHA-256: '+report.deployedSha256);
 console.log('Repository Firestore rules SHA-256: '+report.localSha256);
 console.log('Deployed Firestore rules comparison: '+(report.match?'MATCH':'MISMATCH (review required before any Rules deployment)'));
 return report;
}
