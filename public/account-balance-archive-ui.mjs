import {loadBalanceReviewArchive} from './account-balance-archive-read.mjs';
import {parseBalanceReviewArchive} from './account-balance-review-archive.mjs';
import {backupMaxBytes} from './ledger-backup.mjs';

export function balanceArchiveSection(){
 return '<details><summary>残高の履歴バックアップ</summary><p class="small">基準残高の履歴と取引ごとの最新の照合記録を、暗号化されていない別のJSONに保存します。明細・予算・固定費は含みません。形式確認のみで、復元は行いません。</p><button type="button" id="balanceArchiveExport">残高履歴をJSONに保存</button><label for="balanceArchiveFile">残高履歴JSONの形式確認</label><input type="file" id="balanceArchiveFile" accept=".json,application/json"><p id="balanceArchiveStatus" role="status" class="small"></p></details>';
}
export function wireBalanceArchive({panel,api,db,getContext,today}){
 const button=panel.querySelector('#balanceArchiveExport'),file=panel.querySelector('#balanceArchiveFile'),status=panel.querySelector('#balanceArchiveStatus');
 if(!button||!file||!status)return;
 let busy=false;
 const setBusy=value=>{busy=value;button.disabled=value;file.disabled=value};
 const context=()=>{const c=getContext();return c&&c.isCurrent()?c:null};
 button.onclick=async()=>{
  const c=context();
  if(busy||!c)return;
  if(!confirm((c.scope==='personal'?'本人の口座':'共通口座')+'の残高履歴を暗号化されていないJSONに保存しますか？ 保存先を確認してください。'))return;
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
  if(!chosen||busy||!c)return;
  setBusy(true);status.textContent='形式を確認中…';
  try{
   if(chosen.size>backupMaxBytes)throw Error('size');
   const a=parseBalanceReviewArchive(await chosen.text(),c.scope,c.uid);
   if(!c.isCurrent())return;
   status.textContent='形式確認済み：基準残高の履歴 '+a.baselineArchive.history.length+'件・最新の照合記録 '+a.reviews.length+'件。出所の確認は別途必要です。データは変更していません。';
  }catch{if(c.isCurrent())status.textContent='残高履歴JSONの形式・容量（8 MiBまで）・家計の範囲・本人を確認してください。'}
  finally{if(file.isConnected)setBusy(false)}
 };
}
