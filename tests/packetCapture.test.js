import test from 'node:test';import assert from 'node:assert/strict';import {capture} from '../src/engine/packetCapture.js';
test('valid generated frames',()=>{for(const scenario of ['web','ping'])for(const r of capture(scenario).records){assert.equal(r.fcs,true);assert.notEqual(r.ipValid,false);assert.notEqual(r.transportValid,false);}});
test('fault frame detected',()=>{const j=capture('fault');assert.equal(j.records.filter(r=>!r.fcs).length,1);assert.ok(j.events.some(e=>e.label==='DROP'));});
