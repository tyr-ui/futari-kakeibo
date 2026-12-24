// Fictional, manual cash-flow scenario only. No ledger, fixed-cost, or card inference.
export function monthEndScenario({summary,asOf,income,outflow,confirmed}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf??'')||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)return null;
 const end=asOf.slice(0,7)+'-'+String(new Date(Date.UTC(Number(asOf.slice(0,4)),Number(asOf.slice(5,7)),0)).getUTCDate()).padStart(2,'0');
 const validAmount=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
 if(asOf>=end||!['partial','estimated'].includes(summary?.status)||!Number.isSafeInteger(summary.estimatedBalance)||confirmed!==true||!validAmount(income)||!validAmount(outflow))return null;
 const after=summary.estimatedBalance+income-outflow;
 if(!Number.isSafeInteger(after))return null;
 return {end,after,partial:summary.status==='partial'};
}
