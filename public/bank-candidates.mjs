// Independent review queue: a bank notice never belongs to ledger totals.
import {categories,emptyParts,singleParts,validate} from './core.mjs';
const kinds=['incoming','outgoing','debitPlanned','debitFailed','transferReceipt'];
const dates=s=>typeof s==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function validateBankCandidate(row){
 if(!row||!/^bank_[a-f0-9]{64}$/.test(row.id)||!kinds.includes(row.kind)||!['unreviewed','dismissed','registered'].includes(row.review)||!dates(row.date)||!Number.isSafeInteger(row.amount)||row.amount<=0||row.amount>100000000||!['shared','personal'].includes(row.scope))throw Error('銀行通知候補の形式を確認してください。');
 if(row.scope==='personal'&&(typeof row.ownerUid!=='string'||!row.ownerUid||row.ownerUid.length>128))throw Error('本人の候補ではありません。');
 if(row.scope==='shared'&&Object.hasOwn(row,'ownerUid'))throw Error('共用候補の形式を確認してください。');
 return row;
}
export function bankCandidateMatches(row,rows,scope,uid){
 validateBankCandidate(row);
 if(row.scope!==scope||(scope==='personal'&&row.ownerUid!==uid))throw Error('家計の切替を確認してください。');
 return rows.filter(r=>r.status!=='excluded'&&r.amount===row.amount&&dates(r.date)&&Math.abs(Date.parse(r.date)-Date.parse(row.date))<=2*86400000&&(scope==='shared'?!r.ownerUid:r.ownerUid===uid));
}
export function bankCandidateDraft(row,decision,scope,uid){
 validateBankCandidate(row);
 if(row.scope!==scope||(scope==='personal'&&row.ownerUid!==uid)||row.review!=='unreviewed')throw Error('未確認の候補を開き直してください。');
 const allowed=row.kind==='incoming'?['income','transfer','contribution','advance']:row.kind==='outgoing'?['expense','transfer','contribution','settlement','advance']:[];
 if(!decision||decision.confirmedActual!==true||!allowed.includes(decision.kind))throw Error('銀行の確定明細と取引区分を確認してください。');
 const category=decision.category??'unknown';
 if(decision.kind==='expense'&&!categories.some(([key])=>key===category))throw Error('費目を確認してください。');
 const visibility=decision.visibility===undefined?'shared':decision.visibility;
 if(scope==='personal'&&!['shared','private'].includes(visibility))throw Error('公開範囲を確認してください。');
 const draft={date:row.date,store:String(decision.store??'').trim(),amount:decision.kind==='advance'&&row.kind==='incoming'?-row.amount:row.amount,kind:decision.kind,paymentMethod:decision.paymentMethod??'bank',parts:decision.kind==='expense'?singleParts(category,row.amount):emptyParts(),source:'manual',status:'confirmed',note:'銀行通知を確定明細と照合',...(scope==='personal'?{ownerUid:uid,visibility}:decision.kind==='contribution'&&decision.contributorUid?{contributorUid:decision.contributorUid}:{})};
 validate(draft);
 return {id:row.id,draft};
}

/** Resolve once; the security rules enforce the paired create and state transition. */
export async function resolveBankCandidate({api,db,row,scope,uid,decision}){
 validateBankCandidate(row);
 if(!uid||row.scope!==scope||(scope==='personal'&&row.ownerUid!==uid)||row.review!=='unreviewed')throw Error('未確認の候補を開き直してください。');
 const dismiss=decision?.dismiss===true;
 if(!dismiss)bankCandidateDraft(row,decision,scope,uid);
 const ref=scope==='personal'?api.doc(db,'personalSettings',uid,'bankCandidates',row.id):api.doc(db,'bankCandidates',row.id);
 const target=api.doc(db,scope==='personal'?'personalTransactions':'transactions',row.id);
 return api.runTransaction(db,async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists())throw Error('候補がありません。');
  const fresh={...snap.data(),id:row.id};
  validateBankCandidate(fresh);
  if(fresh.review!=='unreviewed'||fresh.scope!==scope||fresh.ownerUid!==row.ownerUid||fresh.date!==row.date||fresh.amount!==row.amount||fresh.kind!==row.kind)throw Error('候補が変更されました。開き直してください。');
  const stamp=api.serverTimestamp();
  if(!dismiss){
   const {draft}=bankCandidateDraft(fresh,decision,scope,uid);
   tx.set(target,{...draft,createdBy:uid,updatedBy:uid,createdAt:stamp,updatedAt:stamp});
  }
  tx.update(ref,{review:dismiss?'dismissed':'registered',reviewedBy:uid,reviewedAt:stamp});
  return dismiss?'dismissed':'registered';
 });
}
