import {categories,singleParts,transactionType,validate} from './core.mjs';
// Demo row identity is exact in memory, never a server revision.
export function quickCategory(row){
 if(!row||row.status==='excluded'||transactionType(row)!=='expense')return null;
 try{validate(row)}catch{return null}
 const nonzero=categories.filter(([key])=>row.parts[key]!==0);
 return nonzero.length===1&&row.parts[nonzero[0][0]]===row.amount?nonzero[0][0]:null;
}
export function planQuickReview(row,action,value){
 if(!row||!['pending','confirmed'].includes(row.status)||transactionType(row)!=='expense')throw Error('この明細は対象外です。');
 validate(row);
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
 return obj;
}
