import {balanceReviewGroups,previewBalanceBatch,confirmBalanceBatch,balanceBatchLimit} from './experiments/account-balance-batch-review.mjs';
import {estimateFromLedgerSnapshot} from './experiments/account-balance-ledger-adapter.mjs';
const el=id=>document.getElementById(id),uid='demo-owner',yen=n=>n.toLocaleString('ja-JP')+'円';
const row=(id,store,kind,amount,extra={})=>({id,store,kind,amount,date:'2027-01-02',source:'manual',status:'confirmed',paymentMethod:'bank',ownerUid:uid,...extra});
const personal=[row('salary','給与','income',50000),row('refund','返金','refund',-1000),row('bill','電気料金','expense',3000),row('card','カード利用','expense',8000,{paymentMethod:'card'}),row('settle','カード引落','settlement',8000),row('transfer','振替','transfer',2000)];
const shared=[row('shared-in','共用口座入金','income',30000),row('shared-out','家賃','expense',10000)].map(({ownerUid,...r})=>r);
const reviews={personal:[],shared:[]};
let preview=null;
const context=()=>{const scope=el('scope').value;return {scope,ownerUid:uid,baseline:{date:'2026-12-31',balance:100000},asOf:'2027-01-03',reviews:reviews[scope],snapshot:{scope,viewerUid:uid,ownerUid:uid,allOwnerTransactions:true,year:'2027',complete:true,fromCache:false,hasPendingWrites:false,rows:scope==='personal'?personal:shared}}};
const labels={'bank:in':'銀行の入金','bank:out':'銀行の出金','debit:in':'デビットの返金等','debit:out':'デビットの出金'};
function closePreview(){preview=null;el('preview').hidden=true;el('previewItems').replaceChildren();el('previewSummary').textContent='';}
function selected(){return [...el('items').querySelectorAll('input:checked')].map(x=>x.value);}
function sync(){closePreview();const count=selected().length;el('previewButton').disabled=!count||count>balanceBatchLimit||!el('choice').value;}
function drawItems(){
 const data=balanceReviewGroups(context()),group=data.groups.find(g=>g.key===el('group').value);
 el('items').replaceChildren();
 for(const item of group?.items??[]){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';input.value=item.id;input.addEventListener('change',sync);
  label.append(input,document.createTextNode(item.store+' ／ '+item.date+' ／ '+yen(Math.abs(item.amount))));
  el('items').append(label);
 }
 el('choice').value='';sync();
}
function draw(){
 const c=context(),data=balanceReviewGroups(c),estimate=estimateFromLedgerSnapshot(c);
 el('balance').textContent=estimate.estimatedBalance===null?'表示できません':yen(estimate.estimatedBalance);
 el('resultTitle').textContent=estimate.status==='estimated'?'推定残高':'一部反映した推定残高';
 el('counts').textContent='未反映 '+(estimate.unresolved??0)+'件 ／ 個別確認 '+data.manualCount+'件';
 el('group').replaceChildren(...data.groups.map(g=>{const opt=document.createElement('option');opt.value=g.key;opt.textContent=(labels[g.key]??g.key)+'（'+g.items.length+'件）';return opt;}));
 drawItems();
}
el('scope').addEventListener('change',()=>{el('notice').textContent='';draw();});
el('group').addEventListener('change',drawItems);el('choice').addEventListener('change',sync);
el('previewButton').addEventListener('click',()=>{
 try{preview=previewBalanceBatch(context(),{groupKey:el('group').value,selectedIds:selected(),choice:el('choice').value});
 el('previewSummary').textContent=preview.items.length+'件 ／ '+yen(preview.total)+' ／ '+(preview.impact==='none'?'対象口座ではない':preview.impact==='in'?'入金として反映':'出金として反映');
 el('previewItems').replaceChildren(...preview.items.map(x=>{const li=document.createElement('li');li.textContent=x.store+' ／ '+yen(Math.abs(x.amount));return li;}));
 el('preview').hidden=false;el('previewTitle').focus();el('notice').textContent='';
 }catch{closePreview();el('notice').textContent='明細を確認し直してください。';}
});
el('apply').addEventListener('click',()=>{
 try{const changes=confirmBalanceBatch(context(),preview,{confirmed:true}),scope=el('scope').value;
 const next=new Map(reviews[scope].map(x=>[x.id,x]));for(const change of changes)next.set(change.id,change);
 reviews[scope]=[...next.values()];draw();el('notice').textContent=changes.length+'件を確認しました（試験内のみ）。';
 }catch{draw();el('notice').textContent='明細が変更されました。もう一度選択・確認してください。';}
});
el('cancel').addEventListener('click',()=>{closePreview();el('previewButton').focus();});
el('simulate').addEventListener('click',()=>{
 const id=preview?.items[0]?.id,row=context().snapshot.rows.find(x=>x.id===id);
 if(row){row.amount+=row.amount<0?-100:100;el('notice').textContent='別端末の変更を再現しました。';}
});
draw();