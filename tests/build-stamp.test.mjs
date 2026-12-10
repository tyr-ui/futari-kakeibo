import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stampSource} from '../scripts/stamp-build.mjs';
test('stamp only the unique static entry marker and reject malformed revisions',()=>{
 const source="const buildRevision = ''; // build-stamp\nother();\n";
 const sha='0123456789abcdef0123456789abcdef01234567';
 const stamped=stampSource(source,sha);
 assert.equal(stamped,"const buildRevision = '0123456789ab'; // build-stamp\nother();\n");
 assert.equal(stampSource(stamped,sha),stamped);
 assert.equal(stampSource(stamped,'invalid'),source);
 assert.throws(()=>stampSource(source+source,sha));
 assert.throws(()=>stampSource('other();',sha));
});
