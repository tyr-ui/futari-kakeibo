import {normalize} from './core.mjs';

// Shared production transaction path; old.updatedAt prevents stale edits.
export async function writeLedgerTransaction({api,db,scope,uid,id,obj,old,learn}){
const ref=api.doc(db,scope==='personal'?'personalTransactions':'transactions',id);await api.runTransaction(db,async tx=>{if(old){const fresh=await tx.get(ref);if(!fresh.exists()||!fresh.data().updatedAt?.isEqual(old.updatedAt))throw Error('他の端末で変更されました。明細を開き直してください。')}const stamp=api.serverTimestamp();tx.set(ref,{...obj,createdBy:old?.createdBy||uid,createdAt:old?.createdAt||stamp,updatedBy:uid,updatedAt:stamp});if(learn&&scope==='shared'){const key=normalize(obj.store);const data=new TextEncoder().encode(key);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');tx.set(api.doc(db,'merchantRules',hash),{key,category:learn})}});return id
}
