// Trial batch review. No automatic account attribution or database writes.
// Only explicit choices for displayed, unchanged transactions become reviews.
import {candidateIndex,transactionType} from './core.mjs';
import {estimateFromLedgerSnapshot,balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';

export const balanceBatchLimit=5;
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
  const direction=kind==='income'&&positive||kind==='refund'&&refund||kind==='advance'&&refund?'in':kind==='expense'&&positive||kind==='settlement'&&positive||kind==='advance'&&positive?'out':null;
  const methodAllowed=kind==='settlement'?method==='bank':['bank','debit'].includes(method);
  if(!direction||!methodAllowed||match(row).length){manualCount++;continue;}
  const groupKey=method+':'+direction;
  if(!groups.has(groupKey))groups.set(groupKey,{key:groupKey,method,direction,items:[]});
  groups.get(groupKey).items.push({id:row.id,date:row.date,store:row.store,amount:row.amount,fingerprint});
 }
 return {status:'ready',groups:[...groups.values()],manualCount};
}
export function previewBalanceBatch(context,{groupKey,selectedIds,choice}={}){
 if(!['apply','none'].includes(choice)||!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.length>balanceBatchLimit||new Set(selectedIds).size!==selectedIds.length)throw Error('invalid-selection');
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

// Individual review is required for transfers, cash and ambiguous methods.
// Duplicate candidates are not resolved by this action.
function individualCandidate(context,row,reviewed,match){
 const id=row?.id;
 if(!row||row.status!=='confirmed'||row.date<=context.baseline.date||row.date>context.asOf)throw Error('invalid-selection');
 const kind=transactionType(row),method=row.paymentMethod??'unknown',fingerprint=balanceReviewFingerprint(row);
 if(reviewed.get(id)?.fingerprint===fingerprint)throw Error('review-changed');
 if(match(row).length)throw Error('duplicate-review-required');
 if(!Number.isSafeInteger(row.amount)||Math.abs(row.amount)>100000000||(kind==='refund'?row.amount>=0:kind==='advance'?row.amount===0:row.amount<=0))throw Error('invalid-selection');
 if(method==='card'&&['expense','refund'].includes(kind))throw Error('not-account-transaction');
 const allowed=['transfer','contribution'].includes(kind)?['in','out','none']:['income','refund'].includes(kind)||(kind==='advance'&&row.amount<0)?['in','none']:['out','none'];
 return {row,allowed,fingerprint};
}
export function individualBalanceCandidates(context){
 if(estimateFromLedgerSnapshot(context).status==='unavailable')return [];
 const reviewed=new Map((context.reviews??[]).map(r=>[r.id,r])),match=candidateIndex(context.snapshot.rows),candidates=[];
 for(const row of context.snapshot.rows){try{candidates.push(individualCandidate(context,row,reviewed,match))}catch{}}
 return candidates;
}
export function previewIndividualBalanceReview(context,{id,impact}={}){
 if(estimateFromLedgerSnapshot(context).status==='unavailable')throw Error('history-unavailable');
 const row=context.snapshot.rows.find(r=>r.id===id);
 const {allowed,fingerprint}=individualCandidate(context,row,new Map((context.reviews??[]).map(r=>[r.id,r])),candidateIndex(context.snapshot.rows));
 if(!allowed.includes(impact))throw Error('invalid-impact');
 return {type:'individual',scope:context.scope,viewerUid:context.ownerUid,baseline:{...context.baseline},asOf:context.asOf,impact,items:[{id:row.id,date:row.date,store:row.store,amount:row.amount,fingerprint}],total:Math.abs(row.amount)};
}
export function confirmIndividualBalanceReview(context,preview,{confirmed}={}){
 if(confirmed!==true||preview?.type!=='individual'||preview.items?.length!==1)throw Error('explicit-confirmation-required');
 if(preview.scope!==context.scope||preview.viewerUid!==context.ownerUid||preview.baseline?.date!==context.baseline?.date||preview.baseline?.balance!==context.baseline?.balance||preview.asOf!==context.asOf)throw Error('context-changed');
 const current=previewIndividualBalanceReview(context,{id:preview.items[0].id,impact:preview.impact});
 if(current.items[0].fingerprint!==preview.items[0].fingerprint||current.total!==preview.total)throw Error('selection-changed');
 return [{scope:current.scope,viewerUid:current.viewerUid,id:current.items[0].id,fingerprint:current.items[0].fingerprint,impact:current.impact}];
}

// Corrections reuse individual eligibility, but require an existing current review.
export function balanceCorrectionCandidates(context){
 if(estimateFromLedgerSnapshot(context).status==='unavailable')return [];
 const reviewed=new Map((context.reviews??[]).map(r=>[r.id,r])),match=candidateIndex(context.snapshot.rows),rows=[];
 for(const row of context.snapshot.rows){
  const review=reviewed.get(row.id);
  if(!review||review.fingerprint!==balanceReviewFingerprint(row)||!Number.isSafeInteger(review.reviewRevision)||review.reviewRevision<1)continue;
  try{const candidate=individualCandidate(context,row,new Map(),match);if(candidate.allowed.includes(review.impact))rows.push({...candidate,review});}catch{}
 }
 return rows;
}
