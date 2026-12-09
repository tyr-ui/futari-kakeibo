import {test,expect} from '@playwright/test';
import {recurringFixedStore} from '../public/recurring-fixed-store.mjs';

const stamp=n=>({isEqual:other=>other?.n===n,n});
const monthly={id:'fee',name:'架空会費',amount:1000,day:1,category:'other',active:true,createdBy:'a',updatedBy:'a',createdAt:stamp(1),updatedAt:stamp(1)};
const annual={...monthly,amount:12000,cycle:'annual',paymentMonth:6,updatedAt:stamp(2)};
function snapshot(rows,metadata={fromCache:false,hasPendingWrites:false}){
 return {metadata,docs:rows.map(({id,...data})=>({id,data:()=>data}))};
}
function store(pairs,{scope='shared',switchOn=Infinity}={}){
 let reads=0;
 const paths=[];
 const api={
  collection:(_db,...path)=>path.join('/'),
  getDocsFromServer:async path=>{
   paths.push(path);
   const round=Math.floor(reads++/2);
   const cycle=path.endsWith('annualFixedCosts')?'annual':'monthly';
   const pair=pairs[round];
   if(!pair)throw Error('unexpected additional read');
   return snapshot(pair[cycle]);
  }
 };
 return {store:recurringFixedStore(api,{}, {scope,uid:'a',isCurrent:()=>reads<switchOn}),paths};
}
for(const [name,after] of [['月→年',{monthly:[],annual:[annual]}],['年→月',{monthly:[monthly],annual:[]}]]) {
 test(name+'の移動中に両方から欠落した結果を集計に使わない',async()=>{
  const s=store([{monthly:[],annual:[]},after]);
  await expect(s.store.load()).rejects.toThrow('固定費が取得中に変更されました');
  expect(s.paths).toHaveLength(4);
 });
}
test('両方に同一IDがある結果を即座に拒否する',async()=>{
 const s=store([{monthly:[monthly],annual:[annual]}]);
 await expect(s.store.load()).rejects.toThrow('同じID');
 expect(s.paths).toHaveLength(2);
});
test('安定した個人家計は4クエリで読み取り、バックアップも追加照合しない',async()=>{
 for(const method of ['load','loadForBackup']){
  const pair={monthly:[],annual:[annual]};
  const s=store([pair,pair],{scope:'personal'});
  expect(await s.store[method]()).toEqual(pair);
  expect(s.paths).toEqual(['personalSettings/a/fixedCosts','personalSettings/a/annualFixedCosts','personalSettings/a/fixedCosts','personalSettings/a/annualFixedCosts']);
 }
});
test('両周期が空で安定していれば取得でき、家計切替は破棄する',async()=>{
 const empty={monthly:[],annual:[]};
 expect(await store([empty,empty]).store.load()).toEqual(empty);
 const s=store([empty,empty],{switchOn:2});
 await expect(s.store.load()).rejects.toThrow('家計が切り替わりました');
 expect(s.paths).toHaveLength(2);
});
