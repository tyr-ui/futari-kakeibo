// Trial batch review. No automatic account attribution or database writes.
// Only explicit choices for displayed, unchanged transactions become reviews.
import {candidateIndex,transactionType} from '../public/core.mjs';
import {estimateFromLedgerSnapshot,balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';

export function balanceReviewGroups(context){
 const result=estimateFromLedgerSnapshot(context);
 if(result.status==='unavailable')return {status:'unavailable',reason:result.reason,groups:[],manualCount:0};
 const {baseline,asOf,snapshot,reviews=[]}=context;
 const reviewed=new Map(reviews.map(r=>[r.id,r]));
 const match=candidateIndex(snapshot.rows),groups=new Map();
 let manualCount=0;
 for(const row of snapshot.rows){
  if(row.date<=baseline.date||row.date>asOf||row.status!=='confirmed')continue;
  const kind=transactionType(row),method=row.paymentMethod??'unknown';
  if(method==='card'&&['expense','refund'].includes(kind))continue;
  const fingerprint=balanceReviewFingerprint(row);
  if(reviewed.get(row.id)?.fingerprint===fingerprint)continue;
  const positive=Number.isSafeInteger(row.amount)&&row.amount>0&&row.amount<=100000000;
  const refund=Number.isSafeInteger(row.amount)&&row.amount<0&&row.amount>=-100000000;
  const direction=kind==='income'&&positive||kind==='refund'&&refund?'in':kind==='expense'&&positive||kind==='settlement'&&positive?'out':null;
  const methodAllowed=kind==='settlement'?method==='bank':['bank','debit'].includes(method);
  if(!direction||!methodAllowed||match(row).length){manualCount++;continue;}
  const groupKey=method+':'+direction;
  if(!groups.has(groupKey))groups.set(groupKey,{key:groupKey,method,direction,items:[]});
  groups.get(groupKey).items.push({id:row.id,date:row.date,store:row.store,amount:row.amount,fingerprint});
 }
 return {status:'ready',groups:[...groups.values()],manualCount};
}
export function previewBalanceBatch(context,{groupKey,selectedIds,choice}={}){
 if(!['apply','none'].includes(choice)||!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.length>100||new Set(selectedIds).size!==selectedIds.length)throw Error('invalid-selection');
 const result=balanceReviewGroups(context);
 if(result.status!=='ready')throw Error('history-unavailable');
 const group=result.groups.find(g=>g.key===groupKey);
 if(!group)throw Error('group-changed');
 const ids=new Set(selectedIds),items=group.items.filter(x=>ids.has(x.id));
 if(items.length!==ids.size)throw Error('selection-changed');
 const total=items.reduce((sum,item)=>sum+Math.abs(item.amount),0);
 return {scope:context.scope,viewerUid:context.ownerUid,baseline:{...context.baseline},asOf:context.asOf,groupKey,choice,impact:choice==='none'?'none':group.direction,items,total};
}
export function confirmBalanceBatch(context,preview,{confirmed}={}){
 if(confirmed!==true||!preview||!Array.isArray(preview.items))throw Error('explicit-confirmation-required');
 if(preview.scope!==context.scope||preview.viewerUid!==context.ownerUid||preview.baseline?.date!==context.baseline?.date||preview.baseline?.balance!==context.baseline?.balance||preview.asOf!==context.asOf)throw Error('context-changed');
 const current=previewBalanceBatch(context,{groupKey:preview.groupKey,selectedIds:preview.items.map(x=>x.id),choice:preview.choice});
 const signature=p=>JSON.stringify([p.impact,p.total,p.items.map(x=>[x.id,x.fingerprint]).sort((a,b)=>a[0].localeCompare(b[0]))]);
 if(signature(current)!==signature(preview))throw Error('selection-changed');
 const changes=current.items.map(({id,fingerprint})=>({scope:current.scope,viewerUid:current.viewerUid,id,fingerprint,impact:current.impact}));
 // The persistence layer must check the current ledger and review revisions
 // again in its write transaction. This returns a plan, not persisted reviews.
 return changes;
}
