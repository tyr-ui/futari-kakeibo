// Preview only. Pass output from the matching backup parser and completed
// reads of both fixed-cost collections for the selected household scope.
const legacyFormat='futari-ledger-backup-v1';
const recurringFormat='futari-ledger-recurring-backup-v2';
const fields=['name','amount','day','category','active'];

export function previewFixedCostRestore(backup,destination){
 if(![legacyFormat,recurringFormat].includes(backup?.format)||!Array.isArray(backup.fixedCosts))throw Error('検証済みのバックアップが必要です。');
 if(!['shared','personal'].includes(destination?.scope)||backup.scope!==destination.scope)throw Error('バックアップと復元先の家計が一致しません。');
 const {monthly,annual}=destination;
 if(!Array.isArray(monthly)||!Array.isArray(annual))throw Error('月払いと年払いの取得が完了していません。');

 const legacy=backup.format===legacyFormat;
 const existingMonthly=new Map(monthly.map(plan=>[plan.id,plan]));
 const existingAnnual=new Map(annual.map(plan=>[plan.id,plan]));
 const seen=new Set(),additions=[],conflicts=[];
 for(const plan of backup.fixedCosts){
  if(seen.has(plan.id))throw Error('バックアップに同じIDの固定費があります。');
  seen.add(plan.id);
  const isAnnual=plan.cycle==='annual';
  if(legacy&&isAnnual)throw Error('旧形式に年払いは含められません。');
  const target=isAnnual?'annual':'monthly';
  const current=(isAnnual?existingAnnual:existingMonthly).get(plan.id);
  const other=(isAnnual?existingMonthly:existingAnnual).has(plan.id);
  if(other){
   conflicts.push({id:plan.id,reason:'different-cycle'});
  }else if(current){
   if(fields.some(key=>current[key]!==plan[key])||(isAnnual&&current.paymentMonth!==plan.paymentMonth)){
    conflicts.push({id:plan.id,reason:'different-details'});
   }
  }else{
   const record=Object.fromEntries(fields.map(key=>[key,plan[key]]));
   additions.push({target,id:plan.id,record:isAnnual?{...record,cycle:'annual',paymentMonth:plan.paymentMonth}:record});
  }
 }

 return {
  scope:destination.scope,
  annualCoverage:legacy?'unknown':'included',
  additions:conflicts.length?[]:additions,
  conflicts
 };
}
