import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPacket,checksum,crc32,steps,inspect} from '../src/engine/osi.js';
test('UTF-8 bytes, IPv4/TCP lengths and checksums',()=>{const p=buildPacket('Hello ગુજરાતી');assert.equal(new TextDecoder().decode(p.payload),'Hello ગુજરાતી');assert.equal(p.segment.length,p.payload.length+20);assert.equal(p.packet.length,p.segment.length+20);assert.equal(checksum(p.ipv4),0);assert.equal(checksum(Uint8Array.from([...p.pseudo,...p.segment])),0);assert.equal(new DataView(p.ipv4.buffer).getUint16(2),p.packet.length);});
test('Ethernet minimum frame and FCS',()=>{const p=buildPacket('Hi');assert.equal(p.frame.length,64);assert.equal(p.padding.length,4);assert.equal(new DataView(p.fcs.buffer).getUint32(0,true),crc32(p.frame.slice(0,-4)));assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);});
test('OSI timeline has seven layers each side and wire crossing',()=>{assert.equal(steps.length,15);const p=buildPacket('hello');assert.equal(inspect(p,3).bytes.length,p.segment.length);assert.equal(inspect(p,7).bytes.length,p.frame.length);assert.deepEqual(inspect(p,14).bytes,p.payload);});

import {receiveFrame,describeFlow} from '../src/engine/layerFlow.js';
test('receive actual frame, validate checksums and recover payload',()=>{for(const m of ['Hi','નમસ્તે','Hello from Prakshal!']){const p=buildPacket(m);assert.equal(receiveFrame(p.frame).text,m);assert.deepEqual(receiveFrame(p.frame).payload,p.payload);const broken=p.frame.slice();broken[55]^=1;assert.throws(()=>receiveFrame(broken),/FCS/);}});
test('all walkthrough steps and encapsulation transitions',()=>{const p=buildPacket('Hello');for(let i=-1;i<15;i++)assert.ok(describeFlow(p,i,'Hello').title);assert.equal(describeFlow(p,3,'Hello').output.parts[0].name,'TCP');assert.equal(describeFlow(p,9,'Hello').output.parts[0].name,'IPv4');assert.equal(describeFlow(p,14,'Hello').output.value,'Hello');});
