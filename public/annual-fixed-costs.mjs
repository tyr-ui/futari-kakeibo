// Pure recurring fixed-cost calculations; no DB access or writes.
import {validateFixedCost,fixedSummary,fixedDue,fixedActiveInMonth} from './core.mjs';
export function validateRecurringFixedCost(plan){
 validateFixedCost(plan);
 const hasCycle=Object.hasOwn(plan,'cycle'),hasMonth=Object.hasOwn(plan,'paymentMonth');
 // Existing records omit both fields; explicit monthly records may omit paymentMonth.
 if(!hasCycle&&!hasMonth)return;
 if(plan.cycle==='monthly'&&!hasMonth)return;
 if(plan.cycle==='annual'&&Number.isInteger(plan.paymentMonth)&&plan.paymentMonth>=1&&plan.paymentMonth<=12)return;
 throw Error('固定費の支払周期・支払月を確認してください。');
}
export function recurringFixedSummary(plans,rows,month){
 fixedDue(month,1); // Reuse the existing date validation, even with no plans.
 for(const plan of plans)validateRecurringFixedCost(plan);
 const active=plans.filter(p=>p.active),monthly=active.filter(p=>p.cycle!=='annual'),annual=active.filter(p=>p.cycle==='annual');
 const monthlyTotal=monthly.reduce((sum,p)=>sum+p.amount,0);
 const annualFees=annual.reduce((sum,p)=>sum+p.amount,0);
 const annualTotal=monthlyTotal*12+annualFees;
 if(!Number.isSafeInteger(annualTotal))throw Error('固定費の合計が計算可能な範囲を超えています。');
 // Totals above describe the current state; the due list follows the
 // displayed month, so a stopped plan still shows in earlier months.
 const duePlans=plans.filter(p=>fixedActiveInMonth(p,month)&&(p.cycle!=='annual'||p.paymentMonth===Number(month.slice(5))));
 const due=fixedSummary(duePlans,rows,month);
 return {monthlyTotal,annualFees,annualTotal,monthlyAverage:Math.round(annualTotal/12),dueTotal:due.total,dueItems:due.items};
}
