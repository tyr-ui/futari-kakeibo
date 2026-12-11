import {loadBalanceReviewArchive} from './account-balance-archive-read.mjs';
import {parseBalanceReviewArchive,previewBalanceReviewRecovery} from './account-balance-review-archive.mjs';
import {initializeBalanceFromArchive} from './account-balance-recovery.mjs';
import {backupMaxBytes} from './ledger-backup.mjs';

export function balanceArchiveSection(){
 return '<details><summary>残高の履歴バックアップ</summary><p class="small">基準残高の履歴と取引ごとの最新の照合記録を、暗号化されていない別のJSONに保存します。明細・予算・固定費は含みません。未設定の口座に限り、確認後に基準残高だけを設定できます。履歴と照合記録は復元しません。</p><button type="button" id="balanceArchiveExport">残高履歴をJSONに保存</button><label for="balanceArchiveFile">残高履歴JSONの形式確認</label><input type="file" id="balanceArchiveFile" accept=".json,application/json"><p id="balanceArchiveStatus" role="status" class="small"></p><div id="balanceRecoveryPreview"></div></details>';
}
export function wireBalanceArchive({panel,api,db,getContext,today,beginRecovery,onRecovered}){
 const button=panel.querySelector('#balanceArchiveExport'),file=panel.querySelector('#balanceArchiveFile'),status=panel.querySelector('#balanceArchiveStatus');
 const candidate=panel.querySelector('#balanceRecoveryPreview');
 if(!button||!file||!status||!candidate)return;
 let busy=false;
 const setBusy=value=>{busy=value;button.disabled=value;file.disabled=value;candidate.inert=value};
 const context=()=>{const c=getContext();if(c&&c.isCurrent())return c;status.textContent='編集中の基準残高を保存または閉じてから、再度操作してください。';return null};
 button.onclick=async()=>{
  const c=context();
  if(busy||!c)return;
  if(!confirm((c.scope==='personal'?'本人の口座':'共用口座')+'の残高履歴を暗号化されていないJSONに保存しますか？ 保存先を確認してください。'))return;
  setBusy(true);status.textContent='残高履歴を取得中…';
  try{
   const text=await loadBalanceReviewArchive(api,db,c);
   if(!c.isCurrent())return;
   const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');
   link.href=url;link.download='kakeibo-balance-'+c.scope+'-'+today()+'.json';
   try{link.click();status.textContent='残高履歴JSONの保存を開始しました。保存先を確認してください。'}
   finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}
  }catch{if(c.isCurrent())status.textContent='残高履歴を保存できませんでした。通信・権限・履歴の整合性を確認してください。'}
  finally{if(button.isConnected)setBusy(false)}
 };
 file.onchange=async()=>{
  const chosen=file.files?.[0];file.value='';
  const c=context();
  if(!chosen||busy)return;
  candidate.replaceChildren();
  if(!c)return;
  setBusy(true);status.textContent='形式を確認中…';
  try{
   if(chosen.size>backupMaxBytes)throw Error('size');
   const sourceText=await chosen.text();
   const a=parseBalanceReviewArchive(sourceText,c.scope,c.uid);
   if(!c.isCurrent())return;
   status.textContent='形式確認済み：基準残高の履歴 '+a.baselineArchive.history.length+'件・最新の照合記録 '+a.reviews.length+'件。出所の確認は別途必要です。データは変更していません。';
   if(a.baselineArchive.baseline)showPreviewButton(sourceText,c);
  }catch{if(c.isCurrent())status.textContent='残高履歴JSONの形式・容量（8 MiBまで）・家計の範囲・本人を確認してください。'}
  finally{if(file.isConnected)setBusy(false)}
 };
 function showPreviewButton(sourceText,c){
  const previewButton=document.createElement('button');previewButton.type='button';previewButton.textContent='基準残高の復旧候補を確認';
  candidate.replaceChildren(previewButton);
  previewButton.onclick=async()=>{
   if(busy||!c.isCurrent()||!context())return;
   setBusy(true);status.textContent='復旧先の残高履歴を確認中…';
   try{
    const destinationText=await loadBalanceReviewArchive(api,db,c);
    if(!c.isCurrent())return;
    const p=previewBalanceReviewRecovery(sourceText,{scope:c.scope,uid:c.uid,destinationText,observedToday:today()});
    if(!p.canInitialize){status.textContent='復旧できません。既存の基準残高は上書きしません。';return}
    const note=document.createElement('p');
    const amount=p.next.balance.toLocaleString('ja-JP')+'円';
    const target=c.scope==='personal'?'本人の口座':'共用口座';
    note.textContent=target+'：'+p.next.date+' 終了時点 '+amount+'。過去の履歴・照合記録は復元しません。';
    const save=document.createElement('button');save.type='button';save.textContent='この基準残高を設定';
    candidate.replaceChildren(note,save);
    status.textContent='復旧候補を確認してください。データは変更していません。';
    save.onclick=async()=>{
     if(busy||!c.isCurrent()||!context())return;
     if(!confirm(target+'のバックアップの出所と実残高を確認しましたか？ '+p.next.date+' '+amount+' を新しい基準として設定します。過去の履歴・照合記録は復元しません。'))return;
     const release=beginRecovery?.();
     if(!release){status.textContent='別の残高操作が進行中、または未保存の残高照合があります。完了するか明示的に再取得してから、再度確認してください。';return}
     setBusy(true);status.textContent='基準残高を設定中…';
     try{
      await initializeBalanceFromArchive(api,db,{sourceText,scope:c.scope,uid:c.uid,approvedNext:p.next,sourceConfirmed:true,observedToday:today,isCurrent:c.isCurrent});
      if(c.isCurrent()){candidate.replaceChildren();onRecovered?.();status.textContent='基準残高を設定しました。推定残高を取得し、取引を改めて照合してください。'}
     }catch{
      if(c.isCurrent()){candidate.replaceChildren();status.textContent='設定結果を確認できませんでした。現在の基準残高を取得し直してください。上書きは行いません。'}
     }finally{release();if(file.isConnected)setBusy(false)}
    };
   }catch{if(c.isCurrent())status.textContent='復旧候補を確認できませんでした。日付・通信・履歴の整合性を確認してください。'}
   finally{if(file.isConnected)setBusy(false)}
  };
 }
}
