import test from 'node:test';import assert from 'node:assert/strict';import {normalize,commitment,newSalt,resolve} from './core.mjs';
const p={asset:'solana',operator:'gte',targetMicros:250000000,deadlineMs:10000000};
test('canonical commitment and binding',()=>{const s=newSalt();assert.equal(commitment(p,s,'alice'),commitment({...p,ignored:1},s,'alice'));assert.notEqual(commitment(p,s,'alice'),commitment(p,s,'bob'));assert.notEqual(commitment(p,s,'alice'),commitment({...p,targetMicros:1},s,'alice'));});
test('pending before deadline',()=>assert.equal(resolve(p,[[p.deadlineMs,300]],p.deadlineMs-1).status,'pending'));
test('first eligible observation and equality',()=>assert.equal(resolve(p,[[p.deadlineMs+100,200],[p.deadlineMs,250]],p.deadlineMs+100).status,'correct'));
test('incorrect and lte',()=>{assert.equal(resolve(p,[[p.deadlineMs,249]],p.deadlineMs).status,'incorrect');assert.equal(resolve({...p,operator:'lte'},[[p.deadlineMs,249]],p.deadlineMs).status,'correct');});
test('missing data never counts as loss',()=>assert.equal(resolve(p,[],p.deadlineMs+3600000).status,'insufficient_data'));
test('reject invalid target',()=>assert.throws(()=>normalize({...p,targetMicros:NaN})));
test('conflicting samples',()=>assert.equal(resolve(p,[[p.deadlineMs,250],[p.deadlineMs,251]],p.deadlineMs).status,'conflicting_data'));
