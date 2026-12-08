// Emulator only. The normal application does not import this module.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {fixedCostConversionProject} from './fixed-cost-conversion.mjs';
import {recheckFixedCostRestore} from './fixed-cost-restore-preview.mjs';

const validId=id=>typeof id==='string'&&id.length>0&&!/[\/]/.test(id)&&
 id!=='.'&&id!=='..'&&!/^__.*__$/.test(id)&&new TextEncoder().encode(id).length<=1500;

export async function restoreFixedCostsExperiment(db,uid,scope,backup,confirmed,isCurrent){
 if(db.app.options.projectId!==fixedCostConversionProject)throw Error('固定費の復元試験には専用デモ環境が必要です。');
 if(!validId(uid)||!['personal','shared'].includes(scope)||backup?.scope!==scope){
  throw Error('復元先の家計を確認してください。');
 }
 const input=structuredClone(backup),expected=structuredClone(confirmed);
 if(!Array.isArray(input.fixedCosts)||input.fixedCosts.some(plan=>!validId(plan?.id))){
  throw Error('復元する固定費のIDを確認してください。');
 }

 const parent=scope==='personal'?['personalSettings',uid]:[];
 const refs=new Map(input.fixedCosts.map(({id})=>[id,{
  monthly:doc(db,...parent,'fixedCosts',id),
  annual:doc(db,...parent,'annualFixedCosts',id)
 }]));
 return runTransaction(db,async tx=>{
  const latest=await recheckFixedCostRestore(input,expected,async()=>{
   const monthly=[],annual=[];
   // Read both paths even if the preview only adds one cycle.
   for(const pair of refs.values()){
    const [m,a]=await Promise.all([tx.get(pair.monthly),tx.get(pair.annual)]);
    if(m.exists())monthly.push({...m.data(),id:m.id});
    if(a.exists())annual.push({...a.data(),id:a.id});
   }
   return {scope,monthly,annual};
  },isCurrent);

  const stamp=serverTimestamp();
  for(const {target,id,record} of latest.additions){
   tx.set(refs.get(id)[target],{...record,createdBy:uid,updatedBy:uid,createdAt:stamp,updatedAt:stamp});
  }
  return latest.additions.length;
 });
}
