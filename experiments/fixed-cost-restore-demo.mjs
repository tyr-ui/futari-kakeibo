import {previewFixedCostRestore,recheckFixedCostRestore} from './fixed-cost-restore-preview.mjs';

const monthly={id:'video',name:'動画サービス',amount:900,day:15,category:'leisure',active:true};
const annual={id:'card',name:'カード年会費',amount:10800,day:31,category:'other',active:false,cycle:'annual',paymentMonth:2};
const destination={scope:'shared',monthly:[],annual:[{...annual,id:'insurance',name:'火災保険',amount:12000,paymentMonth:5,active:true}]};
const backup={
 recurring:{format:'futari-ledger-recurring-backup-v2',scope:'shared',fixedCosts:[monthly,annual]},
 legacy:{format:'futari-ledger-backup-v1',scope:'shared',fixedCosts:[monthly]}
};
const reason={
 'different-cycle':'同じIDの予定が別の支払周期で登録されています。',
 'different-details':'同じIDの予定が異なる内容で登録されています。'
};

const element=id=>document.getElementById(id);
const format=element('backup'),previewButton=element('previewButton'),apply=element('apply');
const preview=element('preview'),status=element('status'),simulate=element('simulate');
let reviewed=null;
let pending=false;

function makeItem(text){
 const li=document.createElement('li');
 li.textContent=text;
 return li;
}
function describe(plan){
 const payment=plan.cycle==='annual'?'年払い '+plan.paymentMonth+'月':'月払い';
 return plan.name+' ／ '+payment+' ／ '+plan.amount.toLocaleString('ja-JP')+'円'+(plan.active?'':' ／ 停止中');
}
function showDestination(){
 element('destination').replaceChildren(...[...destination.monthly,...destination.annual].map(plan=>makeItem(describe(plan))));
}
function clearPreview(){
 reviewed=null;
 preview.hidden=true;
 apply.disabled=true;
}
function setPending(value){
 pending=value;
 for(const control of [format,previewButton,simulate,element('change')])control.disabled=value;
 apply.disabled=value||!reviewed;
}

format.onchange=()=>{
 clearPreview();
 status.textContent='';
};
previewButton.onclick=()=>{
 const source=backup[format.value];
 const plan=previewFixedCostRestore(source,destination);
 reviewed=plan.additions.length?{source,plan}:null;
 const hint=plan.annualCoverage==='unknown'?'旧形式のため年払いの有無は不明です。既存の年払いは保持します。 ':'';
 const items=element('candidates');
 const rows=plan.conflicts.length
  ?plan.conflicts.map(({id,reason:key})=>makeItem(source.fixedCosts.find(item=>item.id===id).name+' ／ '+reason[key]))
  :plan.additions.map(({record})=>makeItem(describe(record)));
 items.replaceChildren(...rows);
 items.hidden=!rows.length;
 element('previewSummary').textContent=hint+(plan.conflicts.length
  ?'競合が '+plan.conflicts.length+' 件あります。追加は保留です。'
  :'追加候補 '+plan.additions.length+' 件');
 apply.disabled=!reviewed;
 preview.hidden=false;
 status.textContent='';
 element('previewTitle').focus();
};
simulate.onclick=()=>{
 const amount=element('change').value==='same'?annual.amount:annual.amount+2000;
 destination.annual=destination.annual.filter(plan=>plan.id!==annual.id).concat({...annual,amount});
 showDestination();
 status.textContent='別端末の変更を試験データに反映しました。';
};
apply.onclick=async()=>{
 if(pending||!reviewed)return;
 const checked=reviewed;
 setPending(true);
 try{
  const plan=await recheckFixedCostRestore(checked.source,checked.plan,
   async()=>structuredClone(destination),()=>reviewed===checked);
  for(const {target,id,record} of plan.additions)destination[target].push({id,...record});
  showDestination();
  status.textContent='試験データに '+plan.additions.length+' 件追加しました。';
 }catch(error){
  status.textContent=error instanceof Error?error.message:'復元候補を再確認してください。';
 }finally{
  clearPreview();
  setPending(false);
  previewButton.focus();
 }
};
showDestination();
