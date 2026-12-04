// Emulator-only proof of concept. Not imported by public/app.mjs.
import {collection,doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {emptyParts,singleParts,newLifeParts,mealLifeParts,categories} from '../public/core.mjs';
import {transferLinkKey,inspectTransferLink, sameTransferV2} from './ledger-transfer-v2.mjs';
export async function linkReceiptExperiment(db,uid,receipt,choice){
 const key=transferLinkKey(receipt);
 if(!choice||!['new','existing'].includes(choice.mode))throw Error('explicit choice required');
 if(choice.mode==='existing'&&(typeof choice.transactionId!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(choice.transactionId)))throw Error('invalid transaction id');
 const candidate=choice.mode==='new'?doc(collection(db,'transactions')):doc(db,'transactions',choice.transactionId);
 const linkRef=doc(db,'transferLinks',key);
 async function readLinked(tx,prior){
   const link=prior.data();
   if(Object.hasOwn(link,'reviewHold'))throw Error('linked receipt is on review hold');
   if(!sameTransferV2(receipt,link.receipt)||typeof link.transactionId!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(link.transactionId))throw Error('linked receipt requires review');
   const row=await tx.get(doc(db,'transactions',link.transactionId));
   const lock=await tx.get(doc(db,'transferLocks',link.transactionId));
   if(!row.exists()||!lock.exists()||lock.data().linkId!==key||inspectTransferLink(receipt,{...link,id:key},{...row.data(),id:row.id})!=='linked')throw Error('linked receipt requires review');
   return {state:'linked',transactionId:row.id};
 }
 try{return await runTransaction(db,async tx=>{
  const prior=await tx.get(linkRef);
  if(prior.exists())return readLinked(tx,prior);
  const row=await tx.get(candidate),lockRef=doc(db,'transferLocks',candidate.id),lock=await tx.get(lockRef);
  if(lock.exists())throw Error('transaction already linked');
  const link={receipt,transactionId:candidate.id,createdBy:uid,createdAt:serverTimestamp()};
  if(choice.mode==='existing'){
   if(!row.exists())throw Error('existing transaction requires review');
   const current={...row.data(),id:row.id};
   if(choice.expectedUpdatedAt!==undefined&&!current.updatedAt?.isEqual(choice.expectedUpdatedAt))throw Error('existing transaction changed');
   if(inspectTransferLink(receipt,{...link,id:key},current)!=='linked'){
    if(!choice.expectedUpdatedAt||choice.applyParts!==true||current.date!==receipt.date||current.store!==receipt.store||Object.hasOwn(current,'ownerUid')||Object.hasOwn(current,'visibility'))throw Error('existing transaction requires review');
    const next=(receipt.source==='newLife'?newLifeParts:mealLifeParts)(receipt,current);
    // Never decrease an already classified amount. Only use unallocated money.
    if(categories.some(([k])=>k!=='unknown'&&next[k]<current.parts[k]))throw Error('existing classified amount requires review');
    if(inspectTransferLink(receipt,{...link,id:key},{...current,parts:next})!=='linked')throw Error('existing transaction requires review');
    tx.update(candidate,{parts:next,updatedBy:uid,updatedAt:serverTimestamp()});
   }
  }else{
   if(row.exists())throw Error('transaction id collision');
   const parts=receipt.source==='newLife'?singleParts(receipt.category,receipt.receiptTotal):{...emptyParts(),food:receipt.foodSubtotal,unknown:receipt.receiptTotal-receipt.foodSubtotal};
   tx.set(candidate,{date:receipt.date,store:receipt.store,amount:receipt.receiptTotal,kind:'expense',parts,source:'manual',status:'pending',note:'',createdBy:uid,updatedBy:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  }
  tx.set(linkRef,link);tx.set(lockRef,{linkId:key,createdBy:uid,createdAt:serverTimestamp()});
  return {state:'created',transactionId:candidate.id};
  });
 }catch(err){
  // Rules can reject a competing creation before the SDK retries its transaction.
  // Recover only by verifying an already committed identical link, without writes.
  if(!['permission-denied','aborted','already-exists','unavailable','deadline-exceeded'].includes(err?.code))throw err;
  return runTransaction(db,async tx=>{
   const prior=await tx.get(linkRef);
   if(!prior.exists())throw err;
   return readLinked(tx,prior);
  });
 }
}
