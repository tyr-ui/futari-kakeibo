// Experiment only. The caller binds each server reader to the confirmed
// household and supplies the recurring-backup serializer.
export async function prepareRecurringBackup({scope,uid},read,isCurrent,serialize){
 if(!['shared','personal'].includes(scope)||typeof uid!=='string'||!uid)throw Error('バックアップする家計を確認してください。');
 function checkContext(){
  if(!isCurrent())throw Error('家計や画面が切り替わりました。バックアップを開始し直してください。');
 }
 async function readPlans(){
  const monthly=await read.monthly();
  if(!Array.isArray(monthly)||monthly.some(plan=>!plan||Object.hasOwn(plan,'cycle')||Object.hasOwn(plan,'paymentMonth'))){
   throw Error('月払いの固定費の取得が完了していないか、形式が不正です。');
  }
  checkContext();
  // Validate that the separate collection contains annual records. Missing
  // data or a reader error must never silently become an empty collection.
  const annual=await read.annual();
  if(!Array.isArray(annual)||annual.some(plan=>plan?.cycle!=='annual')){
   throw Error('年払いの固定費の取得が完了していないか、形式が不正です。');
  }
  return [...monthly,...annual];
 }
 checkContext();
 const [records,plans,budget]=await Promise.all([read.transactions(),readPlans(),read.budget()]);
 checkContext();
 return serialize(scope,records,plans,budget,uid);
}
