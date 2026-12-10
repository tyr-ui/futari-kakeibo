import {doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer} from 'firebase/firestore';
import {balanceExperimentProject} from './account-balance-baseline-transaction.mjs';
import {loadBalanceEstimate} from '../public/account-balance-read.mjs';
export async function loadBalanceEstimateExperiment(db,options={}){
 if(db?.app?.options?.projectId!==balanceExperimentProject)throw Error('experiment-project-only');
 return loadBalanceEstimate({doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer},db,{...options,isCurrent:()=>true});
}
