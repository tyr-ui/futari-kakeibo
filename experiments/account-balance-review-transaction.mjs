import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {balanceExperimentProject} from './account-balance-baseline-transaction.mjs';
import {saveBalanceReviews,correctBalanceReview} from '../public/account-balance-review-store.mjs';
export {readBalanceReview} from '../public/account-balance-ledger-adapter.mjs';
const api={doc,runTransaction,serverTimestamp};
export async function saveBalanceReviewsExperiment(db,context,preview,options={}){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 return saveBalanceReviews(api,db,context,preview,{...options,isCurrent:()=>true});
}
export async function correctBalanceReviewExperiment(db,options={}){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 return correctBalanceReview(api,db,{...options,isCurrent:()=>true});
}
