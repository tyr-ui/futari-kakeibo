// Isolated experiment for #144. No Firestore, account API, or production UI integration.
import {validDate,transactionType,transactionTypes,paymentMethods} from './core.mjs';

const dateValid=value=>typeof value==='string'&&validDate(value);
const amountValid=(kind,n)=>Number.isSafeInteger(n)&&n!==0&&Math.abs(n)<=100000000&&(kind==='refund'?n<0:kind==='advance'?true:n>0);

// accountImpact is an explicit, reviewed attribution to the selected single account.
// accountMatch=true means a trusted adapter confirmed this bank/debit transaction
// belongs to the selected account; false means another account. Neither is a stored ledger field.
// Scope/owner and payment method alone never establish account attribution.
function impact(row,kind){
  const method=row.paymentMethod??'unknown', explicit=row.accountImpact;
  if(!Object.hasOwn(paymentMethods,method))return null;
  if(explicit!==undefined&&!['in','out','none'].includes(explicit))return null;
  if(row.accountMatch!==undefined&&typeof row.accountMatch!=='boolean')return null;
  if(row.accountMatch===false)return explicit===undefined||explicit==='none'?0:null;
  if(explicit==='none')return row.accountMatch===true?null:0;
  if(method==='card'&&['expense','refund'].includes(kind))return explicit===undefined?0:null;
  if(['transfer','contribution'].includes(kind))return explicit==='in'?row.amount:explicit==='out'?-row.amount:null;
  const direction=['income','refund'].includes(kind)||(kind==='advance'&&row.amount<0)?'in':'out';
  if(explicit!==undefined&&explicit!==direction)return null;
  if(explicit===undefined){
    const known=kind==='settlement'?method==='bank':['bank','debit'].includes(method);
    if(!known||row.accountMatch!==true)return null;
  }
  return direction==='in'?Math.abs(row.amount):-row.amount;
}

// Rows are supplied with scope and, for personal rows, ownerUid by a future trusted adapter.
// coverage describes a completed ledger query, not a date guessed from visible entries.
// duplicateReviewComplete is an explicit prerequisite; unresolved IDs are held back.
export function estimateAccountBalance({baseline,asOf,coverage,scope,ownerUid,rows,duplicateReviewComplete,unresolvedDuplicateIds,includeUnreflected=false}={}){
  const unavailable=reason=>({status:'unavailable',reason,estimatedBalance:null});
  if(!baseline)return unavailable('baseline-unset');
  if(!dateValid(baseline.date)||!Number.isSafeInteger(baseline.balance)||!dateValid(asOf)||asOf<baseline.date)return unavailable('invalid-baseline-or-date');
  if(!['personal','shared'].includes(scope)||(scope==='personal'&&(typeof ownerUid!=='string'||!ownerUid)))return unavailable('invalid-scope');
  if(!coverage||coverage.complete!==true||!dateValid(coverage.from)||!dateValid(coverage.through)||coverage.from>baseline.date||coverage.through<asOf)return unavailable('incomplete-history');
  if(!Array.isArray(rows)||duplicateReviewComplete!==true||!Array.isArray(unresolvedDuplicateIds)||unresolvedDuplicateIds.some(id=>typeof id!=='string'||!id))return unavailable('unreviewed-history');
  const duplicates=new Set(unresolvedDuplicateIds),seen=new Set();
  let net=0,applied=0,pending=0,unresolved=0,nonAccount=0;
  const unreflected=[];
  const record=(row,reason)=>{if(includeUnreflected)unreflected.push({id:row.id,reason});};
  for(const row of rows){
    if(!row||!['personal','shared'].includes(row.scope))return unavailable('unattributed-scope');
    if(row.scope==='personal'&&(typeof row.ownerUid!=='string'||!row.ownerUid))return unavailable('unattributed-owner');
    if(row.scope!==scope||(scope==='personal'&&row.ownerUid!==ownerUid))continue;
    if(!dateValid(row.date))return unavailable('invalid-row-date');
    if(row.date<=baseline.date||row.date>asOf||row.status==='excluded')continue;
    if(typeof row.id!=='string'||!row.id||seen.has(row.id))return unavailable('duplicate-or-missing-id');
    seen.add(row.id);
    if(row.status==='pending'){pending++;record(row,'pending');continue;}
    const kind=transactionType(row);
    if(row.status!=='confirmed'||!Object.hasOwn(transactionTypes,kind)||!amountValid(kind,row.amount)||duplicates.has(row.id)){unresolved++;record(row,duplicates.has(row.id)?'duplicate':'invalid');continue;}
    const delta=impact(row,kind);
    if(delta===null){unresolved++;record(row,'unmatched');continue;}
    if(delta===0){nonAccount++;continue;}
    net+=delta;
    if(!Number.isSafeInteger(net))return unavailable('unsafe-total');
    applied++;
  }
  const estimatedBalance=baseline.balance+net;
  if(!Number.isSafeInteger(estimatedBalance))return unavailable('unsafe-total');
  return {status:pending||unresolved?'partial':'estimated',estimatedBalance,net,applied,pending,unresolved,nonAccount,...(includeUnreflected?{unreflected}: {})};
}
