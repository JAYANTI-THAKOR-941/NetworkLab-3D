import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPacket,checksum,crc32,steps,inspect} from '../src/engine/osi.js';
test('UTF-8 bytes, IPv4/TCP lengths and checksums',()=>{const p=buildPacket('Hello ગુજરાતી');assert.equal(new TextDecoder().decode(p.payload),'Hello ગુજરાતી');assert.equal(p.segment.length,p.payload.length+20);assert.equal(p.packet.length,p.segment.length+20);assert.equal(checksum(p.ipv4),0);assert.equal(checksum(Uint8Array.from([...p.pseudo,...p.segment])),0);assert.equal(new DataView(p.ipv4.buffer).getUint16(2),p.packet.length);});
test('Ethernet minimum frame and FCS',()=>{const p=buildPacket('Hi');assert.equal(p.frame.length,64);assert.equal(p.padding.length,4);assert.equal(new DataView(p.fcs.buffer).getUint32(0,true),crc32(p.frame.slice(0,-4)));assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);});
test('OSI timeline has seven layers each side and wire crossing',()=>{assert.equal(steps.length,15);const p=buildPacket('hello');assert.equal(inspect(p,3).bytes.length,p.segment.length);assert.equal(inspect(p,7).bytes.length,p.frame.length);assert.deepEqual(inspect(p,14).bytes,p.payload);});
