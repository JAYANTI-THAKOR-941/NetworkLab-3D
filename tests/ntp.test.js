import test from 'node:test';import assert from 'node:assert/strict';import {defaults,journey,timestamps} from '../src/engine/ntp.js';
test('symmetric correction',()=>{const j=journey(defaults());assert.equal(j.t.offset,-120);assert.equal(j.t.delay,60);assert.equal(j.corrected,0);assert.ok(j.captures.every(x=>x.packet.valid));});
test('asymmetric and failures',()=>{assert.equal(journey({...defaults(),forward:20,reverse:100}).corrected,-40);for(const scenario of ['timeout','unsync','kiss','origin'])assert.equal(journey({...defaults(),scenario}).corrected,null);});
