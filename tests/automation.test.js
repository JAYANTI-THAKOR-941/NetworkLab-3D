import test from 'node:test';import assert from 'node:assert/strict';import {defaults,template,operate,ids} from '../src/engine/automation.js';
const run=(s,type,atomic=true)=>operate(s,{type,selected:ids,template:template(),atomic});
test('dry run, deployment and rollback',()=>{let s=defaults();assert.deepEqual(run(s,'preview').state,s);s=run(s,'deploy').state;assert.equal(s.devices.R1.hostname,'Campus-R1');s=run(s,'rollback').state;assert.equal(s.devices.R1.hostname,'R1');});
test('pre-check abort vs partial',()=>{const s=defaults();s.devices.R2.online=false;assert.equal(run(s,'deploy').state.devices.R1.hostname,'R1');const j=run(s,'deploy',false);assert.equal(j.state.devices.R1.hostname,'Campus-R1');assert.equal(j.state.devices.R2.hostname,'R2');});
