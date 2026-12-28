import {categories,singleParts,transactionType,validate} from './core.mjs';
// Demo row identity is exact in memory, never a server revision.
export function quickCategory(row){
 if(!row||row.status==='excluded'||transactionType(row)!=='expense')return null;
 try{validate(row)}catch{return null}
 const nonzero=categories.filter(([key])=>row.parts[key]!==0);
 return nonzero.length===1&&row.parts[nonzero[0][0]]===row.amount?nonzero[0][0]:null;
}
export function planQuickReview(row,action,value){
 // Restoring an excluded row only flips status back to pending (never
 // straight to confirmed), so it applies to every kind like confirming.
 if(action==='restore'){
  if(!row||row.status!=='excluded')throw Error('除外済みの明細だけ戻せます。');
  validate(row);
  return {...row,status:'pending'};
 }
 if(!row||!['pending','confirmed'].includes(row.status))throw Error('この明細は対象外です。');
 validate(row);
 // Confirming only flips status, so it applies to every kind (income/transfer/
 // contribution/settlement/refund included) once reconciled with a statement.
 // Category change and exclusion stay expense-only.
 if(action==='confirm'){if(row.status!=='pending')throw Error('未確定の明細だけ確認済にできます。');return {...row,status:'confirmed'}}
 if(transactionType(row)!=='expense')throw Error('この明細は対象外です。');
 if(action==='exclude')return {...row,status:'excluded'};
 if(action!=='category'||quickCategory(row)===null||!categories.some(([key])=>key===value))throw Error('明細の費目を確認してください。');
 if(quickCategory(row)===value)return row;
 return {...row,parts:singleParts(value,row.amount)};
}
export function replaceQuickReview(rows,before,after){
 if(!before||!after||before.id!==after.id||rows.filter(row=>row.id===before.id).length!==1||!rows.includes(before))throw Error('明細が変更されました。最新の内容を確認してください。');
 return rows.map(row=>row===before?after:row);
}

// Preserve existing transaction fields while keeping personal ownership scoped.
export function quickReviewWritePayload(after,scope,uid){
 const obj={date:after.date,store:after.store,amount:after.amount,kind:transactionType(after),paymentMethod:after.paymentMethod??(after.source==='mail'?'card':'unknown'),housingSupport:after.housingSupport===true,parts:after.parts,source:after.source,status:after.status,note:after.note??''};
   if(scope==='personal'){obj.ownerUid=uid;obj.visibility=after.visibility??'private'}
 else if(transactionType(after)==='contribution'&&after.contributorUid)obj.contributorUid=after.contributorUid;
 return obj;
}
