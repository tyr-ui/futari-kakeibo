import {yen} from './core.mjs';
export function unreflectedBalanceDetails(loaded){
 const s=loaded?.result,ctx=loaded?.context;
 if(!Array.isArray(ctx?.snapshot?.rows)||!['partial','estimated'].includes(s?.status)||!Array.isArray(s.unreflected)||s.unreflected.length!==s.pending+s.unresolved)return null;
 const rows=new Map(ctx.snapshot.rows.map(r=>[r.id,r]));if(rows.size!==ctx.snapshot.rows.length)return null;const seen=new Set(),details=[];
 const labels={pending:'未確定',duplicate:'重複の可能性',invalid:'取引内容を確認',unmatched:'口座未照合・保留'};
 for(const item of s.unreflected){const row=rows.get(item.id);if(!row||seen.has(item.id)||!Object.hasOwn(labels,item.reason))return null;seen.add(item.id);details.push({id:row.id,name:row.store,date:row.date,amount:row.amount,reason:labels[item.reason]});}
 return details;
}

export function renderUnreflectedDetails(result,loaded,demoMode=false,onOpen=null){
   const detail=unreflectedBalanceDetails(loaded),unreflected=document.createElement('section');
   unreflected.setAttribute('aria-label','残高に未反映の明細');
   const heading=document.createElement('h3');heading.textContent='残高に未反映の明細';unreflected.append(heading);
   const info=document.createElement('p');info.className='small';info.textContent=detail===null?'内訳を確認できません。再計算してください。':detail.length?detail.length+'件。下記は口座残高に反映していません。':'未反映の明細はありません。';unreflected.append(info);
   if(detail?.length){const makeList=rows=>{const list=document.createElement('ul');list.className='unreflected-list';for(const row of rows){const li=document.createElement('li');li.className='unreflected-item';const text=document.createElement('span');text.className='unreflected-text';text.textContent=row.name+' ／ '+row.date+' ／ '+yen(row.amount)+' ／ '+row.reason;li.append(text);if(onOpen){const open=document.createElement('button');open.type='button';open.className='unreflected-action';open.textContent='明細を開いて直す';open.setAttribute('aria-label',row.name+'（'+row.date+'）の明細を開いて直す');open.onclick=()=>onOpen(row.id,row.date);li.append(open);}list.append(li);}return list;};unreflected.append(makeList(detail.slice(0,5)));if(detail.length>5){const more=document.createElement('details'),summary=document.createElement('summary');summary.textContent='残り '+(detail.length-5)+'件を表示';more.append(summary,makeList(detail.slice(5)));unreflected.append(more);}}
   if(detail?.length){const help=document.createElement('div');help.className='small';
    const instructions=[['未確定','確定した明細と日付・金額を照合してから明細の状態を確認します。'],['口座未照合・保留','銀行の確定入出金と対象口座を照合してから残高への反映を確認します。'],['重複の可能性','同じ取引か別の取引かを確認します。'],['取引内容を確認','金額・日付・取引区分などを確認します。']];
    for(const [reason,description] of instructions){if(!detail.some(row=>row.reason===reason))continue;const p=document.createElement('p');p.textContent=reason+'：'+description;help.append(p);}
    if(demoMode){const note=document.createElement('p');note.textContent='このデモでは照合・確定操作はできません。';help.append(note);}{const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='理由別の確認方法';details.append(summary,help);unreflected.append(details);}}
   result.append(unreflected);
}
