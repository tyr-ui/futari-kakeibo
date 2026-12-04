// Emulator-only. Hold blocks replay; it never releases identity or modifies money.
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {transferLinkKey,sameTransferV2} from './ledger-transfer-v2.mjs';
const reasons=['wrong-receipt','wrong-transaction','changed-receipt','other'];
export async function holdReceiptLinkExperiment(db,uid,receipt,transactionId,reason){
 if(!reasons.includes(reason)||typeof transactionId!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(transactionId))throw Error('invalid review hold');
 const key=transferLinkKey(receipt),ref=doc(db,'transferLinks',key);
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists()||!sameTransferV2(receipt,snap.data().receipt)||snap.data().transactionId!==transactionId)throw Error('link changed or missing');
  const lock=await tx.get(doc(db,'transferLocks',transactionId));
  if(!lock.exists()||lock.data().linkId!==key)throw Error('link lock missing');
  if(Object.hasOwn(snap.data(),'reviewHold'))return 'already-held';
  tx.update(ref,{reviewHold:{reason,by:uid,at:serverTimestamp()}});
  return 'held';
 });
}
