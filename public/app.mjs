import {balanceArchiveSection,wireBalanceArchive} from './account-balance-archive-ui.mjs';
import {readBalanceBaseline,saveBalanceBaseline} from './account-balance-baseline-store.mjs';
import {lastCompletedBalanceDay} from './account-balance-baseline.mjs';
import {previewIndividualBalanceReview,individualBalanceCandidates,balanceReviewGroups,previewBalanceBatch,balanceBatchLimit,balanceCorrectionCandidates} from './account-balance-batch-review.mjs';
import {saveBalanceReviews,correctBalanceReview} from './account-balance-review-store.mjs';
import {loadBalanceEstimate} from './account-balance-read.mjs';
import {balanceReviewFingerprint} from './account-balance-ledger-adapter.mjs';
import {createBalanceDemo,readDemoBalance,remainingDemoFixed,scheduledDemoDebits,demoDebitScenario,addDemoDebit,cancelDemoDebit} from './account-balance-review-demo.mjs';
import {monthEndScenario} from './account-balance-month-end-scenario.mjs';
import {renderUnreflectedDetails} from './account-balance-unreflected.mjs';
import {previewFixedCostRestore} from './fixed-cost-restore-preview.mjs';
import {recurringFixedStore,recurringFixedReadFailure,fixedSchemaGuidance} from './recurring-fixed-store.mjs';
import {recurringFixedSummary,validateRecurringFixedCost,recurringCycleImpact} from './annual-fixed-costs.mjs';
import {assertFixedWriteScope,assertFixedWriteTarget} from './fixed-cost-save.mjs';
import {validateBankCandidate,bankCandidateDraft,bankCandidateMatches,resolveBankCandidate} from './bank-candidates.mjs';
import {personalNoticeDraft} from './personal-notice-draft.mjs';
import {createRecurringBackup,parseRecurringBackup} from './recurring-fixed-backup.mjs';
import {createLedgerBackup,parseLedgerBackup,backupMaxBytes,summarizeBackupContents} from './ledger-backup.mjs';
import {loadFirebaseSdk} from './firebase-sdk.mjs';
import {quickCategory,planQuickReview,replaceQuickReview,quickReviewWritePayload,planExclusionUndo} from './quick-review-demo.mjs';
import {makeNavState,parseNavState,sameNavState} from './history-navigation.mjs';
import {writeLedgerTransaction} from './ledger-transaction-save.mjs';
import {categoryComposition,mailSyncHealth,layoutTabs,layoutHome,normalizeLayout,moveLayoutItem} from './core.mjs';
import {receiptItems,allocateReceiptItems} from './receipt-items.mjs';
import {recognizeReceiptImage,receiptImageAccept,hasReceiptMoney} from './receipt-ocr.mjs';
import {categories,yen,today,normalize,matchesLedgerSearch,ledgerSearchPredicate,emptyParts,singleParts,validate,classify,personalMerchantSuggestion,totals,rememberedPaymentMethod,recentQuickCategories,candidateIndex,hasMailManualCandidate,duplicateExpenseImpact,expenseTimingBreakdown,activeMemberUids,contributorCandidates,contributorLabel,contributionBreakdown,ledgerYearWindow,candidateDateWindow,receiptTextReview,entryCandidates,candidates,needsDuplicateCheck,duplicateConfirmation,parseMealLifeReceipt,mealLifeCandidates,mealLifeParts,parseNewLifePurchase,newLifeParts,transferValuesMatch,csv,budgetStatus,budgetDailyPace,nextFixedDue,validateBudget,checkBudgetConflict,BudgetConflict,transactionTypes,paymentMethods,transactionType,isExpense,validateFixedCost,fixedSummary,fixedActiveInMonth,withFixedActive,parseFixedActivePeriods,housingSupportSummary,adjacentMonth,previousMonthExpense,groupByDate} from './core.mjs';
const buildRevision = ''; // build-stamp
const $=s=>document.querySelector(s),app=$('#app'),nav=$('#nav');
// A scroll gesture must not silently step a focused numeric input.
// Blur on the first gesture so the following wheel events can scroll the page normally.
app.addEventListener('wheel',event=>{
 const input=event.target.closest?.('input[type="number"]');
 if(!input||document.activeElement!==input||input.disabled||input.readOnly||event.ctrlKey)return;
 if(event.cancelable)event.preventDefault();
 input.blur();
},{capture:true,passive:false});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// A fixed route marker only: no receipt data in the URL, and no automatic clipboard access.
let receiptEntryRequested=location.hash==='#receipt-import';
const demo=new URLSearchParams(location.search).has('demo');const annualPreview=demo&&new URLSearchParams(location.search).has('annualFixed');
// Enable only after the reviewed annual collection rules and integration tests are ready.
const annualLiveEnabled=true;
const accountBalanceEnabled=true;
const balanceDemo=demo&&new URLSearchParams(location.search).get('balance')==='1';
const quickReviewDemo=demo&&!balanceDemo&&new URLSearchParams(location.search).get('quickReview')==='1';
let quickReviewUndo=null,quickReviewMessage='',quickReviewAnchorId=null;const reviewFoldOpen=new Set();
const fixedReviewDemo=annualPreview&&!balanceDemo&&new URLSearchParams(location.search).get('fixed')==='1';
const balancePanelEnabled=accountBalanceEnabled&&(!demo||balanceDemo);
let balanceDemoData=null;
const annualLive=!demo&&annualLiveEnabled,recurringEnabled=annualPreview||annualLive;
let liveFixed=null,fixedLanding=null,fixedNotice=null;let api,auth,db,user,rows=[],rules=[],settings={amount:0,housingSupport:0},sync=null,month=today().slice(0,7),tab='home',edit=null,unsubs=[],filter='',statusFilter='',search='',loadError='',saving=false,ready=new Set(),loadTimer=null,mode='shared',sharedRows=[],personalRows=[],visibleRows=[],sharedMembers=[],sharedMembersLoaded=false,sharedMembersError=false,sharedBudget={amount:0,housingSupport:0},personalBudget={amount:0,housingSupport:0},sharedFixed=[],personalFixed=[],fixedEdit=null;
const names=Object.fromEntries(categories);const stateNames={pending:'未確定',confirmed:'確認済',excluded:'除外'};const srcNames={mail:'メール',manual:'手入力'};
const current=()=>rows.filter(r=>r.date.startsWith(month));
// Contributor candidates come strictly from active members, never inferred from entries.
const contributorOptions=selected=>contributorCandidates(sharedMembers,user?.uid,selected,sharedMembersLoaded).map(opt=>'<option value="'+esc(opt.value)+'"'+((selected??'')===opt.value?' selected':'')+'>'+esc(opt.label)+'</option>').join('');
const contributorHint=()=>sharedMembersError?'誰が共用口座へ入れたかを明示します。分からない場合は未設定のままにしてください（入力者からは推測しません）。有効メンバー一覧を取得できなかったため、相手が表示されない場合があります。':'誰が共用口座へ入れたかを明示します。分からない場合は未設定のままにしてください（入力者からは推測しません）。候補は有効な共用メンバーから作成します。';
function syncContributorSelects(){for(const id of ['entryContributor','bankContributor']){const select=$('#'+id);if(!select)continue;const value=select.value;select.innerHTML=contributorOptions(value);if(select.value!==value)select.value=value}}
const active=()=>current().filter(r=>r.status!=='excluded');const monthLabel=m=>m.replace('-','年')+'月';
let homeTimingDate='';
const expenseTimingMarkup=(timing,displayMonth,asOf)=>displayMonth<asOf.slice(0,7)?`表示月（${monthLabel(displayMonth)}）の確認済 <strong>${yen(timing.throughToday.amount)}</strong> ／ 表示月（${monthLabel(displayMonth)}）の未確定 <strong>${yen(timing.pendingThroughToday.amount)}</strong>（${timing.pendingThroughToday.count}件）`:displayMonth>asOf.slice(0,7)?`表示月（${monthLabel(displayMonth)}）の未来日 <strong>${yen(timing.future.amount)}</strong>（${timing.future.count}件・未確定を含む）`:`今日まで（未確定を除く） <strong>${yen(timing.throughToday.amount)}</strong> ／ 今日までの未確定 <strong>${yen(timing.pendingThroughToday.amount)}</strong>（${timing.pendingThroughToday.count}件） ／ 未来日 <strong>${yen(timing.future.amount)}</strong>（${timing.future.count}件・未確定を含む）`;
// No reads/writes or full rerender on date transitions: preserve selection, scroll and focus.
function refreshHomeExpenseTiming(){
 if(!user||tab!=='home'||mode==='visible'||document.visibilityState!=='visible')return;
 const asOf=today();if(asOf===homeTimingDate)return;
 const timing=$('#homeExpenseTiming'),period=$('#homeExpensePeriod');
 if(!timing||!period)return;
 timing.innerHTML=expenseTimingMarkup(expenseTimingBreakdown(current(),asOf),month,asOf);
 period.textContent=(month===asOf.slice(0,7)?'今月':'月間')+'の支出（未確定を含む）';
 homeTimingDate=asOf;
}
document.addEventListener('visibilitychange',refreshHomeExpenseTiming);
window.addEventListener('focus',refreshHomeExpenseTiming);
setInterval(refreshHomeExpenseTiming,60000);

let ocrController=null,visibleUnsubscribe=null,visibleEpoch=0,visibleStatus='idle',visibleTimer=null;
let sharedUnsubscribe=null,sharedEpoch=0,loadSharedYear=null,loadedSharedYear='';
// The partner view is read-only; bottom navigation returns to the last writable scope.
let visibleReturnMode='shared';
let pendingSharedYearFocus=null;
function closeSharedYear(){pendingSharedYearFocus=null;sharedEpoch++;sharedUnsubscribe?.();sharedUnsubscribe=null}
function changeMonth(next,{keyboardOrigin=null,userSelection=false,confirmed=false}={}){
 if(saving){if($('#month'))$('#month').value=month;return}
 try{ledgerYearWindow(next)}catch(err){alert(err.message);if($('#month'))$('#month').value=month;return}
 // Confirming the same month must not discard an unsaved budget or entry.
 if(userSelection&&next===month)return;
 if(!confirmed&&!mayLeaveDraft()){if($('#month'))$('#month').value=month;return}
 const changed=month.slice(0,4)!==next.slice(0,4);
 if(next!==month){quickReviewUndo=null;if(entryEditLanding?.month!==next&&entryReviewLanding?.month!==next&&entryHomeLanding?.month!==next)quickReviewMessage=''}
 if(entryExclusionNotice?.month!==next)entryExclusionNotice=null;
 if(entryEditLanding?.month!==next)entryEditLanding=null;
  if(entryReviewLanding?.month!==next)entryReviewLanding=null;
 if(entryHomeLanding?.month!==next)entryHomeLanding=null;
 if(newEntryReceipt?.month!==next)newEntryReceipt=null;
 if(fixedNotice?.month!==next)fixedNotice=null;
 month=next;replaceHistory();
 // Annual-chart bars/rows have no month action; remember the target month so
 // keyboard focus can return to that month's bar instead of being lost.
 const focusAction=keyboardOrigin?.dataset.monthAction??(keyboardOrigin?.dataset.month?'annual:'+keyboardOrigin.dataset.month:null);
 if(changed&&!demo&&mode==='shared'){loadSharedYear?.(focusAction);return}
 render();
 // Keep repeated month paging in place: keyboard, click/tap and the month
 // input all land back on the same control instead of dropping to <body>
 // (the rerender removes the pressed control). preventScroll keeps the
 // scroll position; :focus-visible keeps the ring keyboard-only.
 if(keyboardOrigin&&(document.activeElement===document.body||document.activeElement===keyboardOrigin)){
  restoreMonthControlFocus(focusAction);
 }
}
function restoreMonthControlFocus(action){
 // The month list rows live in a details that closes on rerender, so land on
 // the always-visible chart bar for the same month.
 const target=(action?.startsWith('annual:')
  ?app.querySelector('.annual button[data-month="'+action.slice(7)+'"]')
  :app.querySelector('.month [data-month-action="'+action+'"]:not(:disabled)'))??$('#month');
 target?.focus({preventScroll:true});
}
function focusSharedYearLoading(action,epoch){
 const marker=app.querySelector('.card p');
 if(!action||!marker||document.activeElement!==document.body)return;
 marker.tabIndex=-1;
 marker.setAttribute('role','status');
 pendingSharedYearFocus={action,epoch,marker,month,tab,uid:user?.uid};
 marker.focus({preventScroll:true});
}
function focusSharedYearError(action){
 const marker=app.querySelector('.card p');
 if(!action||!marker||document.activeElement!==document.body)return;
 marker.tabIndex=-1;marker.setAttribute('role','alert');marker.focus({preventScroll:true});
}
function takeSharedYearFocus(){
 const landed=pendingSharedYearFocus;pendingSharedYearFocus=null;
 return landed&&landed.epoch===sharedEpoch&&landed.month===month&&landed.tab===tab&&landed.uid===user?.uid&&mode==='shared'&&document.activeElement===landed.marker?landed.action:null;
}
async function readPersonalDuplicateAmount(uid,amount){const q=api.query(api.collection(db,'personalTransactions'),api.where('ownerUid','==',uid),api.where('amount','==',amount));const snap=await api.getDocsFromServer(q);return snap.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.ownerUid===uid&&r.amount===amount)}
async function readSharedRange(range){const q=api.query(api.collection(db,'transactions'),api.where('date','>=',range.start),api.where('date','<',range.end),api.orderBy('date','desc'));const s=await api.getDocsFromServer(q);return s.docs.map(d=>({...d.data(),id:d.id}))}

let indexedRows=null,indexedCandidates=()=>[];
function matching(row){if(indexedRows!==rows){indexedRows=rows;indexedCandidates=candidateIndex(rows)}return indexedCandidates(row)}
function closeVisible(){
 visibleEpoch++;clearTimeout(visibleTimer);visibleTimer=null;
 visibleUnsubscribe?.();visibleUnsubscribe=null;visibleRows=[];visibleStatus='idle';
}
function openVisible(){
 closeVisible();
 if(demo){visibleStatus='ready';return}
 const uid=user?.uid,epoch=visibleEpoch;if(!uid)return;
 visibleStatus='loading';
 const current=()=>visibleEpoch===epoch&&user?.uid===uid&&mode==='visible';
 const fail=()=>{if(!current())return;closeVisible();visibleStatus='error';render()};
 visibleTimer=setTimeout(fail,12000);
 visibleUnsubscribe=api.onSnapshot(api.query(api.collection(db,'personalTransactions'),api.where('visibility','==','shared')),{includeMetadataChanges:true},s=>{
  if(!current())return;
  if(s.metadata.fromCache){
   if(visibleStatus==='ready'){
    visibleRows=[];visibleStatus='loading';
    visibleTimer=setTimeout(fail,12000);render();
   }
   return;
  }
  clearTimeout(visibleTimer);visibleTimer=null;
  visibleRows=s.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.ownerUid!==uid).sort((a,b)=>b.date.localeCompare(a.date));
  visibleStatus='ready';render();
 },fail);
}
let personalUnsubscribe=null,personalEpoch=0,personalStatus='idle',personalTimer=null,personalError='';
function closePersonal(){
 personalEpoch++;clearTimeout(personalTimer);personalTimer=null;
 personalUnsubscribe?.();personalUnsubscribe=null;personalStatus='idle';personalError='';
 if(!demo){personalRows=[];if(mode==='personal')selectData();indexedRows=null;indexedCandidates=()=>[]}
}
const personalEntrySyncRequired='個人明細の同期を再試行してから保存してください。入力は保持しています。';
function showPersonalEntrySync(entry,text,retry){
 let status=entry.querySelector('#personalEntrySyncStatus');
 if(!status){
  status=document.createElement('p');status.id='personalEntrySyncStatus';status.className='small';status.tabIndex=-1;status.setAttribute('role','status');
  entry.prepend(status);
 }
 status.textContent=text;
 let button=entry.querySelector('#retryPersonalEntrySync');
 if(!button&&retry){
  button=document.createElement('button');button.type='button';button.id='retryPersonalEntrySync';
  button.textContent='個人明細の同期を再試行';status.after(button);
 }
 if(button){
  if(!retry&&document.activeElement===button)status.focus({preventScroll:true});
  button.hidden=!retry;button.onclick=retry??null;
 }
}
// A new shared transaction would get a fresh ID on retry. Keep the draft while its outcome is unknown.
function showUnknownSharedSave(form,attemptId){
 form.dataset.saveResultUnknown='true';
 const message=form.querySelector('#formError');
 message.textContent='共用家計の保存結果を確認できません。入力は保持しています。二重登録を防ぐため、この画面で同期済みの共用明細を確認できます。';
 if(attemptId){
  const uid=user?.uid,attemptDraft=draftSignature(),check=document.createElement('button'),result=document.createElement('p'),view=document.createElement('button');
  const currentForm=()=>!saving&&form.isConnected&&tab==='add'&&mode==='shared'&&Boolean(uid)&&user?.uid===uid;
  const matchingRow=()=>sharedRows.find(row=>row.id===attemptId&&row.createdBy===uid);
  check.type='button';check.className='shared-save-result-action';check.textContent='入力を残して登録結果を確認';
  view.type='button';view.className='shared-save-result-action';view.textContent='登録済みの明細を見る';view.hidden=true;
  result.setAttribute('role','status');
  const warning=document.createElement('section'),warningText=document.createElement('p'),keep=document.createElement('button'),open=document.createElement('button');
  warning.className='card';warning.hidden=true;warning.setAttribute('aria-label','登録済み明細を開く前の確認');
  warningText.setAttribute('role','status');keep.type=open.type='button';
  keep.textContent='入力に戻る';open.textContent='破棄して明細を開く';
  warning.append(warningText,keep,open);
  const hideWarning=()=>{warning.hidden=true;warningText.textContent='';open.onclick=null};
  keep.onclick=()=>{hideWarning();view.focus()};
  warning.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();keep.click()}};
  const report=found=>{
   hideWarning();
   result.textContent=found?'今回の明細は共用家計に反映されています。再登録は不要です。':'現在の同期内容では今回の明細を確認できません。未登録とは限らないため、時間をおいて再確認してください。';
   view.hidden=!found;
  };
  check.onclick=()=>{if(currentForm())report(matchingRow())};
  const openRow=({signature,controller}={})=>{
   if(!currentForm())return;
   const row=matchingRow();
   if(!row){report(null);check.focus();return}
   clearDraftLeaveNotice();
   // Do not discard a new draft or a different OCR job under an older confirmation.
   const nextSignature=draftSignature(),nextController=ocrController;
   const changed=nextSignature!==attemptDraft,reading=Boolean(nextController);
   const warnings=[changed?'保存結果が不明になった後の入力変更は保存されません。':'',reading?'処理中の読み取りは中止されます。':''].filter(Boolean);
   if(warnings.length&&(signature!==nextSignature||controller!==nextController)){
    warningText.textContent=warnings.join(' ');
    warning.hidden=false;
    open.onclick=()=>openRow({signature:nextSignature,controller:nextController});
    keep.focus();
    return;
   }
   hideWarning();
   abortOcr();draftBaseline=null;tab='list';entryReturn='list';edit=null;fixedEdit=null;liveFixed=null;entryExclusionNotice=null;newEntryReceipt=null;
   if(!matchesListFilter(row))filter='';
   if(!matchesListStatus(row))statusFilter=row.status==='excluded'?'excluded':'';
   if(!matchesKanaSearch(row,search))search='';
   const savedMonth=row.date.slice(0,7);
   entryEditLanding={scope:'shared',uid,month:savedMonth,date:row.date,id:row.id,anchor:null};
   changeMonth(savedMonth);
  };
  view.onclick=()=>openRow();
  message.after(check,result,view,warning);
 }
 message.tabIndex=-1;
 // The form remains inert until the submit handler's finally block releases it.
 queueMicrotask(()=>{
  if(!message.isConnected||form.inert||(document.activeElement!==document.body&&!form.contains(document.activeElement)))return;
  message.focus({preventScroll:true});
  if(!ledgerEntryInView(message))message.scrollIntoView({block:'center'});
 });
}
function focusPersonalEntrySync(entry){
 const retry=entry.querySelector('#retryPersonalEntrySync:not([hidden])')??entry.querySelector('#personalEntrySyncStatus');
 if(!retry)return;
 retry.focus({preventScroll:true});
 if(!ledgerEntryInView(retry))retry.scrollIntoView({block:'center'});
}
function openPersonal(retryEntry=null){
 closePersonal();
 if(demo){personalStatus='ready';return}
 const uid=user?.uid,epoch=personalEpoch;
 if(!uid)return;
 personalStatus='loading';
 const current=()=>personalEpoch===epoch&&user?.uid===uid&&mode==='personal';
 const fail=error=>{
  if(!current())return;
  const entry=tab==='add'?$('#entry'):null;
  // A timeout is transient regardless of whether this was the initial subscription or a retry.
  const transient=['unavailable','deadline-exceeded'].includes(error?.code);
  const accessDenied=['permission-denied','unauthenticated'].includes(error?.code);
  closePersonal();personalStatus='error';
  personalError=accessDenied?'本人の明細を取得できませんでした。アクセス権または認証を確認できないため、編集画面を閉じ、未保存の入力を破棄しました。'+(saving?'保存処理の結果は確認できません。再試行後に明細を確認し、保存内容が反映されていない場合だけ再入力してください。':'保存はしていません。'):error?.code==='deadline-exceeded'?'本人の明細を取得できませんでした。同期が12秒以内に完了しませんでした。再試行してください。':'本人の明細を取得できませんでした。通信を確認してください。';
  if(entry&&transient){
   showPersonalEntrySync(entry,(error?.code==='deadline-exceeded'?'個人明細の同期が12秒以内に完了しませんでした。':'個人明細を同期できませんでした。')+'入力は保持しています。'+(saving?'保存処理の結果はまだ確認できません。再保存せずに結果を確認してください。':''),()=>{if(!saving&&entry.isConnected)openPersonal(entry)});
  }else{
   if(entry){tab='home';edit=null;entryReturn='list';replaceHistory()}
   if(accessDenied&&!entry)personalError='本人の明細を取得できませんでした。アクセス権または認証を確認してください。';
   render();
  }
 };
 if(retryEntry?.isConnected)showPersonalEntrySync(retryEntry,'個人明細を同期し直しています…');
 personalTimer=setTimeout(()=>fail({code:'deadline-exceeded'}),12000);
 personalUnsubscribe=api.onSnapshot(api.query(api.collection(db,'personalTransactions'),api.where('ownerUid','==',uid)),{includeMetadataChanges:true},s=>{
  if(!current()||s.metadata.fromCache)return;
  clearTimeout(personalTimer);personalTimer=null;
  const next=s.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>b.date.localeCompare(a.date));
  markBalanceAfterLedgerSync('personal',personalRows,next);personalRows=next;
  personalStatus='ready';selectData();
  if(retryEntry?.isConnected){
   const error=retryEntry.querySelector('#formError');
   if(error?.textContent===personalEntrySyncRequired)error.textContent='';
   showPersonalEntrySync(retryEntry,'個人明細を同期しました。入力は保持しています。'+(retryEntry.dataset.saveResultUnknown==='true'?' 前回の保存結果は不明です。最新明細を確認するまで再保存しないでください。':''));
  }
  retryEntry=null;
  if(!refreshMissingRead()&&tab!=='add'&&fixedEdit===null&&!saving&&!hasDraft())refreshLedgerSnapshot();
 },fail);
}
function abortOcr(){if(ocrController){ocrController.abort();ocrController=null}}
function message(s){lastDraftField=null;clearDraftLeaveNotice();abortOcr();app.innerHTML=`<div class="card"><h1>ふたりの家計簿</h1><p>${esc(s)}</p></div>`}
function selectData(){rows=mode==='personal'?personalRows:sharedRows;settings=mode==='personal'?personalBudget:sharedBudget}
let draftBaseline=null;
let entryReturn='list',fixedReturn='review',pendingBalanceEntry=null,entryExclusionNotice=null,entryEditLanding=null,entryReviewLanding=null,entryHomeLanding=null,newEntryReceipt=null,entryReading=false;
const readingEntryMissing=()=>tab==='add'&&entryReading&&edit!==null&&!current().some(row=>row.id===edit);
function refreshMissingRead(){if(!readingEntryMissing()||!$('#entry')||saving)return false;render();$('#entryMissingTitle')?.focus({preventScroll:true});return true}
let reviewFilter='';
// Fold kana notation (hiragana, small kana, halfwidth kana via NFKC) so a
// query typed as さみっと, サミツト or ｻﾐｯﾄ still finds サミット. Amount/date/category matching stays in
// core's predicate; only the query and store/note text are folded.
const smallKana={'ァ':'ア','ィ':'イ','ゥ':'ウ','ェ':'エ','ォ':'オ','ッ':'ツ','ャ':'ヤ','ュ':'ユ','ョ':'ヨ','ヮ':'ワ','ヵ':'カ','ヶ':'ケ','ヰ':'イ','ヱ':'エ'};
const foldKana=value=>String(value??'').normalize('NFKC').replace(/[ぁ-ゖ]/g,s=>String.fromCharCode(s.charCodeAt(0)+0x60)).replace(/[ァィゥェォッャュョヮヵヶヰヱ]/g,s=>smallKana[s]);
// 「サミット 42000」のように店舗名と裸の金額を並べた複合検索も金額として
// 扱う。coreは店舗名中の数字を文字列として扱うため円付きでないと金額に
// ならないので、円を補った述語を元の述語とORで重ね、店舗名の数字に
// 一致する従来の結果は落とさない。
const bareAmountTerm=/^[-−]?(?:\d+|\d{1,3}(?:,\d{3})+)$/;
// 一覧に表示される確認状態・取得元の語（未確定／確認済／メール／手入力等）
// でも検索できるようにする。coreの haystack には状態・取得元が入っておらず、
// 表示どおりに入力しても0件になっていた。店舗名・メモに同じ語が含まれる
// 明細は従来どおり文字列一致でも拾う。
const paymentMethodOf=row=>row.paymentMethod??(row.source==='mail'?'card':'unknown');
// 支払い方法は「カード」等の部分語でしか一致せず、フォーム・詳細に表示される
// 正式名称（クレジットカード／デビットカード）や略称（クレカ）では0件だった。
// 要確認（未分類・重複候補）も一覧の検索語として使えるようにする（定義は不変）。
// 未来日（今日より後の利用日）も、行の表示と同じ語で探せるようにする。
// 状態の言い換え（確認済み・未確認・重複候補等）も同じく探せるようにする
// （表示どおりの「確認済」「未確定」だけ対応で、言い換えは0件だった）。
// 「未確認」「未照合」は未確定と同じ扱いで、要確認の定義は変えない。
// キーはかな折りたたみ後の形（ッ→ツ）で書く。
// 「カード」「クレジット」等の部分語や「引き落とし」「QR決済」等の同義語でも
// 支払い方法で絞れるようにする（正式名称・略称だけ対応で、部分語・同義語は
// 0件だった）。「未指定」は詳細画面の表示どおり支払い方法が未指定の明細だけに
// 合わせる（メール明細はカード扱いなのに、従来は全件一致していた）。
// キーはかな折りたたみ後の形（クレジット→クレジツト、引き落とし→引キ落トシ）。
// 支払い方法・取得元の言い換え（カード払い・カード決済・電子マネー決済・
// 口座引き落とし・支払い方法未指定・メール取込・自動取込・手動等）でも
// 絞れるようにする（正式名称・部分語だけ対応で、言い換えは0件だった）。
// 「カード払い」は「カード」と同じくクレジット＋デビットとする。
const searchLabelTerms={'未確定':row=>row.status==='pending','確認済':row=>row.status==='confirmed','除外':row=>row.status==='excluded','除外済':row=>row.status==='excluded','メール':row=>row.source==='mail','手入力':row=>row.source==='manual','クレジツトカード':row=>paymentMethodOf(row)==='card','クレジツト':row=>paymentMethodOf(row)==='card','クレカ':row=>paymentMethodOf(row)==='card','カード':row=>['card','debit'].includes(paymentMethodOf(row)),'デビツトカード':row=>paymentMethodOf(row)==='debit','デビツト':row=>paymentMethodOf(row)==='debit','銀行':row=>paymentMethodOf(row)==='bank','振込':row=>paymentMethodOf(row)==='bank','引キ落トシ':row=>paymentMethodOf(row)==='bank','引落トシ':row=>paymentMethodOf(row)==='bank','口座振替':row=>paymentMethodOf(row)==='bank','QR決済':row=>paymentMethodOf(row)==='emoney','qr決済':row=>paymentMethodOf(row)==='emoney','スマホ決済':row=>paymentMethodOf(row)==='emoney','現金払イ':row=>paymentMethodOf(row)==='cash','現金払':row=>paymentMethodOf(row)==='cash','未指定':row=>paymentMethodOf(row)==='unknown','ソノ他':row=>paymentMethodOf(row)==='other'||Boolean(row.parts.other),'要確認':row=>row.status!=='excluded'&&needsReview(row),'確認済ミ':row=>row.status==='confirmed','確定済ミ':row=>row.status==='confirmed','照合済ミ':row=>row.status==='confirmed','照合済':row=>row.status==='confirmed','未確認':row=>row.status==='pending','未照合':row=>row.status==='pending','重複':row=>row.status!=='excluded'&&matching(row).length>0,'重複候補':row=>row.status!=='excluded'&&matching(row).length>0,'除外済ミ':row=>row.status==='excluded','分類済ミ':row=>!row.parts.unknown,'分類済':row=>!row.parts.unknown,'未来日':row=>row.date>today(),'未来':row=>row.date>today(),'カード払イ':row=>['card','debit'].includes(paymentMethodOf(row)),'カード決済':row=>['card','debit'].includes(paymentMethodOf(row)),'クレジツト払イ':row=>paymentMethodOf(row)==='card','クレジツト決済':row=>paymentMethodOf(row)==='card','クレカ払イ':row=>paymentMethodOf(row)==='card','クレカ決済':row=>paymentMethodOf(row)==='card','デビツト払イ':row=>paymentMethodOf(row)==='debit','デビツト決済':row=>paymentMethodOf(row)==='debit','現金決済':row=>paymentMethodOf(row)==='cash','電子マネー払イ':row=>paymentMethodOf(row)==='emoney','電子マネー決済':row=>paymentMethodOf(row)==='emoney','QRコード決済':row=>paymentMethodOf(row)==='emoney','qrコード決済':row=>paymentMethodOf(row)==='emoney','バーコード決済':row=>paymentMethodOf(row)==='emoney','タツチ決済':row=>paymentMethodOf(row)==='emoney','銀行払イ':row=>paymentMethodOf(row)==='bank','口座払イ':row=>paymentMethodOf(row)==='bank','振込払イ':row=>paymentMethodOf(row)==='bank','口座引キ落トシ':row=>paymentMethodOf(row)==='bank','銀行引キ落トシ':row=>paymentMethodOf(row)==='bank','自動引キ落トシ':row=>paymentMethodOf(row)==='bank','支払イ方法未指定':row=>paymentMethodOf(row)==='unknown','支払方法未指定':row=>paymentMethodOf(row)==='unknown','方法未指定':row=>paymentMethodOf(row)==='unknown','メール取込':row=>row.source==='mail','メール取リ込ミ':row=>row.source==='mail','自動取込':row=>row.source==='mail','自動取リ込ミ':row=>row.source==='mail','手動':row=>row.source==='manual','手打チ':row=>row.source==='manual','メモ':row=>Boolean(String(row.note??'').trim()),'メモアリ':row=>Boolean(String(row.note??'').trim()),'メモアル':row=>Boolean(String(row.note??'').trim()),'メモガアル':row=>Boolean(String(row.note??'').trim()),'メモハアル':row=>Boolean(String(row.note??'').trim()),'メモ付キ':row=>Boolean(String(row.note??'').trim()),'メモツキ':row=>Boolean(String(row.note??'').trim()),'メモ有リ':row=>Boolean(String(row.note??'').trim()),'備考アリ':row=>Boolean(String(row.note??'').trim()),'備考アル':row=>Boolean(String(row.note??'').trim()),'備考ガアル':row=>Boolean(String(row.note??'').trim()),'メモナシ':row=>!String(row.note??'').trim(),'メモナイ':row=>!String(row.note??'').trim(),'メモガナイ':row=>!String(row.note??'').trim(),'メモハナイ':row=>!String(row.note??'').trim(),'メモ無シ':row=>!String(row.note??'').trim(),'メモ無イ':row=>!String(row.note??'').trim(),'備考ナシ':row=>!String(row.note??'').trim(),'備考ナイ':row=>!String(row.note??'').trim(),'備考ガナイ':row=>!String(row.note??'').trim(),'備考無シ':row=>!String(row.note??'').trim(),'給料':row=>transactionType(row)==='income','給料日':row=>transactionType(row)==='income','給与':row=>transactionType(row)==='income','月給':row=>transactionType(row)==='income','賞与':row=>transactionType(row)==='income','ボーナス':row=>transactionType(row)==='income','手取リ':row=>transactionType(row)==='income','入金':row=>['income','contribution'].includes(transactionType(row)),'資金移動':row=>['transfer','contribution','settlement'].includes(transactionType(row)),'チヤージ':row=>transactionType(row)==='transfer','ATM出金':row=>transactionType(row)==='transfer','atm出金':row=>transactionType(row)==='transfer','口座間移動':row=>transactionType(row)==='transfer','出金':row=>transactionType(row)==='transfer'};
// 「未指定」「カード」はcoreの検索文字列側（支払い方法の既定表示「未指定」や
// 取引区分「カード精算」）で誤って一致するため、文字列一致は店舗名・メモだけに限る。
const searchLabelWordPredicate=term=>['未指定','カード'].includes(term)?view=>view.store.includes(term)||view.note.includes(term):ledgerSearchPredicate(term);
// 店舗名・費目の中黒を省いて入力されても見つかるようにする
// （ドンキ／家具家電等）。元の述語とORで重ね、従来の一致は落とさない。
const stripMiddleDot=value=>String(value??'').replace(/[・･]/g,'');
const searchCategoryTerms=Object.fromEntries(categories.filter(([,label])=>label.includes('・')).map(([key,label])=>[foldKana(stripMiddleDot(label)),row=>Boolean(row.parts[key])]));
searchCategoryTerms[foldKana('引越し初期費用')]=row=>Boolean(row.parts.moving);
// 「電気代」「ガス代」のような日常の言い方でも費目で絞れるようにする
// （費目名そのものしか対応しておらず、電気代・食費代等は0件だった）。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
for(const [term,key] of [['電気代','utilities'],['ガス代','utilities'],['水道代','utilities'],['電気','utilities'],['水道','utilities'],['食費代','food'],['外食代','dining'],['携帯代','communication'],['日用品代','daily']])
 searchCategoryTerms[foldKana(term)]=row=>Boolean(row.parts[key]);
// 日常の言い回しの費目同義語（電車代・スマホ代・家賃等）でも絞れるように
// する（電気代等の「〜代」だけ対応で、交通費・通信費・住居費の日常語は
// 0件だった。家賃は店舗名に含まれる明細しか拾えなかった）。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
for(const [term,key] of [['家賃','housing'],['住居代','housing'],['食料品','food'],['食材','food'],['食品','food'],['雑貨','daily'],['日用品費','daily'],['光熱代','utilities'],['電気料金','utilities'],['ガス料金','utilities'],['水道料金','utilities'],['スマホ代','communication'],['スマホ料金','communication'],['携帯料金','communication'],['電話代','communication'],['ネット代','communication'],['インターネット代','communication'],['通信代','communication'],['外食費','dining'],['家具代','furniture'],['家電代','furniture'],['家具費','furniture'],['家電費','furniture'],['引っ越し代','moving'],['引越し代','moving'],['引っ越し費用','moving'],['引越し費用','moving'],['電車代','transport'],['バス代','transport'],['タクシー代','transport'],['ガソリン代','transport'],['交通代','transport'],['定期代','transport'],['駐車場代','transport'],['娯楽代','leisure'],['娯楽費','leisure'],['レジャー','leisure'],['レジャー代','leisure'],['服代','clothing'],['衣類','clothing'],['被服代','clothing'],['病院代','medical'],['診察代','medical'],['通院代','medical'],['薬代','medical'],['美容代','beauty'],['美容院代','beauty'],['散髪代','beauty'],['学費','education'],['授業料','education'],['塾代','education'],['習い事','education'],['旅行代','travel'],['宿泊代','travel'],['交際代','social'],['飲み会代','social'],['保険料','insurance'],['税金','tax'],['年金','tax']])
 searchCategoryTerms[foldKana(term)]=row=>Boolean(row.parts[key]);
// 費目の読み（しょくひ／こうねつひ等）でも費目で絞れるようにする
// （店舗名はかなで探せても、費目は漢字表記しか対応しておらず読みは
// 0件だった）。キーはかな折りたたみ後の形（しょくひ→シヨクヒ等）。
for(const [term,key] of [['ジユウキヨヒ','housing'],['シヨクヒ','food'],['ニチヨウヒン','daily'],['コウネツヒ','utilities'],['ツウシンヒ','communication'],['ガイシヨク','dining'],['カグカデン','furniture'],['ヒツコシ','moving'],['コウツウヒ','transport'],['ゴラク','leisure'],['ヒフクヒ','clothing'],['イリヨウヒ','medical'],['ビヨウ','beauty'],['キヨウイク','education'],['リヨコウ','travel'],['コウサイヒ','social'],['ホケン','insurance'],['ゼイキン','tax'],['ソノタ','other'],['ミブンルイ','unknown']])
 searchCategoryTerms[term]=row=>Boolean(row.parts[key]);
// 店舗名・支払先の漢字の読みや略称（せいゆう→西友、らくてん→楽天、
// あまぞん→Amazon、ファミマ→ファミリーマート等）でも探せるようにする。
// 費目の読みは対応済みでも、漢字の店舗名は読みで入力すると0件だった
// （西友・東京ガス・家賃で実測）。よくある店舗・支払先の読みだけを
// 店舗名・メモの文字列へ結び、辞書にない読みは従来どおり文字列一致のみ。
// 対応費目がない日常語（病院代・医療費・薬代・保険料・税金等）も同じく、
// 「その他」費目へ寄せず店舗名・メモの同義語で拾う（その他費目の明細を
// 一律に含めると関係ない明細まで出るため。病院・薬局・市役所の明細を
// 登録して、病院代・薬代・税金が0件だったことを実測）。
const searchStoreNoteIncludes=(row,needles)=>{
 const text=(foldKana(row.store)+' '+foldKana(row.note??'')).toLowerCase();
 return needles.some(needle=>text.includes(foldKana(needle).toLowerCase()));
};
for(const [terms,needles] of [
 [['せいゆう'],['西友']],[['とうきょう'],['東京']],[['とうきょうがす'],['東京ガス']],[['とうきょうでんりょく'],['東京電力']],[['かんさいでんりょく'],['関西電力']],[['ちゅうぶでんりょく'],['中部電力']],[['やちん'],['家賃']],
 [['らくてん','rakuten','Rakuten','RAKUTEN'],['楽天']],
 [['あまぞん','amazon','Amazon','AMAZON'],['Amazon','アマゾン']],
 [['びょういん'],['病院']],[['やっきょく'],['薬局']],[['しやくしょ'],['市役所']],
 [['むじるし'],['無印']],[['ぎょうむすーぱー'],['業務スーパー']],
 [['とうきゅう'],['東急']],[['けいおう'],['京王']],[['おだきゅう'],['小田急']],
 [['せいぶ'],['西武']],[['とうぶ'],['東武']],[['はんきゅう'],['阪急']],
 [['はんしん'],['阪神']],[['きんてつ'],['近鉄']],[['めいてつ'],['名鉄']],
 [['みつびし'],['三菱']],[['みつい'],['三井']],[['すみとも'],['住友']],
 [['しんきん'],['信金','信用金庫']],[['のうきょう'],['農協','JA']],
 [['ゆうびんきょく'],['郵便局']],[['ふぁみま'],['ファミリーマート']],
 [['すたば'],['スターバックス']],[['まっく','まくど'],['マクドナルド']],
 [['けんた'],['ケンタッキー']],[['みすど'],['ミスタードーナツ']],
 [['病院代','医療費','診察代','通院代','入院代','びょういんだい','いりょうひ'],
  ['病院','医院','クリニック','診察','医療','通院','入院','歯科','歯医者','眼科','皮膚科','内科','外科','小児科','耳鼻科','整形外科']],
 [['歯医者代','はいしゃ'],['歯医者','歯科']],
 [['薬代','くすり代','処方代'],['薬局','ドラッグ','処方','薬']],
 [['保険料','ほけんりょう'],['保険']],
 [['税金','ぜいきん'],['税']],
 [['年金','ねんきん'],['年金']],
 [['保育料','ほいくりょう'],['保育']],
 [['学費','がくひ','授業料','じゅぎょうりょう'],['学費','授業料','学校','大学']],
 [['習い事','ならいごと','塾代','じゅくだい'],['塾','習い事','教室','レッスン','スクール']],
 [['美容代','美容院代','散髪代','さんぱつ'],['美容','理容','散髪','ヘアサロン','床屋']],
 [['クリーニング代'],['クリーニング','洗濯']],
 [['冠婚葬祭','かんこんそうさい','お祝い','おいわい','香典','こうでん'],
  ['冠婚葬祭','お祝い','祝儀','香典','葬儀','結婚式']],
 [['ペット代'],['ペット','動物病院','トリミング']],
 [['車検','しゃけん'],['車検']],
 [['修理代','しゅうりだい'],['修理']],
 [['サブスク','月額料金'],['サブスク','月額','定期購読','Netflix','Spotify','YouTube Premium']],
])
 for(const term of terms)
  searchLabelTerms[foldKana(term)]=row=>searchStoreNoteIncludes(row,needles);
// 漢数字（四万二千／四千二百八十／十二月二十四日）でも検索できるように
// する。数字・万千百表記は対応済みでも、漢数字で覚えている金額・日付は
// 0件だった。位取りの漢数字だけを数値へ変え、店舗名・メモに同じ語が
// 含まれる明細は従来どおり文字列一致でも拾う。
const parseKanjiNumeral=value=>{
 if(!/^[一二三四五六七八九十百千万億零〇]+$/.test(value))return null;
 const digits={'零':0,'〇':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
 const small={'十':10,'百':100,'千':1000},big={'万':10000,'億':100000000};
 let total=0,section=0,number=null,lastSmall=Infinity;
 for(const ch of value){
  if(Object.hasOwn(digits,ch)){if(number!==null)return null;number=digits[ch]}
  else if(Object.hasOwn(small,ch)){
   if(small[ch]>=lastSmall)return null;
   lastSmall=small[ch];section+=(number??1)*small[ch];number=null;
  }else{
   section+=number??0;
   if(!section)return null;
   total+=section*big[ch];section=0;number=null;lastSmall=Infinity;
  }
 }
 return total+section+(number??0);
};
const convertKanjiNumerals=term=>term.replace(/[一二三四五六七八九十百千万億零〇]+/g,part=>{
 const value=parseKanjiNumeral(part);return value===null?part:String(value);
});
// 年月だけの検索（12月／2026年12月／2026年）も利用日として扱う。
// 日付まで書いた場合はcoreの述語が処理する。範囲外の月は通常の語として扱う。
// 日だけ（24日）・「日」を省いた月日（12月24）も利用日として扱う。
// 年月は対応済みなのに日だけ0件だと、表示月の中でその日の明細を探せなかった。
const searchMonthTerm=rawTerm=>{
 const term=convertKanjiNumerals(rawTerm);
 const dayOnly=term.match(/^(\d{1,2})日$/);
 if(dayOnly){const day=Number(dayOnly[1]);return day>=1&&day<=31?row=>Number(row.date.slice(8,10))===day:null}
 const monthDay=term.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日?$/);
 if(monthDay){
  const year=monthDay[1]?Number(monthDay[1]):null,month=Number(monthDay[2]),day=Number(monthDay[3]);
  if(year!==null&&(year<2000||year>2099)||month<1||month>12||day<1||day>31)return null;
  return row=>(year===null||Number(row.date.slice(0,4))===year)&&Number(row.date.slice(5,7))===month&&Number(row.date.slice(8,10))===day;
 }
 const match=term.match(/^(?:(\d{4})年)?(\d{1,2})月$/)??term.match(/^(\d{4})年$/);
 if(!match)return null;
 const year=match[1]?Number(match[1]):null,month=match[2]?Number(match[2]):null;
 if(year!==null&&(year<2000||year>2099)||month!==null&&(month<1||month>12))return null;
 return row=>(year===null||Number(row.date.slice(0,4))===year)&&(month===null||Number(row.date.slice(5,7))===month);
};
// 金額の万・千・百表記（4万2000／4万2千／4千280／42千／42百等）も金額として
// 扱う。万表記は対応済みでも千・百表記は0件で、千円単位で覚えている金額を
// そのまま入力できなかった。店舗名・メモに同じ語が含まれる明細は従来どおり
// 文字列一致でも拾う。小数（4.2万／4.28千）は後続の桁と併用しない。
// 金額の語（裸の数字・円付き・万/千/百表記）を数値へ。完全一致検索と
// 範囲検索（以上/以下等）で共用する。小数（4.2万／4.28千）は後続の
// 桁と併用しない。0は範囲検索の境界としてだけ使うためここでは返す。
const parseSearchAmount=term=>{
 const sign=term.startsWith('-')||term.startsWith('−')?-1:1;
 const body=sign<0?term.slice(1):term;
 const bare=body.match(/^(\d+|\d{1,3}(?:,\d{3})+)(円)?$/);
 if(bare)return sign*Number(bare[1].replaceAll(',',''));
 const kanji=parseKanjiNumeral(body.replace(/円$/,''));
 if(kanji!==null)return sign*kanji;
 const patterns=[
  [/^(\d+(?:\.\d{1,4})?)万(?:(\d)千)?(?:(\d)百)?(\d{1,3})?(円)?$/,10000],
  [/^(\d+(?:\.\d{1,3})?)千(?:(\d)百)?(\d{1,3})?(円)?$/,1000],
  [/^(\d+(?:\.\d{1,2})?)百(\d{1,2})?(円)?$/,100]
 ];
 for(const [pattern,unit] of patterns){
  const match=body.match(pattern);
  if(!match)continue;
  const rest=match.slice(2).filter(part=>part&&part!=='円');
  if(match[1].includes('.')&&rest.length)return null;
  let amount=Number(match[1])*unit;
  if(unit===10000){if(match[2])amount+=Number(match[2])*1000;if(match[3])amount+=Number(match[3])*100;if(match[4])amount+=Number(match[4])}
  else if(unit===1000){if(match[2])amount+=Number(match[2])*100;if(match[3])amount+=Number(match[3])}
  else if(match[2])amount+=Number(match[2]);
  amount*=sign;
  return Number.isInteger(amount)?amount:null;
 }
 // 万の後ろに千未満をそのまま書く従来形（4万2000）
 const match=body.match(/^(\d+)万(\d{1,4})(円)?$/);
 if(match)return sign*(Number(match[1])*10000+Number(match[2]));
 return null;
};
const searchManAmountTerm=term=>{
 // 裸の数字・円付きの完全一致はcoreの述語が処理するため、ここでは
 // 万・千・百表記だけを金額として扱う（従来どおり）。
 if(!/[万千百十]/.test(term)&&!/^[一二三四五六七八九零〇]+円$/.test(term))return null;
 const amount=parseSearchAmount(term);
 return amount!==null&&amount!==0?row=>row.amount===amount:null;
};
// 金額の範囲検索（1万円以上／5000円以下／5000円未満／1万円超／
// 4000円〜5000円／4千円から5千円）。完全一致しかなく、大きい支出や
// 小さい支出をまとめて探せなかった。正の境界は金額の大きさ（返金も
// 絶対額）で比べ、負の境界（-5000円以下等）は符号付きで比べる。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
const searchRangeAmountTerm=term=>{
 const range=term.match(/^(.+?)(?:〜|~|カラ)(.+)$/);
 if(range){
  const low=parseSearchAmount(range[1]),high=parseSearchAmount(range[2]);
  if(low===null||high===null||low<0||high<0)return null;
  const [min,max]=low<=high?[low,high]:[high,low];
  return row=>Math.abs(row.amount)>=min&&Math.abs(row.amount)<=max;
 }
 // 比較・片側の言い回し（5000円より高い／5000円を超える／4000円から／
 // 4000円まで）も金額の範囲として扱う。以上・以下しか対応しておらず、
 // 日付の片側（20日以降等）は使えても金額の言い換えは0件だった。
 // 接尾辞はかな折りたたみ後の形（より高い→ヨリ高イ、から→カラ等）。
 const match=term.match(/^(.+?)(以上|以下|未満|超|ヨリ高イ|ヨリ大キイ|ヲ超エル|ヲ超エタ|ヨリ安イ|ヨリ小サイ|ヲ下回ル|ヲ下回ツタ|カラ|マデ)$/);
 if(!match)return null;
 const bound=parseSearchAmount(match[1]);
 if(bound===null)return null;
 const value=row=>bound<0?row.amount:Math.abs(row.amount);
 const compare={'以上':v=>v>=bound,'カラ':v=>v>=bound,'以下':v=>v<=bound,'マデ':v=>v<=bound,'未満':v=>v<bound,'超':v=>v>bound,
  'ヨリ高イ':v=>v>bound,'ヨリ大キイ':v=>v>bound,'ヲ超エル':v=>v>bound,'ヲ超エタ':v=>v>bound,
  'ヨリ安イ':v=>v<bound,'ヨリ小サイ':v=>v<bound,'ヲ下回ル':v=>v<bound,'ヲ下回ツタ':v=>v<bound}[match[2]];
 return row=>compare(value(row));
};
// 相対日付の検索語（今日／昨日／明日／今月／先月／来月等）。年月・日は
// 書けても「明日の明細」「先月の明細」は0件だった。基準は表示月ではなく
// 今日（Asia/Tokyo）で、表示月以外は他月の一致として提示される。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
// キーはかな折りたたみ後の形（きょう→キョウ、あさって→アサツテ）。
const searchRelativeTerm=term=>{
 const dayOffsets={'一昨日':-2,'昨日':-1,'今日':0,'明日':1,'明後日':2,'オトトイ':-2,'キノウ':-1,'キョウ':0,'アシタ':1,'アサツテ':2};
 const monthOffsets={'先月':-1,'今月':0,'来月':1,'センゲツ':-1,'コンゲツ':0,'ライゲツ':1};
 const yearOffsets={'去年':-1,'昨年':-1,'今年':0,'来年':1};
 const base=today();
 if(Object.hasOwn(dayOffsets,term)){
  const date=new Date(base+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+dayOffsets[term]);
  const target=date.toISOString().slice(0,10);
  return row=>row.date===target;
 }
 if(Object.hasOwn(monthOffsets,term)){
  const [year,month]=base.slice(0,7).split('-').map(Number);
  const total=year*12+(month-1)+monthOffsets[term];
  const target=String(Math.floor(total/12)).padStart(4,'0')+'-'+String(total%12+1).padStart(2,'0');
  return row=>row.date.startsWith(target);
 }
 if(Object.hasOwn(yearOffsets,term)){
  const target=String(Number(base.slice(0,4))+yearOffsets[term]);
  return row=>row.date.startsWith(target);
 }
 return null;
};
// 週・曜日・旬の検索語（今週／先週／来週／週末／平日／金曜／上旬等）。
// 相対日付は今日・今月まで対応済みでも「先週の支出」「週末の支出」は
// 0件だった。週は月曜始まり（月〜日）で、基準は表示月ではなく今日
// （Asia/Tokyo）。表示月以外は他月の一致として提示される。店舗名・メモに
// 同じ語が含まれる明細は従来どおり文字列一致でも拾う。
// キーはかな折りたたみ後の形（しゅうまつ→シユウマツ等）。
const searchWeekTerm=term=>{
 const weekday={'日':0,'月':1,'火':2,'水':3,'木':4,'金':5,'土':6};
 const dayOf=row=>new Date(row.date+'T00:00:00Z').getUTCDay();
 const match=term.match(/^([月火水木金土日])曜(?:日)?$/);
 if(match)return row=>dayOf(row)===weekday[match[1]];
 if(['週末','土日','シユウマツ','ドニチ'].includes(term))return row=>[0,6].includes(dayOf(row));
 if(['平日','ヘイジツ'].includes(term))return row=>dayOf(row)>=1&&dayOf(row)<=5;
 const decade={'上旬':[1,10],'中旬':[11,20],'下旬':[21,31]}[term];
 if(decade)return row=>{const day=Number(row.date.slice(8,10));return day>=decade[0]&&day<=decade[1]};
 const weekOffsets={'先週':-1,'今週':0,'来週':1,'センシユウ':-1,'コンシユウ':0,'ライシユウ':1};
 if(Object.hasOwn(weekOffsets,term)){
  const base=new Date(today()+'T00:00:00Z');
  const mondayOffset=(base.getUTCDay()+6)%7;
  base.setUTCDate(base.getUTCDate()-mondayOffset+weekOffsets[term]*7);
  const start=base.toISOString().slice(0,10);
  base.setUTCDate(base.getUTCDate()+6);
  const end=base.toISOString().slice(0,10);
  return row=>row.date>=start&&row.date<=end;
 }
 return null;
};
// 概算金額の検索（約5千円／4000円前後／4千円くらい／4千円台／1万円台）。
// 金額をうろ覚えで探す入力が0件だった。約・前後・くらい・ぐらい・ほど・
// 程度は±20%（最低±100円、くらい等はかな折りたたみ後の形で照合）、◯円台はその桁の範囲（4千円台=4000〜4999円、
// 1万円台=10000〜19999円）で比べる。正の金額は返金も絶対額で比べ、
// 負の金額は符号付きで比べる。店舗名・メモに同じ語が含まれる明細は
// 従来どおり文字列一致でも拾う。
const searchApproxAmountTerm=term=>{
 // 弱・強（5000円弱は9割以上で5000円未満、5000円強は5000円超で
 // 1割増しまで）、ぴったり・ちょうど（完全一致）、数百円・数千円・
 // 数万円（2〜9の桁）、千円台・万円台（その桁全体）の言い回しも
 // 金額として扱う（いずれも0件だった）。
 const exact=term.match(/^(.+?)(?:ピツタリ|チヨウド|ジヤスト)$/);
 if(exact){
  const amount=parseSearchAmount(exact[1]);
  return amount!==null&&amount!==0?row=>row.amount===amount:null;
 }
 const weakStrong=term.match(/^(.+?)(弱|強)$/);
 if(weakStrong){
  const amount=parseSearchAmount(weakStrong[1]);
  if(amount===null||amount<=0)return null;
  return weakStrong[2]==='弱'
   ?row=>Math.abs(row.amount)>=Math.ceil(amount*0.9)&&Math.abs(row.amount)<amount
   :row=>Math.abs(row.amount)>amount&&Math.abs(row.amount)<=Math.floor(amount*1.1);
 }
 const several={'数百円':[200,999],'数千円':[2000,9999],'数万円':[20000,99999],'数十万円':[200000,999999],
  '百円台':[100,999],'千円台':[1000,9999],'万円台':[10000,99999],'十万円台':[100000,999999]}[term];
 if(several)return row=>Math.abs(row.amount)>=several[0]&&Math.abs(row.amount)<=several[1];
 const dai=term.match(/^(.+?)台$/);
 if(dai){
  const amount=parseSearchAmount(dai[1]);
  if(amount===null||amount<=0)return null;
  const width=10**Math.floor(Math.log10(amount));
  if(amount%width!==0||amount/width>=10)return null;
  return row=>Math.abs(row.amount)>=amount&&Math.abs(row.amount)<amount+width;
 }
 const match=term.match(/^約(.+)$/)??term.match(/^(.+?)(?:前後|クライ|グライ|ホド|程度)$/);
 if(!match)return null;
 const amount=parseSearchAmount(match[1]);
 if(amount===null||amount===0)return null;
 const tolerance=Math.max(100,Math.round(Math.abs(amount)*0.2));
 return amount<0
  ?row=>row.amount>=amount-tolerance&&row.amount<=amount+tolerance
  :row=>Math.abs(row.amount)>=amount-tolerance&&Math.abs(row.amount)<=amount+tolerance;
};
// 日付の範囲検索（12月1日から12月10日／12/12〜12/21）。金額の範囲は
// 対応済みでも、期間で探す入力は0件だった。年を省いた場合は明細の年で
// 比べ、12月25日から1月5日のような年跨ぎも扱う。開始・終了が逆なら
// 入れ替える。日付として読めない語は通常の語として扱う。
const searchDatePart=rawPart=>{
 const part=convertKanjiNumerals(rawPart);
 const match=part.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日?$/)??part.match(/^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})$/);
 if(!match)return null;
 const year=match[1]?Number(match[1]):null,month=Number(match[2]),day=Number(match[3]);
 if(year!==null&&(year<2000||year>2099)||month<1||month>12||day<1||day>31)return null;
 if(year!==null){const date=new Date(Date.UTC(year,month-1,day));if(date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null}
 return {year,month,day};
};
const searchDateRangeTerm=term=>{
 // 日だけの範囲（18日から21日／20日〜21日）も利用日の日で比べる
 const dayRange=term.match(/^(\d{1,2})日(?:〜|~|カラ|-)(\d{1,2})日$/);
 if(dayRange){
  const [a,b]=[Number(dayRange[1]),Number(dayRange[2])];
  if(a<1||a>31||b<1||b>31)return null;
  const [min,max]=a<=b?[a,b]:[b,a];
  return row=>{const day=Number(row.date.slice(8,10));return day>=min&&day<=max};
 }
 const match=term.match(/^(.+?)(?:〜|~|カラ|-)(.+)$/);
 if(!match)return null;
 const start=searchDatePart(match[1]),end=searchDatePart(match[2]);
 if(!start||!end)return null;
 const format=(year,part)=>String(year).padStart(4,'0')+'-'+String(part.month).padStart(2,'0')+'-'+String(part.day).padStart(2,'0');
 const after=(a,b)=>a.month>b.month||a.month===b.month&&a.day>b.day;
 return row=>{
  const rowYear=Number(row.date.slice(0,4));
  for(const baseYear of [rowYear-1,rowYear,rowYear+1]){
   let startYear=start.year??baseYear,endYear=end.year??baseYear;
   if(start.year===null&&end.year!==null)startYear=after(start,end)?end.year-1:end.year;
   if(end.year===null&&start.year!==null)endYear=after(start,end)?start.year+1:start.year;
   if(start.year===null&&end.year===null&&after(start,end))endYear=baseYear+1;
   let from=format(startYear,start),to=format(endYear,end);
   if(from>to)[from,to]=[to,from];
   if(row.date>=from&&row.date<=to)return true;
  }
  return false;
 };
};
// 日付の片側範囲（20日以降／20日以前／12月20日以降／今日以降／今月以降）。
// 金額は以上・以下で片側に絞れても、日付は両端の範囲しかなく「20日以降の
// 支出」が0件だった。日だけは利用日の日で、年月日はその日付で、相対日付は
// 今日（Asia/Tokyo）基準で比べる。年を省いた月日は月日で比べる。
// 接尾辞はかな折りたたみ後の形（から→カラ、まで→マデ、より後→ヨリ後）。
const searchDateBoundTerm=term=>{
 const match=term.match(/^(.+?)(以降|以後|カラ|ヨリ後|ヨリアト|以前|マデ|ヨリ前)$/);
 if(!match)return null;
 const base=match[1],suffix=match[2];
 const lower=['以降','以後','カラ','ヨリ後','ヨリアト'].includes(suffix);
 const strict=['ヨリ後','ヨリアト','ヨリ前'].includes(suffix);
 const compare=(value,target)=>lower?(strict?value>target:value>=target):(strict?value<target:value<=target);
 const dayOnly=base.match(/^(\d{1,2})日$/);
 if(dayOnly){
  const day=Number(dayOnly[1]);
  return day>=1&&day<=31?row=>compare(Number(row.date.slice(8,10)),day):null;
 }
 const part=searchDatePart(base);
 if(part){
  const check=new Date(Date.UTC(2024,part.month-1,part.day));
  if(check.getUTCMonth()!==part.month-1||check.getUTCDate()!==part.day)return null;
  if(part.year!==null){
   const target=String(part.year).padStart(4,'0')+'-'+String(part.month).padStart(2,'0')+'-'+String(part.day).padStart(2,'0');
   return row=>compare(row.date,target);
  }
  const target=part.month*100+part.day;
  return row=>compare(Number(row.date.slice(5,7))*100+Number(row.date.slice(8,10)),target);
 }
 const dayOffsets={'一昨日':-2,'昨日':-1,'今日':0,'明日':1,'明後日':2,'オトトイ':-2,'キノウ':-1,'キョウ':0,'アシタ':1,'アサツテ':2};
 if(Object.hasOwn(dayOffsets,base)){
  const date=new Date(today()+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+dayOffsets[base]);
  const target=date.toISOString().slice(0,10);
  return row=>compare(row.date,target);
 }
 const monthOffsets={'先月':-1,'今月':0,'来月':1,'センゲツ':-1,'コンゲツ':0,'ライゲツ':1};
 if(Object.hasOwn(monthOffsets,base)){
  const [year,month]=today().slice(0,7).split('-').map(Number);
  const total=year*12+(month-1)+monthOffsets[base];
  const target=String(Math.floor(total/12)).padStart(4,'0')+'-'+String(total%12+1).padStart(2,'0');
  return row=>compare(row.date.slice(0,7),target);
 }
 // 週・年の片側（先週から／先週まで／今年から等）も扱う。日・月は
 // 対応済みでも「先週からの支出」は0件だった。週は月曜始まりで、
 // 「から」はその週の月曜以降、「まで」はその週の日曜以前とする。
 const weekOffsets={'先週':-1,'今週':0,'来週':1,'センシユウ':-1,'コンシユウ':0,'ライシユウ':1};
 if(Object.hasOwn(weekOffsets,base)){
  const monday=new Date(today()+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7+weekOffsets[base]*7);
  if(!lower)monday.setUTCDate(monday.getUTCDate()+6);
  const target=monday.toISOString().slice(0,10);
  return row=>compare(row.date,target);
 }
 const yearOffsets={'去年':-1,'昨年':-1,'今年':0,'来年':1};
 if(Object.hasOwn(yearOffsets,base)){
  const target=String(Number(today().slice(0,4))+yearOffsets[base]);
  return row=>compare(row.date.slice(0,4),target);
 }
 return null;
};
// 期間の検索語（前半／後半／月初／月末／上半期／下半期／第4四半期／
// 年末／年始）。旬（上旬等）は対応済みでも「月末の支出」「後半の支出」
// 「下半期の支出」は0件だった。前半は1〜15日、後半は16日以降、月初は
// 1〜5日、月末はその月の最終5日間、半期・四半期は暦の区切りで比べる。
// 「半期」「四半期」だけの入力は今日（Asia/Tokyo）が属する区切りとする。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
// キーはかな折りたたみ後の形（げっしょ→ゲツシヨ等）。
const searchPeriodTerm=term=>{
 const dayOf=row=>Number(row.date.slice(8,10)),monthOf=row=>Number(row.date.slice(5,7));
 if(['前半','月前半','ゼンハン'].includes(term))return row=>dayOf(row)<=15;
 if(['後半','月後半','コウハン'].includes(term))return row=>dayOf(row)>=16;
 if(['月初','ゲツシヨ'].includes(term))return row=>dayOf(row)<=5;
 if(['月末','ゲツマツ'].includes(term))return row=>{
  const [year,month]=row.date.slice(0,7).split('-').map(Number);
  return dayOf(row)>new Date(Date.UTC(year,month,0)).getUTCDate()-5;
 };
 if(['上半期','ジヨウハンキ','カミハンキ'].includes(term))return row=>monthOf(row)<=6;
 if(['下半期','カハンキ','シモハンキ'].includes(term))return row=>monthOf(row)>=7;
 if(['半期','ハンキ'].includes(term)){
  const first=Number(today().slice(5,7))<=6;
  return row=>first?monthOf(row)<=6:monthOf(row)>=7;
 }
 const quarter=term.match(/^第([1-4])四半期$/)??term.match(/^([1-4])[Qq]$/);
 if(quarter){
  const target=Number(quarter[1]);
  return row=>Math.floor((monthOf(row)-1)/3)+1===target;
 }
 if(['四半期','シハンキ'].includes(term)){
  const target=Math.floor((Number(today().slice(5,7))-1)/3)+1;
  return row=>Math.floor((monthOf(row)-1)/3)+1===target;
 }
 if(['年末','ネンマツ'].includes(term))return row=>monthOf(row)===12;
 if(['年始','ネンシ'].includes(term))return row=>monthOf(row)===1;
 return null;
};
// 除外検索（食費以外／-西友／未確定以外）。「家賃を除いた今月の支出」の
// ように、1つの費目・店舗・状態を除いて残りを見る入力が0件だった。
// 負の金額（-5000円等）は従来どおり金額として扱う。
const searchNegatedBase=term=>{
 // 否定の言い回し（食費じゃない／食費を除く／食費抜き／食費以外で／
 // 西友以外は）も除外として扱う。「以外」「-」だけ対応で、自然な
 // 否定はすべて0件だった。接尾辞はかな折りたたみ後の形
 // （じゃない→ジヤナイ、を除く→ヲ除ク、抜き→抜キ）。
 const suffix=term.match(/^(.+?)以外(?:デ|ハ)?$/)??term.match(/^(.{2,}?)(?:ジヤナイ|デハナイ|デハアリマセン|ヲ除ク|ヲ除イテ|ヲ除イタ|ハ除ク|抜キ)$/);
 if(suffix)return suffix[1];
 const prefix=term.match(/^[-−](.+)$/);
 if(prefix&&!/^[\d¥]/.test(prefix[1]))return prefix[1];
 return null;
};
// 年中行事・日付が固定の祝日の検索語（クリスマスイブ／大晦日／正月／
// お盆／ゴールデンウィーク等）。日付そのものは書けても行事名では0件で、
// 「クリスマスイブの支出」のような覚え方で探せなかった。年は問わず
// 月日で比べ、表示月以外は他月の一致として提示される。お盆は8月13〜16日、
// ゴールデンウィークは4月29日〜5月5日、節分は2月2〜4日として扱う
// （地域・年でずれる分は含まない）。店舗名・メモに同じ語が含まれる明細は
// 従来どおり文字列一致でも拾う。キーはかな折りたたみ後の形。正月・お盆・
// 年末年始・節分は漢字表記がキーになく、読み（しょうがつ等）でしか
// 見つからなかったため、漢字表記と祝日の読みも補った。
const searchEventTerm=term=>{
 const ranges={'クリスマスイブ':[[1224,1224]],'クリスマス':[[1225,1225]],
  '大晦日':[[1231,1231]],'オオミソカ':[[1231,1231]],
  '元日':[[101,101]],'ガンジツ':[[101,101]],'元旦':[[101,101]],'ガンタン':[[101,101]],
  'シヨウガツ':[[101,103]],'正月':[[101,103]],
  'ネンマツネンシ':[[1229,1231],[101,103]],'年末年始':[[1229,1231],[101,103]],
  'オボン':[[813,816]],'オ盆':[[813,816]],'ゴールデンウイーク':[[429,430],[501,505]],'GW':[[429,430],[501,505]],'gw':[[429,430],[501,505]],
  'バレンタイン':[[214,214]],'バレンタインデー':[[214,214]],'ホワイトデー':[[314,314]],
  'ハロウイン':[[1031,1031]],'七夕':[[707,707]],'タナバタ':[[707,707]],
  'ヒナ祭リ':[[303,303]],'ヒナマツリ':[[303,303]],'セツブン':[[202,204]],'節分':[[202,204]],
  '建国記念ノ日':[[211,211]],'ケンコクキネンノヒ':[[211,211]],
  '天皇誕生日':[[223,223]],'テンノウタンジヨウビ':[[223,223]],
  '昭和ノ日':[[429,429]],'シヨウワノヒ':[[429,429]],
  '憲法記念日':[[503,503]],'ケンポウキネンビ':[[503,503]],
  'ミドリノ日':[[504,504]],'コドモノ日':[[505,505]],'子供ノ日':[[505,505]],
  '山ノ日':[[811,811]],'ヤマノヒ':[[811,811]],
  '文化ノ日':[[1103,1103]],'ブンカノヒ':[[1103,1103]],
  '勤労感謝ノ日':[[1123,1123]],'キンロウカンシヤノヒ':[[1123,1123]]};
 if(!Object.hasOwn(ranges,term))return null;
 const list=ranges[term];
 return row=>{const md=Number(row.date.slice(5,7))*100+Number(row.date.slice(8,10));
  return list.some(([from,to])=>md>=from&&md<=to)};
};
// 遡り期間の検索語（直近／最近／過去30日／ここ1か月／1週間以内／
// 3日前から等）。相対日付（今日・先月等）や片側範囲（20日以降等）は
// 対応済みでも、今日から遡る期間の言い回しはすべて0件だった。
// 基準は表示月ではなく今日（Asia/Tokyo）で、今日を含み未来日は含めない。
// 「直近」「最近」等の期間を書かない言い回しは直近7日間として扱う。
// 「3日前」はその日、「3日前から」はその日以降として扱う。
// 月・年は暦で遡り、月末はその月の末日に寄せる。漢数字も読める。
// 店舗名・メモに同じ語が含まれる明細は従来どおり文字列一致でも拾う。
// キーはかな折りたたみ後の形（ここ→ココ、この前→コノ前、か月→カ月）。
const searchRecentTerm=rawTerm=>{
 const term=convertKanjiNumerals(rawTerm);
 const base=today();
 const shiftDays=days=>{const date=new Date(base+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)};
 const shiftMonths=months=>{const [year,month,day]=base.split('-').map(Number);
  const total=year*12+(month-1)-months,targetYear=Math.floor(total/12),targetMonth=total%12+1;
  const lastDay=new Date(Date.UTC(targetYear,targetMonth,0)).getUTCDate();
  return String(targetYear).padStart(4,'0')+'-'+String(targetMonth).padStart(2,'0')+'-'+String(Math.min(day,lastDay)).padStart(2,'0')};
 const within=from=>row=>row.date>=from&&row.date<=base;
 if(['直近','最近','先日','コノ前','ツイ最近'].includes(term))return within(shiftDays(-6));
 const amount=(value,unit)=>{
  const count=Number(value);
  if(!Number.isInteger(count)||count<1||count>3650)return null;
  if(unit==='日')return shiftDays(-(count-1));
  if(unit==='週間')return count<=520?shiftDays(-(count*7-1)):null;
  if(unit==='年')return count<=100?shiftMonths(count*12):null;
  return count<=1200?shiftMonths(count):null;
 };
 const unit='(日|週間|カ月|ケ月|箇月|月|年)';
 const span=term.match(new RegExp('^(?:直近|過去|ココ|コノ)(\\d+)'+unit+'(?:間)?$'))
  ??term.match(new RegExp('^(\\d+)'+unit+'以内$'));
 if(span){const from=amount(span[1],span[2]);return from?within(from):null}
 if(/^(?:直近|過去|ココ|コノ)?半年(?:間)?$/.test(term)||term==='半年以内')return within(shiftMonths(6));
 const ago=term.match(new RegExp('^(\\d+)'+unit+'前(カラ)?$'));
 if(ago){
  const count=Number(ago[1]);
  if(!Number.isInteger(count)||count<1||count>3650)return null;
  const target=ago[2]==='日'?shiftDays(-count)
   :ago[2]==='週間'?count<=520?shiftDays(-count*7):null
   :ago[2]==='年'?count<=100?shiftMonths(count*12):null
   :count<=1200?shiftMonths(count):null;
  if(!target)return null;
  return ago[3]?row=>row.date>=target:row=>row.date===target;
 }
 return null;
};
// 相対的な金額の検索語（高額／少額／一番高い／一番安い等）。金額の範囲は
// 書けても「高額な支出」「今月一番高い支出」は0件だった。高額は絶対額
// 1万円以上、少額は絶対額1,000円未満とし、一番高い／安い（最高額・
// 最低額・最大・最小も同じ）は表示月の除外済みを除く明細の中で絶対額が
// 最大／最小の明細（同額は全部）とする。費目等と並べた場合はその条件との
// 積集合になる（表示月全体で一番、という意味）。店舗名・メモに同じ語が
// 含まれる明細は従来どおり文字列一致でも拾う。
// キーはかな折りたたみ後の形（高額な→高額ナ、一番高い→一番高イ等）。
const searchRelativeAmountTerm=term=>{
 if(['高額','高額ナ','大キイ','大キナ'].includes(term))return row=>Math.abs(row.amount)>=10000;
 if(['少額','少額ナ','小サイ','小サナ','細カイ','細カナ'].includes(term))return row=>Math.abs(row.amount)<1000;
 const extremes={'一番高イ':1,'最モ高イ':1,'最高額':1,'最大':1,'一番安イ':-1,'最モ安イ':-1,'最低額':-1,'最小':-1};
 if(!Object.hasOwn(extremes,term))return null;
 const amounts=rows.filter(row=>row.date.startsWith(month)&&row.status!=='excluded').map(row=>Math.abs(row.amount));
 if(!amounts.length)return ()=>false;
 const target=extremes[term]>0?Math.max(...amounts):Math.min(...amounts);
 return row=>Math.abs(row.amount)===target;
};
const searchSpecialTerm=term=>Object.hasOwn(searchLabelTerms,term)?searchLabelTerms[term]
 :Object.hasOwn(searchCategoryTerms,term)?searchCategoryTerms[term]:searchMonthTerm(term)??searchEventTerm(term)??searchRecentTerm(term)??searchRelativeTerm(term)??searchWeekTerm(term)??searchPeriodTerm(term)??searchDateBoundTerm(term)??searchDateRangeTerm(term)??searchRangeAmountTerm(term)??searchApproxAmountTerm(term)??searchManAmountTerm(term)??searchRelativeAmountTerm(term);
// OR検索（西友またはサミット／食費、光熱費）。「どちらの店だったか」
// 曖昧な記憶で探す入力が0件だった。「または」「もしくは」「、」「|」の
// どちらかに合えば一致とし、各枝の中では従来どおり空白=AND・除外・
// 範囲等が効く。かな折りたたみ後の形（または→マタハ）で区切る。
// 自然な言い回し（12月の食費／今月の食費／食費の明細／西友で／今月分）
// でも絞れるようにする。空白で区切る検索語しか対応しておらず、助詞で
// つないだ入力はすべて0件だった。「の」は左か右が既知の検索語（月・
// 相対日付・費目・状態等）の場合だけ区切り、「道の駅」のような店舗名は
// 割らない。「明細」等の一般語は落とし、末尾の助詞（で・を・は等）と
// 月の「分」は外す。除外（食費の明細以外）でも同じ展開を使う。
const searchKnownLabels=new Set([...categories.map(([,label])=>foldKana(label)),
 ...categories.map(([,label])=>foldKana(stripMiddleDot(label))),
 ...Object.values(transactionTypes).map(label=>foldKana(label))]);
const searchGenericTerms=new Set(['明細','取引','一覧','リスト','分','全件','全部','スベテ','合計','イクラ','買ツタモノ']);
const searchKnownTerm=term=>searchKnownLabels.has(term)||Boolean(searchSpecialTerm(term));
const expandSearchTerm=term=>{
 if(searchGenericTerms.has(term))return [];
 // 既知の検索語そのものは割らない（20日まで の「まで」を助詞と誤らない）
 if(searchKnownTerm(term))return [term];
 const shishutsu=term.match(/^(.+?)支出$/);
 if(shishutsu&&searchKnownTerm(shishutsu[1]))return expandSearchTerm(shishutsu[1]);
 const bun=term.match(/^(.+?)分$/);
 if(bun&&searchKnownTerm(bun[1]))return expandSearchTerm(bun[1]);
 // 限定（◯◯のみ）は「の」分割より先に判定する。後だと「光熱費のみ」が
 // 「光熱費」と「ミ」に割れて0件、「支出のみ」が「ミ」を含む店だけに
 // なっていた（「◯◯だけ」は従来どおり）。
 const limitOnly=term.match(/^(.{2,}?)ノミ$/);
 if(limitOnly)return expandSearchTerm(limitOnly[1]);
 const no=term.match(/^(.+?)ノ(.+)$/);
 if(no&&(searchKnownTerm(no[1])||searchKnownTerm(no[2])||searchGenericTerms.has(no[2])))
  return [...expandSearchTerm(no[1]),...expandSearchTerm(no[2])];
 // 限定の言い回し（食費だけ／西友のみ／未分類だけ）もその語で絞る
 // 質問・依頼の言い回し（食費はいくら／食費を見せて／西友で買ったもの）も
 // その語で絞る。検索語だけ対応で、自然な聞き方はすべて0件だった。
 // 「いくら使った」のような一般語だけの入力は全件表示にする。
 if(/^イクラ(?:使ツタ|カカツタ|デスカ)?[？?]?$/.test(term))return [];
 const question=term.match(/^(.{2,}?)(?:ハイクラ(?:デスカ|デス)?|イクラ(?:デスカ|デス)?|ヲ(?:見セテ|ミセテ|探シテ|サガシテ|表示シテ|教エテ|出シテ)(?:クダサイ)?|デ買ツタモノ|買ツタモノ|ツテ(?:何|ナニ)?|デスカ|(?:ハ|ガ)?[？?])$/);
 if(question)return expandSearchTerm(question[1]);
 const limit=term.match(/^(.{2,}?)(?:ダケ|ノミ)$/);
 if(limit)return expandSearchTerm(limit[1]);
 const particle=term.match(/^(.{2,}?)(?:デ|ヲ|ハ|ガ|ニ|モ|ノ)$/);
 if(particle)return expandSearchTerm(particle[1]);
 return [term];
};
const kanaSearchBranchPredicate=folded=>{
 const allTerms=String(folded??'').normalize('NFKC').trim().split(/\s+/).filter(Boolean);
 const negatedBases=allTerms.map(searchNegatedBase);
 const terms=allTerms.filter((term,index)=>!negatedBases[index]).flatMap(expandSearchTerm);
 const negatedGroups=negatedBases.filter(Boolean).map(expandSearchTerm);
 // 除外の列挙（食費と光熱費以外）は列挙した全部を除く
 const negatedPredicates=negatedGroups.map(group=>kanaSearchPredicate(group.join(' ')));
 const specialTerms=terms.map(searchSpecialTerm);
 const labelTerms=terms.filter((term,index)=>specialTerms[index]);
 const labelPredicates=specialTerms.filter(Boolean);
 const restTerms=terms.filter((term,index)=>!specialTerms[index]);
 const predicate=ledgerSearchPredicate(restTerms.join(' '));
 const supplemented=restTerms.length>1&&restTerms.some(term=>bareAmountTerm.test(term))&&restTerms.some(term=>!bareAmountTerm.test(term))
  ?ledgerSearchPredicate(restTerms.map(term=>bareAmountTerm.test(term)?term+'円':term).join(' ')):null;
 const strippedTerms=restTerms.map(stripMiddleDot);
 const stripped=restTerms.length?ledgerSearchPredicate(strippedTerms.join(' ')):null;
 const strippedSupplemented=restTerms.length>1&&restTerms.some(term=>bareAmountTerm.test(term))&&restTerms.some(term=>!bareAmountTerm.test(term))
  ?ledgerSearchPredicate(strippedTerms.map(term=>bareAmountTerm.test(term)?term+'円':term).join(' ')):null;
 const labelWordPredicates=labelTerms.map(searchLabelWordPredicate);
 // 店舗名・メモ中の空白（銀行通知の「テスト 店」等）を省いて入力されても
 // 見つかるようにする。元の述語とORで重ね、従来の一致は落とさない。
 const stripSpace=value=>String(value??'').replace(/\s+/g,'');
 return row=>{const view={...row,store:foldKana(row.store),note:foldKana(row.note??'')};
  const strippedView={...view,store:stripMiddleDot(view.store),note:stripMiddleDot(view.note)};
  const compactView={...strippedView,store:stripSpace(strippedView.store),note:stripSpace(strippedView.note)};
  if(!(predicate(view)||Boolean(supplemented&&supplemented(view))||Boolean(stripped&&stripped(strippedView))||Boolean(strippedSupplemented&&strippedSupplemented(strippedView))||Boolean(stripped&&stripped(compactView))||Boolean(strippedSupplemented&&strippedSupplemented(compactView))))return false;
  if(!labelPredicates.every((special,index)=>special(row)||labelWordPredicates[index](view)))return false;
  // 除外語は、費目・店舗・状態・金額範囲など通常の一致の否定として扱う
  // （助詞付きの除外は展開した語すべてに合う明細を除く）
  return negatedPredicates.every(predicate=>!predicate(row))};
};
const kanaSearchPredicate=query=>{
 // 列挙の言い回し（食費と光熱費／西友かサミット／食費＆光熱費）も
 // どちらかに合う明細を探せるようにする。「または」「、」だけ対応で、
 // 自然な列挙は0件だった。「と」「か」は店舗名にも含まれるため元の
 // 入力も候補として残し、既知の検索語（クレジットカード等）や除外・
 // 空白を含む入力は割らない。
 const branches=foldKana(query).split(/マタハ|モシクハ|、|\||&|\+/).map(branch=>branch.trim()).filter(Boolean);
 if(!branches.length)return String(query??'').trim()?()=>false:kanaSearchBranchPredicate('');
 const predicates=branches.map(branch=>{
  const alternatives=[branch];
  if(!/\s/.test(branch)&&!branch.endsWith('以外')&&!/^[-−]/.test(branch)&&!searchKnownTerm(branch)){
   // 「テストテン」のようなカナの店舗名は割らない。直前が漢字か、
   // 後ろが既知の検索語の場合だけ列挙として割る
   const parts=[];let start=0;
   for(let i=1;i<branch.length-1;i++){
    if(!'トカ'.includes(branch[i]))continue;
    if(!/[一-龥々]/.test(branch[i-1])&&!searchKnownTerm(branch.slice(i+1)))continue;
    parts.push(branch.slice(start,i));start=i+1;
   }
   parts.push(branch.slice(start));
   if(parts.length>=2&&parts.every(part=>part.length>=2))alternatives.push(...parts);
  }
  const branchPredicates=alternatives.map(kanaSearchBranchPredicate);
  return row=>branchPredicates.some(predicate=>predicate(row));
 });
 return row=>predicates.some(predicate=>predicate(row));
};
const matchesKanaSearch=(row,query)=>kanaSearchPredicate(query)(row);
const reviewReasons=[['','すべて'],['unknown','未分類あり'],['duplicate','重複候補'],['mailManual','メール・手入力の重複候補']];
// 要確認は人の判断が要るものだけ。分類済み・重複なしの未確定明細は要確認に数えない（月末照合で確認する）。
const needsReview=row=>Boolean(row.parts.unknown)||matching(row).length>0;
let entryCopyDraft=null,entryCopyNotice='';
// Set only when the user navigates into a brand-new entry, so render()
// can focus the amount once without stealing focus on snapshot re-renders,
// existing-entry edits, or browser back/forward restoration.
let entryAmountFocusPending=false;
// 要確認は表示月だけを数えるため、月が替わると前月分がホーム・未処理から
// 見えなくなる。取得済み範囲の他月分を別枠で知らせ、最古の月へ直接移動できる
// ようにする（表示月の件数・未処理合計の定義は変えない）。
function otherMonthReviewNotice(){
 const others=rows.filter(row=>row.status!=='excluded'&&!row.date.startsWith(month)&&needsReview(row));
 if(!others.length)return '';
 const oldest=others.map(row=>row.date.slice(0,7)).sort()[0];
 return '<p class="small warn" role="status">表示月以外にも要確認 '+others.length+'件あります（最古：'+monthLabel(oldest)+'・取得済みの範囲）。月が替わっても残り、表示月の要確認件数には含めていません。</p><button type="button" data-other-month-review="'+oldest+'">'+monthLabel(oldest)+'の要確認を確認</button>';
}
function reviewMatches(row,reason){return reason==='pending'?row.status==='pending':reason==='unknown'?Boolean(row.parts.unknown):reason==='duplicate'?matching(row).length>0:reason==='mailManual'?hasMailManualCandidate(row,matching(row)):true}
let layoutOwner=null,layout=normalizeLayout(null),layoutNotice='';
let categoryView='bar';
const paymentMemoryKey=()=>'futari-payment-method-v1:'+(demo?'demo':user?.uid)+':'+mode;
function lastPaymentMethod(){try{return rememberedPaymentMethod(localStorage.getItem(paymentMemoryKey()))}catch{return null}}
function rememberPaymentMethod(value){const method=rememberedPaymentMethod(value);try{if(method)localStorage.setItem(paymentMemoryKey(),method);else localStorage.removeItem(paymentMemoryKey())}catch{}}
function loadLayout(){
 if(layoutOwner===user?.uid)return;
 layoutOwner=user?.uid;layoutNotice='';layout=normalizeLayout(null);categoryView='bar';
 try{if(!demo&&localStorage.getItem('futari-chart-v1:'+layoutOwner)==='donut')categoryView='donut'}catch{}
 try{layout=normalizeLayout(JSON.parse(localStorage.getItem('futari-layout-v1:'+layoutOwner)))}catch{}
}
function applyLayout(next,notice='この端末の表示順を保存しました。'){
 layout=normalizeLayout(next);
 try{localStorage.setItem('futari-layout-v1:'+layoutOwner,JSON.stringify(layout));layoutNotice=notice}catch{layoutNotice='端末に保存できないため、今回の表示だけ変更しました。'}
 reorderLayout();wireLayout();
}
function reorderLayout(){
 // Moving a node with append() drops keyboard focus, so only move when the
 // order actually differs (tab/household switches re-render every time).
 const tabs=layout.tabs.map(id=>nav.querySelector('[data-tab="'+id+'"]')).filter(Boolean);
 if(tabs.some((node,index)=>nav.children[index]!==node))for(const node of tabs)nav.append(node);
 if(tab==='home'&&mode!=='visible'){
  const sections=layout.home.map(id=>app.querySelector('[data-home-section="'+id+'"]')).filter(Boolean);
  const current=[...app.querySelectorAll('[data-home-section]')];
  if(sections.length!==current.length||sections.some((node,index)=>current[index]!==node))
   for(const node of sections)app.append(node);
 }
}
function wireLayout(){
 const panel=$('#layoutOptions');if(!panel)return;
 panel.innerHTML=[['tabs','下部タブ',layoutTabs],['home','ホームの表示順',layoutHome]].map(([group,title,labels])=>'<section><h3>'+title+'</h3><ol class="layout-order">'+layout[group].map((id,index)=>'<li><span>'+labels[id]+'</span><button type="button" data-layout="'+group+'" data-key="'+id+'" data-direction="-1" aria-label="'+labels[id]+'を上へ" '+(index===0?'disabled':'')+'>↑</button><button type="button" data-layout="'+group+'" data-key="'+id+'" data-direction="1" aria-label="'+labels[id]+'を下へ" '+(index===layout[group].length-1?'disabled':'')+'>↓</button></li>').join('')+'</ol></section>').join('')+'<button type="button" id="resetLayout">表示順を初期状態に戻す</button><p role="status" class="small">'+esc(layoutNotice)+'</p>';
 // wireLayout rebuilds the panel, so return focus to the same move button
 // (or the opposite direction once the item reaches an end) instead of
 // dropping keyboard users back to the top of the page after every move.
 panel.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{if(saving)return;const group=b.dataset.layout,key=b.dataset.key,direction=Number(b.dataset.direction);const labels=group==='tabs'?layoutTabs:layoutHome;const next=moveLayoutItem(layout[group],key,direction);applyLayout({...layout,[group]:next},'「'+labels[key]+'」を'+(next.indexOf(key)+1)+'番目（全'+next.length+'件）に移動し、この端末の表示順を保存しました。');const same=panel.querySelector('[data-layout="'+group+'"][data-key="'+key+'"][data-direction="'+direction+'"]');const opposite=panel.querySelector('[data-layout="'+group+'"][data-key="'+key+'"][data-direction="'+(-direction)+'"]');(same&&!same.disabled?same:opposite)?.focus({preventScroll:true})});
 panel.querySelector('#resetLayout').onclick=()=>{if(saving)return;applyLayout(normalizeLayout(null),'表示順を初期状態に戻し、この端末に保存しました。');panel.querySelector('#resetLayout')?.focus({preventScroll:true})};
}

// A recurring setting is not a calendar date until a year and month are selected.
function fixedScheduleLabel(p){
 if(p.cycle!=='annual')return `毎月${p.day}日予定${p.day>28?'（短い月は月末）':''}`;
 const maxDays=[31,29,31,30,31,30,31,31,30,31,30,31][p.paymentMonth-1];
 if(p.day>maxDays)return `${p.paymentMonth}月末予定（${p.day}日設定）`;
 if(p.paymentMonth===2&&p.day===29)return '2月末予定（29日設定）';
 return `${p.paymentMonth}月${p.day}日予定`;
}
// Preserve the landing through a delayed snapshot only while the user is still there.
function fixedFieldsUnchanged(previous,next){
 if(!previous)return false;
 const annual=next.cycle==='annual';
 return annual===(previous.cycle==='annual')&&(!annual||previous.paymentMonth===next.paymentMonth)
  &&['name','amount','day','category','active'].every(key=>previous[key]===next[key])&&previous.activePeriods===next.activePeriods;
}
function finishFixedEdit(id,active,noticeText=null,historyMode='replace'){
 fixedEdit=null;
 fixedLanding={id,active,mode,month,uid:user.uid,focused:null};
 fixedNotice=noticeText?{text:noticeText,mode,month,uid:user.uid}:null;
 render();
 // After saving/deleting, replace the form's history entry so back does
 // not reopen the finished form. Cancelling pushes, like other in-app
 // back buttons, so back returns to the form that was left.
 if(historyMode==='push')pushHistory();else replaceHistory();
}
function prepareFixedLanding(){
 if(!fixedLanding)return;
 const landing=fixedLanding;
 if(tab!=='fixed'||fixedEdit!==null||mode!==landing.mode||month!==landing.month||
    user?.uid!==landing.uid||landing.focused&&document.activeElement!==landing.focused)fixedLanding=null;
}
function restoreFixedLanding(){
 const landing=fixedLanding;
 if(!landing)return;
 const row=landing.id&&app.querySelector('[data-fixed="'+CSS.escape(landing.id)+'"]');
 const section=row?.closest('.fixed-inactive');
 const matchingRow=row&&(landing.active===undefined||landing.active===!section)?row:null;
 const target=matchingRow??(landing.id&&landing.active===false?$('.fixed-inactive summary'):$('#fixedNew'))??app.querySelector('h1');
 if(!target)return;
 if(matchingRow&&section)section.open=true;
 if(target.tagName==='H1')target.tabIndex=-1;
 target.focus({preventScroll:true});
 const rect=target.getBoundingClientRect();
 if(rect.top<(document.querySelector('header')?.getBoundingClientRect().bottom??0)||rect.bottom>window.innerHeight){
  target.scrollIntoView({block:'center'});
 }
 landing.focused=target;
}
// After editing an entry from the review queue, land back on the queue
// (same row, else the next remaining row) instead of the top of the
// review tab, so repeated classification does not lose its place.
// The landing survives a delayed snapshot only while the user stays put.
function prepareEntryReviewLanding(){
 if(!entryReviewLanding)return;
 const landing=entryReviewLanding;
 if(tab!=='review'||mode!==landing.mode||month!==landing.month||
    user?.uid!==landing.uid||landing.focused&&document.activeElement!==landing.focused)entryReviewLanding=null;
}
function restoreEntryReviewLanding(){
 const landing=entryReviewLanding;
 if(!landing)return;
 const queue=$('#reviewQueue');if(!queue)return;
 const rows=[...queue.querySelectorAll('[data-edit]')];
 const at=landing.order.indexOf(landing.id);
 const ids=[landing.id,...landing.order.slice(at+1),...landing.order.slice(0,Math.max(at,0)).reverse()];
 let target=null;
 for(const id of ids){target=rows.find(row=>row.dataset.edit===id);if(target)break}
 target=target?(app.querySelector('[data-quick-category="'+CSS.escape(target.dataset.edit)+'"]')??target):($('#reviewFilter')??$('#reviewQueueTitle'));
 if(!target)return;
 target.focus({preventScroll:true});
 if(!ledgerEntryInView(target))target.scrollIntoView({block:'center'});
 landing.focused=target;
}
// After opening an entry from home's recent list, land back on home (same
// row in the recent list when it is still there) instead of the ledger
// list, matching the fixed-cost return-to-entry behaviour. The landing
// survives a delayed snapshot only while the user stays put.
function prepareEntryHomeLanding(){
 if(!entryHomeLanding)return;
 const landing=entryHomeLanding;
 if(tab!=='home'||mode!==landing.mode||month!==landing.month||
    user?.uid!==landing.uid||landing.focused&&document.activeElement!==landing.focused)entryHomeLanding=null;
}
function restoreEntryHomeLanding(){
 const landing=entryHomeLanding;
 if(!landing)return;
 const recent=app.querySelector('[data-home-section="recent"]');if(!recent)return;
 const target=recent.querySelector('[data-edit="'+CSS.escape(landing.id)+'"]')??recent.querySelector('h2');
 if(!target)return;
 if(target.tagName==='H2')target.tabIndex=-1;
 target.focus({preventScroll:true});
 if(!ledgerEntryInView(target))target.scrollIntoView({block:'center'});
 landing.focused=target;
}
function fixedPlans(){
 if(annualLive&&(tab==='fixed'||tab==='home'&&liveFixed))return liveFixed?.status==='ready'?liveFixed.plans:[];
 return mode==='personal'?personalFixed:sharedFixed;
}
function liveFixedStore(scope,uid,extra=()=>true){
 return recurringFixedStore(api,db,{scope,uid,isCurrent:()=>user?.uid===uid&&auth.currentUser?.uid===uid&&mode===scope&&extra()});
}
function ensureLiveFixed(requestHome=false){
 if(!annualLive||!(tab==='fixed'||requestHome&&tab==='home')||!user||mode==='visible')return;
 const scope=mode,uid=user.uid,screen=tab;
 if(liveFixed?.scope===scope&&liveFixed?.uid===uid)return;
 const request={scope,uid,status:'loading'};liveFixed=request;
 const isCurrent=()=>liveFixed===request&&tab===screen;
 void liveFixedStore(scope,uid,isCurrent).load().then(({monthly,annual})=>{
  if(!isCurrent()||user?.uid!==uid||mode!==scope)return;
  Object.assign(request,{status:'ready',plans:[...monthly,...annual]});render();
 }).catch(err=>{
  if(!isCurrent()||user?.uid!==uid||mode!==scope)return;
  request.status='error';request.issue=recurringFixedReadFailure(err);render();
 });
}
function fixedReadFailureMessage(issue,editing=false){
 const next=issue==='schema'?fixedSchemaGuidance:issue==='access'?'アクセス権限を確認してから再試行してください。':'通信状況を確認し、時間をおいて再試行してください。';
 return '月払い・年払いの固定費を取得できません。取得できた分だけで'+(editing?'集計・編集は行いません。':'集計しません。')+next;
}
function draftSignature(){
 const form=$('#entry')||$('#fixedForm')||$('#budget');if(!form)return null;
 return JSON.stringify([...form.querySelectorAll('input,select,textarea')].map(el=>{
  // Compare only fields whose persisted values are trimmed on save.
  const trimmed=form.id==='fixedForm'&&el.name==='name'||form.id==='entry'&&['store','note'].includes(el.name);
  const value=trimmed?el.value.trim():el.value;
  return [el.name||el.id,el.type==='file'?[...el.files].map(f=>[f.name,f.size,f.lastModified]):el.type==='checkbox'||el.type==='radio'?el.checked:value];
 }));
}
// Keep inputs and draft values intact while an asynchronous save is pending.
function lockPendingForm(form){const status=document.createElement('p');status.className='small';status.setAttribute('role','status');status.textContent='保存処理中です。';form.before(status);form.inert=true;form.setAttribute('aria-busy','true');return ()=>{form.inert=false;form.removeAttribute('aria-busy');status.remove()}}
function balanceReviewDraftDirty(except=null){return [...document.querySelectorAll('#balanceReadResult [data-balance-dirty="true"]')].some(node=>node!==except)}
function otherBalanceDraftWarning(except=null){return balanceReviewDraftDirty(except)?' 他の未保存の残高照合の選択は破棄されます。':''}
function hasDraft(){return draftBaseline!==null&&draftSignature()!==draftBaseline||Boolean(ocrController)||bankDraftDirty()||Boolean($('#baselineForm')?.dataset.dirty==='true')||balanceReviewDraftDirty()}
let draftNoticeObserver=null,lastDraftField=null;
app.addEventListener('input',event=>{
 const field=event.target;
 if(field.matches('input:not([type="file"]),select,textarea')&&field.closest('#entry,#fixedForm,#budget'))lastDraftField=field;
});
function resumeDraft(){
 clearDraftLeaveNotice();
 const field=lastDraftField;
 if(saving||!field||!app.contains(field)||field.matches(':disabled')||field.closest('[inert]'))return;
 // Respect the user's choice to hide draft details, especially receipt text.
 const closed=field.closest('details:not([open])');
 const target=closed?closed.querySelector(':scope > summary'):field;
 if(!target?.getClientRects().length)return;
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'center',inline:'nearest'});
}
function clearDraftLeaveNotice(){draftNoticeObserver?.disconnect();draftNoticeObserver=null;$('#draftLeaveNotice')?.remove();app.style.removeProperty('--draft-notice-space');}
function refreshDraftLeaveNotice(){if($('#draftLeaveNotice')&&!hasDraft())clearDraftLeaveNotice()}
for(const event of ['input','change','click'])app.addEventListener(event,()=>{if($('#draftLeaveNotice'))queueMicrotask(refreshDraftLeaveNotice)});
function showDraftLeaveNotice(reason){
 clearDraftLeaveNotice();
 const notice=document.createElement('div');notice.id='draftLeaveNotice';notice.className='draft-leave-notice';
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent=reason||'未保存の入力があるため移動しませんでした。保存するか、もう一度同じ操作をして、確認で破棄を選んでください。';
 const close=document.createElement('button');close.type='button';close.textContent='閉じる';close.addEventListener('click',resumeDraft);
 notice.append(status,close);document.body.append(notice);
 const measure=()=>{if(!notice.isConnected)return;notice.style.bottom=(nav.hidden?0:nav.getBoundingClientRect().height)+'px';app.style.setProperty('--draft-notice-space',Math.ceil(notice.getBoundingClientRect().height)+16+'px')};
 measure();draftNoticeObserver=new ResizeObserver(measure);draftNoticeObserver.observe(notice);draftNoticeObserver.observe(nav);
}
// Existing transaction detail: explicit in-app choice, bound to the original form and destination.
function showEntryLeaveConfirmation(onDiscard){
 if($('#entryLeaveDialog'))return;
 const form=$('#entry'),scope=mode,uid=user?.uid,id=edit,origin=tab;
 if(!form||!uid||!id||origin!=='add'){showDraftLeaveNotice('編集状態を確認できないため移動を中止しました。現在の明細を確認してください。');return;}
 let signature=draftSignature(),controller=ocrController;
 const dialog=document.createElement('dialog');dialog.id='entryLeaveDialog';dialog.className='entry-leave-dialog';dialog.setAttribute('aria-labelledby','entryLeaveTitle');
 const title=document.createElement('h2');title.id='entryLeaveTitle';title.textContent='未保存の入力内容があります';
 const message=document.createElement('p');message.setAttribute('role','status');message.textContent='入力を破棄して移動するか、編集を続けるかを選んでください。';
 const keep=document.createElement('button'),discard=document.createElement('button');keep.type=discard.type='button';keep.textContent='編集を続ける';discard.textContent='破棄して移動';keep.className='primary';
 const current=()=>dialog.isConnected&&form.isConnected&&user?.uid===uid&&mode===scope&&tab===origin&&edit===id&&!saving;
 const close=()=>{if(dialog.open)dialog.close();dialog.remove()};
 keep.onclick=()=>{close();resumeDraft()};
 dialog.oncancel=event=>{event.preventDefault();keep.click()};
 discard.onclick=()=>{
  if(!current()){close();showDraftLeaveNotice('確認中に操作対象が変わったため移動を中止しました。現在の画面を確認してください。');return}
  if(signature!==draftSignature()||controller!==ocrController){signature=draftSignature();controller=ocrController;message.textContent='確認中に入力または読み取りの状態が変わりました。破棄して移動する場合は、もう一度選んでください。';keep.focus();return}
  close();clearDraftLeaveNotice();onDiscard();
 };
 dialog.append(title,message,keep,discard);app.append(dialog);dialog.showModal();keep.focus();
}
function mayLeaveDraft(onDiscard){if(!hasDraft()){clearDraftLeaveNotice();return true}if(onDiscard&&tab==='add'&&edit&&$('#entry')){showEntryLeaveConfirmation(onDiscard);return false}if(confirm('未保存の入力内容があります。破棄して移動しますか？')){clearDraftLeaveNotice();return true}showDraftLeaveNotice();return false}
window.addEventListener('beforeunload',event=>{if(hasDraft()){event.preventDefault();event.returnValue=''}});
let sharingAllPrivate=false,shareAllPrivateNotice='';
function privatePersonalRows(){return personalRows.filter(r=>r.ownerUid===user?.uid&&r.visibility!=='shared')}
async function shareAllPrivate(){
 if(sharingAllPrivate||saving||mode!=='personal'||(!demo&&personalStatus!=='ready'))return;
 const uid=user?.uid,targets=privatePersonalRows();
 if(!uid||!targets.length)return;
 if(!confirm('本人のみの個人明細 '+targets.length+'件をすべて共有相手にも表示しますか？\n店名・金額・日付・取引区分・支払い方法・費目・メモが相手に見えるようになります。共有しても共用家計には計上しません。後で明細ごとに本人のみへ戻せますが、相手が保存済みのコピーは回収できません。'))return;
 sharingAllPrivate=true;shareAllPrivateNotice='';render();
 try{
  if(demo){const ids=new Set(targets.map(r=>r.id));personalRows=personalRows.map(r=>ids.has(r.id)?{...r,visibility:'shared'}:r);selectData()}
  else{
   for(let i=0;i<targets.length;i+=400){
    if(user?.uid!==uid||mode!=='personal')throw Error('家計の切替を確認してください。');
    const batch=api.writeBatch(db);
    for(const row of targets.slice(i,i+400))batch.update(api.doc(db,'personalTransactions',row.id),{visibility:'shared',updatedBy:uid,updatedAt:api.serverTimestamp()});
    await batch.commit();
   }
  }
  shareAllPrivateNotice=targets.length+'件を共有しました。相手の「相手の共有明細」に表示されます。';
 }catch(error){
  shareAllPrivateNotice='共有できませんでした。通信を確認して、残っている件数で再試行してください。'+(error?.code?'（'+error.code+'）':'');
 }finally{sharingAllPrivate=false;render()}
}
function shareAllPrivateBanner(){
 if(mode!=='personal'||!['home','list','review'].includes(tab))return '';
 const count=privatePersonalRows().length;
 const notice=shareAllPrivateNotice?'<p role="status">'+esc(shareAllPrivateNotice)+'</p>':'';
 if(!count)return notice?'<section class="card notice">'+notice+'</section>':'';
 return '<section class="card notice"><h2>本人のみの個人明細が'+count+'件あります</h2><p class="small">すべて共有相手にも表示できます。共有しても共用家計には計上しません。今後の個人明細は初期設定で共有され、非公開にしたい明細だけ「本人のみ」を選んでください。</p>'+notice+'<button type="button" id="shareAllPrivate" class="primary" '+(sharingAllPrivate?'disabled':'')+'>'+(sharingAllPrivate?'共有中…':count+'件をすべて共有する')+'</button></section>';
}
function modeBar(){return (demo?'<p class="small" data-review-build>ビルド元：'+esc(buildRevision||'開発・識別子なし')+'</p>':'')+'<section class="ledger-switch" aria-label="家計の切替">'+[['shared','共用家計'],['personal','個人家計'],['visible','相手の共有明細']].map(([k,n])=>'<button type="button" data-mode="'+k+'" aria-pressed="'+(mode===k)+'">'+n+'</button>').join('')+'</section>'+shareAllPrivateBanner()}
function wireMode(){app.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>changeMode(b.dataset.mode));const shareAll=$('#shareAllPrivate');if(shareAll)shareAll.onclick=()=>void shareAllPrivate()}
// The mode buttons live inside the re-rendered app, so a keyboard switch (or a
// delayed snapshot while one is focused) would drop focus to <body>.
function restoreModeFocus(modeFocus){
 if(!modeFocus)return;
 app.querySelector('[data-mode="'+modeFocus+'"]')?.focus({preventScroll:true});
}
function changeMode(next,confirmed=false,landingTab=null){if(saving||mode===next)return;if(!confirmed&&!mayLeaveDraft(()=>changeMode(next,true,landingTab)))return;if(next==='visible')visibleReturnMode=mode==='personal'?'personal':'shared';const keep=mode!=='visible'&&next!=='visible'&&['list','review','fixed'].includes(tab);closeVisible();closePersonal();shareAllPrivateNotice='';liveFixed=null;fixedNotice=null;entryExclusionNotice=null;entryEditLanding=null;newEntryReceipt=null;quickReviewUndo=null;quickReviewMessage='';entryCopyDraft=null;entryCopyNotice='';lastBankReview=null;entryAmountFocusPending=landingTab==='add'&&!applyingHistory;mode=next;if(landingTab){tab=landingTab;entryReturn='list';entryReading=false}else if(!keep)tab='home';edit=null;fixedEdit=null;filter='';statusFilter='';search='';reviewFilter='';selectData();if(mode==='visible')openVisible();if(mode==='personal')openPersonal();if(!demo&&mode==='shared'&&loadedSharedYear!==month.slice(0,4))loadSharedYear?.();else render();window.scrollTo(0,0);pushHistory()}
function changeTab(t,id=null,confirmed=false,editing=false){
 if(mode==='visible'){if(id===null&&['home','list','add','review'].includes(t))changeMode(visibleReturnMode,confirmed,t);return}
 if(saving||(t===tab&&id===edit)||(!confirmed&&!mayLeaveDraft(()=>changeTab(t,id,true,editing))))return;
 const returning=(t==='list'&&entryReturn==='list'||t==='home'&&entryReturn==='home')&&tab==='add'&&edit?current().find(row=>row.id===edit):null;
 const landing=returning&&t==='list'?{scope:mode,uid:user.uid,month,date:returning.date,id:returning.id,anchor:null}:null;
 const homeLanding=returning&&t==='home'?{id:returning.id,mode,month,uid:user.uid,focused:null}:null;
 if(t==='add'){const source=tab==='add'?entryReturn:tab;entryReturn=id&&['review','fixed','home'].includes(source)?source:'list'}if(t==='fixed'&&tab!=='fixed'&&!(tab==='add'&&entryReturn==='fixed'))fixedReturn=tab==='home'?'home':'review';
 if(t!==tab){if(!privatePersonalRows().length)shareAllPrivateNotice='';liveFixed=null;entryExclusionNotice=null;entryEditLanding=landing;entryHomeLanding=homeLanding;newEntryReceipt=null;quickReviewUndo=null;quickReviewMessage=''}
 fixedEdit=null;if(t!=='fixed')fixedNotice=null;entryAmountFocusPending=t==='add'&&id===null&&!applyingHistory;tab=t;edit=id;entryReading=t==='add'&&id!==null&&!editing;render();if(!landing&&!homeLanding)window.scrollTo(0,0);pushHistory()
}
// Browser back/forward support. Every in-app screen change pushes a small
// navigation snapshot (see history-navigation.mjs) so the browser or phone
// back button returns to the previous screen instead of leaving the app.
// The URL never changes, so demo parameters keep working. Restoring a
// snapshot reuses changeMode/changeTab/changeMonth, which keeps the draft
// guard, data loading, and landing-focus behaviour identical to tapping.
let historyReady=false,applyingHistory=false;
const navSnapshot=()=>makeNavState({mode,tab,edit,fixedEdit,month,entryReturn,fixedReturn});
function pushHistory(){
 if(!historyReady||applyingHistory)return;
 const next=navSnapshot();
 if(sameNavState(next,parseNavState(history.state)))return;
 history.pushState(next,'',location.pathname+location.search);
}
function replaceHistory(){
 if(!historyReady||applyingHistory)return;
 history.replaceState(navSnapshot(),'',location.pathname+location.search);
}
function initHistory(){
 historyReady=true;
 history.replaceState(navSnapshot(),'',location.pathname+location.search);
}
function applyHistory(target){
 applyingHistory=true;
 try{
  if(target.mode!==mode)changeMode(target.mode,true,target.mode==='visible'?null:target.tab);
  if(target.month&&target.month!==month)changeMonth(target.month,{confirmed:true});
  if(target.mode==='visible'){tab=target.tab;edit=null;fixedEdit=null;render()}
  else if(tab!==target.tab||edit!==target.edit)changeTab(target.tab,target.edit,true);
  entryReturn=target.entryReturn;fixedReturn=target.fixedReturn;
  if(fixedEdit!==target.fixedEdit){fixedEdit=target.fixedEdit;render();window.scrollTo(0,0)}
 }finally{applyingHistory=false}
 focusScreenHeadingIfDropped();
}
window.addEventListener('popstate',event=>{
 const target=parseNavState(event.state);
 if(!target||!user)return;
 // Back while the leave-confirmation dialog is open only closes it.
 const dialog=$('#entryLeaveDialog');
 if(dialog){dialog.querySelector('button')?.click();pushHistory();return}
 // Never abandon a save in flight; stay on the current screen.
 if(saving){pushHistory();return}
 if(hasDraft()){
  // Same guard as tapping another tab: dialog/confirm decides. The pop
  // already happened, so re-push the current screen while waiting; on
  // discard, replace that entry with the target instead of pushing again.
  const confirmed=mayLeaveDraft(()=>{applyHistory(target);replaceHistory()});
  if(!confirmed)pushHistory();
  else applyHistory(target);
  return;
 }
 applyHistory(target);
});
// Runs at the end of render(), which only completes once every collection
// (including the switched display year) has synced. Opens the unreflected
// row the user asked for, or explains that it is gone.
function openPendingBalanceEntry(){
 const pending=pendingBalanceEntry;if(!pending)return;
 pendingBalanceEntry=null;
 if(saving||mode!=='shared'||user?.uid!==pending.uid||month!==pending.month||tab!=='review')return;
 if(rows.some(row=>row.id===pending.id)){changeTab('add',pending.id);focusScreenHeadingIfDropped();return}
 const status=$('#balanceReadStatus');
 if(status){status.textContent='表示年を切り替えましたが、この明細は見つかりませんでした。削除された可能性があります。推定残高を取得し直してください。';status.tabIndex=-1;status.focus({preventScroll:true});status.scrollIntoView({block:'center'})}
}
// In-page transitions (data-go buttons, entry rows) rebuild #app, so the
// pressed button disappears and keyboard focus falls back to <body>.
// Land on the new screen's heading instead, unless a landing mechanism
// (return-to-row, queue landing, ...) already placed focus somewhere.
function focusScreenHeadingIfDropped(){
 if(document.activeElement&&document.activeElement!==document.body)return;
 const target=app.querySelector('h1')??$('#month');
 if(!target)return;
 if(target.tagName==='H1')target.tabIndex=-1;
 target.focus({preventScroll:true});
}
// 未来日の明細は日付だけでは済んだ支出と見分けにくいため、行にも
// 「未来日」と明示する（ホームの最近の取引・明細・要確認で共通）。
function item(r){
 let cs=categories.filter(([k])=>r.parts[k]).map(c=>c[1]).join('・');
 const dupCandidates=matching(r);
 // In the review queue, show who the duplicate candidate is so the pair can be
 // compared without opening both entries. Display only; judgement stays manual.
 const dupSummary=tab==='review'&&dupCandidates.length
  ?dupCandidates.slice(0,2).map(c=>{
     const ccs=categories.filter(([k])=>c.parts[k]).map(x=>x[1]).join('・');
     return '<small class="duplicate-candidate">候補：'+esc(c.date)+' ／ '+esc(c.store)+' ／ '+yen(c.amount)+' ／ '+esc(srcNames[c.source])+' ・ '+esc(stateNames[c.status])+(ccs?' ・ '+esc(ccs):'')+'</small>';
    }).join('')+(dupCandidates.length>2?'<small class="duplicate-candidate">ほか候補 '+(dupCandidates.length-2)+'件（明細を開くと全件表示）</small>':'')
  :'';
 // メモ本文で検索に当たっても行にメモがなく、一致した理由が見えなかった。
 // メモがある明細だけ行にも表示する（長文は冒頭のみで、全文は明細を開く）。
 const noteText=String(r.note??'').trim().replace(/\s+/g,' ');
 const noteLine=noteText?'<small class="item-note">メモ：'+esc(noteText.length>80?noteText.slice(0,80)+'…（明細を開くと全文）':noteText)+'</small>':'';
 return `<button type="button" class="item" data-edit="${esc(r.id)}"><span class="icon">${r.source==='mail'?'¥':'＋'}</span><span class="grow"><strong>${esc(r.store)}</strong><small>${esc(r.date)} ・ ${esc(transactionTypes[transactionType(r)])}${cs?' ・ '+esc(cs):''}</small><small>${srcNames[r.source]} ・ ${stateNames[r.status]}${r.date>today()?' ・ 未来日':''}${mode==='personal'?' ・ '+(r.visibility==='shared'?'共有中':'本人のみ'):contributorLabel(r,user.uid)?' ・ 拠出者：'+contributorLabel(r,user.uid):''}${hasMailManualCandidate(r,dupCandidates)?' ・ メール・手入力の重複候補':dupCandidates.length?' ・ 重複候補':''}</small>${noteLine}${dupSummary}${tab==='review'&&dupCandidates.length?'<small>'+esc(duplicateExpenseImpact(r,month))+'</small>':''}</span><span class="num transaction-amount">${yen(r.amount)}</span><span aria-hidden="true">›</span></button>`;
}
function duplicateDetails(row){
 const parts=categories.filter(([key])=>row.parts[key]).map(([key,label])=>label+' '+yen(row.parts[key])).join(' ／ ');
 return '<p class="small">'+esc(paymentMethods[row.paymentMethod]??paymentMethods.unknown)+' ／ '+esc(parts||'費目内訳なし')+'</p><p class="small">'+esc(duplicateExpenseImpact(row,month))+'</p>'+(row.note?'<p class="small">メモ：'+esc(row.note)+'</p>':'');
}
function monthPicker(){const currentMonth=today().slice(0,7);return `<div class="month"><button type="button" data-month="${adjacentMonth(month,-1)||''}" ${adjacentMonth(month,-1)?'':'disabled'} aria-label="前月" data-month-action="previous">‹</button><strong>${monthLabel(month)}</strong><input aria-label="表示月" id="month" data-month-action="input" type="month" min="2000-01" max="2099-12" value="${month}"><button type="button" data-month="${adjacentMonth(month,1)||''}" ${adjacentMonth(month,1)?'':'disabled'} aria-label="翌月" data-month-action="next">›</button>${month!==currentMonth?`<button type="button" data-month="${currentMonth}" data-month-action="today">今月に戻る</button>`:''}</div>`}

const bankLabels={incoming:'振込入金',outgoing:'口座出金',debitPlanned:'引落予定',debitFailed:'引落未済',transferReceipt:'振込受付'};
let demoBankRows=null,lastBankReview=null;
function homeBankReviewLabel(){const last=lastBankReview;return last&&last.scope===mode&&last.uid===user?.uid?'銀行通知：前回確認時の未確認候補 '+last.count+'件'+(last.partial?'（全件数不明）':'')+' ／ 最新件数は再確認':'銀行通知：未取得（取引明細とは別集計）'}
function pendingReviewLabel(reviewCount){
 const last=lastBankReview;
 if(!last||last.scope!==mode||last.uid!==user?.uid)return '未処理：表示月の要確認 '+reviewCount+'件 ＋ 銀行通知は未取得（合計は不明）';
 return '未処理 合計 '+(reviewCount+last.count)+'件'+(last.partial?'以上':'')+'（表示月の要確認 '+reviewCount+'件／銀行通知の未確認候補 '+last.count+'件'+(last.partial?'以上・全件数不明':'')+'・取得時点）';
}
function bankDraftDirty(){const f=$('#bankDecision');return Boolean(f&&(f.elements.kind.value||f.elements.store.value||f.elements.confirmed.checked||f.elements.contributorUid?.value||(f.elements.category&&f.elements.category.value!=='unknown')))}
function balanceSection(){
 return balancePanelEnabled?'<section class="card" id="accountBalancePanel" aria-label="口座の推定残高"><h2>口座の推定残高</h2><p class="small">対象は'+(mode==='personal'?'本人の口座':'共用口座')+'1つ。銀行へ接続せず、照合済みの確定入出金のみ反映します（実残高は非保証）。</p><p class="small">'+(balanceDemo?'月末残高の自動予測は未対応です。架空の手入力による条件付き試算のみ利用できます。':'月末残高の予測は未対応です。')+'</p>'+(balanceDemo?'':'<p class="small">初めて使う場合は、「基準残高を設定・見直す」で前日以前の終了残高を登録してください。</p>')+'<button type="button" id="balanceRead">今日の推定残高を取得</button><p id="balanceReadStatus" role="status" class="small">まだ取得していません。</p><div id="balanceReadResult" hidden></div><button type="button" id="baselineOpen">基準残高を設定・見直す</button><div id="baselineEditor"></div>'+(balanceDemo?' <p class="small">デモ：架空の基準残高と明細から計算します。基準残高の変更・照合保存・復旧は無効です。</p>':balanceArchiveSection())+'</section>':'';
}
const balanceBankChangedNotice='銀行通知から取引を登録しました。表示は登録前または登録中の取得結果です。推定残高を取得し直してください。';
const balanceLedgerChangedNotice='同期で明細が変更されました。表示は変更前または変更中の取得結果の可能性があります。推定残高を取得し直してください。';
function markBalanceAfterLedgerSync(scope,previous,next){
 if(mode!==scope||tab!=='review')return;
 const panel=$('#accountBalancePanel'),result=$('#balanceReadResult'),status=$('#balanceReadStatus');
 if(!panel||!result||!status||(result.hidden&&panel.dataset.balanceReading!=='true'))return;
 // Reuse the financial fingerprint: metadata and note-only changes do not
 // affect balance attribution. Only the currently subscribed scope is observed.
 const prior=new Map(previous.map(r=>[r.id,balanceReviewFingerprint(r)]));
 if(previous.length===next.length&&next.every(r=>prior.get(r.id)===balanceReviewFingerprint(r)))return;
 panel.dataset.ledgerRevision=String(Number(panel.dataset.ledgerRevision||0)+1);
 if(!result.hidden&&status.textContent!==balanceBankChangedNotice)status.textContent=balanceLedgerChangedNotice;
}
function markBalanceAfterBankRegistration(){
 const panel=$('#accountBalancePanel'),result=$('#balanceReadResult'),status=$('#balanceReadStatus');
 if(!panel||!result||!status)return;
 panel.dataset.bankRevision=String(Number(panel.dataset.bankRevision||0)+1);
 if(!result.hidden)status.textContent=balanceBankChangedNotice;
}
const balanceSummaryLabel=summary=>summary.status==='partial'?'一部反映した推定残高':'推定残高';
function renderBalanceSummary(result,loaded,asOf){
 const summary=loaded.result;
   const dl=document.createElement('dl');
   for(const [label,value] of [[balanceSummaryLabel(summary),yen(summary.estimatedBalance)],['基準日',loaded.context.baseline.date],['基準残高',yen(loaded.context.baseline.balance)],['集計日',asOf],['確定入出金差額',yen(summary.net)],['反映済み',summary.applied+'件'],['未確定',summary.pending+'件'],['未照合・保留',summary.unresolved+'件'],['対象外',summary.nonAccount+'件']]){
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;dl.append(dt,dd);
   }
   const note=document.createElement('p');note.className='small';note.textContent='支出集計と口座残高は別の計算です。未確定の支出は支出集計に含まれますが、口座残高には未反映です。カード利用は請求の引落とは別で、利用時には口座残高から引きません。未照合・保留の入出金も口座残高に反映しません。対象外にはカード利用など、この口座に直接影響しない取引が含まれます。';
   result.append(dl,note);result.hidden=false;
}

function wireBalanceRead(){
 const button=$('#balanceRead'),status=$('#balanceReadStatus'),result=$('#balanceReadResult');
 if(!button||!status||!result)return;
 const open=$('#baselineOpen'),editor=$('#baselineEditor');
 const panel=$('#accountBalancePanel');
 if(balanceDemo){
  open.hidden=true;editor.hidden=true;
  button.textContent='推定残高を再計算';
  const refresh=()=>{
   result.hidden=true;result.replaceChildren();
   const loaded=readDemoBalance(balanceDemoData,mode,rows,today()),summary=loaded.result;
   if(summary.status==='unavailable'){status.textContent='架空データの計算に必要な情報がありません。';return}
   renderBalanceSummary(result,loaded,today());
   renderUnreflectedDetails(result,loaded,true);
   const remaining=remainingDemoFixed(fixedPlans(),rows,today());
   const section=document.createElement('section');section.setAttribute('aria-label','今月の残り固定費候補');
   section.innerHTML='<h3>今月の残り固定費候補</h3><p class="small">架空デモ・今日以降の予定で照合候補のない固定費のみ。未払い確定額ではありません。</p><p><strong>'+yen(remaining.total)+'</strong>（'+remaining.items.length+'件）'+(remaining.pastCount?' ／ <strong class="warn">期限を過ぎた未照合予定 '+remaining.pastCount+'件</strong>':'')+'</p>'+(remaining.items.length?'<ul>'+remaining.items.map(p=>'<li>'+esc(p.due)+' '+esc(p.name)+' '+yen(p.amount)+'</li>').join('')+'</ul>':'')+'<p class="small">照合・金額確認が必要な予定 '+remaining.reviewCount+'件 ／ 期限を過ぎた未照合予定 '+remaining.pastCount+'件。支払済みとは判定していません。固定費候補とカード請求には重複があり得るため合算しません。この金額を推定残高から差し引いていません。</p>';
   result.append(section);
   const debitSection=document.createElement('section');debitSection.setAttribute('aria-label','今月のカード引落予定（架空請求）');
   try{
    const planned=scheduledDemoDebits(balanceDemoData[mode].debits,mode,user.uid,today());
    debitSection.innerHTML='<h3>今月のカード引落予定（架空請求）</h3><p class="small">請求額と引落日が確定した架空のカード請求のみ。実際の請求額や未確認の銀行通知ではありません。</p><p><strong>'+yen(planned.total)+'</strong>（'+planned.items.length+'件）'+(planned.pastCount?' ／ <strong class="warn">期限超過の未照合予定 '+planned.pastCount+'件</strong>':'')+'</p>'+(planned.items.length?'<ul>'+planned.items.map(p=>'<li>'+esc(p.date)+' '+esc(p.label)+' '+yen(p.amount)+'</li>').join('')+'</ul>':'')+'<p class="small">期限超過の未照合予定 '+planned.pastCount+'件。支払済み・取消済みは除外。固定費候補とは合算せず、推定残高からも差し引きません。その他の支払・入金はこの一覧に含みません。月末の自動予測は未対応です（手入力の条件付き試算のみ）。</p>';
   }catch{debitSection.textContent='架空のカード引落予定を確認できません。合計は表示しません。'}
   result.append(debitSection);
   const scheduleEditor=document.createElement('details');
   scheduleEditor.innerHTML='<summary>架空の引落予定を追加・取消</summary><p class="small">デモ専用。実際の請求・個人情報を入力しないでください。変更はこの画面の架空データだけに反映し、再読み込みで初期化されます。</p><form aria-label="架空の引落予定を追加"><label>架空の請求名<input name="label" required maxlength="80"></label><label>引落予定日<input type="date" name="date" required></label><label>確定請求額（円）<input type="number" name="amount" min="1" max="100000000" step="1" inputmode="numeric" required></label><label><input type="checkbox" name="linked">この架空口座から引き落とすことを確認した</label><button type="submit">架空の引落予定を追加</button></form><p role="alert" class="small" hidden></p><div data-demo-debit-cancel></div>';
   const scheduleForm=scheduleEditor.querySelector('form'),issue=scheduleEditor.querySelector('[role="alert"]'),cancelList=scheduleEditor.querySelector('[data-demo-debit-cancel]');
   const activeScope=mode,activeData=balanceDemoData[activeScope],asOf=today();
   scheduleForm.elements.date.min=asOf;
   scheduleForm.elements.date.max=asOf.slice(0,7)+'-'+String(new Date(Date.UTC(Number(asOf.slice(0,4)),Number(asOf.slice(5,7)),0)).getUTCDate()).padStart(2,'0');
   scheduleForm.elements.date.value=asOf;
   const showIssue=error=>{issue.hidden=false;issue.textContent=error instanceof Error?error.message:'予定を確認してください。'};
   scheduleForm.onsubmit=event=>{
    event.preventDefault();if(mode!==activeScope||!scheduleEditor.isConnected)return;
    try{
     activeData.debits=addDemoDebit(activeData.debits,{scope:activeScope,uid:user.uid,accountId:activeData.accountId,asOf:today(),id:crypto.randomUUID(),label:scheduleForm.elements.label.value,date:scheduleForm.elements.date.value,amount:scheduleForm.elements.amount.valueAsNumber,linked:scheduleForm.elements.linked.checked});
     refresh();status.textContent='架空の引落予定を追加しました。';
    }catch(error){showIssue(error)}
   };
   for(const debit of activeData.debits.filter(r=>r.status==='scheduled')){
    const row=document.createElement('p'),cancel=document.createElement('button');
    row.append(document.createTextNode(debit.date+' '+debit.label+' '+yen(debit.amount)+' '));cancel.type='button';cancel.textContent='取消';cancel.setAttribute('aria-label',debit.label+'を取消');
    cancel.onclick=()=>{if(mode!==activeScope||!scheduleEditor.isConnected||!confirm('架空の引落予定を取り消しますか？'))return;try{activeData.debits=cancelDemoDebit(activeData.debits,{scope:activeScope,uid:user.uid,asOf:today(),id:debit.id});refresh();status.textContent='架空の引落予定を取り消しました。'}catch(error){showIssue(error)}};
    row.append(cancel);cancelList.append(row);
   }
   result.append(scheduleEditor);
   const scenario=document.createElement('section');scenario.setAttribute('aria-label','カード引落のみ反映した参考残高');
   try{
    const current=balanceDemoData[mode];
    const example=demoDebitScenario({summary,records:current.debits,scope:mode,uid:user.uid,accountId:current.accountId,asOf:today()});
    const caveat='<p class="small" data-scenario-limit>固定費候補・他の引落・入金・未照合取引は未反映。月末残高の予測ではありません。</p>';
    if(example)scenario.innerHTML='<h3>カード引落のみ反映した参考残高</h3>'+caveat+'<p class="small">同じ架空口座の明日以降の確定カード請求 '+example.linkedCount+'件だけを反映した場合。</p><p><strong>'+yen(example.after)+'</strong></p><p class="small">'+balanceSummaryLabel(summary)+' '+yen(summary.estimatedBalance)+' − 対象引落 '+yen(example.deduction)+'。当日予定 '+example.sameDayCount+'件・口座未確認 '+example.unlinkedCount+'件・別口座 '+example.otherAccountCount+'件は対象外。</p><p class="small">'+(example.partial?'現在残高には未反映の取引があります。':'')+'</p>';
    else scenario.innerHTML='<h3>カード引落のみ反映した参考残高</h3>'+caveat+'<p class="small">対象口座が確認できる明日以降の引落がないため、参考残高は表示しません。</p>';
   }catch{scenario.textContent='引落予定を確認できないため、参考残高は表示しません。'}
   result.append(scenario);
   const monthEnd=document.createElement('details');
   monthEnd.innerHTML='<summary>月末の入出金シミュレーション（架空・条件付き）</summary><p class="small">実際の残高や予測ではありません。明日から月末までの同じ架空口座の入出金を手入力してください。カード・固定費は自動加算せず、含める場合は重複なく1回だけ入力してください。実際の金額・個人情報は入力しないでください。</p><form aria-label="架空の月末試算"><label>予定入金合計（円）<input name="income" type="number" min="0" max="100000000" step="1" inputmode="numeric" required></label><label>予定出金合計（円）<input name="outflow" type="number" min="0" max="100000000" step="1" inputmode="numeric" required></label><label><input type="checkbox" name="confirmed" required>同じ架空口座の明日以降の金額で、既に反映済みの取引や重複を含まない</label><button type="submit">条件付きで試算</button></form><p role="status" data-month-end-result></p>';
   const monthForm=monthEnd.querySelector('form'),monthResult=monthEnd.querySelector('[data-month-end-result]');
   monthForm.oninput=()=>{monthResult.textContent='';};
   monthForm.onsubmit=event=>{
    event.preventDefault();if(mode!==activeScope||!monthEnd.isConnected)return;
    if(today()!==asOf){monthResult.textContent='日付が変わりました。推定残高を再計算してください。';return;}
    const income=monthForm.elements.income.valueAsNumber,outflow=monthForm.elements.outflow.valueAsNumber;
    const example=monthEndScenario({summary,asOf,income,outflow,confirmed:monthForm.elements.confirmed.checked});
    monthResult.textContent=example?example.end+' の条件付き参考額 '+yen(example.after)+'。'+(example.partial?'元の推定残高には未反映取引があり、':'')+'実際の月末残高ではありません。計算：'+yen(summary.estimatedBalance)+' ＋ 入金'+yen(income)+' − 出金'+yen(outflow)+'。カード・固定費は自動加算・控除しません。':'月末までの対象期間または入力条件を確認してください。';
   };
   result.append(monthEnd);
   status.textContent=summary.status==='partial'?'デモ：未反映の取引があります。架空の推定値です。':'デモ：架空の推定値です。';
  };
  button.onclick=refresh;
  refresh();
  return;
 }
 wireBalanceArchive({panel,api,db,today,
 beginRecovery:()=>{
  if(saving||open.disabled||button.disabled||editor.querySelector('form')?.dataset.dirty==='true'||balanceReviewDraftDirty())return null;
  saving=true;open.disabled=true;button.disabled=true;
  editor.replaceChildren();result.hidden=true;result.replaceChildren();status.textContent='復旧処理後に推定残高を取得し直してください。';
  return ()=>{saving=false;if(panel.isConnected){open.disabled=false;button.disabled=false}};
 },
 onRecovered:()=>{editor.replaceChildren();result.hidden=true;result.replaceChildren();status.textContent='基準残高を設定しました。推定残高を取得し直してください。'},
 getContext:()=>{
  const scope=mode,uid=user?.uid,epoch=personalEpoch,shared=sharedEpoch,selected=month;
  if(saving||!uid||!['shared','personal'].includes(scope)||editor.querySelector('form')?.dataset.dirty==='true')return null;
  return {scope,uid,isCurrent:()=>panel.isConnected&&tab==='review'&&mode===scope&&user?.uid===uid&&auth?.currentUser?.uid===uid&&personalEpoch===epoch&&sharedEpoch===shared&&month===selected};
 }});
 open.onclick=async()=>{
  if(saving||open.disabled||button.disabled)return;
  const scope=mode,uid=user?.uid,epoch=personalEpoch,shared=sharedEpoch,selected=month,asOf=today();
  const current=()=>open.isConnected&&tab==='review'&&mode===scope&&user?.uid===uid&&auth?.currentUser?.uid===uid&&personalEpoch===epoch&&sharedEpoch===shared&&month===selected;
  if(editor.querySelector('form')?.dataset.dirty==='true'&&!confirm('未保存の基準残高を破棄しますか？'))return;
  editor.replaceChildren();open.disabled=true;button.disabled=true;
  const notice=document.createElement('p');notice.setAttribute('role','status');notice.textContent='基準残高を取得中…';editor.append(notice);
  try{
   const existing=await readBalanceBaseline(api,db,uid,scope,current);
   if(!current())return;
   notice.textContent=existing?'現在の基準：'+existing.date+' 終了時点 '+yen(existing.balance):'基準残高は未設定です。';
   const form=document.createElement('form');form.id='baselineForm';form.dataset.dirty='false';
   form.innerHTML='<p class="small">前日以前の終了残高を入力（当日不可）。差額は取引登録せず、更新時は以前の照合を引き継ぎません。</p><label for="baselineDate">基準日</label><input id="baselineDate" type="date" required><label for="baselineAmount">実残高（円）</label><input id="baselineAmount" type="number" inputmode="numeric" step="1" required>'+ (existing?'<label for="baselineOperation">変更方法</label><select id="baselineOperation"><option value="reconcile">新しい日付の実残高で照合</option><option value="correct">基準残高の誤りを訂正</option></select>':'')+'<button type="submit" class="primary">基準残高を保存</button><button type="button" id="baselineCancel">閉じる</button><p id="baselineError" role="status" class="small"></p>';
   const date=form.querySelector('#baselineDate'),amount=form.querySelector('#baselineAmount'),error=form.querySelector('#baselineError');
   const completed=lastCompletedBalanceDay(asOf);
   if(!completed){notice.textContent='登録可能な基準日を確認できません。';return}
   date.max=completed;date.value=existing?.date??completed;amount.value=existing?String(existing.balance):'';
   form.addEventListener('input',()=>{form.dataset.dirty='true'});
   form.querySelector('#baselineCancel').onclick=()=>{if(saving)return;if(form.dataset.dirty==='true'&&!confirm('未保存の入力を破棄しますか？'))return;editor.replaceChildren()};
   form.onsubmit=async event=>{
    event.preventDefault();if(saving||!current())return;
    const balance=amount.valueAsNumber,day=date.value,operation=existing?form.querySelector('#baselineOperation').value:'initialize';
    if(amount.value===''||!Number.isSafeInteger(balance)||!day||day>date.max){error.textContent='前日以前の基準日と整数の円を確認してください。';return}
    if(!confirm((scope==='personal'?'本人の口座':'共用口座')+'の基準残高を '+day+' '+yen(balance)+' に設定しますか？'+otherBalanceDraftWarning()))return;
    saving=true;const unlock=lockPendingForm(form);open.disabled=true;button.disabled=true;
    result.hidden=true;result.replaceChildren();status.textContent='基準残高の保存処理後に推定残高を取得し直してください。';
    try{
     const saved=await saveBalanceBaseline(api,db,uid,scope,{expectedRevision:existing?.revision??0,next:{date:day,balance},observedToday:today(),operation},current);
     if(!current())return;
     form.dataset.dirty='false';editor.replaceChildren();result.hidden=true;result.replaceChildren();status.textContent=saved.changed?'基準残高を保存しました。推定残高を取得し直してください。':'基準残高に変更はありません。';
    }catch(err){if(current())error.textContent=err.message==='revision-conflict'?'別端末で基準残高が変更されました。取得し直してください。':err.message==='baseline-day-not-completed'?'当日途中の残高は基準にできません。前日以前の終了残高を確認してください。':err.message==='reconcile-date-must-advance'?'照合日は現在の基準日より後にしてください。同日・過去の訂正は変更方法を選び直してください。':'保存できませんでした。日付・残高・通信を確認してください。'}
    finally{unlock();saving=false;if(current()){open.disabled=false;button.disabled=false}}
   };
   editor.append(form);
  }catch{if(current())notice.textContent='基準残高を取得できませんでした。権限と通信を確認してください。'}
  finally{if(current()){open.disabled=false;button.disabled=false}}
 };
 button.onclick=async()=>{
  if(button.disabled||saving)return;
  if(balanceReviewDraftDirty()&&!confirm('未保存の残高照合の選択を破棄して再取得しますか？'))return;
  if(editor.querySelector('form')?.dataset.dirty==='true'&&!confirm('未保存の基準残高を破棄しますか？'))return;
  editor.replaceChildren();
  const scope=mode,uid=user?.uid,epoch=personalEpoch,shared=sharedEpoch,selected=month,asOf=today();
  const current=()=>button.isConnected&&tab==='review'&&mode===scope&&user?.uid===uid&&auth?.currentUser?.uid===uid&&personalEpoch===epoch&&sharedEpoch===shared&&month===selected;
  const bankRevision=panel.dataset.bankRevision,ledgerRevision=panel.dataset.ledgerRevision;
  panel.dataset.balanceReading='true';
  button.disabled=true;open.disabled=true;result.hidden=true;result.replaceChildren();status.textContent='推定残高を取得中…';
  try{
   const loaded=await loadBalanceEstimate(api,db,{scope,uid,asOf,isCurrent:current});
   if(!current())return;
   const summary=loaded.result;
   if(summary.status==='unavailable'){
    status.textContent=({ 'baseline-unset':'基準残高が未設定です。0円としては扱いません。','incomplete-history':'明細の取得範囲が不足しています。','shared-history-limit':'共用口座の明細または照合記録が取得上限を超えたため、推定残高を計算できません。銀行の実残高を確認して新しい基準日を設定してください。以前の照合結果は引き継ぎません。','baseline-changed':'基準残高が変更されました。再取得してください。','read-failed':'取得できませんでした。通信と権限を確認してください。'})[summary.reason]??'計算に必要な情報を確認できませんでした。';
    return;
   }
   renderBalanceSummary(result,loaded,asOf);
   renderUnreflectedDetails(result,loaded,false,(id,date)=>{
    if(saving)return;
    if(rows.some(row=>row.id===id)){changeTab('add',id);focusScreenHeadingIfDropped();return}
    // Shared rows are loaded for a window around the display year, so an
    // unreflected row outside that window is not in rows yet. Switch the
    // display month to the row's month and open it once that year has
    // synced, instead of
    // asking the user to switch years and fetch the balance again by hand.
    const targetMonth=typeof date==='string'&&/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date)?date.slice(0,7):null;
    if(mode==='shared'&&!demo&&targetMonth&&targetMonth.slice(0,4)!==loadedSharedYear){
     pendingBalanceEntry={id,month:targetMonth,uid:user?.uid};
     changeMonth(targetMonth);
     if(month!==targetMonth)pendingBalanceEntry=null;
     return;
    }
    status.textContent='この明細は現在の表示範囲で見つかりませんでした。削除されたか、表示範囲が変わった可能性があります。推定残高を取得し直してください。';
    status.tabIndex=-1;status.focus({preventScroll:true});status.scrollIntoView({block:'center'});
   });
   wireBatchBalanceReviews(loaded,{result,button,open,status,current});
   wireIndividualBalanceReviews(loaded,{result,button,open,status,current});
   wireBalanceCorrections(loaded,{result,button,open,status,current});
   status.textContent=bankRevision!==panel.dataset.bankRevision?balanceBankChangedNotice:ledgerRevision!==panel.dataset.ledgerRevision?balanceLedgerChangedNotice:summary.status==='partial'?'未反映の取引があります。実残高と照合してください。':'取得時点の推定値です。実残高と照合してください。';
  }catch{if(current())status.textContent='推定残高を取得できませんでした。'}
  finally{delete panel.dataset.balanceReading;if(current()){button.disabled=false;open.disabled=false}}
 };
}
function wireBatchBalanceReviews(loaded,{result,button,open,status,current}){
 const {context,revision}=loaded,{groups}=balanceReviewGroups(context);
 if(!groups.length)return;
 const section=document.createElement('details');
 section.innerHTML='<summary>同じ種類の入出金をまとめて照合</summary><p class="small">銀行の実際の取引と照合済みの明細だけ選んでください。1回最大5件。選択しない明細は変更しません。</p><label for="balanceBatchGroup">入出金の種類</label><select id="balanceBatchGroup"></select><div id="balanceBatchItems"></div><label for="balanceBatchChoice">選んだ明細の扱い</label><select id="balanceBatchChoice"><option value="">選択してください</option><option value="apply">対象口座に反映</option><option value="none">対象口座外</option></select><p id="balanceBatchTotal" role="status"></p><button type="button" id="balanceBatchSave" disabled>選んだ明細の照合を保存</button><p id="balanceBatchError" role="status"></p>';
 result.append(section);
 const el=id=>section.querySelector('#'+id),group=el('balanceBatchGroup'),choice=el('balanceBatchChoice'),items=el('balanceBatchItems'),save=el('balanceBatchSave'),msg=el('balanceBatchError'),total=el('balanceBatchTotal');
 const names={'bank:in':'銀行の入金','bank:out':'銀行の出金','debit:in':'デビットの返金等','debit:out':'デビットの出金'};
 const selected=new Set();let limit=20;
 for(const g of groups){const opt=document.createElement('option');opt.value=g.key;opt.textContent=(names[g.key]??g.key)+'（'+g.items.length+'件）';group.append(opt)}
 let previousGroup=group.value;
 const active=()=>groups.find(g=>g.key===group.value);
 function sync(){
  const amount=active().items.filter(x=>selected.has(x.id)).reduce((s,x)=>s+Math.abs(x.amount),0);
  section.dataset.balanceDirty=String(Boolean(selected.size||choice.value));
  total.textContent=selected.size+'件 ／ '+yen(amount);
  save.disabled=!selected.size||!choice.value||selected.size>balanceBatchLimit;
  for(const input of items.querySelectorAll('input'))input.disabled=!input.checked&&selected.size>=balanceBatchLimit;
 }
 function draw(){
  items.replaceChildren();
  for(const row of active().items.slice(0,limit)){
   const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=selected.has(row.id);
   input.onchange=()=>{if(saving){input.checked=selected.has(row.id);return}if(input.checked&&selected.size<balanceBatchLimit)selected.add(row.id);else selected.delete(row.id);input.checked=selected.has(row.id);sync()};
   label.append(input,document.createTextNode(row.date+' ／ '+row.store+' ／ '+yen(row.amount)));items.append(label);
  }
  if(limit<active().items.length){const more=document.createElement('button');more.type='button';more.textContent='さらに20件表示';more.onclick=()=>{if(!saving){limit+=20;draw()}};items.append(more)}
  sync();
 }
 group.onchange=()=>{if(saving||((selected.size||choice.value)&&!confirm('現在の未保存の選択を破棄して入出金の種類を変更しますか？'))){group.value=previousGroup;return}previousGroup=group.value;selected.clear();choice.value='';limit=20;msg.textContent='';draw()};
 choice.onchange=sync;
 save.onclick=async()=>{
  if(saving||button.disabled||open.disabled||!current())return;
  let preview;try{preview=previewBalanceBatch(context,{groupKey:group.value,selectedIds:[...selected],choice:choice.value})}catch{msg.textContent='選択内容を確認してください。';return}
  if(!confirm((context.scope==='personal'?'本人の口座':'共用口座')+'：'+preview.items.length+'件、合計 '+yen(preview.total)+' を「'+(preview.impact==='none'?'対象口座外':preview.impact==='in'?'入金':'出金')+'」として保存しますか？ 元の明細は変更しません。'+otherBalanceDraftWarning(section)))return;
  saving=true;result.inert=true;button.disabled=true;open.disabled=true;
  try{
   const latest=await loadBalanceEstimate(api,db,{scope:context.scope,uid:context.ownerUid,asOf:context.asOf,isCurrent:current});
   if(!current())return;
   if(!latest.context||latest.revision!==revision)throw Error('baseline-changed');
   const count=await saveBalanceReviews(api,db,latest.context,preview,{confirmed:true,expectedRevision:revision,isCurrent:current});
   if(!current())return;
   result.hidden=true;result.replaceChildren();status.textContent=count+'件の照合結果を保存しました。推定残高を取得し直してください。';
  }catch{if(current())msg.textContent='保存できませんでした。明細・基準残高の変更や通信を確認し、再取得してください。'}
  finally{saving=false;result.inert=false;if(current()){button.disabled=false;open.disabled=false}}
 };
 draw();
}
function wireIndividualBalanceReviews(loaded,{result,button,open,status,current}){
 const {context,revision}=loaded;
 const candidates=individualBalanceCandidates(context);
 const section=document.createElement('details'),heading=document.createElement('summary');
 heading.textContent='口座への反映を確認（'+candidates.length+'件）';section.append(heading);
 const note=document.createElement('p');note.className='small';note.textContent='銀行の実際の取引と照合してください。重複候補・未確定・確認済みの取引はこの一覧に含めません。カード利用額とカード引落額は二重に反映しません。';section.append(note);
 const list=document.createElement('div');section.append(list);result.append(section);
 let limit=20,rendered=0;
 const labels={in:'この口座への入金',out:'この口座からの出金',none:'この口座の対象外'};
 function draw(){
  list.querySelector('[data-balance-more]')?.remove();
  for(const {row,allowed} of candidates.slice(rendered,limit)){
   const card=document.createElement('section'),title=document.createElement('p');card.className='item';title.textContent=row.date+' ／ '+row.store+' ／ '+yen(row.amount)+' ／ '+transactionTypes[transactionType(row)];card.append(title);
   const choice=document.createElement('select'),placeholder=document.createElement('option');choice.setAttribute('aria-label',row.store+'の口座への反映');placeholder.value='';placeholder.textContent='選択してください';choice.append(placeholder);
   for(const value of allowed){const option=document.createElement('option');option.value=value;option.textContent=labels[value];choice.append(option)}
   const save=document.createElement('button');save.type='button';save.textContent='照合結果を保存';save.disabled=true;choice.onchange=()=>{card.dataset.balanceDirty=String(Boolean(choice.value));save.disabled=!choice.value};
   const msg=document.createElement('p');msg.setAttribute('role','status');card.append(choice,save,msg);list.append(card);
   save.onclick=async()=>{
    if(saving||button.disabled||open.disabled||!current()||!choice.value)return;
    let preview;try{preview=previewIndividualBalanceReview(context,{id:row.id,impact:choice.value})}catch{msg.textContent='対象明細を再取得してください。';return}
    if(!confirm(row.date+' '+row.store+' '+yen(row.amount)+' を「'+labels[preview.impact]+'」として保存しますか？ 元の明細は変更しません。'+otherBalanceDraftWarning(card)))return;
    saving=true;result.inert=true;save.disabled=true;choice.disabled=true;button.disabled=true;open.disabled=true;
    try{
     const latest=await loadBalanceEstimate(api,db,{scope:context.scope,uid:context.ownerUid,asOf:context.asOf,isCurrent:current});
     if(!current())return;
     if(!latest.context||latest.revision!==revision)throw Error('baseline-changed');
     await saveBalanceReviews(api,db,latest.context,preview,{confirmed:true,expectedRevision:revision,isCurrent:current});
     if(!current())return;
     result.hidden=true;result.replaceChildren();status.textContent='照合結果を保存しました。推定残高を取得し直してください。';
    }catch{if(current()){msg.textContent='保存できませんでした。明細・基準残高の変更や通信を確認し、再取得してください。';choice.disabled=false;save.disabled=!choice.value}}
    finally{saving=false;result.inert=false;if(current()){button.disabled=false;open.disabled=false}}
   };
  }
  rendered=Math.min(limit,candidates.length);
  if(limit<candidates.length){const more=document.createElement('button');more.type='button';more.dataset.balanceMore='true';more.textContent='さらに20件表示';more.onclick=()=>{if(!saving){limit+=20;draw()}};list.append(more)}
 }
 draw();
}
function wireBalanceCorrections(loaded,{result,button,open,status,current}){
 const {context,revision}=loaded,candidates=balanceCorrectionCandidates(context);
 if(!candidates.length)return;
 const labels={in:'この口座への入金',out:'この口座からの出金',none:'この口座の対象外'};
 const section=document.createElement('details'),heading=document.createElement('summary'),list=document.createElement('div'),note=document.createElement('p');
 heading.textContent='照合済み取引を訂正（'+candidates.length+'件）';
 note.className='small';note.textContent='現在の照合結果を訂正します。元の明細は変更しません。重複候補や変更済みの明細は対象外です。';
 section.append(heading,note,list);result.append(section);
 let limit=20,rendered=0;
 function draw(){
  list.querySelector('[data-balance-more]')?.remove();
  for(const {row,allowed,fingerprint,review} of candidates.slice(rendered,limit)){
   const card=document.createElement('section'),title=document.createElement('p'),before=document.createElement('p'),choice=document.createElement('select'),save=document.createElement('button'),msg=document.createElement('p');
   title.className='item';title.textContent=row.date+' ／ '+row.store+' ／ '+yen(row.amount);
   before.textContent='現在：'+labels[review.impact];
   choice.setAttribute('aria-label',row.store+'の照合結果を訂正');
   for(const value of allowed){const option=document.createElement('option');option.value=value;option.textContent=labels[value];choice.append(option)}
   choice.value=review.impact;save.type='button';save.textContent='訂正を保存';save.disabled=true;
   choice.onchange=()=>{card.dataset.balanceDirty=String(choice.value!==review.impact);msg.textContent='';save.disabled=choice.value===review.impact};
   msg.setAttribute('role','status');card.append(title,before,choice,save,msg);list.append(card);
   save.onclick=async()=>{
    if(saving||button.disabled||open.disabled||!current()||!allowed.includes(choice.value)||choice.value===review.impact)return;
    const impact=choice.value;
    if(!confirm(row.date+' '+row.store+' '+yen(row.amount)+' の照合結果を「'+labels[review.impact]+'」から「'+labels[impact]+'」へ訂正しますか？ 元の明細は変更しません。'+otherBalanceDraftWarning(card)))return;
    saving=true;result.inert=true;button.disabled=true;open.disabled=true;
    try{
     const latest=await loadBalanceEstimate(api,db,{scope:context.scope,uid:context.ownerUid,asOf:context.asOf,isCurrent:current});
     if(!current())return;
     if(!latest.context||latest.revision!==revision)throw Error('baseline-changed');
     const fresh=balanceCorrectionCandidates(latest.context).find(c=>c.row.id===row.id);
     if(!fresh||fresh.fingerprint!==fingerprint||fresh.review.reviewRevision!==review.reviewRevision||fresh.review.impact!==review.impact||!fresh.allowed.includes(impact))throw Error('review-changed');
     await correctBalanceReview(api,db,{scope:context.scope,uid:context.ownerUid,id:row.id,expectedRevision:revision,expectedReviewRevision:review.reviewRevision,expectedFingerprint:fingerprint,impact,confirmed:true,isCurrent:current});
     if(!current())return;
     result.hidden=true;result.replaceChildren();status.textContent='照合結果を訂正しました。推定残高を取得し直してください。';
    }catch{if(current())msg.textContent='訂正できませんでした。明細・照合結果・基準残高の変更や通信を確認し、再取得してください。'}
    finally{saving=false;result.inert=false;if(current()){button.disabled=false;open.disabled=false}}
   };
  }
  rendered=Math.min(limit,candidates.length);
  if(limit<candidates.length){const more=document.createElement('button');more.type='button';more.dataset.balanceMore='true';more.textContent='さらに20件表示';more.onclick=()=>{if(!saving){limit+=20;draw()}};list.append(more)}
 }
 draw();
}
function bankSection(){return '<section class="card" id="bankReview" aria-label="銀行通知の確認候補"><h2>銀行通知の確認候補</h2><p class="small">表示月に関係なく未確認の通知を取得します。確定明細と照合するまで収支には入りません。</p><details><summary>振込などの通知が見つからないとき</summary><p class="small">金額が記載されていない通知は、この確認候補では扱えません。銀行の確定取引で日付・金額・入出金を確認し、既存明細との重複がない場合だけ取引を手入力してください。振込受付・引落予定・引落未済は確定入出金ではありません。残高には対象口座の実際の入出金を照合して反映します。</p></details><button type="button" id="bankReload">銀行通知を読み込む</button><p id="bankStatus" role="status" class="small"></p><div id="bankRows"></div><div id="bankDetail"></div></section>'}
function wireBankReview(){
 const panel=$('#bankReview');if(!panel)return;
 const scope=mode,uid=user.uid,load=panel.querySelector('#bankReload'),status=panel.querySelector('#bankStatus'),list=panel.querySelector('#bankRows'),detail=panel.querySelector('#bankDetail');
 let candidates=[],request=0,partial=false;
 const setBankSummary=text=>{const summary=$('#bankReviewSummary');if(current()&&summary)summary.textContent=text};
 const updateBankSummary=()=>{if(!current())return;lastBankReview={scope,uid,count:candidates.length,partial};setBankSummary('銀行通知：取得した未確認候補 '+candidates.length+'件'+(partial?'（全件数不明）':'')+' ／ 取引明細とは別集計');syncPending()};
 const current=()=>panel.isConnected&&mode===scope&&user?.uid===uid&&tab==='review';
 const syncPending=()=>{const el=$('#pendingReviewSummary');if(el&&current())el.textContent=pendingReviewLabel(active().filter(needsReview).length)};
 function demoCandidates(){
  if(!demoBankRows){
   const date=today().slice(0,7)+'-24';
   demoBankRows=[{id:'bank_'+'1'.repeat(64),scope:'shared',kind:'outgoing',date,amount:4280,review:'unreviewed'},{id:'bank_'+'2'.repeat(64),scope:'shared',kind:'debitPlanned',date,amount:5000,review:'unreviewed'},{id:'bank_'+'3'.repeat(64),scope:'personal',ownerUid:uid,kind:'incoming',date,amount:12000,review:'unreviewed'}];
  }
  return demoBankRows.filter(r=>r.scope===scope&&r.review==='unreviewed');
 }
 function showList(){
  list.innerHTML=candidates.map(r=>'<button type="button" class="item" data-bank-id="'+esc(r.id)+'"><span class="grow"><strong>'+esc(bankLabels[r.kind])+'</strong><small>'+esc(r.date)+'</small></span><span class="num">'+yen(r.amount)+'</span><span aria-hidden="true">›</span></button>').join('')||'<p class="small">未確認の銀行通知はありません。</p>';
  for(const btn of list.querySelectorAll('[data-bank-id]'))btn.onclick=()=>{if(saving||!current()||!mayLeaveDraft())return;void open(candidates.find(r=>r.id===btn.dataset.bankId))};
 }
 async function matches(row){
  let source;
  if(demo)source=scope==='shared'?sharedRows:personalRows;
  else if(scope==='shared')source=await readSharedRange(candidateDateWindow(row.date));
  else source=await readPersonalDuplicateAmount(uid,row.amount);
  return bankCandidateMatches(row,source,scope,uid);
 }
 async function refresh(){
  if(saving||!current()||!mayLeaveDraft())return;
  const token=++request;lastBankReview=null;syncPending();load.disabled=true;detail.innerHTML='';list.innerHTML='';status.textContent='銀行通知を取得中…';setBankSummary('銀行通知：取得中');
  try{
   let all;
   if(demo)all=demoCandidates();
   else{
    const col=scope==='personal'?api.collection(db,'personalSettings',uid,'bankCandidates'):api.collection(db,'bankCandidates');
    const snap=await api.getDocsFromServer(api.query(col,api.where('review','==','unreviewed'),api.limit(101)));
    all=snap.docs.map(d=>({...d.data(),id:d.id}));
   }
   if(!current()||token!==request)return;
   let invalid=0;candidates=[];
   for(const row of all.slice(0,100)){
    try{validateBankCandidate(row);if(row.scope!==scope||(scope==='personal'&&row.ownerUid!==uid)||row.review!=='unreviewed')throw Error('scope');candidates.push(row)}catch{invalid++}
   }
   candidates.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
   partial=all.length>100||invalid>0;showList();updateBankSummary();status.textContent='未確認 '+candidates.length+'件'+(all.length>100?'（最初の100件、処理後に再読込）':'')+(invalid?'／形式不明 '+invalid+'件は表示しません':'');
  }catch{if(current()&&token===request){syncPending();setBankSummary('銀行通知：取得できません（件数不明）');status.textContent='銀行通知を取得できません。通信・権限・銀行通知対応版の公開状況を確認してください。'}}
  finally{if(current()&&token===request)load.disabled=false}
 }
 async function open(row){
  if(!row)return;const token=++request;load.disabled=false;detail.innerHTML='<p role="status">既存明細を照合中…</p>';
  const kinds=row.kind==='incoming'?['income','transfer','contribution','advance']:row.kind==='outgoing'?['expense','transfer','contribution','settlement','advance']:[];
  let duplicates=[];try{if(kinds.length)duplicates=await matches(row)}catch{if(current()&&token===request)detail.innerHTML='<p role="alert">既存明細を照合できませんでした。候補を開き直してください。</p>';return}
  if(!current()||token!==request)return;
  detail.innerHTML='<form id="bankDecision" class="notice"><h3 tabindex="-1">'+esc(bankLabels[row.kind])+' '+yen(row.amount)+'</h3><p>'+esc(row.date)+' ／ '+(scope==='personal'?'個人家計（通知候補は本人のみ）':'共用家計')+'</p><div id="bankDuplicates">'+(duplicates.length?'<p class="small">同額・前後2日の既存明細 '+duplicates.length+'件。別取引か確認してください。</p><p class="small">明細を開いても銀行通知は処理されません。戻ったら候補を再読み込みしてください。</p>'+duplicates.map(r=>{const parts=categories.filter(([k])=>r.parts?.[k]).map(([k,n])=>n).join('・');const loaded=rows.some(x=>x.id===r.id&&x.date.startsWith(month));return '<p class="small">'+esc(r.date)+' ／ '+esc(r.store)+' ／ '+esc(transactionTypes[transactionType(r)])+(parts?' ／ '+esc(parts):'')+' ／ '+esc(stateNames[r.status])+' ／ '+esc(srcNames[r.source])+' ／ '+yen(r.amount)+'</p>'+(loaded?'<button type="button" data-bank-match="'+esc(r.id)+'">この明細を開く</button>':'<p class="small">表示範囲外の明細です。表示月・年を切り替えて確認してください。</p>')}).join(''):'<p class="small">'+(kinds.length?'同額・前後2日の明細なし（重複がない保証ではありません）。':'予定・未済・受付は収支として登録できません。')+'</p>')+'</div>'+(kinds.length?'<label for="bankKind">取引区分</label><select id="bankKind" name="kind" required><option value="">選択してください</option>'+kinds.map(k=>'<option value="'+k+'">'+esc(transactionTypes[k])+'</option>').join('')+'</select><div id="bankCategoryWrap" hidden><label for="bankCategory">費目</label><select id="bankCategory" name="category" disabled><option value="unknown">未分類（後から変更可）</option>'+categories.filter(([k])=>k!=='unknown').map(([k,n])=>'<option value="'+esc(k)+'">'+esc(n)+'</option>').join('')+'</select></div>'+(scope==='shared'?'<div id="bankContributorWrap" hidden><label for="bankContributor">拠出者（共用費拠出のみ）</label><select id="bankContributor" name="contributorUid" disabled>'+contributorOptions(null)+'</select><p class="small">分からない場合は未設定のまま登録し、後から明細で設定できます。</p></div>':'')+'<label for="bankStore">取引先・用途</label><input id="bankStore" name="store" maxlength="120" required>'+ (scope==='personal'?'<label for="bankVisibility">登録する明細の公開範囲</label><select id="bankVisibility" name="visibility" required aria-describedby="bankVisibilityHint"><option value="shared" selected>共有相手にも表示（初期設定）</option><option value="private">本人のみ（非公開）</option></select><p id="bankVisibilityHint" class="small">共用家計には計上しません。</p>':'') +'<label><input type="checkbox" name="confirmed" required> 銀行の確定明細を照合し、別取引であることを確認した</label><button type="submit" class="primary">取引に登録</button>':'<input type="hidden" name="kind"><input type="hidden" name="store"><input type="checkbox" name="confirmed" hidden>')+'<button type="button" id="bankDismiss">登録不要として処理</button> <button type="button" id="bankCancel">閉じる</button><p role="status" id="bankDecisionStatus" class="small"></p></form>';
  const f=detail.querySelector('form'),msg=f.querySelector('#bankDecisionStatus'),category=f.querySelector('#bankCategory'),categoryWrap=f.querySelector('#bankCategoryWrap');
  if(category){const syncCategory=()=>{const expense=f.elements.kind.value==='expense';categoryWrap.hidden=!expense;category.disabled=!expense;const contributorWrap=f.querySelector('#bankContributorWrap');if(contributorWrap){const contribution=f.elements.kind.value==='contribution';contributorWrap.hidden=!contribution;f.elements.contributorUid.disabled=!contribution}};f.elements.kind.onchange=syncCategory;syncCategory()}
  f.querySelector('h3').focus({preventScroll:true});f.scrollIntoView({block:'nearest'});
  f.querySelector('#bankCancel').onclick=()=>{if(!saving&&mayLeaveDraft())detail.innerHTML=''};
  detail.querySelectorAll('[data-bank-match]').forEach(b=>b.onclick=()=>{if(saving||!current())return;changeTab('add',b.dataset.bankMatch)});
  async function resolve(decision){
   if(saving||!current()||!f.isConnected)return;
   saving=true;const unlock=lockPendingForm(f);
   let completed=false;
   try{
    if(!decision.dismiss){
     const fresh=await matches(row);if(!current()||!f.isConnected)return;
     if(fresh.length&&!confirm('同額・前後2日の既存明細 '+fresh.length+'件があります。\n'+fresh.slice(0,8).map(r=>r.date+' '+r.store+' '+yen(r.amount)).join('\n')+'\n確定明細と照合し、別の取引として登録しますか？'))return;
    }
    if(!current()||!f.isConnected)return;
    if(demo){
     const existing=demoBankRows.find(r=>r.id===row.id);if(existing.review!=='unreviewed')throw Error('処理済みです。');
     if(!decision.dismiss){const {draft,id}=bankCandidateDraft(row,decision,scope,uid);const target=scope==='shared'?sharedRows:personalRows;if(target.some(r=>r.id===id))throw Error('処理済みです。');const next=[...target,{...draft,id}];if(scope==='shared')sharedRows=next;else personalRows=next;selectData()}
     existing.review=decision.dismiss?'dismissed':'registered';
    }else await resolveBankCandidate({api,db,row,scope,uid,decision});
    if(!current()||!f.isConnected)return;
    completed=true;if(!decision.dismiss)markBalanceAfterBankRegistration();candidates=candidates.filter(r=>r.id!==row.id);detail.innerHTML='';showList();updateBankSummary();status.textContent=(decision.dismiss?'登録不要として処理しました。':'取引に登録しました。')+' 残り '+candidates.length+'件';
   }catch(err){if(current()&&f.isConnected){lastBankReview=null;syncPending();msg.textContent='処理できませんでした。候補を再読込して確認してください。'+(demo?' '+err.message:'')}}
   finally{unlock();saving=false;if(completed&&current()&&!hasDraft())refreshLedgerSnapshot()}
  }
  f.onsubmit=e=>{e.preventDefault();if(!kinds.length||!f.reportValidity())return;const decision={kind:f.elements.kind.value,store:f.elements.store.value,confirmedActual:f.elements.confirmed.checked,...(scope==='personal'?{visibility:f.elements.visibility.value}:{}),...(f.elements.kind.value==='expense'?{category:category.value}:{}),...(f.elements.kind.value==='contribution'&&f.elements.contributorUid?.value?{contributorUid:f.elements.contributorUid.value}:{})};void resolve(decision)};
  f.querySelector('#bankDismiss').onclick=()=>{if(saving||!current())return;if(confirm('この銀行通知を登録不要として処理しますか？ 既存の取引は変更しません。'))void resolve({dismiss:true})};
 }
 load.onclick=()=>void refresh();
}

function quickReviewAvailable(){return (quickReviewDemo||!demo)&&['shared','personal'].includes(mode)&&['list','review'].includes(tab)}
function quickReviewPanel(){
 if(!quickReviewAvailable())return '';
 return '<section class="card quick-review-panel" aria-label="明細のクイック操作"><p class="small">'+(demo?'架空デモ：費目変更・確認済・除外を一覧で試せます。':'費目は一覧の選択でそのまま変更できます。共用家計では同じ店舗の分類も記憶します。除外は確認後に行い、明細一覧の「除外済」の「未確定に戻す」から戻せます（確認済だった明細も未確定に戻ります）。')+'費目変更だけでは確認状態は変わりません。「確認済にする」は支出・収入・振替・共用費拠出・カード精算を問わず、カード・銀行の確定明細と照合できた明細だけに使ってください。費目変更と除外は支出明細だけです。分割費目の編集は従来の詳細画面から。</p></section>'+(quickReviewMessage?'<div class="quick-review-statusbar"><p id="quickReviewStatus" role="status" tabindex="-1">'+esc(quickReviewMessage)+'</p>'+(quickReviewUndo?'<button type="button" id="quickReviewUndo">元に戻す</button>':'')+'<button type="button" id="quickReviewDismiss" aria-label="完了メッセージを閉じる">閉じる</button></div>':'');
}
function quickReviewItem(row){
 const original=item(row);
 if(!quickReviewAvailable())return original;
 // 除外済み一覧では詳細画面を往復せず「未確定に戻す」だけを出す。
 // 確認済へ直接戻す経路は従来どおり詳細画面（状態を選べる）。
 if(row.status==='excluded')return tab==='list'?'<div class="quick-review-row">'+original+'<div class="quick-review-controls"><button type="button" data-quick-restore="'+esc(row.id)+'" aria-label="'+esc(row.store)+'を未確定に戻す">未確定に戻す</button></div></div>':original;
 const expense=transactionType(row)==='expense';
 if(!expense&&!(tab==='list'&&row.status==='pending'))return original;
 const category=expense?quickCategory(row):null;
 return '<div class="quick-review-row">'+original+'<div class="quick-review-controls">'+(category!==null?'<select data-quick-category="'+esc(row.id)+'" aria-label="'+esc(row.store)+'の費目を変更">'+categories.map(([key,label])=>'<option value="'+key+'" '+(category===key?'selected':'')+'>'+label+'</option>').join('')+'</select>':'')+(tab==='list'&&row.status==='pending'?'<button type="button" data-quick-confirm="'+esc(row.id)+'" aria-label="'+esc(row.store)+'を確認済にする">確認済にする</button>':'')+(expense?'<button type="button" data-quick-exclude="'+esc(row.id)+'" aria-label="'+esc(row.store)+'を除外">除外</button>':'')+'</div></div>';
}
function wireQuickReview(){
 if(!quickReviewAvailable())return;
 const scope=mode,selected=month,screen=tab;
 const valid=()=>quickReviewAvailable()&&scope===mode&&selected===month&&screen===tab&&!saving;
 function replace(before,after){
  const next=replaceQuickReview(rows,before,after);
  if(scope==='shared')sharedRows=next;else personalRows=next;
  selectData();
 }
 // Keep the user's place during repeated quick actions: the completion
 // message rides in a fixed bar above the bottom nav instead of pulling
 // the scroll position to the explanation panel (list: below the rows,
 // review: above the queue). Focus returns to the same row's control,
 // or the next remaining row when this row left the screen.
 function anchorFor(id){
  const order=[...new Set([...app.querySelectorAll('[data-quick-category],[data-quick-confirm],[data-quick-exclude],[data-quick-restore]')].map(c=>c.dataset.quickCategory||c.dataset.quickConfirm||c.dataset.quickExclude||c.dataset.quickRestore))];
  return {id,order,y:window.scrollY};
 }
 function focusAnchor(anchor){
  if(!anchor)return false;
  const at=anchor.order.indexOf(anchor.id);
  const ids=[anchor.id,...anchor.order.slice(at+1),...anchor.order.slice(0,Math.max(at,0)).reverse()];
  for(const id of ids){
   const target=app.querySelector('[data-quick-category="'+CSS.escape(id)+'"]')||app.querySelector('[data-quick-confirm="'+CSS.escape(id)+'"]')||app.querySelector('[data-quick-restore="'+CSS.escape(id)+'"]');
   if(target){target.focus({preventScroll:true});window.scrollTo(0,anchor.y);return true}
  }
  window.scrollTo(0,anchor.y);return false;
 }
 function present(message,anchor){
  if(anchor)anchor.y=window.scrollY;
  quickReviewMessage=message;quickReviewAnchorId=anchor?.id??null;render();
  if(!focusAnchor(anchor))$('#quickReviewStatus')?.focus({preventScroll:true});
 }
 // 確認済化・費目変更・復旧のあとも未分類／重複候補で要確認に残る場合は
 // 完了表示で知らせる（確認済にしたのに要確認に残る無言を防ぐ）。
 const stillReviewNotice=after=>after.status==='excluded'?'':after.parts.unknown?'未分類のため要確認の対象です。確認・設定タブの要確認で確認してください。':matching(after).length?'重複候補のため要確認の対象です。確認・設定タブの要確認で確認してください。':'';
 async function apply(control,row,action,value){
  if(!valid()||!control.isConnected||!row)return;
  const anchor=anchorFor(row.id);
  try{
   const after=planQuickReview(row,action,value);
   if(after===row)return;
   if(demo){
    replace(row,after);quickReviewUndo={scope,selected,screen,before:row,after};
    present('「'+row.store+'」を'+(action==='exclude'?'除外しました。':action==='confirm'?'確認済にしました。'+stillReviewNotice(after):action==='restore'?'未確定に戻しました。'+stillReviewNotice(after):'「'+names[value]+'」に変更しました。確認状態はそのままです。'+stillReviewNotice(after)),anchor);
    return;
   }
   if(action==='exclude'&&!confirm('「'+row.store+'」を除外しますか？ 明細一覧の確認状態「除外済」から戻せます。')){render();focusAnchor(anchor);return}
   const uid=user.uid;
   const obj=quickReviewWritePayload(after,scope,uid);
   saving=true;
   const unlock=lockPendingForm(app);
   try{
    // 既存saveの競合検出（updatedAt照合）をそのまま使い、他端末の変更を上書きしない。
    await save(obj,row,action==='category'&&scope==='shared'&&value!=='unknown'?value:null,null);
   }finally{unlock();saving=false}
   if(user?.uid!==uid||mode!==scope||month!==selected||tab!==screen)return;
   quickReviewUndo=null;
   present('「'+row.store+'」を'+(action==='exclude'?'除外しました。明細一覧の「除外済」から戻せます。':action==='confirm'?'確認済にしました。'+stillReviewNotice(after)+'間違えた場合は明細を開いて確認状態を「未確定」に戻してください。':action==='restore'?'未確定に戻しました。'+(stillReviewNotice(after)||'確認済だった明細も未確定に戻ります。確定明細と照合できたら「確認済にする」を押してください。'):'「'+names[value]+'」に変更しました。確認状態はそのままです。'+(stillReviewNotice(after)||(scope==='shared'&&value!=='unknown'?'同じ店舗の分類を記憶しました。':''))),anchor);
  }catch(error){quickReviewUndo=null;if(valid())present(error.message,anchor)}
 }
 app.querySelectorAll('[data-quick-category]').forEach(control=>{
  const row=current().find(r=>r.id===control.dataset.quickCategory);
  control.onchange=()=>void apply(control,row,'category',control.value);
 });
 app.querySelectorAll('[data-quick-confirm]').forEach(control=>{
  const row=current().find(r=>r.id===control.dataset.quickConfirm);
  control.onclick=()=>void apply(control,row,'confirm');
 });
 app.querySelectorAll('[data-quick-exclude]').forEach(control=>{
  const row=current().find(r=>r.id===control.dataset.quickExclude);
  control.onclick=()=>void apply(control,row,'exclude');
 });
 app.querySelectorAll('[data-quick-restore]').forEach(control=>{
  const row=current().find(r=>r.id===control.dataset.quickRestore);
  control.onclick=()=>void apply(control,row,'restore');
 });
 const dismiss=$('#quickReviewDismiss');
 if(dismiss)dismiss.onclick=()=>{
  if(!valid())return;
  const anchor=quickReviewAnchorId?anchorFor(quickReviewAnchorId):null;
  quickReviewMessage='';quickReviewUndo=null;quickReviewAnchorId=null;render();
  if(anchor&&!focusAnchor(anchor))window.scrollTo(0,anchor.y);
 };
 const undo=$('#quickReviewUndo');
 if(undo)undo.onclick=()=>{
  const target=quickReviewUndo;
  if(!valid()||!target||target.scope!==scope||target.selected!==selected||target.screen!==screen)return;
  const anchor=anchorFor(target.before.id);
  quickReviewUndo=null;
  try{replace(target.after,target.before);present('「'+target.before.store+'」を元に戻しました。',anchor)}
  catch(error){present(error.message,anchor)}
 };
}
function entryExclusionResult(){
 const result=entryExclusionNotice;
 if(!result)return '';
 if(result.scope!==mode||result.uid!==user?.uid||result.month!==month||result.tab!==tab){
  entryExclusionNotice=null;
  return '';
 }
 if(result.restored)return `<section class="notice"><p id="entryExclusionResult" role="status" tabindex="-1">「${esc(result.store)}」を${esc(stateNames[result.status])}に戻しました。<br>利用日：${esc(result.date)} ／ 金額：${yen(result.amount)}<br>除外を解除しました（保存時点）。取引種別に応じて集計に反映されます。</p></section>`;
 return `<section class="notice"><p id="entryExclusionResult" role="status" tabindex="-1">「${esc(result.store)}」を除外済みに変更しました。<br>利用日：${esc(result.date)} ／ 金額：${yen(result.amount)}<br>除外済みの間は集計には含まれません。</p>${['pending','confirmed'].includes(result.previousStatus)?`<button type="button" id="undoExclusion">元に戻す（${esc(stateNames[result.previousStatus])}に戻す）</button>`:''}<button type="button" id="showExcludedEntry">除外した明細を確認</button><p id="exclusionUndoStatus" class="small" role="status" tabindex="-1" ${result.undoError?'':'hidden'}>${esc(result.undoError??'')}</p><p id="excludedEntryLookup" class="small" role="status" tabindex="-1" hidden></p><button type="button" id="showNormalEntries" hidden>通常の明細一覧で確認</button></section>`;
}
async function undoExclusion(){
 const result=entryExclusionNotice;
 if(!result||saving||result.restored||result.scope!==mode||result.uid!==user?.uid||result.month!==month||result.tab!==tab)return;
 const scope=mode,uid=user.uid;
 const entry=current().find(row=>row.id===result.id);
 let after;
 try{after=planExclusionUndo(entry,result.previousStatus)}
 catch(error){entryExclusionNotice={...result,undoError:error.message,focus:true};render();return}
 saving=true;
 const button=$('#undoExclusion');if(button)button.disabled=true;
 try{
  // Based on the latest visible row and written through save(), so the
  // updatedAt conflict check rejects the undo if another device changed
  // the entry after our snapshot. Only the status is restored.
  await save(quickReviewWritePayload(after,scope,uid),entry,null,null);
 }catch(error){
  saving=false;
  if(entryExclusionNotice===result&&mode===scope&&user?.uid===uid){
   entryExclusionNotice={...result,undoError:'元に戻せませんでした：'+error.message+' 最新の明細を確認してから、必要ならもう一度お試しください。',focus:true};
   render();
  }
  return;
 }
 saving=false;
 if(mode!==scope||user?.uid!==uid)return;
 entryExclusionNotice={...result,restored:true,status:result.previousStatus,previousStatus:null,undoError:'',store:entry.store,date:entry.date,amount:entry.amount,focus:true};
 render();
}
function showExcludedEntry(){
 const result=entryExclusionNotice;
 if(!result||saving||result.scope!==mode||result.uid!==user?.uid||result.month!==month||result.tab!==tab)return;
 const entry=current().find(row=>row.id===result.id);
 // The save may have completed before the list snapshot, or a later edit
 // may have changed the status/date. Do not clear filters or claim the row
 // is excluded when the current view cannot confirm that.
 if(!entry||entry.status!=='excluded'){
  const status=$('#excludedEntryLookup');
  if(status){
   status.textContent='現在の一覧データでは対象の除外済み明細を確認できません。同期の反映後にもう一度お試しください。既に変更された場合は通常の明細一覧で確認してください。';
   status.hidden=false;const normal=$('#showNormalEntries');if(normal)normal.hidden=false;status.focus({preventScroll:true});status.scrollIntoView({block:'center'});
  }
  return;
 }
 statusFilter='excluded';
 if(!matchesListFilter(entry))filter='';
 if(!matchesKanaSearch(entry,search))search='';
 entryExclusionNotice=null;
 if(tab==='list')render();else changeTab('list',null,true);
 const landing=app.querySelector('#results [data-edit="'+CSS.escape(result.id)+'"]')??$('#results .ledger-count');
 landing?.focus({preventScroll:true});
 landing?.scrollIntoView({block:'center'});
}
function showNormalEntries(){
 const result=entryExclusionNotice;
 if(!result||saving||result.scope!==mode||result.uid!==user?.uid||result.month!==month||result.tab!==tab)return;
 // Explicit fallback: remove only the status filter; keep the user's search and category.
 statusFilter='';entryExclusionNotice=null;
 if(tab==='list')render();else changeTab('list',null,true);
 const landing=app.querySelector('#results [data-edit="'+CSS.escape(result.id)+'"]')??$('#search');
 landing?.focus({preventScroll:true});landing?.scrollIntoView({block:'center'});
}
function render(){const modeFocus=document.activeElement?.dataset?.mode||null;lastDraftField=null;clearDraftLeaveNotice();prepareFixedLanding();prepareEntryReviewLanding();prepareEntryHomeLanding();abortOcr();draftBaseline=null;if(!user)return;loadLayout();if(!demo&&ready.size!==6){nav.hidden=true;return}const openReceipt=receiptEntryRequested&&mode==='shared'&&tab==='home';if(openReceipt){receiptEntryRequested=false;tab='add';edit=null;entryReturn='list';replaceHistory()}selectData();nav.hidden=false;$('#logout').hidden=demo;if(mode==='personal'&&personalStatus!=='ready'&&!demo){nav.hidden=true;app.innerHTML=modeBar()+'<section class="card"><h1>個人家計</h1>'+(personalStatus==='error'?'<p role="alert">'+esc(personalError||'本人の明細を取得できませんでした。通信を確認してください。')+'</p><button type="button" id="retryPersonal">再試行</button>':'<p role="status">本人の明細を同期中…</p>')+'</section>';wireMode();restoreModeFocus(modeFocus);if($('#retryPersonal'))$('#retryPersonal').onclick=()=>{openPersonal();render()};return}if(mode==='visible'){nav.querySelectorAll('button').forEach(b=>{b.classList.remove('active');b.removeAttribute('aria-current')});app.dataset.ledger='visible';app.innerHTML=modeBar()+'<section class="card"><h1>相手の共有明細</h1><p class="small">相手の個人明細のうち共有中のものを表示。共用家計や自分の家計には計上しません。編集できるのは本人だけです。下部ナビは'+(visibleReturnMode==='personal'?'個人家計（本人）':'共用家計')+'へ戻ります。</p>'+((visibleStatus==='loading')?'<p role="status">共有明細を取得中…</p>':visibleStatus==='error'?'<p role="alert">共有明細を取得できませんでした。通信を確認してください。</p><button type="button" id="retryVisible">再試行</button>':(visibleRows.filter(r=>r.ownerUid!==user.uid&&r.status!=='excluded').length?visibleRows.filter(r=>r.ownerUid!==user.uid&&r.status!=='excluded').map(r=>'<div class="item"><span class="grow"><strong>'+esc(r.store)+'</strong><small>'+esc(r.date)+' ・ '+esc(stateNames[r.status])+(r.date>today()?' ・ 未来日':'')+' ・ '+esc(transactionTypes[transactionType(r)])+'</small><small>'+esc(r.note)+'</small></span><span class="num">'+yen(r.amount)+'</span></div>').join(''):'<p class="small">共有明細はまだありません。相手が個人家計で共有するとここに表示されます。自分の明細は個人家計で公開範囲を変更できます。</p><button type="button" id="visiblePersonalJump">個人家計の明細を開く ›</button>'))+'</section>';wireMode();restoreModeFocus(modeFocus);if($('#retryVisible'))$('#retryVisible').onclick=()=>{openVisible();render()};if($('#visiblePersonalJump'))$('#visiblePersonalJump').onclick=()=>changeMode('personal',false,'list');return}const navTab=tab==='fixed'?fixedReturn:tab==='add'&&edit?(entryReturn==='fixed'?fixedReturn:entryReturn):tab;nav.querySelectorAll('button').forEach(b=>{const active=b.dataset.tab===navTab;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});ensureLiveFixed();const t=totals(current()),budget=budgetStatus(t,settings.amount),plans=fixedPlans(),recurring=(annualPreview||annualLive&&['fixed','home'].includes(tab)&&liveFixed?.status==='ready')?recurringFixedSummary(plans,rows,month):null,fixed=recurring?{items:recurring.dueItems,total:recurring.dueTotal}:fixedSummary(plans,rows,month),support=housingSupportSummary(current(),settings.housingSupport);let body='';
const mailHealth=mailSyncHealth(sync);
if(tab==='home'){
 const timingDate=today();homeTimingDate=timingDate;const timing=expenseTimingBreakdown(current(),timingDate);
 const previousExpense=previousMonthExpense(rows,month,!demo&&mode==='shared'?loadedSharedYear:null);const y=month.slice(0,4),months=Array.from({length:12},(_,i)=>({m:`${y}-${String(i+1).padStart(2,'0')}`,n:i+1})).map(o=>({...o,v:totals(rows.filter(r=>r.date.startsWith(o.m))).sum}));const reviews=active().filter(needsReview).length;const duplicateRows=active().filter(r=>matching(r).length);const countedDuplicates=duplicateRows.filter(isExpense).length;
 body=monthPicker()+(mode==='shared'&&mailHealth.warning?`<section class="notice"><p>${esc(mailHealth.label)}。カード利用通知を確認してください。</p><button type="button" data-go="review">取込状況を確認</button></section>`:'')+`<section class="card" data-home-section="actions"><div class="row"><button type="button" class="primary" data-go="add">＋ 取引を登録</button><button type="button" id="homeReviewJump">要確認 ${reviews}件</button></div><p class="small">要確認は未分類・重複候補の取引明細のみです。分類済み・重複なしの未確定明細は月末照合で確認します。</p>${otherMonthReviewNotice()}<button type="button" data-bank-open>銀行通知を確認</button><p class="small" id="homeBankReviewSummary">${esc(homeBankReviewLabel())}</p>${balancePanelEnabled?'<button type="button" data-balance-open>口座の推定残高を確認</button>':''}</section><section class="card hero" data-home-section="budget"><small id="homeExpensePeriod">${month===timingDate.slice(0,7)?'今月':'月間'}の支出（未確定を含む）</small><div class="amount">${yen(t.sum)}</div><p class="small" id="homeExpenseTiming" aria-label="日付と確認状態別の支出内訳">${expenseTimingMarkup(timing,month,timingDate)}</p>${duplicateRows.length?`<p class="small warn" role="status">重複候補 ${duplicateRows.length}件（明細件数）。${countedDuplicates?'うち'+countedDuplicates+'件は表示月の支出に計上中です。確認して同じ取引だけ片方を除外してください。':'表示月の支出に計上される候補はありません。'}</p><button type="button" id="homeDuplicateReview">重複候補を確認する</button>`:''}<div class="row"><span>通常生活費</span><strong>${yen(t.ordinary)}</strong></div><p class="small">通常生活費は家具・家電と引っ越し・初期費用を除いた支出です。</p>${settings.amount?`<div class="row"><small>通常生活費の予算 ${yen(settings.amount)}</small><small>${budget.percent}%</small><button type="button" class="link" id="homeBudgetJump">予算を変更 ›</button></div><div class="bar"><div style="width:${Math.max(0,Math.min(100,budget.percent))}%"></div></div><div class="row"><span>${budget.remaining<0?'予算超過':'予算残額'}</span><strong class="${budget.remaining<0?'warn':''}">${yen(Math.abs(budget.remaining))}</strong></div>${(()=>{const pace=budgetDailyPace(budget.remaining,month,timingDate);return pace?'<p class="small" id="homeBudgetPace">今月は残り'+pace.daysLeft+'日（今日を含む）'+(budget.remaining>0?'・1日あたり約'+yen(pace.perDay)+'まで':'・予算超過中です')+'</p>':''})()}`:'<div class="row"><p class="small">予算未設定</p><button type="button" class="link" id="homeBudgetJump">予算を設定 ›</button></div>'}${support.planned||support.actual||support.pending?`<div class="row"><span>家賃補助（予定／確認済）</span><strong>${yen(support.planned)} ／ ${yen(support.actual)}</strong></div><p class="small">未確定 ${yen(support.pending)}・予定との差 ${yen(support.remaining)}（支出には加減しません）</p>`:''}<button type="button" class="category-drill row" data-kind-drill="advance" aria-label="立替（返ってくる分）の明細を表示（表示月）"><span class="grow">立替（返ってくる分）<small class="small">支出外・表示月</small></span><strong class="num">${yen(t.advance)}</strong><span aria-hidden="true">›</span></button><button type="button" class="category-drill row" id="homePreviousJump" ${adjacentMonth(month,-1)?'':'disabled'} aria-label="${adjacentMonth(month,-1)?monthLabel(adjacentMonth(month,-1)):'—'}の明細を表示"><span class="grow">前月（${adjacentMonth(month,-1)?monthLabel(adjacentMonth(month,-1)):'—'}）の支出総額</span><strong class="num">${previousExpense===null?'未取得':yen(previousExpense)}</strong>${adjacentMonth(month,-1)?'<span aria-hidden="true">›</span>':''}</button><button type="button" class="category-drill row" id="homePendingJump" ${t.pending?'':'disabled'} aria-label="${monthLabel(month)}（表示月）の未確定明細を表示"><span class="grow">${monthLabel(month)}（表示月）の未確定</span><strong class="num">${t.pending}件</strong>${t.pending?'<span aria-hidden="true">›</span>':''}</button>${previousExpense===null&&adjacentMonth(month,-1)?'<p class="small">前月の共用明細は未取得です。上の行を押すと前月へ移動して取得します。</p>':''}</section><section class="card" data-home-section="fixed"><div class="row"><h2>${annualPreview||annualLive&&liveFixed?'固定費の支払予定':'毎月の固定費予定'}</h2><button class="link" data-go="fixed">管理 ›</button></div>${annualLive&&liveFixed?.status==='loading'?'<p role="status">月払い・年払いの固定費を取得中…</p>':annualLive&&liveFixed?.status==='error'?'<p role="alert">'+fixedReadFailureMessage(liveFixed.issue)+'</p>':`<div class="row"><span>${recurring?'表示月の支払予定':'現在の予定月額'}</span><strong>${yen(fixed.total)}</strong></div>${recurring?`<div class="row"><span>年払い込み月平均</span><strong>${yen(recurring.monthlyAverage)}</strong></div>`:''}${(()=>{const next=nextFixedDue(fixed.items,timingDate);return next?'<p class="small" id="homeNextFixedDue">次の支払予定：'+esc(next.due.slice(5).replace('-','/'))+' '+esc(next.names[0])+(next.count>1?' ほか'+(next.count-1)+'件':'')+' '+yen(next.total)+'（'+(next.daysLeft===0?'今日':'あと'+next.daysLeft+'日')+'・同名同額の明細候補がないもの）</p>':''})()}<p class="small">${fixed.items.length}件・予定額は実際の支出に加算しません。${annualLive&&!recurring?' ホームは月払いのみ。年払い込みの予定は下のボタンで確認できます。':recurring&&!annualPreview?' 取得時点の予定です。最新の変更は再取得してください。':''}</p>`}${annualLive?`<button type="button" id="homeRecurringReload" ${liveFixed?.status==='loading'?'disabled':''}>${liveFixed?.status==='error'?(liveFixed.issue==='schema'?'保存形式の確認後に再取得':'年払い込みの予定を再試行'):recurring?'年払い込みの予定を再取得':'年払い込みの予定を取得'}</button>`:''}</section><section class="card" data-home-section="recent"><div class="row"><h2>${month===timingDate.slice(0,7)?'最近の取引':monthLabel(month)+'の取引'}</h2><button class="link" data-go="list">すべて ›</button></div>${active().slice(0,4).map(item).join('')||'<p class="small">'+(month===timingDate.slice(0,7)?'まだ取引はありません':monthLabel(month)+'の取引はありません')+'</p>'}</section>${categoryChart(t)}${annualChart(y,months)}<section class="card" data-home-section="income"><h2>収入・資金移動（支出に含めない）</h2><p class="small">区分を押すと、表示月のその区分の明細を表示します。</p>${[['income','収入',t.income],['transfer','振替',t.transfer],['contribution','共用費拠出',t.contribution],['settlement','カード精算',t.settlement]].map(([kind,label,amount])=>`<button type="button" class="category-drill row" data-kind-drill="${kind}" aria-label="${label}の明細を表示（表示月）"><span class="grow">${label}</span><strong class="num">${yen(amount)}</strong><span aria-hidden="true">›</span></button>`).join('')}${mode==='shared'?(()=>{const b=contributionBreakdown(current(),user.uid);return '<p class="small">共用費拠出の内訳（表示月）：本人 '+yen(b.self.amount)+'（'+b.self.count+'件）／ 相手 '+yen(b.partner.amount)+'（'+b.partner.count+'件）／ 拠出者未設定 '+yen(b.unset.amount)+'（'+b.unset.count+'件）。分担方法は未設定のため、精算額は計算しません。未設定の拠出は明細を開いて拠出者を選ぶと内訳に入ります。</p>'})():''}<p class="small">金額は取引の合計です。口座残高・振替方向の集計ではありません。</p></section>`+(quickReviewMessage?'<div class="quick-review-statusbar"><p id="quickReviewStatus" role="status" tabindex="-1">'+esc(quickReviewMessage)+'</p><button type="button" id="quickReviewDismiss" aria-label="完了メッセージを閉じる">閉じる</button></div>':'');
}else if(tab==='list'){
 body=monthPicker()+`<h1>取引明細</h1><section class="card ledger-list"><div class="ledger-filters"><label for="search">明細検索（表示月）</label><input id="search" type="search" enterkeyhint="search" placeholder="店舗・費目・日付・メモ・金額など" value="${esc(search)}" aria-describedby="searchScope"><p id="searchScope" class="small">取引明細のみが対象です。固定費の予定・予算設定は対象外です。</p><details id="advancedFilters" ${filter||statusFilter?'open':''}><summary>詳細な絞り込み<span id="activeFilterSummary"></span></summary><label for="statusFilter">確認状態</label><select id="statusFilter"><option value="">すべて（除外を除く）</option><option value="pending">未確定</option><option value="confirmed">確認済</option><option value="excluded">除外済</option></select><label for="filter">取引種別・費目</label><select id="filter"><option value="">すべて</option>${Object.entries(transactionTypes).map(([k,n])=>`<option value="kind:${k}">${n}</option>`).join('')}${categories.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></details><button type="button" id="clearFilters" disabled hidden>絞り込みを解除</button><details id="ledgerSearchHelp" class="ledger-search-help"><summary>検索の例を見る</summary><p class="small">金額だけ入力すると完全一致で検索します（例：1,234円、-500）。店舗名・費目と金額を並べても検索できます（例：サミット 42000）。確認状態・取得元の語でも絞れます（例：メール 未確定、西友 未確定）。中黒・店舗名の空白は省け、半角カナでも検索できます（例：ドンキ、家具家電、ｻﾐｯﾄ）。年月・日だけでも検索できます（例：2026年12月、12月、24日、12月24）。今日・明日・今月・先月などの相対日付でも検索できます（例：明日、先月）。週・曜日・旬でも絞れます（例：先週、週末、平日、金曜、上旬。週は月曜始まりです）。金額は万・千表記でも検索できます（例：4万2000、4千280、10万）。金額の範囲でも絞れます（例：1万円以上、5000円以下、4000円〜5000円。返金も金額の大きさで比べます）。概算金額でも絞れます（例：約5千円、4000円前後、4千円台、1万円台。約・前後は±20%で比べます）。支払い方法・要確認の語でも絞れます（例：カード、クレカ、カード払い、電子マネー決済、引き落とし、口座引き落とし、QR決済、未指定、支払い方法未指定、メール取込、手動、要確認）。日付の範囲・片側でも絞れます（例：12月1日から12月10日、12/12〜12/21、18日から21日、20日以降、今日以降）。「◯◯以外」「-◯◯」でその費目・店舗・状態を除けます（例：住居費以外、-西友、未確定以外）。「西友またはサミット」「食費、光熱費」のように「または」「、」でどちらかに合う明細も探せます。前半・後半・月初・月末・上半期・下半期・第4四半期・年末・年始でも絞れます（例：月末、後半、下半期。前半は1〜15日、月初は1〜5日、月末は最終5日間です）。「12月の食費」「今月の食費」「食費の明細」「西友で」「今月分」のような言い回しでも検索できます。「食費と光熱費」「西友かサミット」のような列挙や「食費だけ」「西友のみ」のような限定でも絞れます。漢数字でも検索できます（例：四万二千、四千二百八十円、十二月二十四日、一万円以上）。「食費はいくら」「食費を見せて」のような聞き方や、電気代・ガス代のような言い方でも検索できます。年中行事・固定日の祝日名でも絞れます（例：クリスマスイブ、大晦日、正月、お盆、ゴールデンウィーク。お盆は8月13〜16日として扱います）。費目の読み（しょくひ、こうねつひ）でも絞れます。金額は「5000円より高い」「4000円から」「5000円弱」「数千円」「千円台」のような言い回しでも絞れます（弱は9割以上でその額未満、強はその額超で1割増しまでです）。「直近」「最近」「過去30日」「ここ1か月」「1週間以内」のような遡り期間でも絞れます（今日を含み未来日は含めず、直近・最近は直近7日間です）。「食費じゃない」「食費を除く」「食費抜き」のような否定でもその費目・店舗を除けます。「未来日」で今日より後の明細だけにも絞れます。電車代・スマホ代・家賃のような日常の言い方でも費目で絞れます。「先週から」「先週まで」「今年から」のような週・年の片側でも絞れます（週は月曜始まりで、先週からは先週の月曜以降、先週までは先週の日曜以前です）。「確認済み」「未確認」「重複候補」のような状態の言い換えでも絞れます（未確認は未確定と同じ扱いで、要確認とは別です）。「高額」「少額」「一番高い」のような相対的な金額でも絞れます（高額は1万円以上、少額は1,000円未満、一番高い・一番安いは表示月の中で絶対額が最大・最小の明細です）。「メモあり」「メモなし」のようなメモの有無でも絞れます。「給料」「ボーナス」「資金移動」「チャージ」のような取引区分の日常語でも絞れます（チャージ・ATM出金・口座間移動は振替として扱います）。店舗名の読み（せいゆう、らくてん、あまぞん、ファミマ）や、病院代・医療費・薬代・保険料・税金のような日常語でも、店舗名・メモの同義語で絞れます（その他費目へは寄せません）。</p></details></div><div id="results" aria-live="polite"></div></section>${quickReviewPanel()}`;
}else if(tab==='review'){
 const review=active().filter(needsReview);const otherPendingRows=active().filter(r=>r.status==='pending'&&!needsReview(r));const manualPending=otherPendingRows.filter(r=>r.source==='manual').length;const nonManualPending=otherPendingRows.length-manualPending;const pendingCount=active().filter(r=>r.status==='pending').length;const confirmedCount=active().filter(r=>r.status==='confirmed').length;const excludedCount=current().filter(r=>r.status==='excluded').length;
 body=monthPicker()+`<h1>確認・設定</h1><div class="review-jump" role="navigation" aria-label="確認・設定の目次">${[['reviewQueue','要確認'],['bankReview','銀行通知'],['monthEndPanel','月末照合'],['budgetSettings','予算・設定']].map(([id,label])=>`<button type="button" data-review-jump="${id}">${label}</button>`).join('')}</div><section class="card pending-review" aria-label="未処理の内訳"><p id="pendingReviewSummary" role="status">${esc(pendingReviewLabel(review.length))}</p><div class="row pending-review-actions"><button type="button" id="pendingReviewJump"${review.length?'':' disabled'}>${review.length?'要確認 '+review.length+'件へ':'要確認 0件（対象なし）'}</button><button type="button" data-bank-open>銀行通知を確認</button><button type="button" data-go="fixed">固定費 ›</button></div><p class="small">要確認は表示月の明細、銀行通知は表示月に関係ない未確認候補です。分類済み・重複なしの未確定明細は含みません。</p>${otherMonthReviewNotice()}</section>${quickReviewPanel()}<p class="small" id="bankReviewSummary">${esc(homeBankReviewLabel())}</p>${balancePanelEnabled?'<button type="button" data-balance-open>口座の推定残高を確認</button>':''}<section class="card" id="reviewQueue"><h2 id="reviewQueueTitle" tabindex="-1">要確認 ${review.length}件</h2><p class="small">未分類と重複候補だけを表示します。分類済み・重複なしの未確定明細 ${otherPendingRows.length}件（手入力 ${manualPending}件／メール ${nonManualPending}件）は要確認の対象外です（月末照合で確認）。</p>${review.length?'<div class="row"><label for="reviewFilter">確認する内容</label><select id="reviewFilter">'+reviewReasons.map(([key,label])=>'<option value="'+key+'" '+(reviewFilter===key?'selected':'')+'>'+label+'（'+review.filter(row=>reviewMatches(row,key)).length+'件）</option>').join('')+'</select></div><p class="small">確認理由は重複することがあります。絞り込みは集計や明細を変更しません。重複候補は同じ取引区分・同額・前後2日（取得元が同じ場合は店舗名も照合）で判定します。金額訂正や日付のずれは検出できない場合があります。</p>':''}${review.filter(row=>reviewMatches(row,reviewFilter)).map(quickReviewItem).join('')||(review.length?'<p class="small">この絞り込みでは対象なし（要確認は全'+review.length+'件）</p><button type="button" id="reviewFilterReset">すべて表示に戻す</button>':'<p class="small">対象なし。表示月の要確認はありません。</p>')}</section>${bankSection()}${balanceSection()}<section class="card"><h2>固定費</h2><button data-go="fixed">固定費を管理</button></section>${mode==='personal'?'<section class="card" aria-label="個人カード通知の取込確認"><h2>個人カード通知の取込確認</h2><p class="small">個人用Apps Scriptの同期結果はこの画面では取得していません。共用家計の同期状況とは別です。</p><details id="personalMailGuide"><summary>カード通知が明細にないとき</summary><ol><li>個人専用Gmailに利用通知が届いているか確認する。</li><li>同期は通常30分間隔です。通知が届いてから時間が経っても表示されない場合は、個人用Apps Scriptの実行履歴を確認する。</li><li>個人用プロジェクトの previewPersonalImport を実行し、件数ログを確認する。この確認では明細を登録しません。</li></ol><p class="small">candidates は解析成功、unsupported は本文解析失敗、excluded は取込条件による除外です。通知本文やメールアドレスを共有する必要はありません。</p><p><a href="https://script.google.com/home" target="_blank" rel="noopener noreferrer">Apps Script一覧を開く（別画面）</a></p><p class="small">個人専用Gmailのアカウントで既存の個人用プロジェクトを開いてください。新しいプロジェクトの作成は不要です。</p></details><p class="small">通知は未確定明細です。手入力する前に同じ取引がないか確認してください。</p></section>':`<section class="card" id="mailSyncPanel"><div class="row"><h2>メール自動取込</h2>${demo?'':'<button type="button" id="mailSyncReload" style="min-height:44px;flex-shrink:0">再取得</button>'}</div><div id="mailSyncDetails">${demo?'<p>架空デモ表示中（実データ未接続）</p>':mailSyncDetails(sync)}</div>${demo?'<p class="small">架空デモ：実際の取込状況は取得しません。</p>':'<p class="small" id="mailSyncReadStatus" role="status">再取得は取込状況の確認のみです。メール取込を実行する操作ではありません。</p>'}<p class="small">通知は仮明細。通知対象外・金額変更・返金は確定明細で確認してください。</p></section>`}<section class="card" id="monthEndPanel"><h2>月末照合</h2><p>カード・銀行の確定明細と照合し、未確定一覧の「確認済にする」で1件ずつ確認済にしてください（明細を開いて変更もできます）。重複は片方を「除外」に変更してください。</p><p id="monthEndProgress" role="status">表示月の照合状況：確認済 ${confirmedCount}件 ／ 未確定 ${pendingCount}件${excludedCount?'（除外済み '+excludedCount+'件は含みません）':''}</p><button type="button" id="monthEndPending"${pendingCount?'':' disabled'}>${pendingCount?'未確定 '+pendingCount+'件の明細を確認':'未確定の明細はありません'}</button><p class="small">未確定には手入力・分類済みの明細も含みます。要確認（未分類・重複候補）とは別の、確定明細との照合用です。</p></section><details class="card review-fold" id="ledgerExportPanel" ${reviewFoldOpen.has('ledgerExportPanel')?'open':''}><summary><h2>明細CSVの保存</h2> <span class="small">表示月／全期間</span></summary><button id="export">表示月のCSVを保存</button> <button id="exportAll">全期間CSV</button><p id="ledgerExportStatus" role="status" class="small"></p></details><details class="card review-fold" id="ledgerBackupPanel" ${reviewFoldOpen.has('ledgerBackupPanel')?'open':''}><summary><h2>バックアップ（${mode==='personal'?'個人家計':'共用家計'}）</h2> <span class="small" id="backupLastStarted">${esc(backupStartedLabel(mode,user.uid))}</span></summary><p class="small">${annualPreview?'架空データの全期間の明細・月払いと年払いの固定費・予算をJSONで保存します。年払い0件の場合も新形式で保存します。':annualLive?'全期間の明細・月払いと年払いの固定費・予算をJSONで保存します。固定費を再照合し、取得中の変更を検出した場合は保存を中止します。':'現在の家計の全期間の明細・月払いの固定費・予算をJSONで保存します。年払いの固定費は対象外です。'}${mode==='personal'?'本人の個人明細のみです。共用家計や相手の明細は含みません。':'共用家計の明細のみです。個人家計の明細は含みません。'}監査情報・分類学習・同期設定は含みません。ファイルは暗号化されていません。</p><p class="small" id="backupRestoreScope">${annualLive?'固定費は不足分のみ復元可能です。明細・予算の復元は未対応です。':demo?'デモでは形式確認のみです。本番では固定費の不足分のみ復元可能です（明細・予算は未対応）。':'実際の復元は未対応です。'}</p><button type="button" id="backupLedger" aria-describedby="backupRestoreScope">この家計のJSONを保存</button><label for="checkLedgerBackup">保存したJSONの形式を確認</label><input id="checkLedgerBackup" aria-describedby="backupRestoreScope" type="file" accept=".json,application/json"><p id="backupLedgerStatus" role="status" class="small"></p>${annualLive?'<div id="fixedRestoreReview" hidden></div>':''}</details><details class="card budget-settings review-fold" id="budgetSettings" ${reviewFoldOpen.has('budgetSettings')?'open':''}><summary><h2>予算設定：${mode==='personal'?'個人家計':'共用家計'}</h2> <span class="small">月間予算 ${settings.amount?yen(settings.amount):'設定なし'}／家賃補助予定 ${yen(settings.housingSupport)}</span></summary><p class="scope-indicator">${mode==='personal'?'本人の予算だけを設定します。':'2人の共用生活費の予算を設定します。'}</p><p class="small" id="budgetScopeNote">予算は月ごとに分かれていません。保存すると、表示月（${monthLabel(month)}）だけでなく今月を含む全ての表示月に同じ月間予算・家賃補助予定が適用されます。</p><form id="budget" novalidate><label for="budgetAmount">通常生活費の月間予算（0＝設定なし）</label><input id="budgetAmount" type="number" inputmode="numeric" min="0" max="100000000" step="1" required name="amount" value="${settings.amount}"><label for="budgetSupport">家賃補助の予定額（参考表示）</label><input id="budgetSupport" type="number" inputmode="numeric" min="0" max="100000000" step="1" required name="housingSupport" value="${settings.housingSupport}"><p id="budgetStatus" role="status" class="small"></p><p><button class="primary" id="budgetSave">${mode==='personal'?'個人家計':'共用家計'}の予算を保存</button></p></form></details><details class="card"><summary>表示の並べ替え（この端末のみ）</summary><p class="small">上下ボタンで移動します。共用・個人家計のデータや相手の画面は変わりません。</p><div id="layoutOptions"></div></details>`;
}else if(tab==='fixed'&&annualLive&&liveFixed?.status!=='ready'){
 body=monthPicker()+'<h1>固定費管理</h1><section class="card">'+(liveFixed?.status==='error'?'<p role="alert">'+fixedReadFailureMessage(liveFixed.issue,true)+'</p><button type="button" id="reloadRecurringFixed">'+(liveFixed.issue==='schema'?'保存形式の確認後に再取得':'再試行')+'</button>':'<p role="status">月払い・年払いの固定費を取得中…</p>')+'</section><button data-go="'+fixedReturn+'">'+(fixedReturn==='home'?'ホームへ戻る':'確認・設定へ戻る')+'</button>';
}else if(tab==='fixed'){
 const selected=fixedEdit===null?null:(plans.find(p=>p.id===fixedEdit)||{name:'',amount:'',day:1,category:'housing',active:true});
 body=monthPicker()+`<h1>固定費管理</h1>${fixedNotice&&fixedNotice.mode===mode&&fixedNotice.month===month&&fixedNotice.uid===user.uid?'<p role="status" class="notice" id="fixedNotice">'+esc(fixedNotice.text)+'</p>':''}<section class="card"><h2>${mode==='personal'?'個人家計':'共用家計'}の固定費</h2><p class="scope-indicator">${mode==='personal'?'本人の固定費だけを表示しています。':'2人の共用固定費だけを表示しています。'}</p>${recurring?`<p role="status" class="small">${annualPreview?'架空データで年払いを試す画面です。本番への保存は行いません。':'取得済みの月払い・年払いの固定費です。他端末の変更は再取得してください。'}</p><dl id="recurringTotals"><div class="row"><dt>月払い合計（月額）</dt><dd>${yen(recurring.monthlyTotal)}</dd></div><div class="row"><dt>年払い合計（年額）</dt><dd>${yen(recurring.annualFees)}</dd></div><div class="row"><dt>年間合計</dt><dd>${yen(recurring.annualTotal)}</dd></div><div class="row"><dt>月平均</dt><dd>${yen(recurring.monthlyAverage)}</dd></div><div class="row"><dt>表示月の支払予定</dt><dd>${yen(recurring.dueTotal)}</dd></div></dl>`:`<h3>現在の月額予定 ${yen(fixed.total)}</h3>`}<p class="small">予定は実績・残高に含めません（変更履歴なし）。存在しない日付は月末予定。</p><button type="button" id="fixedNew">＋ 固定費を追加</button>${annualLive?'<button type="button" id="reloadRecurringFixed">最新の固定費を取得</button>':''}</section>`+
 (selected?`<form id="fixedForm" class="card" novalidate><h2 id="fixedFormTitle" tabindex="-1">${selected.id?'固定費を編集':'固定費を追加'}</h2><p class="small" id="fixedScopeNote">名称・金額などの設定は月ごとに分かれておらず、保存すると表示月（${monthLabel(month)}）だけでなく全ての表示月の支払予定に適用され、過去月の予定表示も変わります。停止・再開だけは表示月（未来月表示時は今月）を境界にし、それより前の月の予定は残ります。実際の明細や口座残高は変わりません。</p><label for="fixedName">名称（明細の店舗名と合わせると照合候補を表示）</label><input id="fixedName" name="name" required maxlength="120" value="${esc(selected.name)}">${recurringEnabled?`<label for="fixedCycle">支払周期</label><select id="fixedCycle" name="cycle" aria-describedby="fixedCycleImpact"><option value="monthly" ${selected.cycle!=='annual'?'selected':''}>月払い</option><option value="annual" ${selected.cycle==='annual'?'selected':''}>年払い</option></select><div id="fixedMonthGroup" ${selected.cycle==='annual'?'':'hidden'}><label for="fixedPaymentMonth">支払月</label><select id="fixedPaymentMonth" name="paymentMonth" ${selected.cycle==='annual'?'':'disabled'}>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${Number(selected.paymentMonth||month.slice(5))===i+1?'selected':''}>${i+1}月</option>`).join('')}</select></div>`:''}<label for="fixedAmount">${selected.cycle==='annual'?'予定年額（円）':'予定月額（円）'}</label><input id="fixedAmount" name="amount" type="number" inputmode="numeric" min="1" max="100000000" step="1" required value="${esc(selected.amount)}">${recurringEnabled?'<p id="fixedCycleImpact" class="small warn" hidden></p>':''}<label for="fixedDay">${selected.cycle==='annual'?'予定支払日（年1回）':'予定支払日（毎月）'}</label><input id="fixedDay" name="day" type="number" inputmode="numeric" min="1" max="31" step="1" required value="${selected.day}"><label for="fixedCategory">費目</label><select id="fixedCategory" name="category">${categories.map(([k,n])=>`<option value="${k}" ${selected.category===k?'selected':''}>${n}</option>`).join('')}</select><label><input name="active" type="checkbox" ${selected.active?'checked':''} ${selected.id&&!selected.active?'aria-describedby="fixedResumeHelp"':''}> 予定に含める</label>${selected.id&&!selected.active?'<p class="small" id="fixedResumeHelp">再開するには「予定に含める」をオンにして保存してください。表示月以降（未来月表示時は今月）の予定に反映されます。</p>':''}<p id="fixedError" class="error" role="alert" hidden></p><p id="fixedSaveNotice" class="small" role="status"></p><div class="row"><button type="button" id="fixedCancel">閉じる</button><button id="fixedSave" class="primary">保存</button></div>${selected.id&&selected.active?'<button type="button" id="fixedStop" class="fixed-stop">固定費を停止（表示月以降の予定から除外）</button><p class="small">停止しても実際の明細は変更しません。表示月より前の予定は残り、停止中から再開できます。再開は表示月以降の予定にだけ反映されます。未来月を表示中は今月が境界になります。</p>':''}${selected.id?'<button type="button" id="fixedDelete" class="fixed-delete">固定費の登録を削除</button><p class="small">誤登録した固定費を削除します。過去の支払明細は残ります。</p>':''}</form>`:'')+
 `<section class="card"><h2>有効な固定費</h2>${fixed.items.map(p=>`<article class="item"><span class="grow"><strong>${esc(p.name)}</strong><small>${p.cycle==='annual'?'年払い ・ ':'月払い ・ '}${esc(p.due)} ・ ${esc(names[p.category])}</small><small>${p.matches.length?'同名・同額の明細候補 '+p.matches.length+'件（未照合）':'同名・同額の明細候補なし'}</small>${p.sharedCandidates?'<small class="warn">同じ明細が複数の固定費の候補です。支払内容を確認してください。</small>':''}${p.matches.map(r=>`<button type="button" data-edit="${esc(r.id)}">${esc(r.date)} ${esc(stateNames[r.status])}を確認</button>`).join('')}${p.references.length?`<small>同名・金額違いの参考明細（未照合）</small>${p.references.map(r=>`<button type="button" data-edit="${esc(r.id)}">${esc(r.date)} ${yen(r.amount)} の参考明細を確認</button>`).join('')}`:''} </span><strong>${yen(p.amount)}</strong><button type="button" data-fixed="${esc(p.id)}">編集</button></article>`).join('')||'<p class="small">表示月の支払予定はありません</p>'}${recurringEnabled?plans.filter(p=>fixedActiveInMonth(p,month)&&p.cycle==='annual'&&p.paymentMonth!==Number(month.slice(5))).map(p=>`<article class="item"><span class="grow"><strong>${esc(p.name)}</strong><small>年払い ・ ${esc(fixedScheduleLabel(p))} ・ ${esc(names[p.category])}（表示月は対象外）</small></span><strong>${yen(p.amount)}</strong><button type="button" data-fixed="${esc(p.id)}">編集</button></article>`).join(''):''}</section><details class="card fixed-inactive"><summary>停止中の固定費（${plans.filter(p=>!p.active).length}件）</summary>${plans.filter(p=>!p.active).map(p=>`<div class="item"><span class="grow"><strong>${esc(p.name)}</strong><small>${p.cycle==='annual'?'年払い':'月払い'} ・ ${esc(fixedScheduleLabel(p))} ・ ${esc(names[p.category])}${p.activePeriods?' ・ '+monthLabel(parseFixedActivePeriods(p.activePeriods).at(-1).until)+'以降停止':''}</small></span><strong>${yen(p.amount)}</strong><button type="button" data-fixed="${esc(p.id)}">編集・再開</button></div>`).join('')||'<p class="small">なし</p>'}</details><button data-go="${fixedReturn}">${fixedReturn==='home'?'ホームへ戻る':'確認・設定へ戻る'}</button>`;
}else if(readingEntryMissing()){
 body='<section class="card"><h1 id="entryMissingTitle" tabindex="-1">明細を確認できません</h1><p role="alert">明細が削除されたか、表示月の対象外になりました。明細一覧から確認してください。</p><button type="button" data-go="list">明細一覧へ戻る</button></section>';
 }else{
 const old=rows.find(r=>r.id===edit),viewingOtherMonth=!old&&month!==today().slice(0,7);
const copyDraft=!old&&entryCopyDraft&&entryCopyDraft.scope===mode&&entryCopyDraft.uid===user.uid?entryCopyDraft.values:null;
if(copyDraft){entryCopyNotice=entryCopyDraft.notice;entryCopyDraft=null}
let r=old||copyDraft||{date:viewingOtherMonth?'':today(),store:'',amount:'',parts:emptyParts(),source:'manual',status:'pending',note:'',paymentMethod:lastPaymentMethod()??'unknown'};
 const reading=Boolean(old&&entryReading);
 const suggestion=!reading&&mode==='personal'&&old?personalMerchantSuggestion(old,personalRows,user.uid):null;
 if(suggestion)r={...r,parts:singleParts(suggestion.category,r.amount)};
 const receiptTextFields='<label for="ocr">認識テキスト・アプリ連携データ</label>'+(mode==='shared'?'<button type="button" id="pasteHandoff">コピー済みの連携データを貼り付ける</button><p id="pasteHandoffStatus" class="small" role="status"></p>':'')+'<textarea id="ocr" rows="3" maxlength="20000" placeholder="認識結果、またはiPhone写真のテキスト認識でコピーした文字を貼り付け"></textarea>';
 const storeSuggestions=[...new Set(rows.map(r=>String(r.store??'').trim()).filter(Boolean))].slice(0,50);
 const splitCount=categories.filter(([k])=>r.parts[k]).length;
 const openEntryDetails=Boolean(old)||splitCount>1;
 body=`${old?'<div class="entry-heading"><button type="button" class="entry-back-icon" data-go="'+(entryReturn==='review'?'review':entryReturn==='fixed'?'fixed':entryReturn==='home'?'home':'list')+'" aria-label="'+(entryReturn==='review'?'要確認一覧に戻る':entryReturn==='fixed'?'固定費一覧に戻る':entryReturn==='home'?'ホームに戻る':'明細一覧に戻る')+'" title="'+(entryReturn==='review'?'要確認一覧に戻る':entryReturn==='fixed'?'固定費一覧に戻る':entryReturn==='home'?'ホームに戻る':'明細一覧に戻る')+'"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><h1>明細を確認・修正</h1></div>':'<h1>取引を登録</h1>'}${!old&&entryCopyNotice?'<p class="small warn" role="status">'+esc(entryCopyNotice)+'</p>':''}${old?`<div class="row"><p class="small">取得元：${srcNames[r.source]} ・ ${stateNames[r.status]}</p><button type="button" id="copyEntry">複製して登録</button></div>`:mode==='personal'?'<div class="row entry-duplicate"><span class="small">個人の取引を登録します。</span><button type="button" data-go="list">既存明細を探す</button></div>':'<section class="entry-duplicate entry-duplicate-compact"><div class="row"><h2>カード利用のレシート</h2><button type="button" data-go="list">既存明細を探す</button></div><p class="small">カード通知の明細を優先し、未着の場合は待つか確定明細で欠落を確認してください。</p></section>'}${old&&matching(old).length?`<section class="card notice" aria-label="重複候補の確認"><h2>重複候補（自動削除しません）</h2><p class="small">日付・店舗・金額・取得元を確認し、同じ取引だけ片方を除外してください。</p>${hasMailManualCandidate(old,matching(old))?'<p class="small">メールと手入力の両方に候補があります。カードの正式明細とレシートを確認し、残す明細の費目・メモも確認してください。確認前でも、表示月の支出対象となる明細はそれぞれ計上されます。各明細の表示月への影響を確認してください。</p>':''}<h3>開いている明細（保存済み）</h3><p>${esc(old.date)} ／ ${esc(old.store)} ／ ${yen(old.amount)} ／ ${esc(srcNames[old.source])} ／ ${esc(stateNames[old.status])}</p>${duplicateDetails(old)}<button type="button" id="duplicateStatusJump" ${reading?'hidden':''}>この明細の確認状態へ移動</button><h3>比較する候補（保存済み）</h3>${matching(old).map(row=>'<div>'+item(row)+duplicateDetails(row)+'</div>').join('')}</section>`:''}${reading?'<section class="card entry-read-bar"><p role="status">閲覧中・内容は変更されません。編集開始時に最新の明細を確認します。</p><button type="button" id="beginEntryEdit" class="primary">編集する</button><p id="entryReadError" role="alert" hidden></p></section>':''}<form id="entry" class="card" novalidate ${reading?'data-entry-reading="true"':''}>${reading?'<fieldset disabled aria-label="明細の閲覧">':''}<div class="entry-core"><label for="entryAmount">合計金額（返金はマイナス）</label><input class="entry-amount" id="entryAmount" name="amount" type="number" inputmode="decimal" step="1" min="-100000000" max="100000000" required value="${esc(r.amount)}"><p class="small warn" id="entryAmountChange" role="status" hidden></p><label for="entryKind">取引区分</label><select id="entryKind" name="kind">${Object.entries(transactionTypes).map(([k,n])=>`<option value="${k}" ${transactionType(r)===k?'selected':''}>${n}</option>`).join('')}</select><button type="button" id="refundSign" class="link" hidden>合計と費目をマイナスにする</button><p class="small">チャージ・ATM出金・口座間移動は振替、カード代金引落はカード精算。代表・代理で払って返ってくる分は立替（支出に含めず別集計、返ってきたら立替をマイナスで登録して相殺）。</p><label for="entryStore">店舗・支払先・入金元</label><input id="entryStore" name="store" maxlength="120" required list="storeSuggestions" autocomplete="off" value="${esc(r.store)}"><datalist id="storeSuggestions">${storeSuggestions.map(name=>`<option value="${esc(name)}"></option>`).join('')}</datalist><label for="entryDate">利用日</label><input id="entryDate" type="date" name="date" required value="${esc(r.date)}" aria-describedby="receiptDateHint"><p id="receiptDateHint" class="small warn" role="status" hidden>日付候補を特定できませんでした。原本の利用日を確認してください。</p>${viewingOtherMonth?`<p class="small">表示中：${monthLabel(month)}。実際の利用日を選択してください。</p><button type="button" id="entryToday">今日を入力</button>`:''}${mode==='personal'?'<label for="entryVisibility">この明細の公開範囲</label><select id="entryVisibility" name="visibility" aria-describedby="entryVisibilityHint"><option value="shared" '+((old?old.visibility==='shared':r.visibility!=='private')?'selected':'')+'>共有相手にも表示'+(old?'':'（初期設定）')+'</option><option value="private" '+((old?old.visibility!=='shared':r.visibility==='private')?'selected':'')+'>本人のみ（非公開）</option></select><p class="small" id="entryVisibilityHint">'+(old?'選択中の公開範囲を保存します。共用家計には計上しません。':'初期設定は共有（共用家計には計上しません）。非公開は「本人のみ」を選択。')+'共有解除後も相手のコピーは回収できません。</p>':''}${old?'':'<p class="small" id="entryStatusNotice" role="status">確認状態は「'+stateNames[r.status]+'」で登録されます（詳細設定で変更可）'+(r.status==='pending'?'。確定明細と照合したら確認済にしてください。':'。')+'</p>'}</div><label id="supportField" hidden><input name="housingSupport" type="checkbox" ${r.housingSupport===true?'checked':''}> 家賃補助として記録</label>${mode==='shared'?'<div id="contributorField" hidden><label for="entryContributor">拠出者（共用費拠出のみ）</label><select id="entryContributor" name="contributorUid">'+contributorOptions(r.contributorUid)+'</select><p class="small" id="entryContributorHint">'+esc(contributorHint())+'</p></div>':''}<div id="expenseFields">${suggestion?'<p class="small" id="merchantSuggestion" role="status">初期の費目候補：'+esc(names[suggestion.category])+'（'+(suggestion.source==='history'?'本人の確認済み明細':'店舗名から推定')+'）。未保存です。必要に応じて変更してください。</p>':''}<p class="small" id="storeCategoryNotice" role="status" hidden></p><div class="quick-categories" role="group" aria-label="よく使う費目（最近使った順）">${recentQuickCategories(rows).map(k=>`<button type="button" data-quick-category="${k}" aria-pressed="false">${names[k]}</button>`).join("")}</div><label for="single">費目を一括設定（その他の費目も選べます）</label><select id="single" aria-describedby="entryCategoryError"><option value="">選択する</option>${categories.map(([k,n])=>`<option value="${k}" ${splitCount===1&&r.parts[k]?'selected':''}>${n}</option>`).join('')}</select><p id="entryCategoryError" class="small warn" role="alert" hidden></p><p id="collapsedDifference" class="small warn" role="status" hidden></p></div><p id="nonExpenseNotice" class="small" hidden>支出費目は不要です。保存時に費目を0にし、支出集計から除外します。</p><label for="entryPaymentMethod">支払い方法（任意）</label><select id="entryPaymentMethod" name="paymentMethod">${Object.entries(paymentMethods).map(([k,n])=>`<option value="${k}" ${(r.paymentMethod??(r.source==='mail'?'card':'unknown'))===k?'selected':''}>${n}</option>`).join('')}</select><label for="entryNote">メモ（任意）</label><textarea id="entryNote" name="note" maxlength="500" rows="2">${esc(r.note)}</textarea><details id="receipt-tools"><summary>レシート・アプリ連携（任意）</summary>${mode==='shared'?receiptTextFields+'<button type="button" id="mealLifeImport">アプリ連携データを確認</button><p class="small">MealLife・新生活ノートでコピーした3行のデータを上の欄に貼り付けます。保存は明示操作のみです。</p>':''}<label>レシートの文字認識（端末側）</label><input type="file" id="receiptImage" aria-label="レシート画像" accept="${receiptImageAccept}"><div class="row"><button type="button" id="readImage">画像を端末で読み取る</button><button type="button" id="cancelImage" hidden>中止</button><button type="button" id="clearReceiptImage" hidden>画像の選択を解除</button></div><p id="imageStatus" role="status" class="small"></p>${mode==='personal'?receiptTextFields:''}<button type="button" id="parse">日付・合計の候補を取得</button><p id="receiptParseStatus" class="small" role="status" hidden></p><button type="button" id="receiptDateJump" hidden>利用日を確認する</button><button type="button" id="reviewItems" aria-controls="receiptReview">商品別の費目候補を確認</button><div id="receiptReview" class="notice" hidden></div>${mode==='personal'&&!old?'<button type="button" id="personalNoticeImport">個人カード利用通知から入力</button><p class="small">本人のカード利用通知を貼り付けた場合のみ使用します。自動メール取込・送信元確認ではありません。</p>':''}<p class="small">画像・認識テキストは送信しません。金額・内訳は必ず確認してください。</p></details><details id="entryDetails" ${openEntryDetails?'open':''}><summary>詳細設定</summary><div id="splitDetailsWrap"><details id="splitDetails" ${splitCount>1?'open':''}><summary>費目を分ける・内訳を確認</summary><div id="parts">${categories.map(([k,n])=>`<div class="part"><label for="p_${k}">${n}</label><input id="p_${k}" name="p_${k}" type="number" step="1" value="${r.parts[k]||0}"></div>`).join('')}</div><div class="row"><strong>内訳の差額</strong><strong id="difference">0円</strong></div><button type="button" id="remainingUnknown" class="link" hidden>残額を未分類に入れる</button></details></div><label for="entryStatus">確認状態</label><select id="entryStatus" name="status" ${old?'aria-describedby="entryExclusionHelp"':''}>${Object.entries(stateNames).filter(([k])=>old||k!=='excluded').map(([k,n])=>`<option value="${k}" ${r.status===k?'selected':''}>${n}</option>`).join('')}</select>${old?'<p id="entryExclusionHelp" class="small">不要な明細は削除の代わりに「除外」を選んで保存すると、集計から外せます。'+((!demo||quickReviewDemo)?'戻すときは明細一覧の確認状態で「除外済」を選び、「未確定に戻す」を押してください（確認済へは直接戻らず未確定に戻ります）。この画面で確認状態を変更・保存しても復旧できます。':'明細一覧の確認状態で「除外済」を選び、明細を開いて確認状態を変更・保存すると復旧できます。')+'</p>':''}<label ${mode==='personal'?'hidden':''}><input type="checkbox" name="remember" ${mode==='personal'?'disabled':''}> 単一費目の場合、店舗分類を記憶する</label></details><div id="entryCandidates" class="notice" hidden></div><div id="formError" role="status"></div><div class="entry-save-bar"><button class="primary" id="save">${old?'変更を保存':'登録する'}</button></div>${reading?'</fieldset>':''}</form>`;
}
app.dataset.ledger=mode;const scopeLabel=mode==='personal'?'個人家計（本人）':'共用家計';app.innerHTML=(demo?'<p class="notice">デモ：保存先はこのページのメモリのみ。実データを入力しないでください。</p>':'')+(loadError?`<p class="error">${esc(loadError)}</p>`:'')+modeBar()+'<p class="scope-indicator">操作対象：'+scopeLabel+'</p>'+entryExclusionResult()+body;reorderLayout();wireMode();restoreModeFocus(modeFocus);wire();wireQuickReview();wireLayout();const beginEdit=$('#beginEntryEdit');if(beginEdit){beginEdit.onclick=()=>{if(saving||!entryReading||tab!=='add'||!user)return;selectData();if(!current().some(row=>row.id===edit)||(mode==='personal'&&!demo&&personalStatus!=='ready')){const error=$('#entryReadError');error.hidden=false;error.textContent='最新の明細を確認できません。明細一覧から開き直してください。';return}entryReading=false;render();const first=$('#entryAmount');first?.focus({preventScroll:true});first?.scrollIntoView({block:'center'})}}draftBaseline=entryCopyNotice?'':draftSignature();entryCopyNotice='';restoreFixedLanding();restoreEntryReviewLanding();restoreEntryHomeLanding();const showExcluded=$('#showExcludedEntry');if(showExcluded)showExcluded.onclick=showExcludedEntry;const undoExcluded=$('#undoExclusion');if(undoExcluded)undoExcluded.onclick=()=>void undoExclusion();const showNormal=$('#showNormalEntries');if(showNormal)showNormal.onclick=showNormalEntries;const exclusion=$('#entryExclusionResult');if(exclusion&&entryExclusionNotice?.focus){entryExclusionNotice.focus=false;exclusion.focus({preventScroll:true});exclusion.scrollIntoView({block:'center'})}if(entryAmountFocusPending){entryAmountFocusPending=false;if(tab==='add'&&!edit&&!entryReading)$('#entryAmount')?.focus({preventScroll:true})}if(openReceipt){const receipt=$('#receipt-tools');if(receipt){receipt.open=true;receipt.querySelector('#pasteHandoff')?.scrollIntoView({block:'start'})}}}
function matchesListStatus(r){return statusFilter?r.status===statusFilter:r.status!=='excluded'}
function matchesListFilter(r){return !filter||(filter.startsWith('kind:')?transactionType(r)===filter.slice(5):Boolean(r.parts[filter]))}
function matchesListConditions(r,matchesSearch=row=>matchesKanaSearch(row,search)){return matchesListStatus(r)&&matchesListFilter(r)&&matchesSearch(r)}
// The sticky header and bottom navigation can hide a focused result.
function ledgerEntryInView(element){
 const rect=element.getBoundingClientRect();
 const top=document.querySelector('header')?.getBoundingClientRect().bottom??0;
 const bottom=nav.hidden?window.innerHeight:Math.min(window.innerHeight,nav.getBoundingClientRect().top);
 return rect.top>=top&&rect.bottom<=bottom;
}
function listResults(){
 const results=$('#results'),focused=document.activeElement;
 const focusedRow=results.contains(focused)?focused.dataset.edit:undefined;
 const focusedStatic=results.contains(focused)&&['.ledger-subtotal summary','.ledger-count','.entry-receipt-dismiss','.entry-continue-register'].find(selector=>focused.matches(selector));
 const followedVisibleControl=(focusedRow!==undefined||['.entry-receipt-dismiss','.entry-continue-register'].includes(focusedStatic))&&ledgerEntryInView(focused);
 const clear=$('#clearFilters');clear.disabled=!filter&&!statusFilter&&!search;clear.hidden=clear.disabled;$('#activeFilterSummary').textContent=[filter?$('#filter').selectedOptions[0]?.textContent:'',statusFilter?$('#statusFilter').selectedOptions[0]?.textContent:''].filter(Boolean).join(' ／ ')?'（'+[filter?$('#filter').selectedOptions[0]?.textContent:'',statusFilter?$('#statusFilter').selectedOptions[0]?.textContent:''].filter(Boolean).join(' ／ ')+'）':'';const matchesSearch=kanaSearchPredicate(search);const list=current().filter(r=>matchesListConditions(r,matchesSearch));const summary=totals(list);const category=categories.find(([key])=>key===filter);const subtotal=statusFilter==='excluded'?'':` ／ 表示明細の純支出（返金反映）：<strong>${yen(summary.sum)}</strong>${list.some(r=>transactionType(r)==='advance')?' ／ 立替（返ってくる分） '+yen(summary.advance)+'（支出外）':''}${category?' ／ '+esc(category[1])+'内訳：'+yen(summary.p[category[0]]):''}`;const movementOpen=$('#results .ledger-subtotal')?.open;const movement=statusFilter==='excluded'?'':`<details class="ledger-subtotal" ${movementOpen?'open':''}><summary>収入・資金移動の内訳</summary><p class="small">収入 ${yen(summary.income)} ／ 振替 ${yen(summary.transfer)} ／ 共用費拠出 ${yen(summary.contribution)} ／ カード精算 ${yen(summary.settlement)}</p></details>`;const otherMonthMatches=search.trim()?rows.filter(r=>!r.date.startsWith(month)&&matchesListConditions(r,matchesSearch)).sort((a,b)=>b.date.localeCompare(a.date)||String(a.id).localeCompare(String(b.id))):[];const otherMonthSection=otherMonthMatches.length?`<section class="other-month-results" aria-label="表示月以外の一致"><h2>表示月以外で一致 ${otherMonthMatches.length}件</h2><p class="small">取得済みの範囲（${mode==='shared'?'共用は表示年のみ。他の年は表示月を切り替えて検索してください':'個人は取得済みの全期間'}）で、検索・絞り込みに合う明細です。上の件数・合計には含みません。押すとその月へ移動し、同じ条件で表示します。</p>${otherMonthMatches.slice(0,20).map(r=>`<button type="button" class="item" data-other-month="${esc(r.date.slice(0,7))}" data-other-id="${esc(r.id)}" aria-label="${esc(r.store)}（${esc(r.date)}）の月へ移動して表示"><span class="grow"><strong>${esc(r.store)}</strong><small>${esc(r.date)} ・ ${esc(srcNames[r.source])} ・ ${esc(stateNames[r.status])}${r.date>today()?' ・ 未来日':''}</small></span><span class="num transaction-amount">${yen(r.amount)}</span><span aria-hidden="true">›</span></button>`).join('')}${otherMonthMatches.length>20?'<p class="small">ほか '+(otherMonthMatches.length-20)+'件。検索語を絞ると見つけやすくなります。</p>':''}</section>`:'';const emptyList=search||filter||statusFilter?'<p>該当する明細はありません</p><p class="small">検索・絞り込み条件に合う明細が表示月にありません。条件を変えるか、絞り込みを解除してください。</p><button type="button" id="emptyClearFilters">条件を外して全件表示</button>':current().length?'<p>該当する明細はありません</p><p class="small">表示月の明細はすべて除外済みです。詳細な絞り込みで確認状態「除外済」を選ぶと、確認・復旧できます。</p>':'<p>表示月の明細はまだありません</p><p class="small">取引を登録するか、表示月を切り替えてください。</p><button type="button" id="emptyGoAdd">＋ 取引を登録</button>';results.innerHTML=`<p class="small ledger-count" tabindex="-1">${list.length}件${list.length?subtotal:''}</p>${groupByDate(list).map(([date,entries])=>{const dayExpense=entries.some(r=>isExpense(r)&&r.status!=='excluded');const dayLabel=dayExpense?` ・ 純支出${search||filter||statusFilter?'（表示分）':''} ${yen(totals(entries).sum)}`:'';return `<section class="date-group"><h2>${esc(date.replaceAll('-','/'))} ・ ${entries.length}件${dayLabel}</h2>${entries.map(quickReviewItem).join('')}</section>`}).join('')||emptyList}${otherMonthSection}${list.length?movement:''}`;if($('#emptyClearFilters'))$('#emptyClearFilters').onclick=()=>{if(!saving)clear.click()};if($('#emptyGoAdd'))$('#emptyGoAdd').onclick=()=>{if(!saving)changeTab('add')};results.querySelectorAll('[data-other-month]').forEach(b=>b.onclick=()=>{if(saving)return;const targetMonth=b.dataset.otherMonth,targetId=b.dataset.otherId;changeMonth(targetMonth,{userSelection:true});if(month!==targetMonth||tab!=='list')return;const landing=app.querySelector('#results [data-edit="'+CSS.escape(targetId)+'"]')??$('#results .ledger-count');landing?.focus({preventScroll:true});landing?.scrollIntoView({block:'center'})});bindEdit();wireQuickReview();
 const receipt=newEntryReceipt;
 if(receipt&&receipt.scope===mode&&receipt.uid===user?.uid&&receipt.month===month){
  const saved=list.find(row=>row.id===receipt.id&&row.date===receipt.date),target=saved?results.querySelector('[data-edit="'+CSS.escape(receipt.id)+'"]'):null;
  const notice=document.createElement('p');notice.id='newEntryReceipt';notice.className='notice entry-save-receipt';notice.setAttribute('role','status');notice.textContent='「'+receipt.store+'」を'+(receipt.restored?stateNames[receipt.status]+'に戻しました。除外を解除しました。取引種別に応じて集計に反映されます。':'登録しました。')+receipt.date+' ／ '+yen(receipt.amount)+' ／ '+stateNames[receipt.status]+'（保存時点）。'+(receipt.status==='excluded'?'除外済みのため集計対象外です。確認状態で除外済を選択すると確認できます。':receipt.reviewNeeded?'要確認に入りました'+(receipt.reviewReason?'（'+receipt.reviewReason+'）':'')+'。確認・設定タブの要確認で確認してください。':receipt.status==='pending'?(receipt.source==='manual'?'手入力の未確定明細です（要確認の対象外）。確定明細と照合して確認済にしてください。':'メール取込の未確定明細です（要確認の対象外）。確定明細と照合して確認済にしてください。'):'')+(target?'':' 現在の一覧に表示されていません。同期状態や絞り込みをご確認ください。');
  if(target){target.before(notice);target.classList.add('entry-just-added');target.setAttribute('aria-describedby',notice.id)}else results.prepend(notice);
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='entry-receipt-dismiss';dismiss.textContent='登録結果を閉じる';dismiss.onclick=()=>{
   // Explicit dismissal also cancels a pending jump when the first snapshot is late.
   if(entryEditLanding?.id===receipt.id)entryEditLanding=null;
   newEntryReceipt=null;notice.remove();dismiss.remove();
   target?.classList.remove('entry-just-added');target?.removeAttribute('aria-describedby');
   const next=target??results.querySelector('.ledger-count');
   next?.focus({preventScroll:true});
   if(next&&!ledgerEntryInView(next))next.scrollIntoView({block:'center'});
  };
  (target??notice).after(dismiss);
  if(!receipt.restored){
   const continueRegister=document.createElement('button');continueRegister.type='button';continueRegister.className='entry-continue-register';continueRegister.textContent='続けて登録';continueRegister.onclick=()=>{if(saving)return;changeTab('add');const amount=$('#entryAmount');amount?.focus({preventScroll:true});amount?.scrollIntoView({block:'center'})};
   dismiss.before(continueRegister);
   const dismissOnclick=dismiss.onclick;dismiss.onclick=()=>{continueRegister.remove();dismissOnclick()};
  }

 }
 if(focusedRow!==undefined||focusedStatic){
  const replacement=focusedStatic?results.querySelector(focusedStatic):results.querySelector('[data-edit="'+CSS.escape(focusedRow)+'"]');
  if(replacement){
   replacement.focus({preventScroll:true});
   // Do not pull the user back if they had already scrolled away manually.
   if(followedVisibleControl&&!ledgerEntryInView(replacement))replacement.scrollIntoView({block:'center'});
  }else $('#search').focus();
 }
 const landing=entryEditLanding;
 if(landing){
  if(landing.scope!==mode||landing.uid!==user?.uid||landing.month!==month||
     landing.anchor&&landing.anchor!==focused){entryEditLanding=null;return}
  const entry=list.find(row=>row.id===landing.id&&row.date===landing.date);
  const target=entry?results.querySelector('[data-edit="'+CSS.escape(entry.id)+'"]'):null;
  const next=target??results.querySelector('.ledger-count');
  next?.focus({preventScroll:true});
  const savedNotice=receipt?.id===landing.id?$('#newEntryReceipt'):null;
  if(savedNotice){
   // Prioritize the receipt and its row as a group, rather than centering only the row.
   const top=(document.querySelector('header')?.getBoundingClientRect().bottom??0)+8;
   const bottom=(nav.hidden?window.innerHeight:Math.min(window.innerHeight,nav.getBoundingClientRect().top))-8;
   const first=savedNotice.getBoundingClientRect(),last=(target??savedNotice).getBoundingClientRect();
   if(first.top<top||last.bottom>bottom)window.scrollBy({top:first.top-top,behavior:'instant'});
  }else if(next&&!ledgerEntryInView(next))next.scrollIntoView({block:'center'});
  // Personal and shared snapshots may arrive after the save resolved.
  if(target)entryEditLanding=null;else landing.anchor=next;
 }
}

// Keep the current month's filter controls mounted during data-only refreshes, including IME composition and disclosure state.
function refreshLedgerSnapshot(){if(tab==='list'&&app.dataset.ledger===mode&&$('#month')?.value===month&&$('#search')&&$('#results')&&!loadError&&(mode!=='personal'||personalStatus==='ready'||demo)){listResults();return}const panels=tab==='review'&&app.dataset.ledger===mode?['bankReview','bankReviewSummary','ledgerBackupPanel','ledgerExportPanel','accountBalancePanel'].map(id=>[id,document.getElementById(id)]):[];const guideOpen=tab==='review'&&app.dataset.ledger===mode&&$('#personalMailGuide')?.open;const budgetOpen=tab==='review'&&app.dataset.ledger===mode&&$('#budgetSettings')?.open;const monthAction=takeSharedYearFocus();render();if(monthAction&&document.activeElement===document.body)restoreMonthControlFocus(monthAction);for(const [id,panel] of panels){const replacement=document.getElementById(id);if(panel&&replacement)replacement.replaceWith(panel)}if(guideOpen&&$('#personalMailGuide'))$('#personalMailGuide').open=true;if(budgetOpen&&$('#budgetSettings'))$('#budgetSettings').open=true}
function bindEdit(){app.querySelectorAll('[data-edit]').forEach(b=>b.onclick=e=>{e.preventDefault();changeTab('add',b.dataset.edit);focusScreenHeadingIfDropped()})}

// Use fixed category colors, not transaction data, in the decorative gradient.
// The legend contains exact yen values and individually rounded percentages.
const categoryColors=['#356f9c','#377c5c','#a16b31','#8170aa','#b14d58','#447e88','#967b40','#62718b','#a4618a','#547b35','#a75e36','#858585'];
function annualChart(year,months){
 const positive=Math.max(0,...months.map(o=>o.v)),negative=Math.max(0,...months.map(o=>-o.v));
 const scale=positive+negative||1,baseline=positive+negative?positive/scale*100:100;
 return `<section class="card" data-home-section="annual"><div class="row"><h2>${year}年 支出推移</h2><strong>${yen(months.reduce((sum,o)=>sum+o.v,0))}</strong></div><div class="annual">${months.map(o=>{
  const sign=o.v<0?'negative':o.v>0?'positive':'zero',height=Math.abs(o.v)/scale*100,top=o.v>0?baseline-height:baseline;
  return `<button type="button" class="${o.m===month?'active':''}" data-month="${o.m}" aria-label="${o.n}月 ${yen(o.v)}" aria-current="${o.m===month?'true':'false'}" title="${yen(o.v)}"><span class="annual-plot" aria-hidden="true" style="--baseline:${baseline}%"><i class="${sign}" style="top:${top}%;height:${height}%"></i></span>${o.n}</button>`;
 }).join('')}</div><p class="small">基準線より上は支出、下は返金超過。棒を押すと該当月へ移動します。</p><details><summary>月別の金額を確認</summary>${months.map(o=>`<button type="button" class="annual-month row" data-month="${o.m}" aria-current="${o.m===month?'true':'false'}"><span>${o.n}月</span><strong class="num">${yen(o.v)}</strong></button>`).join('')}</details>${mode==='shared'?'<p class="small">共用家計は表示年を中心に取得します。</p>':''} </section>`;
}
function categoryChart(t){
 const composition=categoryComposition(t),donut=categoryView==='donut'&&!composition.reason;
 const bars=`${Object.values(t.p).every(v=>v===0)?'<p class="small">支出はまだありません</p>':''}${categories.filter(([k])=>t.p[k]!==0).map(([k,n])=>`<button type="button" class="category-drill" data-category-drill="${k}" aria-label="${n}の明細を表示（表示月）"><span class="row"><span class="grow">${n}</span><strong class="num">${yen(t.p[k])}</strong><span aria-hidden="true">›</span></span><span class="catbar"><span style="width:${Math.max(0,Math.min(100,Math.abs(t.p[k])/Math.max(1,Math.abs(t.sum))*100))}%"></span></span></button>`).join('')}`;
 let body=bars;
 if(donut){
  let from=0;
  const stops=composition.entries.map((e,i)=>{const to=i===composition.entries.length-1?100:Math.min(100,from+e.percent);const color=categoryColors[categories.findIndex(([key])=>key===e.key)];const stop=color+' '+from+'% '+to+'%';from=to;return stop});
  body='<div class="category-donut" style="background:conic-gradient('+stops.join(',')+')"><div><span class="small">支出合計</span><strong>'+yen(t.sum)+'</strong></div></div><div class="category-legend" aria-label="費目別の内訳">'+composition.entries.map(e=>'<button type="button" class="category-drill row" data-category-drill="'+e.key+'" aria-label="'+e.label+'の明細を表示（表示月）"><span class="grow"><i aria-hidden="true" style="background:'+categoryColors[categories.findIndex(([key])=>key===e.key)]+'"></i>'+e.label+'</span><strong class="num">'+yen(e.amount)+'</strong><span class="small category-percent">'+(e.percent<0.1?'0.1%未満':e.percent.toFixed(1)+'%')+'</span><span aria-hidden="true">›</span></button>').join('')+'</div><p class="small">割合は四捨五入のため、合計が100%にならない場合があります。</p>';
 }else if(categoryView==='donut'){
  const reason=composition.reason==='negative'?'返金などで負の費目があるため、棒グラフで表示します。':composition.reason==='empty'?'支出がないため、円グラフを表示できません。':'支出合計と内訳が一致しないため、棒グラフで表示します。';
  body='<p role="status" class="small">'+reason+'</p>'+bars;
 }
 return '<section class="card" data-home-section="categories"><h2>費目別の支出</h2><p class="small">費目を押すと、表示月のその費目の明細を表示します。</p><div class="category-view" role="group" aria-label="費目別支出の表示形式"><button type="button" data-category-view="bar" aria-pressed="'+(categoryView==='bar')+'">棒グラフ</button><button type="button" data-category-view="donut" aria-pressed="'+(categoryView==='donut')+'">ドーナツグラフ</button></div>'+body+'</section>';
}
function wireCategoryChart(){
 app.querySelectorAll('[data-category-drill]').forEach(b=>b.onclick=()=>{if(saving||tab!=='home'||!mayLeaveDraft())return;filter=b.dataset.categoryDrill;statusFilter='';search='';changeTab('list',null,true);$('#results .ledger-count')?.focus({preventScroll:true})});
 app.querySelectorAll('[data-category-view]').forEach(b=>b.onclick=()=>{
  if(saving||tab!=='home'||categoryView===b.dataset.categoryView)return;
  categoryView=b.dataset.categoryView;
  try{if(!demo)localStorage.setItem('futari-chart-v1:'+layoutOwner,categoryView)}catch{}
  const section=app.querySelector('[data-home-section="categories"]');if(!section)return;
  section.outerHTML=categoryChart(totals(current()));wireCategoryChart();
  app.querySelector('[data-category-view="'+categoryView+'"]')?.focus({preventScroll:true});
 });
}
function confirmExistingTransfer(receipt,entry,source,changes){
 const differences=[];
 if(receipt.date!==entry.date)differences.push('利用日');
 if(receipt.store!==entry.store)differences.push('店舗名');
 const warning=differences.length?differences.join('・')+'が異なります。同じ支払いか確認してください。':'';
 const transferLine='転記元（'+source+'）：'+receipt.date+' ／ '+receipt.store+' ／ 合計 '+yen(receipt.receiptTotal);
 const entryLine='反映先（共用家計の既存明細）：'+entry.date+' ／ '+entry.store+' ／ 合計 '+yen(entry.amount);
 return confirm([
  'この明細の費目に反映しますか？',
  transferLine,
  entryLine,
  warning,
  ...(changes.length?changes:['変更される費目はありません。']),
  '反映後、内容を確認して保存してください。'
 ].filter(Boolean).join('\n'));
}
function wire(){app.querySelectorAll('.review-fold').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)reviewFoldOpen.add(d.id);else reviewFoldOpen.delete(d.id)}));wireMailSyncRead();app.querySelectorAll('[data-review-jump]').forEach(b=>b.onclick=()=>{if(saving)return;const target=document.getElementById(b.dataset.reviewJump);if(!target)return;if(target.tagName==='DETAILS')target.open=true;const heading=target.querySelector('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}target.scrollIntoView({block:'start'})});if($('#pendingReviewJump'))$('#pendingReviewJump').onclick=()=>{if(saving)return;const q=$('#reviewQueue');if(!q)return;q.scrollIntoView({block:'start'});($('#reviewFilter')??$('#reviewQueueTitle'))?.focus({preventScroll:true})};app.querySelectorAll('[data-other-month-review]').forEach(b=>b.onclick=()=>{if(saving||!mayLeaveDraft())return;reviewFilter='';const target=b.dataset.otherMonthReview;if(tab!=='review')changeTab('review',null,true);if(tab!=='review')return;changeMonth(target);if(month!==target)return;const q=$('#reviewQueue');if(!q)return;q.scrollIntoView({block:'start'});($('#reviewFilter')??$('#reviewQueueTitle'))?.focus({preventScroll:true})});
if($('#copyEntry'))$('#copyEntry').onclick=()=>{if(saving||tab!=='add'||!edit||!mayLeaveDraft())return;const source=rows.find(row=>row.id===edit);if(!source)return;entryCopyDraft={scope:mode,uid:user.uid,notice:'「'+source.store+'」を複製しました。利用日は今日、確認状態は未確定、メモは空にしています'+(mode==='personal'?'。公開範囲は初期設定の共有にしています':'')+'。内容を確認して登録してください（未保存です）。',values:{date:today(),store:source.store,amount:source.amount,parts:{...source.parts},source:'manual',status:'pending',note:'',kind:transactionType(source),paymentMethod:source.paymentMethod??(source.source==='mail'?'card':'unknown'),housingSupport:source.housingSupport===true,visibility:'shared',...(source.contributorUid?{contributorUid:source.contributorUid}:{})}};edit=null;entryReading=false;entryReturn='list';tab='add';render();window.scrollTo(0,0);pushHistory();const amount=$('#entryAmount');amount?.focus({preventScroll:true});amount?.scrollIntoView({block:'center'})};
if($('#homeReviewJump'))$('#homeReviewJump').onclick=()=>{if(saving)return;reviewFilter='';if(tab!=='review')changeTab('review');if(tab!=='review')return;const q=$('#reviewQueue');if(!q)return;q.scrollIntoView({block:'start'});($('#reviewFilter')??$('#reviewQueueTitle'))?.focus({preventScroll:true})};if($('#homeBudgetJump'))$('#homeBudgetJump').onclick=()=>{if(saving)return;if(tab!=='review')changeTab('review');if(tab!=='review')return;const target=$('#budgetSettings');if(!target)return;target.open=true;const heading=target.querySelector('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}target.scrollIntoView({block:'start'})};if($('#homePendingJump'))$('#homePendingJump').onclick=()=>{if(saving||tab!=='home'||!mayLeaveDraft())return;statusFilter='pending';filter='';search='';changeTab('list',null,true);$('#results .ledger-count')?.focus({preventScroll:true})};if($('#homePreviousJump'))$('#homePreviousJump').onclick=()=>{if(saving||tab!=='home'||!mayLeaveDraft())return;const previous=adjacentMonth(month,-1);if(!previous)return;filter='';statusFilter='';search='';changeMonth(previous,{userSelection:true,confirmed:true});if(month!==previous)return;changeTab('list',null,true);$('#results .ledger-count')?.focus({preventScroll:true})};if($('#homeDuplicateReview'))$('#homeDuplicateReview').onclick=()=>{if(saving||!mayLeaveDraft())return;reviewFilter='duplicate';changeTab('review',null,true)};if($('#homeRecurringReload'))$('#homeRecurringReload').onclick=()=>{if(saving||tab!=='home')return;liveFixed=null;ensureLiveFixed(true);render()};wireCategoryChart();app.querySelectorAll('[data-kind-drill]').forEach(b=>b.onclick=()=>{if(saving||tab!=='home'||!mayLeaveDraft())return;filter='kind:'+b.dataset.kindDrill;statusFilter='';search='';changeTab('list',null,true);$('#results .ledger-count')?.focus({preventScroll:true})});wireBankReview();app.querySelectorAll('[data-balance-open]').forEach(b=>b.onclick=()=>{if(saving)return;if(tab!=='review')changeTab('review');if(tab!=='review')return;const panel=$('#accountBalancePanel'),read=$('#balanceRead');if(!panel||!read)return;read.focus({preventScroll:true});panel.scrollIntoView({block:'start'})});app.querySelectorAll('[data-bank-open]').forEach(b=>b.onclick=()=>{if(saving)return;if(tab!=='review')changeTab('review');if(tab!=='review')return;const panel=$('#bankReview'),load=$('#bankReload');if(!panel||!load||load.disabled)return;load.focus({preventScroll:true});panel.scrollIntoView({block:'start'});load.click()});if($('#reviewFilter'))$('#reviewFilter').onchange=e=>{if(saving||!mayLeaveDraft()){e.target.value=reviewFilter;return}reviewFilter=e.target.value;render();$('#reviewFilter')?.focus({preventScroll:true})};if($('#reviewFilterReset'))$('#reviewFilterReset').onclick=()=>{if(saving||!mayLeaveDraft())return;reviewFilter='';render();$('#reviewFilter')?.focus({preventScroll:true})};if($('#monthEndPending'))$('#monthEndPending').onclick=()=>{if(saving||tab!=='review'||!mayLeaveDraft())return;statusFilter='pending';filter='';search='';changeTab('list',null,true);$('#results .ledger-count')?.focus({preventScroll:true})};if($('#reloadRecurringFixed'))$('#reloadRecurringFixed').onclick=()=>{if(saving||!mayLeaveDraft())return;fixedEdit=null;liveFixed=null;render()};if(tab==='fixed'&&$('#fixedNew')){const open=id=>{if(saving)return;if(!mayLeaveDraft())return;fixedEdit=id;render();pushHistory();const heading=$('#fixedFormTitle');heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'start'})};$('#fixedNew').onclick=()=>open('new');app.querySelectorAll('[data-fixed]').forEach(b=>b.onclick=()=>open(b.dataset.fixed));if($('#fixedCancel'))$('#fixedCancel').onclick=()=>{
 if(saving||!mayLeaveDraft())return;
 finishFixedEdit(fixedEdit,undefined,null,'push');
};if($('#fixedForm')){const f=$('#fixedForm'),selected=fixedPlans().find(p=>p.id===fixedEdit),notice=f.querySelector('#fixedSaveNotice');let fixedValidationError=false;const fixedFields=()=>[[f.elements.name,'名称','名称を入力してください'],[f.elements.amount,f.querySelector('label[for="fixedAmount"]').textContent.replace(/（円）$/,''),'1以上の整数で入力してください'],[f.elements.day,f.querySelector('label[for="fixedDay"]').textContent,'1〜31の整数で入力してください']];const showFixedValidation=focusFirst=>{const invalid=fixedFields().filter(([field])=>!field.validity.valid||field===f.elements.name&&!field.value.trim());for(const [field] of fixedFields()){if(invalid.some(([bad])=>bad===field)){field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','fixedError')}else{field.removeAttribute('aria-invalid');field.removeAttribute('aria-describedby')}}fixedValidationError=invalid.length>0;const error=f.querySelector('#fixedError');if(!fixedValidationError){if(error.dataset.validation==='true'){error.hidden=true;error.textContent='';delete error.dataset.validation}return false}error.dataset.validation='true';error.hidden=false;error.textContent=invalid.map(([field,label,hint])=>label+((field.validity.valueMissing||field===f.elements.name&&!field.value.trim())?'が未入力です':'は'+hint)).join('。')+'。入力は保持しています。保存はしていません。';if(focusFirst){invalid[0][0].focus({preventScroll:true});invalid[0][0].scrollIntoView({block:'center'})}return true};const updateCycleImpact=()=>{
 const target=f.querySelector('#fixedCycleImpact');if(!target)return;
 const impact=recurringCycleImpact(selected,f.elements.cycle.value,Number(f.elements.amount.value));
 target.hidden=!impact;
 target.textContent=impact?'周期を変えても金額は自動換算しません。この固定費1件の年換算額（参考）：保存済み '+yen(impact.before)+' → 編集後 '+(impact.after===null?'金額を確認してください':yen(impact.after))+'。支払周期に合わせた金額か確認してください。':'';
 };f.addEventListener('input',()=>{notice.textContent='';if(fixedValidationError)showFixedValidation(false);updateCycleImpact()});if(recurringEnabled){const updateCycle=()=>{const annual=f.elements.cycle.value==='annual';$('#fixedMonthGroup').hidden=!annual;f.elements.paymentMonth.disabled=!annual;f.querySelector('label[for="fixedAmount"]').textContent=annual?'予定年額（円）':'予定月額（円）';f.querySelector('label[for="fixedDay"]').textContent=annual?'予定支払日（年1回）':'予定支払日（毎月）';updateCycleImpact()};f.elements.cycle.onchange=updateCycle;updateCycle()}const persistFixed=async raw=>{if(saving)return;const v=selected?.id?withFixedActive(selected,raw,month<today().slice(0,7)?month:today().slice(0,7)):raw;const scope=mode,uid=user.uid;let unlock=()=>{};try{if(recurringEnabled)validateRecurringFixedCost(v);else validateFixedCost(v);
 const error=f.querySelector('#fixedError');error.hidden=true;error.textContent='';notice.textContent='';
 if(fixedFieldsUnchanged(selected,v)){notice.textContent='固定費に変更はありません。';return}
 // 同じ有効な固定費をもう1件作ると支払予定が二重に計上されるため、保存前に確認する（保存自体は妨げない）。
 // 金額だけ違う同名・同支払日・同費目も、金額変更のつもりの二重登録で月額予定が膨らむため確認する。
 // 既存の同名2件の金額だけを直す場合は、意図的な併存として確認を繰り返さない。
 // 名称の空白・中黒・かな表記ゆれ（東京 ガス／ﾄｳｷｮｳｶﾞｽ等）だけ違う2件目も
 // 二重登録確認の対象にする。表記ゆれで確認をすり抜けると月額予定が膨らむ。
 const fixedNameKey=name=>stripMiddleDot(foldKana(normalize(name))).replace(/\s+/g,'');
 const fixedKeyChanged=!selected||!selected.active&&v.active||normalize(selected.name)!==normalize(v.name)||selected.day!==v.day||selected.category!==v.category||(selected.cycle??'monthly')!==(v.cycle??'monthly')||((v.cycle??'monthly')==='annual'&&selected.paymentMonth!==v.paymentMonth);
 const duplicateFixed=v.active&&fixedKeyChanged?fixedPlans().find(plan=>plan.id!==selected?.id&&plan.active&&fixedNameKey(plan.name)===fixedNameKey(v.name)&&plan.day===v.day&&plan.category===v.category&&(plan.cycle??'monthly')===(v.cycle??'monthly')&&((v.cycle??'monthly')!=='annual'||plan.paymentMonth===v.paymentMonth)):null;
 if(duplicateFixed&&!confirm((normalize(duplicateFixed.name)!==normalize(v.name)?'表記が近い有効な固定費「'+duplicateFixed.name+'」が既にあります。':'')+(duplicateFixed.amount===v.amount?'同じ金額・支払日・費目の有効な固定費が既にあります。このまま保存すると支払予定が二重に計上されます。保存しますか？':'同じ支払日・費目の有効な固定費（'+yen(duplicateFixed.amount)+'）が既にあります。金額を変更する場合は既存の固定費を編集してください。このまま保存すると支払予定が二重に計上されます（合計'+yen(duplicateFixed.amount+v.amount)+'）。保存しますか？'))){notice.textContent='保存を取り消しました。既存の固定費を確認してください。入力内容は保持しています。';return}
 saving=true;unlock=lockPendingForm(f);$('#fixedSave').disabled=true;const id=await saveFixed(v,selected,scope,uid);if(user?.uid!==uid||mode!==scope)return;finishFixedEdit(id,v.active,'「'+v.name+'」を'+(!selected?'追加しました':selected.active&&!v.active?'停止しました。停止中の固定費から再開できます':!selected.active&&v.active?'再開しました':'保存しました')+'。')} catch(err){if(user?.uid===uid&&mode===scope&&$('#fixedError')){$('#fixedError').hidden=false;$('#fixedError').textContent=err.message;$('#fixedSave').disabled=false}}finally{unlock();saving=false}};f.onsubmit=e=>{e.preventDefault();if(showFixedValidation(true))return;void persistFixed({name:f.elements.name.value.trim(),amount:Number(f.elements.amount.value),day:Number(f.elements.day.value),category:f.elements.category.value,active:f.elements.active.checked,...(recurringEnabled&&f.elements.cycle.value==='annual'?{cycle:'annual',paymentMonth:Number(f.elements.paymentMonth.value)}:{})})};if($('#fixedStop'))$('#fixedStop').onclick=()=>{if(saving||!selected||!selected.active)return;if(!confirm((mode==='personal'?'個人家計':'共用家計')+'の「'+selected.name+'」を停止しますか？ '+monthLabel(month<today().slice(0,7)?month:today().slice(0,7))+'以降の予定から外れ、それより前の予定と実際の明細は残ります。停止中から再開できます。'+(hasDraft()?' 未保存の編集内容は破棄します。':'')))return;void persistFixed({name:selected.name,amount:selected.amount,day:selected.day,category:selected.category,active:false,...(recurringEnabled&&selected.cycle==='annual'?{cycle:'annual',paymentMonth:selected.paymentMonth}:{})})};if($('#fixedDelete'))$('#fixedDelete').onclick=async()=>{if(saving||!selected)return;const scope=mode,uid=user.uid;if(!confirm((scope==='personal'?'個人家計':'共用家計')+'の固定費「'+selected.name+'」を完全に削除しますか？ 復元できません。実際の支払明細は削除しません。'+(hasDraft()?' 未保存の編集内容は破棄します。':'')))return;let unlock=()=>{};try{saving=true;unlock=lockPendingForm(f);await deleteFixed(selected,scope,uid);if(user?.uid!==uid||mode!==scope)return;finishFixedEdit(null,false,'「'+selected.name+'」を削除しました。')} catch(err){if(user?.uid===uid&&mode===scope&&$('#fixedError')){$('#fixedError').hidden=false;$('#fixedError').textContent=err.message}}finally{unlock();saving=false}}}}app.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{changeTab(b.dataset.go);focusScreenHeadingIfDropped()});if(tab==='home'){const dismiss=$('#quickReviewDismiss');if(dismiss)dismiss.onclick=()=>{if(saving)return;const anchorId=quickReviewAnchorId;quickReviewMessage='';quickReviewAnchorId=null;render();const target=anchorId?app.querySelector('[data-home-section="recent"] [data-edit="'+CSS.escape(anchorId)+'"]'):null;target?.focus({preventScroll:true});if(target&&!ledgerEntryInView(target))target.scrollIntoView({block:'center'})}}app.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{changeMonth(b.dataset.month,{userSelection:true,keyboardOrigin:b})});if($('#month'))$('#month').onchange=e=>{const input=e.currentTarget;if(!input.value||saving){input.value=month;return}changeMonth(input.value,{userSelection:true,keyboardOrigin:input})};bindEdit();if($('#filter')){$('#statusFilter').value=statusFilter;$('#statusFilter').onchange=e=>{statusFilter=e.target.value;listResults()};$('#filter').value=filter;$('#filter').onchange=e=>{filter=e.target.value;listResults()};$('#search').oninput=e=>{search=e.target.value;listResults()};$('#search').onsearch=e=>{search=e.target.value;listResults()};$('#clearFilters').onclick=()=>{filter='';statusFilter='';search='';$('#statusFilter').value='';$('#filter').value='';$('#search').value='';listResults();$('#results .ledger-count').focus()};listResults()}
if($('#entry')){const f=$('#entry'),el=k=>f.elements[k],openedRow=rows.find(r=>r.id===edit);
 // Required-field errors are shown in the page (not only the browser bubble),
 // naming every missing field at once so iPhone Safari users see what to fix.
 const entryFieldLabels={amount:'合計金額',store:'店舗・支払先・入金元',date:'利用日'};
 const entryRequiredFields=[el('amount'),el('store'),el('date')];
 const clearEntryFieldError=field=>{field.removeAttribute('aria-invalid');const described=(field.getAttribute('aria-describedby')||'').split(/\s+/).filter(token=>token&&token!=='formError');if(described.length)field.setAttribute('aria-describedby',described.join(' '));else field.removeAttribute('aria-describedby')};
 const clearEntryValidationMessage=()=>{const message=$('#formError');if(message&&message.textContent.startsWith('入力を確認してください')){message.textContent='';message.classList.remove('warn')}};
 function showEntryValidation(){
  const invalid=entryRequiredFields.filter(field=>!field.disabled&&!field.validity.valid);
  entryRequiredFields.forEach(field=>{if(!invalid.includes(field))clearEntryFieldError(field)});
  if(!invalid.length){clearEntryValidationMessage();return true}
  invalid.forEach(field=>{field.setAttribute('aria-invalid','true');const described=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));described.add('formError');field.setAttribute('aria-describedby',[...described].join(' '))});
  const message=$('#formError');
  message.classList.add('warn');
  message.textContent='入力を確認してください：'+invalid.map(field=>entryFieldLabels[field.name]+(field.validity.valueMissing?'が未入力です':field.name==='amount'?'は-100,000,000〜100,000,000の整数で入力してください':field.name==='store'?'は120文字以内で入力してください':'を正しく入力してください')).join('／')+'。入力内容は保持しています。';
  const first=invalid[0];first.focus({preventScroll:true});if(!ledgerEntryInView(first)||!ledgerEntryInView(message))first.scrollIntoView({block:'center'});
  return false;
 }
 // Zero amounts, sign mismatches and whitespace-only store names pass the
 // browser validity checks and used to surface only as a generic message at
 // the bottom of the form. Name the field and land on it, like the
 // required-field errors above. validate() itself is unchanged.
 let entrySemanticError=false;
 function entrySemanticIssues(){
  const issues=[],amount=Number(el('amount').value),kind=el('kind').value;
  if(el('amount').value!==''&&Number.isInteger(amount)){
   if(amount===0)issues.push([el('amount'),'合計金額は0円では登録できません。返金はマイナス、それ以外はプラスで入力してください']);
   else if(kind==='refund'&&amount>0)issues.push([el('amount'),'返金は合計金額をマイナスで入力してください（「合計と費目をマイナスにする」でも直せます）']);
   else if(kind!=='refund'&&kind!=='advance'&&amount<0)issues.push([el('amount'),'「'+transactionTypes[kind]+'」は合計金額をプラスで入力してください。返金の場合は取引区分を「返金」にしてください']);
  }
  if(el('store').value&&!el('store').value.trim())issues.push([el('store'),'店舗・支払先・入金元は空白だけでは登録できません']);
  return issues;
 }
 function showEntrySemanticValidation(focusFirst=true){
  const issues=entrySemanticIssues();
  [el('amount'),el('store')].forEach(field=>{if(!issues.some(([bad])=>bad===field))clearEntryFieldError(field)});
  entrySemanticError=issues.length>0;
  if(!issues.length){clearEntryValidationMessage();return true}
  issues.forEach(([field])=>{field.setAttribute('aria-invalid','true');const described=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));described.add('formError');field.setAttribute('aria-describedby',[...described].join(' '))});
  const message=$('#formError');
  message.classList.add('warn');
  message.textContent='入力を確認してください：'+issues.map(([,text])=>text).join('／')+'。入力内容は保持しています。保存はしていません。';
  if(focusFirst){const first=issues[0][0];first.focus({preventScroll:true});if(!ledgerEntryInView(first)||!ledgerEntryInView(message))first.scrollIntoView({block:'center'})}
  return false;
 }
 entryRequiredFields.forEach(field=>field.addEventListener('input',()=>{if(field.validity.valid)clearEntryFieldError(field);if(entrySemanticError){showEntrySemanticValidation(false);return}if(entryRequiredFields.every(item=>item.disabled||item.validity.valid))clearEntryValidationMessage()}));
 el('kind').addEventListener('change',()=>{if(entrySemanticError)showEntrySemanticValidation(false)});
 el('status').addEventListener('change',()=>{const notice=$('#entryStatusNotice');if(notice&&!openedRow)notice.textContent='確認状態は「'+stateNames[el('status').value]+'」で登録されます（詳細設定で変更可）'+(el('status').value==='pending'?'。確定明細と照合したら確認済にしてください。':'。')});
if($('#duplicateStatusJump'))$('#duplicateStatusJump').onclick=()=>{if(saving)return;if($('#entryDetails'))$('#entryDetails').open=true;const status=$('#entryStatus');status.focus({preventScroll:true});status.scrollIntoView({block:'center'})};let transferred=null,transferredRaw='',dateChosen=false;const image=$('#receiptImage'),readImage=$('#readImage'),cancelImage=$('#cancelImage'),imageStatus=$('#imageStatus'),ocrText=$('#ocr');let ocrInputRevision=0;ocrText.addEventListener('input',()=>{ocrInputRevision++});const pasteHandoff=$('#pasteHandoff');if(pasteHandoff){const status=$('#pasteHandoffStatus');pasteHandoff.onclick=async()=>{if(saving||ocrController||pasteHandoff.disabled||mode!=='shared')return;const initial=ocrText.value,version=ocrInputRevision,uid=user?.uid;pasteHandoff.disabled=true;status.textContent='';try{const raw=await navigator.clipboard.readText();if(!f.isConnected||mode!=='shared'||user?.uid!==uid||saving)return;if(ocrController||ocrText.value!==initial||ocrInputRevision!==version){status.textContent='読み取り中に入力が変わったため、現在の内容を保持しました。';return}if(typeof raw!=='string'||raw.length>20000)throw Error('連携形式');const isNewLife=raw.trim().split(/\r?\n/)[2]?.startsWith('NewLife purchase v1 ');(isNewLife?parseNewLifePurchase:parseMealLifeReceipt)(raw);if(initial.trim()&&initial!==raw&&!confirm('現在の認識テキストをコピー済みの連携データで置き換えますか？'))return;ocrText.value=raw;ocrText.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='連携データを貼り付けました。「アプリ連携データを確認」を押してください。まだ明細には反映していません。'}catch{if(f.isConnected)status.textContent='連携データを取得できませんでした。新生活ノート・献立アプリからコピーし、入力欄に手動で貼り付けてください。'}finally{if(f.isConnected)pasteHandoff.disabled=false}}}const clearImage=$('#clearReceiptImage'),syncClearImage=()=>{clearImage.hidden=image.disabled||!image.files?.length};image.onchange=()=>{imageStatus.textContent='';syncClearImage()};clearImage.onclick=()=>{if(saving||image.disabled||ocrController)return;image.value='';imageStatus.textContent='画像の選択を解除しました。';syncClearImage();image.focus()};cancelImage.onclick=()=>abortOcr();readImage.onclick=async()=>{if(saving||readImage.disabled||ocrController)return;const file=image.files?.[0];if(!file){imageStatus.textContent='JPEG・PNG・WebP画像を選んでください。';return}if(ocrText.value.trim()&&!confirm('現在の認識テキストを画像から読み取った結果に置き換えますか？'))return;const initial=ocrText.value,version=ocrInputRevision,controller=new AbortController();ocrController=controller;let adopted=false;readImage.disabled=true;image.disabled=true;syncClearImage();cancelImage.hidden=false;imageStatus.textContent='端末内で読み取り中。初回はOCR資材を取得します。';try{const result=await recognizeReceiptImage(file,controller.signal);if(controller.signal.aborted||!f.isConnected||ocrController!==controller)return;if(ocrText.value!==initial||ocrInputRevision!==version){imageStatus.textContent='認識中にテキストが変更されたため上書きしませんでした。';return}ocrText.value=result;clearReceiptParseStatus();previewCandidates();adopted=hasReceiptMoney(result);imageStatus.textContent=adopted?'文字を読み取りました。日付・合計の候補を取得し、元のレシートと確認してください。':'金額候補を特定できませんでした。認識テキストを保持しました。同じ画像で再試行するか、テキストを修正してください。';}catch(err){if(f.isConnected)imageStatus.textContent=controller.signal.aborted?'読み取りを中止しました。':(err instanceof Error?err.message:'読み取りに失敗しました。写真アプリの文字認識を貼り付けられます。')}finally{if(ocrController===controller)ocrController=null;if(f.isConnected){if(adopted)image.value='';image.disabled=false;readImage.disabled=false;cancelImage.hidden=true;syncClearImage()}}};let lastPreviewQuery,lastPreviewRows,lastPreviewTransfer;function previewCandidates(){const panel=$('#entryCandidates');if(openedRow)return;const input={date:el('date').value,store:el('store').value.trim(),amount:Number(el('amount').value),kind:el('kind').value};const transferCurrent=Boolean(transferred&&ocrText.value===transferredRaw&&normalize(input.store)===normalize(transferred.store));const query=JSON.stringify([input.date,input.store,input.amount,input.kind,month,transferCurrent]);if(query===lastPreviewQuery&&rows===lastPreviewRows&&transferred===lastPreviewTransfer)return;lastPreviewQuery=query;lastPreviewRows=rows;lastPreviewTransfer=transferred;if(!input.date){panel.replaceChildren();panel.hidden=true;return}if(!demo&&mode==='shared'&&input.date.slice(0,4)!==month.slice(0,4)){panel.replaceChildren();panel.hidden=false;panel.textContent='表示年以外の日付です。保存前にサーバーで前後2日の明細を確認します。';return}const matches=transferred&&input.kind==='expense'&&input.date===transferred.date&&input.amount===transferred.receiptTotal?mealLifeCandidates({...transferred,store:input.store},rows):entryCandidates(input,rows);panel.replaceChildren();panel.hidden=!matches.length;if(!matches.length)return;const text=document.createElement('p');text.textContent=`同額の既存明細候補 ${matches.length} 件。別の取引の場合は新規登録できます。`;panel.append(text);for(const row of matches.slice(0,5)){const b=document.createElement('button');b.type='button';b.className='item';b.textContent=`${row.date} ／ ${row.store} ／ ${yen(row.amount)} ／ ${srcNames[row.source]} ／ ${paymentMethods[row.paymentMethod??(row.source==='mail'?'card':'unknown')]??'未指定'} ／ ${stateNames[row.status]}`;const breakdown=categories.filter(([k])=>row.parts?.[k]).map(([k,label])=>label+' '+yen(row.parts[k])).join(' ／ ');b.textContent+=' ／ 費目：'+(breakdown||'内訳なし');if(transferCurrent&&input.kind==='expense'&&input.date===transferred.date&&input.amount===transferred.receiptTotal&&transferValuesMatch(transferred,row))b.textContent+=' ／ 連携内容と一致（同じ取引か要確認）';b.onclick=()=>{if(!saving&&confirm('入力中の明細は保存せず、既存明細を開きますか？ レシート・連携テキストは確認用に引き継ぎます。')){const handoff=$('#ocr').value;changeTab('add',row.id,true,true);if(handoff.trim()&&$('#ocr')){$('#ocr').value=handoff;$('#receipt-tools').open=true;$('#formError').textContent='認識テキストを引き継ぎました。既存明細は変更していません。必要に応じて原本を確認し、内訳を入力してください。'}}};panel.append(b)}if(matches.length>5){const more=document.createElement('p');more.textContent='ほか '+(matches.length-5)+' 件。明細一覧で確認してください。';panel.append(more)}}const suggestionNotice=$('#merchantSuggestion');let autoSuggestion=suggestionNotice?$('#single').value:null;
function retireSuggestion(){autoSuggestion=null;if(suggestionNotice)suggestionNotice.hidden=true}
function reconcileSuggestion(){
 if(!autoSuggestion)return;
 const current=el('amount').valueAsNumber;
 // Explicit changes to the allocation take precedence over the initial hint.
 if($('#single').value!==autoSuggestion||categories.some(([k])=>Number(el('p_'+k).value)!==(k===autoSuggestion?(Number.isFinite(current)?current:0):0))){retireSuggestion();return}
 if(normalize(el('store').value)===normalize(openedRow.store)&&el('date').value===openedRow.date&&el('kind').value==='expense')return;
 autoSuggestion=null;$('#single').value='unknown';for(const [k] of categories)el('p_'+k).value=k==='unknown'?el('amount').value:0;
 suggestionNotice.textContent='店舗・利用日・取引区分の変更により初期の費目候補を解除しました。費目を確認してください。';
}
const storeCategoryNotice=$('#storeCategoryNotice');
let autoStoreCategory=null,manualCategory=false;
function hideStoreCategoryNotice(){if(storeCategoryNotice)storeCategoryNotice.hidden=true}
// New manual entries only: when every confirmed expense/refund at the same
// store in the current ledger (shared or personal, never mixed) used one
// single category, prefill it as an unsaved, changeable hint. Without any
// matching confirmed history, the existing merchant dictionary is a fallback. Ambiguous or
// split/unknown history, a manual category choice, or an entered split all
// leave the form untouched. No new reads: rows are already loaded.
function applyStoreCategorySuggestion(){
 if(openedRow||manualCategory||!storeCategoryNotice)return;
 if(!['expense','refund'].includes(el('kind').value))return;
 const entered=categories.filter(([k])=>Number(el('p_'+k).value)!==0);
 const autoActive=autoStoreCategory&&$('#single').value===autoStoreCategory;
 if(entered.length&&!autoActive)return;
 const key=normalize(el('store').value);
 const seen=new Set();let ambiguous=false;
 if(key)for(const row of rows){
  if(row.status!=='confirmed'||!['expense','refund'].includes(transactionType(row))||typeof row.store!=='string'||normalize(row.store)!==key)continue;
  const parts=categories.filter(([k])=>row.parts?.[k]);
  if(parts.length!==1||parts[0][0]==='unknown'){ambiguous=true;break}
  seen.add(parts[0][0]);
  if(seen.size>1){ambiguous=true;break}
 }
 const merchant=key&&!ambiguous&&!seen.size?classify(el('store').value):'unknown';
 const category=!ambiguous&&seen.size===1?[...seen][0]:merchant!=='unknown'?merchant:null;
 if(category){
  autoStoreCategory=category;$('#single').value=category;
  categories.forEach(([k])=>el('p_'+k).value=k===category?el('amount').value||0:0);
  storeCategoryNotice.textContent=(seen.size===1?'同じ店舗の確認済み明細から':'店舗名から推定して')+'、費目候補「'+names[category]+'」を入力しました。未保存です。必要に応じて変更してください。';
  storeCategoryNotice.hidden=false;diff();return;
 }
 if(autoActive){
  autoStoreCategory=null;$('#single').value='';
  categories.forEach(([k])=>el('p_'+k).value=0);
  storeCategoryNotice.textContent=key?'この店舗では費目候補を特定できないため、候補を解除しました。費目を選んでください。':'';
  storeCategoryNotice.hidden=!key;diff();
 }
}
el('store').addEventListener('input',applyStoreCategorySuggestion);
const refundSign=$('#refundSign'),refundAmounts=[el('amount'),...categories.map(([k])=>el('p_'+k))];refundSign.onclick=()=>{if(saving||el('kind').value!=='refund')return;for(const input of refundAmounts)if(input.valueAsNumber>0)input.value=-input.valueAsNumber;diff()};const remainingUnknown=$('#remainingUnknown');function unallocatedAmount(){const total=el('amount').valueAsNumber,kind=el('kind').value;if(!['expense','refund'].includes(kind)||!Number.isSafeInteger(total)||!total||Math.abs(total)>100000000||Math.sign(total)!==(kind==='refund'?-1:1))return 0;const sign=Math.sign(total);let used=0;for(const [k] of categories){const input=el('p_'+k),value=Number(input.value);if(input.validity.badInput||!Number.isSafeInteger(value)||value*sign<0)return 0;used+=value}const remainder=total-used;return remainder*sign>0?remainder:0}remainingUnknown.onclick=()=>{if(saving)return;const remainder=unallocatedAmount();if(!remainder)return;const part=el('p_unknown');part.value=Number(part.value)+remainder;$('#single').value='';diff()};function showCollapsedDifference(v){const notice=$('#collapsedDifference');const show=!$('#splitDetails').open&&['expense','refund'].includes(el('kind').value)&&el('amount').value!==''&&Number.isFinite(v)&&v!==0;notice.hidden=!show;notice.textContent=show?'内訳の差額：'+yen(v)+'。詳細設定 → 費目を分ける・内訳を確認から修正できます。':''}$('#splitDetails').addEventListener('toggle',()=>{showCollapsedDifference(Number(el('amount').value)-categories.reduce((sum,[k])=>sum+Number(el('p_'+k).value),0));if(!$('#entryCategoryError').hidden)$('#entryCategoryError').textContent=categoryErrorText()});function clearCategoryError(){const notice=$('#entryCategoryError');notice.hidden=true;notice.textContent='';$('#single').removeAttribute('aria-invalid');for(const [k] of categories){const input=el('p_'+k);input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby')}if($('#formError').textContent==='費目内訳の合計を支出額に合わせてください')$('#formError').textContent=''}function categoryErrorText(){return !$('#splitDetails').open&&!$('#single').value&&categories.every(([k])=>{const input=el('p_'+k);return !input.validity.badInput&&Number(input.value)===0})?'費目を選択してください':'費目内訳の合計を支出額に合わせてください'}function showCategoryError(message){
 const select=$('#single'),notice=$('#entryCategoryError');
 $('#formError').textContent='';notice.hidden=false;notice.textContent=message;
 select.removeAttribute('aria-invalid');
 for(const [k] of categories){const input=el('p_'+k);input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby')}
 // A partial split is work in progress: open it and land on the entered part
 // instead of the bulk select, whose choice would silently replace the split.
 const entered=categories.filter(([k])=>{const input=el('p_'+k);return input.validity.badInput||Number(input.value)!==0});
 if(entered.length){
  if($('#entryDetails'))$('#entryDetails').open=true;
  $('#splitDetails').open=true;
  const target=el('p_'+entered[0][0]);
  target.setAttribute('aria-invalid','true');target.setAttribute('aria-describedby','entryCategoryError');
  target.focus({preventScroll:true});
  if(!ledgerEntryInView(target)||!ledgerEntryInView(notice))target.scrollIntoView({block:'center'});
 }else{
  select.setAttribute('aria-invalid','true');select.focus({preventScroll:true});
  if(!ledgerEntryInView(select)||!ledgerEntryInView(notice))select.scrollIntoView({block:'center'});
 }
}function diff(){
 const amountChange=$('#entryAmountChange'),nextAmount=el('amount').valueAsNumber;
 const changed=!!openedRow&&Number.isSafeInteger(nextAmount)&&nextAmount!==openedRow.amount;
 amountChange.hidden=!changed;
 amountChange.textContent=changed?'金額を変更します：'+yen(openedRow.amount)+' → '+yen(nextAmount):'';
 reconcileSuggestion();remainingUnknown.hidden=!unallocatedAmount();refundSign.hidden=el('kind').value!=='refund'||!refundAmounts.some(input=>input.valueAsNumber>0);let v=Number(el('amount').value)-categories.reduce((s,[k])=>s+Number(el('p_'+k).value),0);$('#difference').textContent=yen(v);$('#difference').classList.toggle('warn',v!==0);showCollapsedDifference(v);if(!$('#entryCategoryError').hidden){const target=['expense','refund'].includes(el('kind').value)?Number(el('amount').value):0;const valid=categories.every(([k])=>{const input=el('p_'+k),value=Number(input.value);return !input.validity.badInput&&Number.isInteger(value)&&Math.abs(value)<=Math.abs(target)&&Math.sign(value)*Math.sign(target)>=0});if(!['expense','refund'].includes(el('kind').value)||v===0&&valid)clearCategoryError();else $('#entryCategoryError').textContent=categoryErrorText()}f.querySelectorAll('[data-quick-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.quickCategory===$('#single').value)));previewCandidates()}function updateKind(){const exp=['expense','refund'].includes(el('kind').value);$('#expenseFields').hidden=!exp;if($('#splitDetailsWrap'))$('#splitDetailsWrap').hidden=!exp;$('#nonExpenseNotice').hidden=exp;$('#supportField').hidden=el('kind').value!=='income';const contributorField=$('#contributorField');if(contributorField){contributorField.hidden=el('kind').value!=='contribution';el('contributorUid').disabled=el('kind').value!=='contribution'}el('housingSupport').disabled=el('kind').value!=='income';el('remember').disabled=mode==='personal'||el('kind').value!=='expense';diff();applyStoreCategorySuggestion()}el('kind').onchange=updateKind;updateKind();const applySingle=()=>{const key=$('#single').value;if(key){categories.forEach(([k])=>el('p_'+k).value=k===key?el('amount').value:0)}diff()};if($('#entryToday'))$('#entryToday').onclick=()=>{if(saving)return;el('date').value=today();dateChosen=true;previewCandidates()};f.onchange=e=>{if(e.target===el('date'))dateChosen=true;previewCandidates()};f.oninput=e=>{if(e.target===el('date'))dateChosen=true;if(e.target.name==='amount'&&$('#single').value)applySingle();else{if(e.target.name?.startsWith('p_')){retireSuggestion();manualCategory=true;autoStoreCategory=null;hideStoreCategoryNotice();$('#single').value=''}diff()}};const chooseSingle=key=>{if(saving||!['expense','refund'].includes(el('kind').value))return;const select=$('#single');const entered=categories.filter(([k])=>Number(el('p_'+k).value)!==0);const enteredSum=entered.reduce((sum,[k])=>sum+Number(el('p_'+k).value),0);
// Protect a split in progress (several categories, or a partial sum). Switching
// a complete single category is just a category change and needs no confirm.
if(key&&entered.length&&(entered.length>1||enteredSum!==Number(el('amount').value))&&!confirm('現在の費目内訳（'+entered.map(([k])=>names[k]+' '+yen(Number(el('p_'+k).value))).join(' ／ ')+'）を「'+names[key]+'」だけに置き換えますか？')){select.value='';diff();return}retireSuggestion();manualCategory=true;autoStoreCategory=null;hideStoreCategoryNotice();select.value=key;applySingle()};$('#single').onchange=()=>chooseSingle($('#single').value);f.querySelectorAll('[data-quick-category]').forEach(b=>b.onclick=()=>chooseSingle(b.dataset.quickCategory));const receiptDateHint=$('#receiptDateHint'),receiptDateJump=$('#receiptDateJump');const clearReceiptDateHint=()=>{if(!el('date').value){if(!receiptParseStatus.hidden&&receiptParseStatus.textContent.startsWith('利用日を入力しました。')){receiptDateHint.hidden=receiptDateJump.hidden=false;receiptParseStatus.textContent=receiptParseStatus.textContent.replace('利用日を入力しました。','利用日が未入力です。原本の利用日を入力してください。')}return;}const wasUncertain=!receiptDateHint.hidden;receiptDateHint.hidden=true;receiptDateJump.hidden=true;if(wasUncertain&&!receiptParseStatus.hidden){const message=receiptParseStatus.textContent;const updated=message.replace('利用日が未入力です。原本の利用日を入力してください。','').replace('日付候補を特定できませんでした。現在の利用日を確認してください。','').replace('日付は原本を確認してください。','');if(updated!==message)receiptParseStatus.textContent='利用日を入力しました。'+updated}};receiptDateJump.onclick=()=>{if(saving)return;const date=el('date');date.focus({preventScroll:true});date.scrollIntoView({block:'center'})};el('date').addEventListener('input',clearReceiptDateHint);el('date').addEventListener('change',clearReceiptDateHint);$('#entryToday')?.addEventListener('click',clearReceiptDateHint);const receiptParseStatus=$('#receiptParseStatus');function clearReceiptParseStatus(){receiptParseStatus.hidden=true;receiptParseStatus.textContent=''}ocrText.addEventListener('input',clearReceiptParseStatus);function showReceiptParseStatus(message){receiptParseStatus.hidden=false;receiptParseStatus.textContent=message;if(!ledgerEntryInView(receiptParseStatus))receiptParseStatus.scrollIntoView({block:'center'})}$('#parse').onclick=()=>{if(saving)return;const p=receiptTextReview($('#ocr').value),date=el('date').value,amount=el('amount').value;const changes=[];if(p.date&&date&&p.date!==date&&(openedRow||dateChosen||date!==today()))changes.push('日付：'+date+' → '+p.date);if(p.amount!==null&&amount!==''&&p.amount!==Number(amount))changes.push('金額：'+yen(Number(amount))+' → '+yen(p.amount));if(changes.length&&!confirm('入力済みの値を認識候補で置き換えますか？\n'+changes.join('\n'))){showReceiptParseStatus('置き換えを取り消しました。入力済みの値は保持しています。');return}receiptDateHint.hidden=receiptDateJump.hidden=Boolean(p.date);if(p.date){el('date').value=p.date;dateChosen=true}if(p.amount!==null){el('amount').value=p.amount;if($('#single').value)applySingle()}showReceiptParseStatus((!p.date?'日付候補を特定できませんでした。現在の利用日を確認してください。':'')+(p.amount===null?(p.amountCandidateCount>1?'異なる有効な合計候補が複数あります。':p.hasInvalidAmount&&p.amountCandidateCount===1?'有効な合計候補と範囲外の金額が混在しています。':p.hasInvalidAmount?'合計候補が有効な金額の範囲外です。':'有効な合計候補が見つかりませんでした。')+(p.date?'日付候補のみ入力しました。':'入力済みの値は保持しています。')+' 合計は原本を確認して入力してください。':(p.date?'日付・合計の候補を入力しました。':'合計の候補を入力しました。日付は原本を確認してください。')+' 内訳・合計を確認してください。'));if(!receiptDateJump.hidden&&!ledgerEntryInView(receiptDateJump))receiptDateJump.scrollIntoView({block:'center'});diff()};let receiptReviewChanged=()=>false;$('#reviewItems').onclick=()=>{if(saving)return;const panel=$('#receiptReview');panel.querySelector('[data-receipt-review-error]')?.remove();try{const source=$('#ocr').value,items=receiptItems(source),total=Number(el('amount').value),date=el('date').value;if(el('kind').value!=='expense')throw Error('支出の取引だけ分類できます。');if(!Number.isSafeInteger(total)||total<=0||total>100000000)throw Error('先に支払総額を確認してください。');if(!items.length)throw Error('金額が明記された商品候補がありません。手動で費目を入力できます。');if(!panel.hidden&&receiptReviewChanged()&&!confirm('確認中の商品と内訳を新しい候補に置き換えますか？'))return;panel.replaceChildren();panel.hidden=false;const hint=document.createElement('p');hint.textContent='商品名・実際の税込金額を原本で確認してください。税・値引き・数量は推定しません。確認できた商品だけ選択し、費目と金額を修正できます。残額は未分類になります。';panel.append(hint);const controls=items.map((item,i)=>{const line=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input'),price=document.createElement('input'),category=document.createElement('select');check.type='checkbox';label.append(check,document.createTextNode(' '+item.name));price.type='number';price.min='1';price.max=String(total);price.step='1';price.value=String(item.amount);price.setAttribute('aria-label',`${i+1}番 商品の税込金額`);category.setAttribute('aria-label',`${i+1}番 商品の費目`);for(const [k,n] of categories){const op=document.createElement('option');op.value=k;op.textContent=n;category.append(op)}category.value=item.category;line.append(label,price,category);panel.append(line);return {check,price,category,initialPrice:price.value,initialCategory:category.value}});receiptReviewChanged=()=>controls.some(x=>x.check.checked||x.price.value!==x.initialPrice||x.category.value!==x.initialCategory);const summary=document.createElement('p');summary.setAttribute('role','status');panel.append(summary);const apply=document.createElement('button');apply.type='button';apply.textContent='選択した商品を内訳に反映';const updateSummary=()=>{const chosen=controls.filter(x=>x.check.checked),amounts=chosen.map(x=>Number(x.price.value)),valid=amounts.every(v=>Number.isSafeInteger(v)&&v>0&&v<=total),sum=amounts.reduce((a,b)=>a+b,0);summary.textContent=valid?'選択 '+chosen.length+'件 ／ 合計 '+yen(sum)+' ／ '+(sum>total?'支払総額を超過 '+yen(sum-total):'残り未分類 '+yen(total-sum)):'商品金額を確認してください。';apply.disabled=!chosen.length||!valid||sum>total};for(const x of controls){x.check.addEventListener('change',updateSummary);x.price.addEventListener('input',updateSummary)}updateSummary();const applyError=document.createElement('p');applyError.className='small warn';applyError.setAttribute('role','alert');applyError.hidden=true;apply.onclick=()=>{if(saving||!f.isConnected)return;applyError.hidden=true;applyError.textContent='';try{if(source!==$('#ocr').value||total!==Number(el('amount').value)||date!==el('date').value||el('kind').value!=='expense')throw Error('入力が変更されました。候補を取得し直してください。');const next=allocateReceiptItems(controls.filter(x=>x.check.checked).map(x=>({amount:Number(x.price.value),category:x.category.value})),total,Object.fromEntries(categories.map(([k])=>[k,Number(el('p_'+k).value)])));if(!confirm('選択した商品と実際の税込金額を確認しましたか？ 未分類残額も確認してから保存してください。'))return;$('#single').value='';el('remember').checked=false;for(const [k] of categories)el('p_'+k).value=next[k];if($('#entryDetails'))$('#entryDetails').open=true;$('#splitDetails').open=true;panel.hidden=true;panel.replaceChildren();$('#formError').textContent='費目候補を入力しました。未保存です。';diff()}catch(err){applyError.hidden=false;applyError.textContent=err.message;if(!ledgerEntryInView(applyError))applyError.scrollIntoView({block:'center'})}};panel.append(apply,applyError);const first=controls[0].check;if(!ledgerEntryInView(first))first.scrollIntoView({block:'center'})}catch(err){const message=document.createElement('p');message.dataset.receiptReviewError='';message.setAttribute('role','alert');message.textContent=err.message;panel.hidden=false;panel.prepend(message);if(!ledgerEntryInView(message))message.scrollIntoView({block:'center'})}};if($('#personalNoticeImport'))$('#personalNoticeImport').onclick=()=>{if(saving||mode!=='personal'||openedRow||ocrController)return;try{const p=personalNoticeDraft(ocrText.value);if(!confirm(p.date+' ／ '+p.store+' ／ '+yen(p.amount)+' を本人の個人カード支出として入力しますか？ 現在の日付・店舗・金額・取引区分・費目・確認状態を置き換えます。選択した公開範囲は維持します。保存はまだ行いません。'))return;el('date').value=p.date;dateChosen=true;clearReceiptDateHint();el('store').value=p.store;el('amount').value=p.amount;el('kind').value='expense';el('paymentMethod').value='card';el('status').value='pending';el('housingSupport').checked=false;el('remember').checked=false;transferred=null;transferredRaw='';$('#single').value='unknown';for(const [k] of categories)el('p_'+k).value=k==='unknown'?p.amount:0;updateKind();$('#formError').textContent='個人カード利用通知の候補を入力しました。未保存です。原本・既存明細・費目を確認してください。';diff()}catch(err){$('#formError').textContent=err.message}};if($('#mealLifeImport'))$('#mealLifeImport').onclick=()=>{if(saving||mode!=='shared')return;try{const raw=$('#ocr').value,isNewLife=raw.trim().split(/\r?\n/)[2]?.startsWith('NewLife purchase v1 ');const p=isNewLife?parseNewLifePurchase(raw):parseMealLifeReceipt(raw),description=isNewLife?names[p.category]+' '+yen(p.receiptTotal):'食費 '+yen(p.foodSubtotal);const currentParts=Object.fromEntries(categories.map(([k])=>[k,Number(el('p_'+k).value)]));const partChanges=next=>categories.filter(([k])=>currentParts[k]!==next[k]).map(([k,label])=>label+'：'+yen(currentParts[k])+' → '+yen(next[k]));let next;if(openedRow){if(transactionType(openedRow)!=='expense'||el('kind').value!=='expense'||el('status').value==='excluded'||openedRow.status==='excluded'||Number(el('amount').value)!==openedRow.amount||el('date').value!==openedRow.date||el('store').value.trim()!==openedRow.store)throw Error('既存明細の変更を保存または開き直してから連携してください。');next=(isNewLife?newLifeParts:mealLifeParts)(p,{...openedRow,parts:currentParts});if(!confirmExistingTransfer(p,openedRow,isNewLife?'新生活ノート':'MealLife',partChanges(next)))return;}else{next=isNewLife?singleParts(p.category,p.receiptTotal):{...emptyParts(),food:p.foodSubtotal,unknown:p.receiptTotal-p.foodSubtotal};const changes=[];const addChange=(label,old,value)=>{if(old!==value)changes.push(label+'：'+(old||'未入力')+' → '+value)};addChange('利用日',el('date').value,p.date);addChange('店舗',el('store').value.trim(),p.store);addChange('総額',el('amount').value?yen(Number(el('amount').value)):'',yen(p.receiptTotal));addChange('取引区分',transactionTypes[el('kind').value],transactionTypes.expense);changes.push(...partChanges(next));if(!confirm(`${p.date} ${p.store} 合計 ${yen(p.receiptTotal)} ／ ${description} を入力欄に反映しますか？ 既存明細があればそちらを優先してください。\n${changes.join('\n')||'変更される入力値はありません。'}`))return;el('date').value=p.date;dateChosen=true;clearReceiptDateHint();el('store').value=p.store;el('amount').value=p.receiptTotal;el('kind').value='expense';transferred=p;transferredRaw=raw;updateKind()}$('#single').value='';el('remember').checked=false;for(const [k] of categories)el('p_'+k).value=next[k];if($('#entryDetails'))$('#entryDetails').open=true;$('#splitDetails').open=true;$('#formError').textContent='確認用の内訳を入力しました。未保存です。既存明細と残額の費目を確認してください。';diff()}catch(err){$('#formError').textContent=err.message}};diff();f.onsubmit=async e=>{e.preventDefault();if(saving||f.dataset.entryReading==='true')return;if(!showEntryValidation())return;if(!showEntrySemanticValidation())return;
{const dateValue=el('date').value;const monthDiff=(Number(dateValue.slice(0,4))-Number(today().slice(0,4)))*12+Number(dateValue.slice(5,7))-Number(today().slice(5,7));
 if(Math.abs(monthDiff)>=2&&(!openedRow||openedRow.date!==dateValue)&&!confirm('利用日は'+dateValue.slice(0,4)+'年'+Number(dateValue.slice(5,7))+'月'+Number(dateValue.slice(8,10))+'日です（今月から'+Math.abs(monthDiff)+'か月'+(monthDiff>0?'先':'前')+'）。年月を確認してください。この日付で保存しますか？')){
  $('#formError').textContent='保存を取り消しました。利用日を確認してください。入力内容は保持しています。';
  el('date').focus({preventScroll:true});el('date').scrollIntoView({block:'center'});return}}if(mode==='personal'&&!demo&&personalStatus!=='ready'){$('#formError').textContent=personalEntrySyncRequired;focusPersonalEntrySync(f);return}if(f.dataset.saveResultUnknown==='true'){
 if(mode==='shared'){showUnknownSharedSave(f);return}
 $('#formError').textContent='前回の保存結果は不明です。二重登録を防ぐため、明細一覧で最新状態を確認し、必要な場合だけ開き直してください。';focusPersonalEntrySync(f);return}reconcileSuggestion();const old=openedRow;const reviewOrderAtSave=old&&entryReturn==='review'?active().filter(needsReview).map(row=>row.id):[];let obj={date:el('date').value,store:el('store').value.trim(),amount:Number(el('amount').value),kind:el('kind').value,paymentMethod:el('paymentMethod').value,housingSupport:el('kind').value==='income'&&el('housingSupport').checked,parts:['expense','refund'].includes(el('kind').value)?Object.fromEntries(categories.map(([k])=>[k,Number(el('p_'+k).value)])):emptyParts(),source:old?.source||'manual',status:el('status').value,note:el('note').value.trim(),...(mode==='shared'&&el('kind').value==='contribution'&&el('contributorUid').value?{contributorUid:el('contributorUid').value}:{})};if(mode==='personal'){obj.ownerUid=user.uid;obj.visibility=el('visibility').value;}let unlock=()=>{},saveStarted=false,sharedAttemptId=null;try{try{validate(obj)}catch(issue){if(issue.message==='費目内訳の合計を支出額に合わせてください'){showCategoryError(categoryErrorText());return}throw issue}clearCategoryError();if(!$('#receiptReview').hidden&&receiptReviewChanged()&&!confirm('商品別の費目候補に未反映の入力があります。現在の明細の内訳で保存し、候補の入力を破棄しますか？')){$('#formError').textContent='保存を取り消しました。選択した商品を内訳に反映してから保存できます。';return}if(ocrController&&!confirm('画像の読み取り中です。読み取りを中止して現在の明細を保存しますか？')){$('#formError').textContent='保存を取り消しました。画像の読み取りは継続しています。';return}abortOcr();const scope=mode,uid=user.uid,epoch=sharedEpoch,formValues=JSON.stringify([...new FormData(f)]),learnChecked=el('remember').checked;saving=true;unlock=lockPendingForm(f);$('#save').disabled=true;const checkDuplicates=needsDuplicateCheck(obj,old);const lookup=checkDuplicates&&!demo?(scope==='shared'?await readSharedRange(candidateDateWindow(obj.date)):await readPersonalDuplicateAmount(uid,obj.amount)):rows;if(user?.uid!==uid||mode!==scope||!f.isConnected||sharedEpoch!==epoch){saving=false;return}if(scope==='personal'&&!demo&&personalStatus!=='ready')throw Error(personalEntrySyncRequired);if(formValues!==JSON.stringify([...new FormData(f)])||learnChecked!==el('remember').checked)throw Error('照合中に入力が変更されました。内容を確認して再度保存してください。');const duplicates=!checkDuplicates?[]:old?candidates({...obj,id:old.id},lookup):(transferred&&obj.kind==='expense'&&obj.date===transferred.date&&obj.amount===transferred.receiptTotal?mealLifeCandidates({...transferred,store:obj.store},lookup):entryCandidates(obj,lookup));if(duplicates.length&&!confirm(duplicateConfirmation(duplicates,Boolean(old)))){saving=false;$('#save').disabled=false;$('#formError').textContent=(old?'変更の保存':'新規登録')+'を取り消しました。既存明細を確認してください。入力内容は保持しています。';return}const nonzero=categories.filter(([k])=>obj.parts[k]);if(!demo&&mode==='shared'&&!old)sharedAttemptId=crypto.randomUUID();saveStarted=true;const savedId=await save(obj,old,!el('remember').disabled&&el('remember').checked&&nonzero.length===1?nonzero[0][0]:null,sharedAttemptId);saving=false;if(user?.uid!==uid||mode!==scope||!f.isConnected||sharedEpoch!==epoch)return;rememberPaymentMethod(obj.paymentMethod);if(scope==='personal'&&!demo&&personalStatus!=='ready')personalError='明細は保存されましたが、一覧を同期できません。再試行後に明細を確認してください。再入力は不要です。';draftBaseline=null;tab=old?entryReturn:'list';entryReturn='list';edit=null;fixedEdit=null;const returnToEdited=old&&tab==='list'&&(obj.status!=='excluded'||old.status==='excluded'&&statusFilter==='excluded');let clearedListConditions=false;if(returnToEdited){if(!matchesListFilter(obj)){filter='';clearedListConditions=true}if(!matchesListStatus(obj)){statusFilter='';clearedListConditions=true}if(!matchesKanaSearch(obj,search)){search='';clearedListConditions=true}}else if(!old&&!matchesListConditions(obj)){filter='';statusFilter='';search=''}const savedMonth=obj.date.slice(0,7);const excludedNow=old&&old.status!=='excluded'&&obj.status==='excluded',restoredNow=old&&old.status==='excluded'&&obj.status!=='excluded';if(!old||restoredNow&&tab==='list'){newEntryReceipt={scope,uid,month:savedMonth,id:savedId,store:obj.store,date:obj.date,amount:obj.amount,status:obj.status,source:obj.source,restored:Boolean(restoredNow),reviewNeeded:Boolean(obj.parts.unknown)||duplicates.length>0,reviewReason:[obj.parts.unknown?'未分類':null,duplicates.length?'重複候補':null].filter(Boolean).join('・')};if(obj.status!=='excluded')entryEditLanding={scope,uid,month:savedMonth,date:obj.date,id:savedId,anchor:null}}if(returnToEdited)entryEditLanding={scope,uid,month:savedMonth,date:obj.date,id:old.id,anchor:null};if(old&&!excludedNow&&!restoredNow&&['list','review','home'].includes(tab)){quickReviewMessage='「'+obj.store+'」を保存しました。'+(clearedListConditions?'保存した明細を表示するため、絞り込みを解除しました。':'')+((obj.parts.unknown||duplicates.length)&&tab!=='review'?'要確認の対象です（'+[obj.parts.unknown?'未分類':null,duplicates.length?'重複候補':null].filter(Boolean).join('・')+'）。確認・設定タブの要確認で確認してください。':'');quickReviewUndo=null;quickReviewAnchorId=old.id;if(tab==='review')entryReviewLanding={id:old.id,order:reviewOrderAtSave,mode,month:savedMonth,uid,focused:null};if(tab==='home')entryHomeLanding={id:old.id,mode,month:savedMonth,uid,focused:null}}if(excludedNow||restoredNow&&tab!=='list')entryExclusionNotice={scope,uid,month:savedMonth,tab,id:old.id,store:obj.store,date:obj.date,amount:obj.amount,focus:true,restored:Boolean(restoredNow),status:obj.status,previousStatus:excludedNow?old.status:null};changeMonth(savedMonth);if(old&&!excludedNow&&!restoredNow&&!returnToEdited&&tab!=='review'&&tab!=='home'||!old&&obj.status==='excluded')window.scrollTo(0,0)}catch(err){saving=false;if(f.isConnected){$('#save').disabled=false;$('#formError').textContent=err.message;
 const uncertain=!demo&&saveStarted&&['deadline-exceeded','unavailable'].includes(err.code);
 if(mode==='shared'&&!old&&uncertain)showUnknownSharedSave(f,sharedAttemptId);
 if(mode==='personal'&&!demo&&saveStarted&&(personalStatus!=='ready'||uncertain)){f.dataset.saveResultUnknown='true';showPersonalEntrySync(f,'保存結果を確認できません。入力は保持しています。同期を再試行し、最新明細を確認してから再保存してください。',()=>{if(!saving&&f.isConnected)openPersonal(f)});$('#formError').textContent='保存結果を確認できません。重複登録を避けるため、最新明細を確認してください。'}}}finally{unlock()}}}
if($('#budget')){
 const form=$('#budget'),status=form.querySelector('#budgetStatus');
 let expected={amount:settings.amount,housingSupport:settings.housingSupport};
 let conflictNotice='',latestSaveError=false,validationError=false;
 const budgetFields=[[form.elements.amount,'通常生活費の月間予算'],[form.elements.housingSupport,'家賃補助の予定額']];
 const showBudgetValidation=focusFirst=>{
  const invalid=budgetFields.filter(([field])=>!field.validity.valid);
  for(const [field] of budgetFields){
   if(field.validity.valid){field.removeAttribute('aria-invalid');field.removeAttribute('aria-describedby')}
   else{field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','budgetStatus')}
  }
  validationError=invalid.length>0;
  if(!validationError)return false;
  status.textContent=invalid.map(([field,label])=>label+(field.validity.valueMissing?'が未入力です':'は0以上の整数で入力してください')).join('。')+'。入力は保持しています。保存はしていません。';
  if(focusFirst){invalid[0][0].focus({preventScroll:true});invalid[0][0].scrollIntoView({block:'center'})}
  return true;
 };
 form.addEventListener('input',()=>{
  if(validationError&&!showBudgetValidation(false))status.textContent=conflictNotice;
  else if(!saving&&!latestSaveError&&!validationError&&status.textContent!==conflictNotice)status.textContent=conflictNotice;
 });
 form.onsubmit=async e=>{
  e.preventDefault();if(saving)return;
  if(showBudgetValidation(true))return;
  latestSaveError=false;
  const obj={amount:form.elements.amount.valueAsNumber,housingSupport:form.elements.housingSupport.valueAsNumber};
  const scope=mode,uid=user.uid;
  const controls=[...form.querySelectorAll('input,button')];
  const startedControl=controls.includes(document.activeElement)?document.activeElement:null;
  const restoreFocus=(currentForm)=>{
   if(!startedControl||!currentForm?.isConnected)return;
   const active=document.activeElement;
   if(active!==document.body&&active!==startedControl)return;
   const target=[...currentForm.querySelectorAll('input,button')].find(control=>control.id===startedControl.id);
   if(target&&!target.disabled)target.focus({preventScroll:true});
  };
  try{
   validateBudget(obj);
   if(obj.amount===expected.amount&&obj.housingSupport===expected.housingSupport){
    // A remote snapshot may have been held back while this form had a draft.
    // Once the draft is reverted, use that already received value without writing or fetching.
    const latest=scope==='personal'?personalBudget:sharedBudget;
    if(latest.amount!==expected.amount||latest.housingSupport!==expected.housingSupport){
     validateBudget(latest);
     form.elements.amount.value=latest.amount;form.elements.housingSupport.value=latest.housingSupport;
     expected={amount:latest.amount,housingSupport:latest.housingSupport};draftBaseline=draftSignature();
     conflictNotice='';
     status.textContent='同期済みの最新の予算を表示しました。保存はしていません。';
    }else status.textContent=conflictNotice||'予算に変更はありません。';
    return;
   }
   saving=true;controls.forEach(control=>control.disabled=true);status.textContent='予算を保存中…';
   if(demo){checkBudgetConflict(expected,scope==='personal'?personalBudget:sharedBudget)}
   else{
    const ref=scope==='personal'?api.doc(db,'personalSettings',uid):api.doc(db,'settings','budget');
    await api.runTransaction(db,async tx=>{
     const fresh=await tx.get(ref);
     if(user?.uid!==uid||mode!==scope||!form.isConnected)throw Error('編集画面が変更されました。');
     checkBudgetConflict(expected,fresh.exists()?fresh.data():null);
     tx.set(ref,obj);
    });
   }
   if(user?.uid!==uid||mode!==scope||!form.isConnected)return;
   if(scope==='personal')personalBudget=obj;else sharedBudget=obj;
   const active=document.activeElement;
   const keepFocus=startedControl&&(active===startedControl||active===document.body);
   selectData();draftBaseline=null;refreshLedgerSnapshot();
   if(keepFocus)restoreFocus($('#budget'));
   if($('#budgetStatus'))$('#budgetStatus').textContent='予算を保存しました。';
  }catch(err){
   if(!form.isConnected||user?.uid!==uid||mode!==scope)return;
   if(err instanceof BudgetConflict){
    const ledger=scope==='personal'?'個人家計':'共用家計';
    const {amount,housingSupport}=err.saved;
    conflictNotice=ledger+'の予算が別の端末で変更されました。保存済み：予算 '+yen(amount)+'、家賃補助 '+yen(housingSupport)+'。入力は保持しています。保存はしていません。表示金額は競合を検出した時点の値です。編集し直す場合は入力を控えて画面を開き直してください。';
    status.textContent=conflictNotice;
   }else{
    latestSaveError=true;
    status.textContent='保存できません: '+err.message+(conflictNotice?' ／ 前回の競合情報：'+conflictNotice:'');
   }
  }
  finally{saving=false;if(form.isConnected){controls.forEach(control=>control.disabled=false);if(user?.uid===uid&&mode===scope)restoreFocus(form)}}
 };
 }wireLedgerBackup();wireLedgerExport();wireBalanceRead();openPendingBalanceEntry()}
function wireLedgerExport(){
 const panel=$('#ledgerExportPanel'),status=$('#ledgerExportStatus');
 if(!panel||!status)return;
 const buttons=[panel.querySelector('#export'),panel.querySelector('#exportAll')];
 let busy=false;
 for(const [button,all] of [[buttons[0],false],[buttons[1],true]])button.onclick=async()=>{
  if(busy||saving)return;
  const scope=mode,uid=user.uid,selected=month,epoch=sharedEpoch,ownEpoch=personalEpoch;
  const currentPanel=()=>panel.isConnected&&user?.uid===uid&&scope===mode&&selected===month&&epoch===sharedEpoch&&ownEpoch===personalEpoch;
  if(all&&!demo&&scope==='shared'&&!confirm('全期間の共用明細を取得してCSVを保存しますか？ 明細数に応じた通信・読取が発生します。'))return;
  busy=true;buttons.forEach(b=>b.disabled=true);status.textContent='CSVを準備中…';
  try{
   let records=all?rows:current();
   if(all&&!demo&&scope==='shared'){const snap=await api.getDocsFromServer(api.query(api.collection(db,'transactions'),api.orderBy('date','desc')));records=snap.docs.map(d=>({...d.data(),id:d.id}))}
   if(!currentPanel())return;
   const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv(records)],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='kakeibo-'+scope+'-'+(all?'all':selected)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status.textContent='CSVの保存を開始しました。保存先を確認してください。';
  }catch(err){if(currentPanel())status.textContent='CSV取得に失敗しました。保存は行っていません。 '+err.message}
  finally{busy=false;if(panel.isConnected)buttons.forEach(b=>b.disabled=false)}
 };
}
// A download request is not evidence that the file was saved successfully.
const backupStartedKey=(scope,uid)=>'futari-backup-started-v1:'+uid+':'+scope;
function backupStartedLabel(scope,uid){
 if(demo)return 'デモでは書き出し開始日時を記録しません。';
 let value=null;
 if(!demo&&uid&&['shared','personal'].includes(scope)){
  try{value=localStorage.getItem(backupStartedKey(scope,uid))}catch{}
 }
 const date=value?new Date(value):null;
 const valid=date&&Number.isFinite(date.getTime())&&date.toISOString()===value;
 const stamp=valid?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)+'（日本時間）':'未記録';
 return 'この端末・本人の'+(scope==='personal'?'個人家計':'共用家計')+'の最終書き出し開始：'+stamp+'。保存完了は保証しません。';
}
function mailSyncDetails(value){
 const health=mailSyncHealth(value);
 const stamp=raw=>{
  const ms=typeof raw==='string'&&raw.trim()?Date.parse(raw):NaN;
  return Number.isFinite(ms)&&ms<=Date.now()+300000?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms)+'（日本時間）':'不明';
 };
 return '<p class="'+(health.warning?'warn':'')+'">'+esc(health.label)+'</p>'+(value?'<p class="small">最終実行 '+esc(stamp(value.lastRun))+'<br>最終成功 '+esc(stamp(value.lastSuccess))+'<br>'+esc(value.message||'')+'</p>':'')+(health.warning?'<p class="small">専用Gmailの受信状況とApps Scriptの実行履歴・トリガーを確認してください。遅延だけでは故障と断定できません。確定明細を確認し、重複登録に注意してください。</p>':'');
}
function wireMailSyncRead(){
 const panel=$('#mailSyncPanel'),button=$('#mailSyncReload'),details=$('#mailSyncDetails'),status=$('#mailSyncReadStatus');
 if(demo||!panel||!button||!details||!status||mode!=='shared')return;
 const uid=user.uid,epoch=sharedEpoch;
 const current=()=>panel.isConnected&&tab==='review'&&mode==='shared'&&user?.uid===uid&&auth?.currentUser?.uid===uid&&sharedEpoch===epoch;
 let pending=false;
 button.onclick=async()=>{
  if(!current()||pending||saving)return;
  pending=true;button.setAttribute('aria-disabled','true');status.textContent='取込状況を取得中…';
  try{
   const snapshot=await api.getDocFromServer(api.doc(db,'sync','status'));
   if(!current())return;
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)throw Error('not-server');
   details.innerHTML=mailSyncDetails(snapshot.exists()?snapshot.data():null);
   const checked=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
   status.textContent='状況の取得：'+checked+'（日本時間）。メール取込は実行していません。';
  }catch{if(current())status.textContent='取込状況を取得できませんでした。表示は以前の情報です。メール取込は実行していません。'}
  finally{pending=false;if(current())button.removeAttribute('aria-disabled')}
 };
}
function wireLedgerBackup(){
 const button=$('#backupLedger'),file=$('#checkLedgerBackup'),status=$('#backupLedgerStatus');
 if(!button||!file||!status)return;
 let busy=false;
 const restorePanel=$('#fixedRestoreReview');
 function setBusy(value){busy=value;button.disabled=value;file.disabled=value}
 file.onchange=async()=>{
  const chosen=file.files?.[0];file.value='';if(!chosen||busy)return;
  setBusy(true);status.textContent='確認中…';
  if(restorePanel){restorePanel.hidden=true;restorePanel.replaceChildren()}
  const scope=mode,uid=user.uid,epoch=sharedEpoch,ownEpoch=personalEpoch,selected=month;
  const current=()=>status.isConnected&&tab==='review'&&scope===mode&&user?.uid===uid&&auth?.currentUser?.uid===uid&&epoch===sharedEpoch&&ownEpoch===personalEpoch&&selected===month;
  try{
   if(chosen.size>backupMaxBytes)throw Error('JSONは8 MiBまで確認できます。');
   const result=(recurringEnabled?parseRecurringBackup:parseLedgerBackup)(await chosen.text());
   if(status.isConnected){const annual=result.format==='futari-ledger-recurring-backup-v2',count=result.fixedCosts.filter(p=>p.cycle==='annual').length;status.textContent='形式確認済み：'+(result.scope==='personal'?'個人家計':'共用家計')+'・明細 '+result.transactions.length+'件・月払いの固定費 '+(result.fixedCosts.length-count)+'件'+(annual?'・年払いの固定費 '+count+'件。月払い・年払い対応形式です。':'。この形式の対象は月払いです。')+(result.scope!==mode?' 現在の家計とは範囲が異なります。':'')+'データは変更していません。';const summary=summarizeBackupContents(result);status.textContent+=' ファイル内の明細期間：'+(summary.first?summary.first+'〜'+summary.last:'明細なし')+'。確定 '+summary.counts.confirmed+'件・未確定 '+summary.counts.pending+'件・除外 '+summary.counts.excluded+'件。ファイル内の予算 '+yen(summary.budget.amount)+'・家賃補助 '+yen(summary.budget.housingSupport)+'（確認のみ）。'}
   if(annualLive&&restorePanel&&current()&&result.scope===scope){
    if(result.fixedCosts.length>50){status.textContent+=' 固定費の復元は50件以内のファイルが対象です。';return}
    const storage=liveFixedStore(scope,uid,current);
    const destination=await storage.load();if(!current())return;
    const preview=previewFixedCostRestore(result,{scope,...destination});
    restorePanel.hidden=false;
    const heading=document.createElement('h3');heading.textContent='固定費の復元プレビュー';restorePanel.append(heading);
    const note=document.createElement('p');
    note.textContent='復元先：'+(scope==='personal'?'本人の個人家計':'2人の共用家計')+'。固定費の復元候補：追加 '+preview.additions.length+'件、競合 '+preview.conflicts.length+'件。明細・予算・既存固定費は変更しません。'+(preview.annualCoverage==='unknown'?' 旧形式には年払いが含まれません。':'');
    restorePanel.append(note);
    const limits=document.createElement('p');limits.className='small';limits.textContent='明細・予算の復元は未対応です。全体をバックアップ時点に戻す機能ではありません。現在の固定費は上書き・削除しません。';
    restorePanel.append(limits);
    const caution=document.createElement('p');caution.className='small';caution.textContent='不足している固定費には、以前削除した項目が含まれる可能性があります。意図的に削除した項目がないか、ファイルの出所と復元先を確認してください。';
    restorePanel.append(caution);
    if(preview.conflicts.length){const warning=document.createElement('p');warning.textContent='同じIDで周期や内容が異なる項目があるため復元できません。';restorePanel.append(warning);return}
    if(!preview.additions.length)return;
    const list=document.createElement('ul');
    for(const item of preview.additions){const li=document.createElement('li');li.textContent=item.record.name+' ／ '+(item.target==='annual'?'年払い '+item.record.paymentMonth+'月':'月払い')+' '+yen(item.record.amount)+' ／ '+(item.record.active?'有効':'停止中');list.append(li)}
    restorePanel.append(list);
    const restore=document.createElement('button');restore.type='button';restore.textContent='不足している固定費 '+preview.additions.length+'件を復元';restorePanel.append(restore);
    restore.onclick=async()=>{
     if(busy||saving||!current())return;
     if(!confirm((scope==='personal'?'本人の個人家計':'2人の共用家計')+'に、表示した固定費 '+preview.additions.length+'件を追加しますか？ 以前削除した項目が復活する可能性があります。明細・予算・既存固定費は変更しません。'))return;
     saving=true;setBusy(true);restore.disabled=true;
     try{const n=await storage.restore(result,preview);if(current()){restorePanel.hidden=true;restorePanel.replaceChildren();status.textContent='固定費を'+n+'件復元しました。明細・予算は変更していません。'}}
     catch(err){if(current()){status.textContent='復元できませんでした。 '+err.message;restorePanel.hidden=true;restorePanel.replaceChildren()}}
     finally{saving=false;if(status.isConnected)setBusy(false)}
    };
   }
  }catch(err){if(status.isConnected)status.textContent=err.message}
  finally{if(file.isConnected)setBusy(false)}
 };
 button.onclick=async()=>{
  const scope=mode,uid=user.uid,epoch=sharedEpoch,ownEpoch=personalEpoch,selected=month;
  if(scope==='visible'||saving||busy||!confirm((scope==='personal'?'自分の個人家計':'共用家計')+(annualPreview?'の架空データの全期間の明細・月払いと年払いの固定費・予算を、暗号化されていないJSONに保存しますか？':annualLive?'の全期間の明細・月払いと年払いの固定費・予算を、暗号化されていないJSONに保存しますか？':'の全期間の明細・月払いの固定費・予算を、暗号化されていないJSONに保存しますか？ 年払いの固定費は対象外です。')))return;
  setBusy(true);status.textContent='バックアップ準備中…';
  try{
   let records=rows,fixed=scope==='personal'?personalFixed:sharedFixed,budget=settings;
   if(!demo){
    const personal=scope==='personal';
    const tx=personal?api.query(api.collection(db,'personalTransactions'),api.where('ownerUid','==',uid)):api.collection(db,'transactions');
    const plans=personal?api.collection(db,'personalSettings',uid,'fixedCosts'):api.collection(db,'fixedCosts');
    const setting=personal?api.doc(db,'personalSettings',uid):api.doc(db,'settings','budget');
    const fixedRead=annualLive?liveFixedStore(scope,uid,()=>button.isConnected&&selected===month&&epoch===sharedEpoch&&ownEpoch===personalEpoch).loadForBackup():api.getDocsFromServer(plans);
    const [r,p,b]=await Promise.all([api.getDocsFromServer(tx),fixedRead,api.getDocFromServer(setting)]);
    if(annualLive&&[r,b].some(snapshot=>snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites))throw Error('同期が完了していないため、バックアップできません。');
    records=r.docs.map(x=>({...x.data(),id:x.id}));fixed=annualLive?[...p.monthly,...p.annual]:p.docs.map(x=>({...x.data(),id:x.id}));budget=b.data()??{amount:0,housingSupport:0};
   }
   if(!button.isConnected||user?.uid!==uid||scope!==mode||selected!==month||epoch!==sharedEpoch||ownEpoch!==personalEpoch)return;
   const text=recurringEnabled?createRecurringBackup(scope,records,fixed,budget,uid):createLedgerBackup(scope,records,fixed.filter(p=>p.cycle!=='annual'),budget,uid);
   const link=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
   link.href=url;link.download='kakeibo-'+scope+'-'+today()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
   status.textContent='JSONの保存を開始しました。保存先を確認してください。';
   if(!demo){
    const stamp=new Date().toISOString();
    try{
     const key=backupStartedKey(scope,uid);
     localStorage.setItem(key,stamp);
     if(localStorage.getItem(key)!==stamp)throw Error('storage');
     const last=$('#backupLastStarted');if(last)last.textContent=backupStartedLabel(scope,uid);
    }catch{status.textContent+=' 最終書き出し開始日時を端末に保存できませんでした。'}
   }
  }catch(err){if(status.isConnected)status.textContent='保存できませんでした。 '+err.message}
  finally{if(button.isConnected)setBusy(false)}
 };
}
async function deleteFixed(old,scope,uid){
 if(!old?.id||!['personal','shared'].includes(scope)||user?.uid!==uid||mode!==scope)throw Error('削除対象を確認してください。');
 if(annualLive){await liveFixedStore(scope,uid).remove(old);liveFixed=null;return}
 if(!demo){const ref=scope==='personal'?api.doc(db,'personalSettings',uid,'fixedCosts',old.id):api.doc(db,'fixedCosts',old.id);await api.runTransaction(db,async tx=>{const fresh=await tx.get(ref);if(!fresh.exists()||!fresh.data().updatedAt?.isEqual(old.updatedAt))throw Error('他の端末で変更されました。開き直してください。');if(user?.uid!==uid||mode!==scope)throw Error('家計が切り替わりました。');tx.delete(ref)})}
 if(user?.uid!==uid)return;
 if(scope==='personal')personalFixed=personalFixed.filter(p=>p.id!==old.id);else sharedFixed=sharedFixed.filter(p=>p.id!==old.id);
}
async function saveFixed(v,old,scope,uid){
 const assertCurrent=()=>{assertFixedWriteScope(scope,uid,mode,user?.uid);if(!demo)assertFixedWriteScope(scope,uid,mode,auth.currentUser?.uid)};
 assertCurrent();
 const id=old?.id||crypto.randomUUID();
 if(annualLive){await liveFixedStore(scope,uid).save(id,v,old);liveFixed=null;return id}
 if(demo){const list=scope==='personal'?personalFixed:sharedFixed;const next=list.filter(p=>p.id!==id).concat({...v,id});if(scope==='personal')personalFixed=next;else sharedFixed=next;return id}
 const ref=scope==='personal'?api.doc(db,'personalSettings',uid,'fixedCosts',id):api.doc(db,'fixedCosts',id);
 await api.runTransaction(db,async tx=>{
  assertCurrent();
  const fresh=await tx.get(ref);
  assertCurrent();
  assertFixedWriteTarget(old,fresh.exists()?fresh.data():undefined);
  const stamp=api.serverTimestamp();
  tx.set(ref,{...v,createdBy:old?.createdBy||uid,createdAt:old?.createdAt||stamp,updatedBy:uid,updatedAt:stamp});
 });
 return id;
}
async function save(obj,old,learn,attemptId){const id=old?.id||attemptId||crypto.randomUUID(),scope=mode,uid=user.uid;if(scope==='visible')throw Error('閲覧専用です');if(demo){const next=rows.filter(r=>r.id!==id).concat({...obj,id}).sort((a,b)=>b.date.localeCompare(a.date));if(scope==='personal')personalRows=next;else sharedRows=next;selectData();return id}return writeLedgerTransaction({api,db,scope,uid,id,obj,old,learn})}
nav.querySelectorAll('button').forEach(b=>b.onclick=()=>changeTab(b.dataset.tab));
initHistory();
function stop(){lastDraftField=null;clearDraftLeaveNotice();newEntryReceipt=null;liveFixed=null;fixedLanding=null;fixedReturn='review';entryExclusionNotice=null;entryEditLanding=null;entryReviewLanding=null;pendingBalanceEntry=null;layoutOwner=null;layout=normalizeLayout(null);layoutNotice='';draftBaseline=null;abortOcr();closeVisible();closePersonal();closeSharedYear();loadSharedYear=null;loadedSharedYear='';indexedRows=null;indexedCandidates=()=>[];clearTimeout(loadTimer);loadTimer=null;ready.clear();mode='shared';visibleReturnMode='shared';sharedFixed=[];personalFixed=[];fixedEdit=null;sharedRows=[];personalRows=[];visibleRows=[];sharedMembers=[];sharedMembersLoaded=false;sharedMembersError=false;sharedBudget={amount:0,housingSupport:0};personalBudget={amount:0,housingSupport:0};tab='home';edit=null;filter='';statusFilter='';search='';reviewFilter='';unsubs.forEach(fn=>fn());unsubs=[];rows=[];rules=[];sync=null;settings={amount:0,housingSupport:0};user=null;nav.hidden=true;$('#logout').hidden=true}
async function live(){try{const cfg=await fetch('/__/firebase/init.json').then(r=>{if(!r.ok)throw Error('Firebase Hostingへの公開が必要です');return r.json()});cfg.authDomain=location.hostname;const [a,b,c]=await loadFirebaseSdk();api={...a,...b,...c};const instance=a.initializeApp(cfg);auth=b.getAuth(instance);db=c.initializeFirestore(instance,{localCache:c.memoryLocalCache()});await b.setPersistence(auth,b.browserSessionPersistence);$('#logout').onclick=()=>{if(!saving&&mayLeaveDraft())void b.signOut(auth)};b.getRedirectResult(auth).catch(err=>message('ログインに失敗しました: '+err.code));b.onAuthStateChanged(auth,async u=>{lastBankReview=null;stop();if(!u){app.innerHTML='<section class="card"><h1>ふたりの家計簿</h1><p>許可された2人のGoogleアカウントのみ利用できます。</p><button class="primary" id="login">Googleでログイン</button><p class="small">共有端末では利用後にログアウトしてください。</p></section>';$('#login').onclick=async()=>{try{await b.signInWithRedirect(auth,new b.GoogleAuthProvider())}catch(e){message('ログインできません: '+e.code)}};return}$('#logout').hidden=false;try{const member=await c.getDocFromServer(c.doc(db,'members',u.uid));if(auth.currentUser?.uid!==u.uid)return;if(!member.exists()||member.data().enabled!==true){message('未承認のアカウントです。管理者がFirebaseコンソールで登録してください。UID: '+u.uid);return}if(auth.currentUser?.uid!==u.uid)return;user=u;loadError='';message('家計データを同期中…');const armLoadTimer=()=>{clearTimeout(loadTimer);loadTimer=setTimeout(()=>{if(user?.uid===u.uid&&ready.size!==6){const action=takeSharedYearFocus();message('同期に時間がかかっています。通信を確認して再読み込みしてください。');focusSharedYearLoading(action,sharedEpoch);const retry=document.createElement('button');retry.textContent='再読み込み';retry.onclick=()=>location.reload();app.querySelector('.card').append(retry)}},12000)};armLoadTimer();const accept=(key,s)=>{if(user?.uid!==u.uid||s.metadata.fromCache)return false;ready.add(key);if(ready.size===6){clearTimeout(loadTimer);loadTimer=null}return true};const refresh=()=>{if(user?.uid!==u.uid||ready.size!==6)return;if(mode==='shared'&&refreshMissingRead())return;if(tab!=='add'&&fixedEdit===null&&!saving&&!hasDraft())refreshLedgerSnapshot()};const fail=e=>{if(auth.currentUser?.uid!==u.uid)return;const action=takeSharedYearFocus();stop();$('#logout').hidden=false;message('共有データを取得できません。再読み込みしてアクセスを確認してください。'+(e.code||''));focusSharedYearError(action)};unsubs.push(c.onSnapshot(c.doc(db,'members',u.uid),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&(!s.exists()||s.data().enabled!==true))fail({code:'permission-denied'})},fail));unsubs.push(c.onSnapshot(c.query(c.collection(db,'members'),c.where('enabled','==',true)),{includeMetadataChanges:true},s=>{if(user?.uid!==u.uid||s.metadata?.fromCache||!Array.isArray(s.docs))return;sharedMembers=activeMemberUids(s.docs.map(d=>({id:d.id,enabled:d.data()?.enabled})));sharedMembersLoaded=true;sharedMembersError=false;syncContributorSelects();const hint=$('#entryContributorHint');if(hint)hint.textContent=contributorHint()},()=>{if(user?.uid!==u.uid)return;sharedMembers=[];sharedMembersLoaded=false;sharedMembersError=true;syncContributorSelects();const hint=$('#entryContributorHint');if(hint)hint.textContent=contributorHint()}));loadSharedYear=keyboardAction=>{closeSharedYear();loadedSharedYear=month.slice(0,4);const epoch=sharedEpoch,range=ledgerYearWindow(month);ready.delete('transactions');sharedRows=[];selectData();nav.hidden=true;message('表示年の共用明細を同期中…');
// The syncing screen replaces any form, and leaving it was already confirmed
// by mayLeaveDraft in changeMonth. Keeping the old draft baseline would make
// hasDraft() true forever (no form to compare), so refresh() would never
// render the synced year when switching years from the review tab.
draftBaseline=null;focusSharedYearLoading(keyboardAction,epoch);armLoadTimer();sharedUnsubscribe=c.onSnapshot(c.query(c.collection(db,'transactions'),c.where('date','>=',range.start),c.where('date','<',range.end),c.orderBy('date','desc')),{includeMetadataChanges:true},s=>{if(epoch!==sharedEpoch||!accept('transactions',s))return;const next=s.docs.map(d=>({...d.data(),id:d.id}));markBalanceAfterLedgerSync('shared',sharedRows,next);sharedRows=next;selectData();refresh()},e=>{if(epoch===sharedEpoch)fail(e)})};loadSharedYear();unsubs.push(c.onSnapshot(c.doc(db,'settings','budget'),{includeMetadataChanges:true},s=>{if(!accept('budget',s))return;sharedBudget=s.data()||{amount:0,housingSupport:0};selectData();refresh()},fail));unsubs.push(c.onSnapshot(c.doc(db,'sync','status'),{includeMetadataChanges:true},s=>{if(!accept('sync',s))return;sync=s.data()||null;refresh()},fail));unsubs.push(c.onSnapshot(c.doc(db,'personalSettings',u.uid),{includeMetadataChanges:true},s=>{if(!accept('personalBudget',s))return;personalBudget=s.data()||{amount:0,housingSupport:0};selectData();refresh()},fail));unsubs.push(c.onSnapshot(c.collection(db,'fixedCosts'),{includeMetadataChanges:true},s=>{if(!accept('sharedFixed',s))return;sharedFixed=s.docs.map(d=>({...d.data(),id:d.id}));refresh()},fail));unsubs.push(c.onSnapshot(c.collection(db,'personalSettings',u.uid,'fixedCosts'),{includeMetadataChanges:true},s=>{if(!accept('personalFixed',s))return;personalFixed=s.docs.map(d=>({...d.data(),id:d.id}));refresh()},fail));render()}catch(e){message('アクセスできません: '+e.code)}})}catch(e){message('初期化できません。Firebase Hostingに公開してください。 '+e.message)}}
if(demo){user={uid:'demo'};sharedMembers=['demo','demo-partner'];sharedMembersLoaded=true;sharedMembersError=false;sharedBudget={amount:210000,housingSupport:0};const m=month;sharedRows=[['01','家賃',100000,'housing','manual','confirmed'],['12','ニトリ',9500,'furniture','mail','confirmed'],['18','東京ガス',14500,'utilities','manual','confirmed'],['20','サミット',42000,'food','mail','confirmed'],['21','ドン・キホーテ',3000,'unknown','mail','pending'],['24','西友',4280,'unknown','mail','pending']].map(([d,store,amount,k,source,status],i)=>({id:'sample'+i,date:m+'-'+d,store,amount,parts:singleParts(k,amount),source,status,note:''})).reverse();if(balanceDemo){balanceDemoData=createBalanceDemo(today());sharedRows=balanceDemoData.shared.rows;personalRows=balanceDemoData.personal.rows;sharedFixed=balanceDemoData.shared.fixed;personalFixed=balanceDemoData.personal.fixed;sharedBudget=balanceDemoData.shared.budget;personalBudget=balanceDemoData.personal.budget;tab='review';receiptEntryRequested=false}else if(fixedReviewDemo){
 const paymentMonth=Number(month.slice(5)),nextMonth=paymentMonth%12+1;
 sharedFixed=[
  {id:'demo-fixed-rent',name:'架空の共用家賃',amount:50000,day:1,category:'housing',active:true},
  {id:'demo-fixed-insurance',name:'架空の共用年払い保険',amount:12000,day:31,category:'other',active:true,cycle:'annual',paymentMonth},
  {id:'demo-fixed-video',name:'架空の共用年払いサービス',amount:6000,day:15,category:'leisure',active:true,cycle:'annual',paymentMonth:nextMonth},
  {id:'demo-fixed-stopped',name:'架空の停止中契約',amount:24000,day:1,category:'other',active:false,cycle:'annual',paymentMonth}
 ];
 personalFixed=[
  {id:'demo-fixed-personal-phone',name:'架空の個人通信費',amount:3000,day:10,category:'communication',active:true},
  {id:'demo-fixed-personal-fee',name:'架空の個人年会費',amount:3600,day:20,category:'other',active:true,cycle:'annual',paymentMonth}
 ];
 tab='fixed';receiptEntryRequested=false
}selectData();initHistory();render();if(balanceDemo)$('#accountBalancePanel')?.scrollIntoView({block:'start'})}else live();
