import {test} from 'node:test';
import assert from 'node:assert/strict';
import {remainingDemoFixed,createBalanceDemo} from '../public/account-balance-review-demo.mjs';
const day='2026-12-10';
const plan=(id,name,amount,day,active=true)=>({id,name,amount,day,active,category:'unknown'});
const row=(id,store,amount,status='confirmed')=>({id,store,amount,date:day,kind:'expense',status});
test('only current-month today/future unlinked plans are candidates; no guessed payment status',()=>{
 const plans=[plan('1','今日',100,10),plan('2','将来',200,31),plan('3','過去',300,9),plan('4','一致',400,20),plan('5','変動',500,21),plan('6','停止',600,22,false),plan('7','未確定',700,23),plan('8','重複',800,24),plan('9','重複',800,25)];
 const rows=[row('a','一致',400),row('b','変動',550),row('c','未確定',700,'pending'),row('d','重複',800),row('e','将来',200,'excluded')];
 const result=remainingDemoFixed(plans,rows,day);
 assert.equal(result.total,300);assert.deepEqual(result.items.map(p=>p.name),['今日','将来']);
 assert.equal(result.reviewCount,5);assert.equal(result.pastCount,1);
});
test('shared and personal fixture schedules stay separate and expire after due day',()=>{
 const data=createBalanceDemo(day);
 assert.equal(remainingDemoFixed(data.shared.fixed,data.shared.rows,day).total,4800);
 assert.equal(remainingDemoFixed(data.personal.fixed,data.personal.rows,day).total,1200);
 assert.equal(remainingDemoFixed(data.shared.fixed,data.shared.rows,'2026-12-26').total,0);
});
