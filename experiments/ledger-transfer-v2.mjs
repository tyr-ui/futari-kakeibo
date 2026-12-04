// Experimental only: not imported by the production application.
import {parseMealLifeReceipt,parseNewLifePurchase,transferValuesMatch} from '../public/core.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const formats=Object.freeze({
 mealLife:{v2:'MealLife receipt v2 ',v1:'MealLife receipt v1 ',field:'foodSubtotal',parse:parseMealLifeReceipt},
 newLife:{v2:'NewLife purchase v2 ',v1:'NewLife purchase v1 ',field:'category',parse:parseNewLifePurchase}
});
const keys=(value,expected)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===expected.length&&expected.every(k=>Object.hasOwn(value,k));
const requireValid=ok=>{if(!ok)throw Error('会計連携v2の形式・ID・項目を確認してください。')};
export function parseTransferV2(text){
 requireValid(typeof text==='string'&&text.length<=2000);
 const lines=text.replace(/\r\n/g,'\n').trim().split('\n');
 requireValid(lines.length===3);
 const source=Object.keys(formats).find(key=>lines[2].startsWith(formats[key].v2));
 requireValid(source);
 const format=formats[source];
 let p;
 try{p=JSON.parse(lines[2].slice(format.v2.length))}catch{throw Error('会計連携v2のJSON形式を確認してください。')}
 requireValid(keys(p,['version','currency','date','store','receiptTotal',format.field,'receiptId'])&&p.version===2&&typeof p.receiptId==='string'&&uuid.test(p.receiptId));
 const v1=format.parse(lines.slice(0,2).join('\n')+'\n'+format.v1+JSON.stringify({version:1,currency:p.currency,date:p.date,store:p.store,receiptTotal:p.receiptTotal,[format.field]:p[format.field]}));
 const receipt={version:2,source,receiptId:p.receiptId,currency:v1.currency,date:v1.date,store:v1.store,receiptTotal:v1.receiptTotal,[format.field]:v1[format.field]};
 requireValid(receipt.date>='2000-01-01'&&receipt.date<='2099-12-31');
 return receipt;
}
function validatedReceipt(p){
 requireValid(p&&Object.hasOwn(formats,p.source));
 const format=formats[p.source];
 requireValid(keys(p,['version','source','receiptId','currency','date','store','receiptTotal',format.field]));
 return parseTransferV2(p.date+'\n合計 '+p.receiptTotal+'円\n'+format.v2+JSON.stringify({version:p.version,currency:p.currency,date:p.date,store:p.store,receiptTotal:p.receiptTotal,[format.field]:p[format.field],receiptId:p.receiptId}));
}
export function transferLinkKey(receipt){
 const p=validatedReceipt(receipt);
 return p.source+'_'+p.receiptId;
}
export function sameTransferV2(left,right){
 try{return JSON.stringify(validatedReceipt(left))===JSON.stringify(validatedReceipt(right))}catch{return false}
}
// Pure decision model. A matching snapshot alone is not authorization to write.
// Conservative: even a previously confirmed date/store discrepancy needs review.
export function inspectTransferLink(receipt,link,row){
 const key=transferLinkKey(receipt);
 if(link===null)return 'unlinked';
 if(!link||link.id!==key||!sameTransferV2(receipt,link.receipt)||typeof link.transactionId!=='string'||!link.transactionId||link.transactionId.includes('/'))return 'review';
 if(!row||row.id!==link.transactionId||Object.hasOwn(row,'ownerUid')||Object.hasOwn(row,'visibility')||!transferValuesMatch(receipt,row))return 'review';
 return 'linked';
}
