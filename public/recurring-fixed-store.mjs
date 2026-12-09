import {validateRecurringFixedCost} from './annual-fixed-costs.mjs';
import {recheckFixedCostRestore} from './fixed-cost-restore-preview.mjs';
import {assertFixedWriteTarget} from './fixed-cost-save.mjs';

const validId=id=>typeof id==='string'&&id.length>0&&!id.includes('/')&&id!=='.'&&id!=='..'&&!/^__.*__$/.test(id)&&new TextEncoder().encode(id).length<=1500;
const cycleOf=plan=>plan?.cycle==='annual'?'annual':'monthly';
const collectionName={monthly:'fixedCosts',annual:'annualFixedCosts'};
const fields=['name','amount','day','category','active'];
export function recurringFixedStore(api,db,{scope,uid,isCurrent}){
 if(!['shared','personal'].includes(scope)||!validId(uid)||typeof isCurrent!=='function')throw Error('固定費の家計を確認してください。');
 const check=()=>{if(!isCurrent())throw Error('家計が切り替わりました。開き直してください。')};
 const parent=scope==='personal'?['personalSettings',uid]:[];
 const path=(cycle,id)=>api.doc(db,...parent,collectionName[cycle],id);
 const checked=(row,cycle)=>{
  if(!row||!validId(row.id)||cycleOf(row)!==cycle||(cycle==='monthly'&&(Object.hasOwn(row,'cycle')||Object.hasOwn(row,'paymentMonth'))))throw Error('固定費の保存先・形式を確認してください。');
  validateRecurringFixedCost(row);return row;
 };
 const same=()=>Error('同じIDの固定費が別の周期にもあります。開き直してください。');
 async function readPair(){
  check();
  const [m,a]=await Promise.all(['monthly','annual'].map(c=>api.getDocsFromServer(api.collection(db,...parent,collectionName[c]))));
  check();
  if([m,a].some(s=>s.metadata.fromCache||s.metadata.hasPendingWrites))throw Error('固定費の同期が完了していません。');
  const monthly=m.docs.map(d=>checked({...d.data(),id:d.id},'monthly'));
  const annual=a.docs.map(d=>checked({...d.data(),id:d.id},'annual'));
  const ids=new Set(monthly.map(x=>x.id));if(annual.some(x=>ids.has(x.id)))throw same();
  return {monthly,annual};
 }
 // Query reads of two collections are not a single snapshot in the Web SDK.
 // On explicit screen/backup retrieval, reject visible changes between two
 // completed reads. This is not an atomic snapshot; do not poll automatically.
 async function load(){
  const first=await readPair(),second=await readPair();
  check();
  const equal=(before,after)=>{
   if(before.length!==after.length)return false;
   const byId=new Map(before.map(row=>[row.id,row]));
   return after.every(row=>{
    const old=byId.get(row.id);
    return old&&typeof old.updatedAt?.isEqual==='function'&&old.updatedAt.isEqual(row.updatedAt)&&
     typeof old.createdAt?.isEqual==='function'&&old.createdAt.isEqual(row.createdAt)&&
     [...fields,'cycle','paymentMonth','createdBy','updatedBy'].every(k=>old[k]===row[k]);
   });
  };
  if(!equal(first.monthly,second.monthly)||!equal(first.annual,second.annual))throw Error('固定費が取得中に変更されました。時間をおいて再取得してください。');
  return second;
 }
 const loadForBackup=load;
 async function save(id,value,old=null){
  check();if(!validId(id)||old&&old.id!==id)throw Error('固定費のIDを確認してください。');
  validateRecurringFixedCost(value);
  const target=cycleOf(value),source=old?cycleOf(old):target;
  if(old)checked(old,source);
  const record=Object.fromEntries(fields.map(k=>[k,value[k]]));
  if(target==='annual')Object.assign(record,{cycle:'annual',paymentMonth:value.paymentMonth});
  return api.runTransaction(db,async tx=>{
   check();
   const refs={monthly:path('monthly',id),annual:path('annual',id)};
   const [m,a]=await Promise.all([tx.get(refs.monthly),tx.get(refs.annual)]);
   check();
   const snapshots={monthly:m,annual:a};
   const opposite=source==='monthly'?'annual':'monthly';
   if(snapshots[opposite].exists())throw same();
   const fresh=snapshots[source].exists()?snapshots[source].data():undefined;
   assertFixedWriteTarget(old,fresh);
   const stamp=api.serverTimestamp(),moving=source!==target;
   tx.set(refs[target],{...record,createdBy:old&&!moving?fresh.createdBy:uid,createdAt:old&&!moving?fresh.createdAt:stamp,updatedBy:uid,updatedAt:stamp});
   if(moving)tx.delete(refs[source]);
  });
 }
 async function remove(old){
  check();if(!old)throw Error('削除対象を確認してください。');
  const source=cycleOf(old);checked(old,source);
  return api.runTransaction(db,async tx=>{
   check();const sourceRef=path(source,old.id),otherRef=path(source==='monthly'?'annual':'monthly',old.id);
   const [fresh,other]=await Promise.all([tx.get(sourceRef),tx.get(otherRef)]);
   check();if(other.exists())throw same();
   assertFixedWriteTarget(old,fresh.exists()?fresh.data():undefined);tx.delete(sourceRef);
  });
 }
 async function restore(backup,confirmed){
  check();
  if(backup?.scope!==scope||!Array.isArray(backup.fixedCosts)||backup.fixedCosts.length>50)throw Error('復元対象の固定費は50件以内にしてください。家計の一致も確認してください。');
  const input=structuredClone(backup),expected=structuredClone(confirmed);
  for(const plan of input.fixedCosts){if(!validId(plan.id))throw Error('復元する固定費のIDを確認してください。');validateRecurringFixedCost(plan)}
  return api.runTransaction(db,async tx=>{
   const latest=await recheckFixedCostRestore(input,expected,async()=>{
    const monthly=[],annual=[];
    for(const plan of input.fixedCosts){
     const [m,a]=await Promise.all([tx.get(path('monthly',plan.id)),tx.get(path('annual',plan.id))]);
     if(m.exists())monthly.push(checked({...m.data(),id:plan.id},'monthly'));
     if(a.exists())annual.push(checked({...a.data(),id:plan.id},'annual'));
    }
    return {scope,monthly,annual};
   },isCurrent);
   check();
   const stamp=api.serverTimestamp();
   for(const {target,id,record} of latest.additions)tx.set(path(target,id),{...record,createdBy:uid,updatedBy:uid,createdAt:stamp,updatedAt:stamp});
   return latest.additions.length;
  });
 }
 return {load,loadForBackup,save,remove,restore};
}
