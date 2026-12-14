import test from 'node:test';import assert from 'node:assert/strict';import {presets,journey,crossing} from '../src/engine/vlanTroubleshoot.js';
test('fault and correction presets',()=>{for(const k of ['wrong','allowed','mode','native','down'])assert.equal(journey(presets[k]()).success,false);assert.equal(journey(presets.healthy()).success,true);assert.equal(journey(presets.down(),'A','B').success,true);});
test('native VLAN classification',()=>{const x=crossing(presets.native(),'S1',10);assert.equal(x.tag,null);assert.equal(x.received,20);});
