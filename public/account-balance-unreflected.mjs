export function unreflectedBalanceDetails(loaded){
 const s=loaded?.result,ctx=loaded?.context;
 if(!Array.isArray(ctx?.snapshot?.rows)||!['partial','estimated'].includes(s?.status)||!Array.isArray(s.unreflected)||s.unreflected.length!==s.pending+s.unresolved)return null;
 const rows=new Map(ctx.snapshot.rows.map(r=>[r.id,r]));if(rows.size!==ctx.snapshot.rows.length)return null;const seen=new Set(),details=[];
 const labels={pending:'未確定',duplicate:'重複の可能性',invalid:'取引内容を確認',unmatched:'口座未照合・保留'};
 for(const item of s.unreflected){const row=rows.get(item.id);if(!row||seen.has(item.id)||!Object.hasOwn(labels,item.reason))return null;seen.add(item.id);details.push({id:row.id,name:row.store,date:row.date,amount:row.amount,reason:labels[item.reason]});}
 return details;
}
