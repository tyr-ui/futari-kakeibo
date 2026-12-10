// Discover all ordinary unit tests. Emulator suites require separate commands.
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const emulatorOnly=new Set([
 'rules.test.mjs',
 'account-balance-rules.test.mjs',
 'ledger-link-experiment.test.mjs',
]);
const files=readdirSync(new URL('../tests/',import.meta.url),{withFileTypes:true})
 .filter(entry=>entry.isFile()&&entry.name.endsWith('.test.mjs'))
 .map(entry=>entry.name).sort();
for(const name of emulatorOnly){
 if(!files.includes(name))throw Error('Missing separately managed emulator test: '+name);
}
const unit=files.filter(name=>!emulatorOnly.has(name)).map(name=>'tests/'+name);
if(!unit.length)throw Error('No unit tests discovered');
console.log('Unit test files ('+unit.length+'): '+unit.join(', '));
const result=spawnSync(process.execPath,['--test',...unit],{cwd:root,stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
