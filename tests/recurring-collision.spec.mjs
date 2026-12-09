import {test,expect} from '@playwright/test';
import {recurringFixedSummary} from '../public/annual-fixed-costs.mjs';

test('月払いと年払いが同名同額でも支払月以外は照合競合しない',()=>{
 const monthly={id:'monthly',name:'架空 Ａ会費',amount:1200,day:5,category:'other',active:true};
 const annual={...monthly,id:'annual',name:'架空 a会費',day:25,cycle:'annual',paymentMonth:12};
 const row={id:'invoice',date:'2026-12-24',store:'架空 A会費',amount:1200,status:'confirmed',kind:'expense'};
 const plans=[monthly,annual];
 const december=recurringFixedSummary(plans,[row],'2026-12');
 expect(december.dueTotal).toBe(2400);
 expect(december.monthlyAverage).toBe(1300);
 expect(december.dueItems.map(p=>[p.id,p.sharedCandidates,p.matches.map(r=>r.id)])).toEqual([
  ['monthly',true,['invoice']],['annual',true,['invoice']]
 ]);
 const january=recurringFixedSummary(plans,[{...row,date:'2027-01-24'}],'2027-01');
 expect(january.dueTotal).toBe(1200);
 expect(january.dueItems.map(p=>[p.id,p.sharedCandidates,p.matches.map(r=>r.id)])).toEqual([
  ['monthly',false,['invoice']]
 ]);
 const stopped=recurringFixedSummary([monthly,{...annual,active:false}],[row],'2026-12');
 expect(stopped.dueItems.map(p=>[p.id,p.sharedCandidates])).toEqual([['monthly',false]]);
 const excluded=recurringFixedSummary(plans,[{...row,status:'excluded'}],'2026-12');
 expect(excluded.dueItems.map(p=>[p.sharedCandidates,p.matches.length])).toEqual([[false,0],[false,0]]);
});
