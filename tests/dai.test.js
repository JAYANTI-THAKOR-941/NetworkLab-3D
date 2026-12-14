import test from 'node:test';import assert from 'node:assert/strict';import {defaults,operate} from '../src/engine/dai.js';
const send=(s,sample)=>operate(s,{type:'frame',port:'P1',target:'R',op:'reply',sample});
test('valid and mismatched samples',()=>{assert.equal(send(defaults(),'valid').result,'ARP permitted');assert.equal(send(defaults(),'wrong-ip').result,'ARP blocked');assert.equal(send(defaults(),'wrong-mac').result,'ARP blocked');assert.ok(send(defaults(),'valid').captures[0].valid);});
test('binding expiry',()=>{let s=defaults();s=operate(s,{type:'advance'}).state;s=operate(s,{type:'advance'}).state;assert.equal(send(s,'valid').result,'ARP blocked');s=operate(s,{type:'refresh'}).state;assert.equal(send(s,'valid').result,'ARP permitted');});
