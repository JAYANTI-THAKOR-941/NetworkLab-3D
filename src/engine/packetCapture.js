import {checksum,crc32} from './osi.js';
import {segment,defaults as tcpDefaults,endpoints,topology} from './tcpHandshake.js';
import {arpFrame} from './arp.js';
import {packet} from './nat.js';
export {topology};
export const filters=['ALL','ARP','IPV4','TCP','UDP','DNS','HTTP','ICMP','BAD FCS'];
const bytes=s=>s.split('.').map(Number),mac=s=>s.split(':').map(v=>parseInt(v,16)),join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x)));
const ip=a=>Array.from(a).join('.'),hw=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join(':');
const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
function dnsBody(reply){const q=join([0x12,0x34,reply?0x81:1,reply?0x80:0,0,1,0,reply?1:0,0,0,0,0],[6],ascii('portal'),[7],ascii('example'),[4],ascii('test'),[0,0,1,0,1]);return reply?join(q,[0xc0,0x0c,0,1,0,1,0,0,0,60,0,4],bytes(endpoints.T.ip)):q;}
function icmpFrame(reverse){const a=endpoints[reverse?'T':'C'],b=endpoints[reverse?'C':'T'],p=join([reverse?0:8,0,0,0,0,71,0,1],ascii('NetworkLab'));new DataView(p.buffer).setUint16(2,checksum(p));const h=new Uint8Array(20),v=new DataView(h.buffer);h[0]=69;v.setUint16(2,20+p.length);h[8]=64;h[9]=1;h.set(bytes(a.ip),12);h.set(bytes(b.ip),16);v.setUint16(10,checksum(h));const body=join(mac(b.mac),mac(a.mac),[8,0],h,p,new Uint8Array(Math.max(0,46-20-p.length)));const f=new Uint8Array(4);new DataView(f.buffer).setUint32(0,crc32(body),true);return join(body,f);}
export function decode(frame){
 if(!(frame instanceof Uint8Array)||frame.length<64)throw Error('Expected generated Ethernet frame with FCS');
 const v=new DataView(frame.buffer,frame.byteOffset,frame.byteLength),type=v.getUint16(12),fcs=crc32(frame.slice(0,-4))===v.getUint32(frame.length-4,true);
 const layers=[{name:'Ethernet II',offset:0,length:14,fields:[['Destination MAC',hw(frame.slice(0,6))],['Source MAC',hw(frame.slice(6,12))],['EtherType','0x'+type.toString(16).padStart(4,'0')]]}],protocols=[];
 let source='',destination='',summary='',payloadOffset=14,payloadLength=0,ipValid=null,transportValid=null;
 if(type===0x0806){protocols.push('ARP');source=ip(frame.slice(28,32));destination=ip(frame.slice(38,42));const op=v.getUint16(20);summary=op===1?'Who has '+destination+'?':source+' is at '+hw(frame.slice(22,28));layers.push({name:'ARP',offset:14,length:28,fields:[['Opcode',op],['Sender IP',source],['Sender MAC',hw(frame.slice(22,28))],['Target IP',destination],['Target MAC',hw(frame.slice(32,38))]]});payloadOffset=42;}
 else if(type===0x0800){protocols.push('IPV4');const start=14,ihl=(frame[start]&15)*4,total=v.getUint16(16),end=start+total,p=start+ihl,proto=frame[23];if((frame[start]>>4)!==4||ihl<20||end>frame.length-4||p>end)throw Error('Invalid IPv4 length');source=ip(frame.slice(26,30));destination=ip(frame.slice(30,34));ipValid=checksum(frame.slice(start,p))===0;layers.push({name:'IPv4',offset:start,length:ihl,fields:[['Source',source],['Destination',destination],['Header length',ihl],['Total length',total],['TTL',frame[22]],['DSCP',frame[15]>>2],['Protocol',proto],['Header checksum',ipValid?'PASS':'FAIL']]});payloadOffset=p;payloadLength=end-p;
 if(proto===6||proto===17){const tcp=proto===6,k=tcp?'TCP':'UDP';if(end-p<(tcp?20:8))throw Error('Short transport header');protocols.push(k);const sp=v.getUint16(p),dp=v.getUint16(p+2),len=tcp?(frame[p+12]>>4)*4:8,transportLength=tcp?end-p:v.getUint16(p+4);if(len<(tcp?20:8)||p+transportLength>end||transportLength<len)throw Error('Invalid transport length');payloadOffset=p+len;payloadLength=transportLength-len;transportValid=!tcp&&v.getUint16(p+6)===0?null:checksum(join(frame.slice(26,34),[0,proto,transportLength>>8,transportLength&255],frame.slice(p,p+transportLength)))===0;const fields=[['Source port',sp],['Destination port',dp],['Checksum',transportValid===null?'Omitted':transportValid?'PASS':'FAIL']];summary=sp+' → '+dp;
 if(tcp){const flags=frame[p+13];const label=[[2,'SYN'],[16,'ACK'],[8,'PSH'],[1,'FIN'],[4,'RST']].filter(x=>flags&x[0]).map(x=>x[1]).join(' ');fields.push(['Sequence',v.getUint32(p+4)],['Acknowledgment',v.getUint32(p+8)],['Flags',label],['Window',v.getUint16(p+14)]);summary+=' ['+label+']';}else fields.push(['UDP length',transportLength]);
 layers.push({name:k,offset:p,length:len,fields});
 if(!tcp&&(sp===53||dp===53)&&payloadLength>=12){protocols.push('DNS');const qr=!!(frame[payloadOffset+2]&128);summary=qr?'DNS response · A record':'DNS query · A record';const labels=[];let q=payloadOffset+12;while(q<payloadOffset+payloadLength&&frame[q]>0&&frame[q]<64){const n=frame[q++];if(q+n>payloadOffset+payloadLength)break;labels.push(String.fromCharCode(...frame.slice(q,q+n)));q+=n;}layers.push({name:'DNS',offset:payloadOffset,length:payloadLength,fields:[['Transaction ID','0x'+v.getUint16(payloadOffset).toString(16)],['Response',qr?'Yes':'No'],['Questions',v.getUint16(payloadOffset+4)],['Answers',v.getUint16(payloadOffset+6)],['Question',labels.join('.')]]});}
 if(tcp&&(sp===80||dp===80)&&payloadLength){const text=Array.from(frame.slice(payloadOffset,payloadOffset+payloadLength),b=>String.fromCharCode(b)).join('');if(text.startsWith('GET ')||text.startsWith('HTTP/')){protocols.push('HTTP');summary=text.split('\r\n')[0];layers.push({name:'HTTP (cleartext)',offset:payloadOffset,length:payloadLength,fields:[['Start line',summary],['Payload',text]]});}}
 }else if(proto===1){if(end-p<8)throw Error('Short ICMP header');protocols.push('ICMP');transportValid=checksum(frame.slice(p,end))===0;summary=frame[p]===8?'Echo request':'Echo reply';layers.push({name:'ICMP',offset:p,length:end-p,fields:[['Type',frame[p]],['Code',frame[p+1]],['Identifier',v.getUint16(p+4)],['Sequence',v.getUint16(p+6)],['Checksum',transportValid?'PASS':'FAIL']]});}
 }
 layers.push({name:'Ethernet FCS',offset:frame.length-4,length:4,fields:[['CRC32','0x'+v.getUint32(frame.length-4,true).toString(16).padStart(8,'0')],['Integrity',fcs?'PASS':'FAIL']]});
 return {layers,protocols,source,destination,summary,fcs,ipValid,transportValid,protocol:protocols.at(-1)||'OTHER'};
}
export function capture(scenario='web'){
 if(!['web','ping','fault'].includes(scenario))throw Error('Unknown capture scenario');
 const records=[],events=[],c={...tcpDefaults(),serverPort:80};
 function push(frame,reverse=false){const id=records.length+1,decoded=decode(frame),path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];records.push({id,time:(id-1)*0.012,frame,...decoded});for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);if(!decoded.fcs&&i===1){events.push({kind:'error',at:a,title:'Invalid FCS · discard',detail:'Corrupted synthetic frame rejected before further forwarding.',fields:[],label:'DROP',captureCount:id});break;}events.push({kind:'link',at:a,to:b,edge:l.id,title:'Frame '+id+' · '+decoded.protocol,detail:decoded.summary,fields:[['Capture point','Synthetic ingress trace'],['Frame length',frame.length+' bytes']],label:decoded.protocol,captureCount:id});}}
 push(arpFrame(endpoints.C,endpoints.T).frame);push(arpFrame(endpoints.T,endpoints.C,true).frame,true);
 if(scenario==='ping'){push(icmpFrame(false));push(icmpFrame(true),true);}
 else{for(const reverse of [false,true]){const a=endpoints[reverse?'T':'C'],b=endpoints[reverse?'C':'T'];push(packet(a.ip,b.ip,reverse?53:53000,reverse?53000:53,64,dnsBody(reverse),a.mac,b.mac).frame,reverse);}
 push(segment(c,false,1000,0,2,1).frame);push(segment(c,true,5000,1001,18,2).frame,true);push(segment(c,false,1001,5001,16,3).frame);
 const request=ascii('GET / HTTP/1.1\r\nHost: portal.example.test\r\n\r\n');const response=ascii('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK');
 const p=segment(c,false,1001,5001,24,4,request).frame;
 if(scenario==='fault'){const broken=p.slice();broken[broken.length-5]^=1;push(broken);}
 push(p);push(segment(c,true,5001,1001+request.length,24,5,response).frame,true);push(segment(c,false,1001+request.length,5001+response.length,16,6).frame);}
 events.push({kind:'decision',at:'C',title:'Capture complete',detail:'Select a frame to inspect protocol headers and hexadecimal bytes.',fields:[],label:'DONE',captureCount:records.length});return {records,events};
}
