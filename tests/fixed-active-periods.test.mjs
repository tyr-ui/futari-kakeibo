import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateFixedCost,fixedActiveInMonth,withFixedActive,fixedSummary} from '../public/core.mjs';
import {recurringFixedSummary} from '../public/annual-fixed-costs.mjs';
import {createRecurringBackup,parseRecurringBackup} from '../public/recurring-fixed-backup.mjs';
import {previewFixedCostRestore} from '../public/fixed-cost-restore-preview.mjs';

const base={id:'f1',name:'架空家賃',amount:50000,day:1,category:'housing',active:true};
const fields=({id,...rest})=>rest;

test('旧データは従来どおり有効フラグで全月に適用される',()=>{
 assert.equal(fixedActiveInMonth(base,'2020-01'),true);
 assert.equal(fixedActiveInMonth({...base,active:false},'2020-01'),false);
 assert.equal(fixedSummary([{...base,active:false}],[],'2026-11').total,0);
});

test('停止は停止月以降だけ予定から外れ、過去月は残る',()=>{
 const stopped=withFixedActive(base,{...fields(base),active:false},'2026-12');
 assert.equal(stopped.activePeriods,'*/2026-12');
 const plan={...base,...stopped};
 validateFixedCost(plan);
 assert.equal(fixedActiveInMonth(plan,'2026-11'),true);
 assert.equal(fixedActiveInMonth(plan,'2026-12'),false);
 assert.equal(fixedSummary([plan],[],'2026-11').total,50000);
 assert.equal(fixedSummary([plan],[],'2026-12').total,0);
});

test('再開は再開月以降だけに戻り、停止期間は埋まらない',()=>{
 const stopped={...base,...withFixedActive(base,{...fields(base),active:false},'2026-12')};
 const resumed={...stopped,...withFixedActive(stopped,{...fields(stopped),active:true},'2027-03')};
 assert.equal(resumed.activePeriods,'*/2026-12,2027-03/*');
 validateFixedCost(resumed);
 assert.equal(fixedActiveInMonth(resumed,'2026-11'),true);
 assert.equal(fixedActiveInMonth(resumed,'2027-01'),false);
 assert.equal(fixedActiveInMonth(resumed,'2027-03'),true);
 // Legacy stopped plan resumed now: earlier months stay excluded.
 const legacy={...base,active:false};
 const back=withFixedActive(legacy,{...fields(legacy),active:true},'2027-03');
 assert.equal(back.activePeriods,'2027-03/*');
 assert.equal(fixedActiveInMonth({...legacy,...back},'2027-02'),false);
});

test('同じ月内の停止・再開は境界を残さず打ち消し合う',()=>{
 const stopped={...base,...withFixedActive(base,{...fields(base),active:false},'2026-12')};
 const resumed=withFixedActive(stopped,{...fields(stopped),active:true},'2026-12');
 assert.equal(resumed.activePeriods,'*/*');
 const legacy={...base,active:false};
 const on={...legacy,...withFixedActive(legacy,{...fields(legacy),active:true},'2026-12')};
 const off=withFixedActive(on,{...fields(on),active:false},'2026-12');
 assert.equal(Object.hasOwn(off,'activePeriods'),false);
 assert.equal(off.active,false);
});

test('通常編集では有効期間を保持し、不正な期間は拒否する',()=>{
 const stopped={...base,...withFixedActive(base,{...fields(base),active:false},'2026-12')};
 const edited=withFixedActive(stopped,{...fields(stopped),amount:51000},'2027-01');
 assert.equal(edited.activePeriods,'*/2026-12');
 for(const activePeriods of ['','2026-13/*','*/2026-12,2026-11/*','2026-12/2026-12','*/*,*/*','2026-01/2026-06,2026-05/*','x']){
  assert.throws(()=>validateFixedCost({...base,activePeriods}),/有効期間/,activePeriods);
 }
 // active flag must mirror the open-ended last period.
 assert.throws(()=>validateFixedCost({...base,active:true,activePeriods:'*/2026-12'}),/有効期間/);
 assert.throws(()=>validateFixedCost({...base,active:false,activePeriods:'2026-12/*'}),/有効期間/);
});

test('年払い集計は表示月の予定と現在の合計を分ける',()=>{
 const annual={...base,id:'a1',amount:12000,cycle:'annual',paymentMonth:11};
 const stopped={...annual,...withFixedActive(annual,{...fields(annual),active:false},'2026-12')};
 const past=recurringFixedSummary([stopped],[],'2026-11');
 assert.equal(past.dueTotal,12000);
 assert.equal(past.annualFees,0); // current state is stopped
 const after=recurringFixedSummary([stopped],[],'2027-11');
 assert.equal(after.dueTotal,0);
});

test('バックアップと復元プレビューで有効期間を保持する',()=>{
 const stopped={...base,...withFixedActive(base,{...fields(base),active:false},'2026-12')};
 const text=createRecurringBackup('shared',[],[stopped],{amount:0,housingSupport:0},'u1');
 const parsed=parseRecurringBackup(text);
 assert.equal(parsed.fixedCosts[0].activePeriods,'*/2026-12');
 const preview=previewFixedCostRestore(parsed,{scope:'shared',monthly:[],annual:[]});
 assert.equal(preview.additions[0].record.activePeriods,'*/2026-12');
 const conflict=previewFixedCostRestore(parsed,{scope:'shared',monthly:[{...stopped,activePeriods:'*/2026-11'}],annual:[]});
 assert.equal(conflict.conflicts.length,1);
});
