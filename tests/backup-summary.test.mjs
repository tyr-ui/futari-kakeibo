import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeBackupContents} from '../public/ledger-backup.mjs';
test('バックアップ内の期間と状態の件数を読み取り専用で確認',()=>{
 const data={transactions:[{date:'2027-01-02',status:'pending'},{date:'2026-12-31',status:'excluded'},{date:'2027-01-01',status:'confirmed'}],budget:{amount:50000,housingSupport:10000}};
 const before=structuredClone(data);
 assert.deepEqual(summarizeBackupContents(data),{counts:{confirmed:1,pending:1,excluded:1},first:'2026-12-31',last:'2027-01-02',budget:{amount:50000,housingSupport:10000}});
 assert.deepEqual(data,before);
});
test('空のバックアップに架空の期間を表示しない',()=>{
 assert.deepEqual(summarizeBackupContents({transactions:[],budget:{amount:0,housingSupport:0}}),{counts:{confirmed:0,pending:0,excluded:0},first:null,last:null,budget:{amount:0,housingSupport:0}});
});
