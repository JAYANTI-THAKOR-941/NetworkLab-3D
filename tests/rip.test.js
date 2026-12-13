import test from 'node:test';import assert from 'node:assert/strict';import {defaults,converge,journey,response,advertise} from '../src/engine/rip.js';
test('distance vector learns remote networks',()=>{const c=defaults(),t=converge(c).table;assert.equal(t.R1.C.metric,2);assert.equal(t.R1.C.via,'R2');assert.equal(t.R3.A.metric,2);});
test('route poisoning and count to infinity',()=>{const c=defaults(),a=journey(c),b=journey({...c,policy:'none'});assert.equal(a.table.R1.C.metric,16);assert.equal(b.table.R1.C.metric,16);assert.ok(b.rounds>a.rounds);assert.equal(a.result.success,false);});
test('RIPv2 response checksum',()=>{const c=defaults(),t=converge(c).table,p=response('R1','R2',advertise(c,t,'R1','R2'));assert.equal(p.rip[0],2);assert.equal(p.rip[1],2);assert.equal(p.valid,true);});
