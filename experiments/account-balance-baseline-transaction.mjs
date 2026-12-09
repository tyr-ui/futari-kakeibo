import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {saveBalanceBaseline} from '../public/account-balance-baseline-store.mjs';
export const balanceExperimentProject='demo-kakeibo-balance';
export async function saveBalanceBaselineExperiment(db,actorUid,scope,change){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 return saveBalanceBaseline({doc,runTransaction,serverTimestamp},db,actorUid,scope,change,()=>true);
}
