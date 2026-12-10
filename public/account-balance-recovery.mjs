// Explicitly approved recovery of the latest baseline only. Never replay reviews or history.
import {loadBalanceReviewArchive} from './account-balance-archive-read.mjs';
import {previewBalanceReviewRecovery} from './account-balance-review-archive.mjs';
import {saveBalanceBaseline} from './account-balance-baseline-store.mjs';

export async function initializeBalanceFromArchive(api,db,{sourceText,scope,uid,approvedNext,sourceConfirmed,observedToday,isCurrent}={}){
 if(sourceConfirmed!==true||typeof observedToday!=='function'||typeof isCurrent!=='function'||!isCurrent())throw Error('recovery-not-confirmed');
 // Read complete destination again after confirmation. An empty baseline with
 // orphan history/reviews is invalid, not an empty account.
 const destinationText=await loadBalanceReviewArchive(api,db,{scope,uid,isCurrent});
 if(!isCurrent())throw Error('context-changed');
 const preview=previewBalanceReviewRecovery(sourceText,{scope,uid,destinationText,observedToday:observedToday()});
 if(!preview.canInitialize)throw Error('recovery-destination-not-empty-or-source-empty');
 if(!approvedNext||approvedNext.date!==preview.next.date||approvedNext.balance!==preview.next.balance)throw Error('recovery-preview-changed');
 // Transaction rechecks revision zero and r1 absence. Normal client rules
 // forbid history/review creation without a baseline and prohibit deletion.
 // Privileged external writes that bypass Rules are outside this guarantee.
 const result=await saveBalanceBaseline(api,db,uid,scope,{
  expectedRevision:0,next:preview.next,observedToday:observedToday(),operation:'initialize'
 },isCurrent);
 return {...result,historyRestored:false,reviewsRestored:false};
}
