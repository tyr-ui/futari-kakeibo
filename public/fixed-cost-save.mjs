// Monthly fixed-cost writes; reused for scope and optimistic concurrency checks.
// A current authenticated user and scope are supplied by the caller, not a stored record.
export function assertFixedWriteScope(scope,uid,currentScope,currentUid){
 if(!['personal','shared'].includes(scope)||!uid||currentUid!==uid||currentScope!==scope)throw Error('家計が切り替わりました。開き直してください。');
}
export function assertFixedWriteTarget(old,fresh){
 if(old){
  if(!fresh?.updatedAt?.isEqual(old.updatedAt))throw Error('他の端末で変更されました。開き直してください。');
 }else if(fresh!==undefined)throw Error('同じIDの固定費が既にあります。もう一度保存してください。');
}
