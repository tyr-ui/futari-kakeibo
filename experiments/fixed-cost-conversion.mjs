// Firestore emulator experiment. The production app does not import this module.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {validateFixedCost} from '../public/core.mjs';

export const fixedCostConversionProject='demo-kakeibo-fixed-conversion';

export async function convertMonthlyFixedCost(db,uid,scope,{id,expectedUpdatedAt,annualAmount,paymentMonth}){
 if(db.app.options.projectId!==fixedCostConversionProject)throw Error('固定費切り替え試験には専用デモ環境が必要です。');
 const validSegment=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
 if(!['shared','personal'].includes(scope)||!validSegment(uid)||!validSegment(id))throw Error('固定費の家計・IDを確認してください。');
 if(!expectedUpdatedAt||!Number.isInteger(paymentMonth)||paymentMonth<1||paymentMonth>12)throw Error('最新の固定費と支払月を確認してください。');

 const parent=scope==='personal'?['personalSettings',uid]:[];
 const monthly=doc(db,...parent,'fixedCosts',id);
 const annual=doc(db,...parent,'annualFixedCosts',id);
 await runTransaction(db,async tx=>{
  const source=await tx.get(monthly);
  const current=source.data();
  if(!current?.updatedAt?.isEqual(expectedUpdatedAt))throw Error('月払いの固定費が見つからないか、別の端末で変更されました。');
  if((await tx.get(annual)).exists())throw Error('同じIDの年払い固定費があるため、切り替えを中止しました。');

  const {name,day,category,active}=current;
  const plan={name,amount:annualAmount,day,category,active};
  validateFixedCost(plan);
  const stamp=serverTimestamp();
  tx.set(annual,{...plan,cycle:'annual',paymentMonth,createdBy:uid,updatedBy:uid,createdAt:stamp,updatedAt:stamp});
  tx.delete(monthly);
 });
}
