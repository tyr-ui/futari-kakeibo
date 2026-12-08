import {estimateAccountBalance} from './experiments/account-balance-estimate.mjs';
const el=id=>document.getElementById(id);
const row=(id,kind,amount,extra={})=>({id,kind,amount,date:'2027-01-02',status:'confirmed',scope:'personal',ownerUid:'demo-owner',paymentMethod:'bank',accountMatch:true,...extra});
const rows=[
 row('income','income',250000),
 row('bank','expense',10000),
 row('card','expense',8000,{paymentMethod:'card'}),
 row('settle','settlement',30000),
 row('partner','income',900000,{ownerUid:'demo-partner'}),
 row('shared-in','income',50000,{scope:'shared'}),
 row('shared-out','expense',20000,{scope:'shared'})
];
const keys=['balance','net','applied','pending','unresolved','nonAccount'];
const defaults={baselineDate:'2026-12-31',baselineAmount:'',asOf:'2027-01-03',readState:'ready'};
const draftKeys=Object.keys(defaults),drafts=new Map();
const partialRows=[...rows,row('pending','expense',1000,{status:'pending'}),row('unknown','expense',2000,{accountMatch:undefined}),row('duplicate','settlement',30000)];
const yen=n=>n.toLocaleString('ja-JP')+'円';
function clear(message){
 el('result').hidden=true;
 for(const key of keys)el(key).textContent='';
 el('notice').textContent=message;
}
function inputChanged(){
 const state=el('readState').value;
 const message={loading:'明細を取得中です。',failed:'明細の取得に失敗しました。',partial:'取得期間が不足しています。',unreviewed:'明細の重複確認が完了していません。'}[state]??'入力内容を変更しました。再計算してください。';
 clear(message);
}
let activeScope=el('scope').value;
function saveDraft(){drafts.set(activeScope,Object.fromEntries(draftKeys.map(key=>[key,el(key).value])));}
el('scope').addEventListener('change',()=>{
 // A baseline amount is meaningful only together with its date and account scope.
 saveDraft();
 activeScope=el('scope').value;
 const draft=drafts.get(activeScope)??defaults;
 for(const key of draftKeys)el(key).value=draft[key];
 inputChanged();
});
for(const key of draftKeys)el(key).addEventListener('input',()=>{saveDraft();inputChanged();});
el('balanceForm').addEventListener('submit',event=>{
 event.preventDefault();
 clear('');
 const state=el('readState').value;
 if(!['ready','someUnresolved'].includes(state)){inputChanged();return;}
 const amount=el('baselineAmount').valueAsNumber;
 if(el('baselineAmount').value===''||!Number.isSafeInteger(amount)){clear('基準残高を整数の円で入力してください。');return;}
 const summary=estimateAccountBalance({
  baseline:{date:el('baselineDate').value,balance:amount},
  asOf:el('asOf').value,
  coverage:{from:'2026-12-31',through:'2027-01-03',complete:true},
  scope:el('scope').value,ownerUid:'demo-owner',rows:state==='someUnresolved'?partialRows:rows,
  duplicateReviewComplete:true,unresolvedDuplicateIds:state==='someUnresolved'?['duplicate']:[]
 });
 if(summary.status==='unavailable'){
  clear(summary.reason==='incomplete-history'?'取得期間が不足しています。':'基準日・集計日・明細を確認してください。');
  return;
 }
 el('balanceLabel').textContent=summary.status==='partial'?'一部反映した推定残高':'推定残高';
 el('notice').textContent=summary.status==='partial'?'未反映の取引があります。':'架空の確定入出金による推定値です。';
 el('balance').textContent=yen(summary.estimatedBalance);
 el('net').textContent=yen(summary.net);
 for(const key of keys.slice(2))el(key).textContent=summary[key]+'件';
 el('result').hidden=false;
});
