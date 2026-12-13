import {checksum,crc32} from './osi.js';
import {topology as baseTopology,endpoints} from './tcpHandshake.js';
import {packet as icmpPacket} from './icmp.js';
export const topology={...baseTopology,mode:'udp'};
export const scenarios={normal:'Normal delivery',loss:'Datagram lost',reorder:'Out-of-order arrival',duplicate:'Duplicate datagram',corrupt:'Payload corruption',closed:'Destination port closed',filtered:'Firewall silently drops'};
export const defaults=()=>({count:5,size:32,sourcePort:49152,destinationPort:9000,affected:2,scenario:'normal',checksumEnabled:true});
const bytes=s=>s.split('.').map(Number),mac=s=>s.split(':').map(x=>parseInt(x,16)),join=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
function wrap(ip,reverse=false){const a=endpoints[reverse?'T':'C'],b=endpoints[reverse?'C':'T'],body=join(mac(b.mac),mac(a.mac),[8,0],ip,new Uint8Array(Math.max(0,46-ip.length))),fcs=new Uint8Array(4);new DataView(fcs.buffer).setUint32(0,crc32(body),true);return join(body,fcs);}
export function inspect(frame){
 if(frame.length<64||crc32(frame.slice(0,-4))!==new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(frame.length-4,true))return {valid:false,reason:'FCS failed'};
 const ip=frame.slice(14,34),h=new DataView(ip.buffer),total=h.getUint16(2);
 if(ip[0]!==0x45||ip[9]!==17||checksum(ip)!==0||total<28||total>frame.length-18)return {valid:false,reason:'IPv4 header invalid'};
 const udp=frame.slice(34,14+total),v=new DataView(udp.buffer),length=v.getUint16(4),field=v.getUint16(6);
 if(length!==udp.length||length<8)return {valid:false,reason:'UDP length invalid'};
 const checked=field!==0,valid=!checked||checksum(join(ip.slice(12,20),[0,17,length>>8,length&255],udp))===0;
 return {valid,checked,reason:valid?(checked?'Checksum passed':'IPv4 UDP checksum omitted'):'UDP checksum failed',sourcePort:v.getUint16(0),destinationPort:v.getUint16(2),length,checksum:field,payload:udp.slice(8)};
}
export function datagram(c,i,corrupt=false){
 const payload=Uint8Array.from({length:c.size},(_,j)=>65+(i+j)%26),udp=new Uint8Array(8+payload.length),v=new DataView(udp.buffer);
 v.setUint16(0,c.sourcePort);v.setUint16(2,c.destinationPort);v.setUint16(4,udp.length);udp.set(payload,8);
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=0x45;h.setUint16(2,20+udp.length);h.setUint16(4,i);h.setUint16(6,0x4000);ip[8]=64;ip[9]=17;ip.set(bytes(endpoints.C.ip),12);ip.set(bytes(endpoints.T.ip),16);
 if(c.checksumEnabled)v.setUint16(6,checksum(join(ip.slice(12,20),[0,17,udp.length>>8,udp.length&255],udp))||65535);
 h.setUint16(10,checksum(ip));
 if(corrupt)udp[8]^=1;
 // Recalculate FCS to isolate UDP end-to-end integrity from link-layer integrity.
 const raw=join(ip,udp),frame=wrap(raw),result=inspect(frame);
 return {ip,udp,raw,frame,original:payload,corrupt,...result};
}
export function journey(c){
 if(!Object.hasOwn(scenarios,c.scenario)||!Number.isInteger(c.count)||c.count<1||c.count>10||!Number.isInteger(c.size)||c.size<1||c.size>512||![c.sourcePort,c.destinationPort].every(p=>Number.isInteger(p)&&p>=1&&p<=65535)||!Number.isInteger(c.affected)||c.affected<1)throw Error('Invalid settings');
 const events=[],captures=[],received=[],target=Math.min(c.count,c.affected);let sent=0,dropped=0,errors=0,held=null;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,sent,dropped,errors,received:received.map(x=>({...x})),captureCount:captures.length,...extra});
 function wire(p,reverse=false,drop=false,label='UDP'){
  const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];
  for(let k=0;k<3;k++){const a=path[k],b=path[k+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
   if(drop&&k===1){add('error',a,'Datagram discarded','No transport ACK or automatic retry is generated.',[],{label:'DROP',packet:p});return false;}
   add('link',a,label+' · '+a+' → '+b,'Ethernet switch forwards the frame; IPv4 TTL stays unchanged.',[],{to:b,edge:l.id,label,packet:p});
  }return true;
 }
 function deliver(i,p,copy=false){
  const loss=c.scenario==='filtered'||c.scenario==='loss'&&i===target;
  captures.push({i,packet:p,copy,outcome:loss?'Dropped':!p.valid?'Checksum rejected':c.scenario==='closed'?'Port unreachable':'Delivered'});
  if(!wire(p,false,loss)){dropped++;return;}
  if(!p.valid){dropped++;add('error','T','UDP checksum rejected','Corrupted payload fails the end-to-end checksum even though the Ethernet FCS is valid.',[['Checksum',p.reason]],{label:'REJECT',packet:p});return;}
  if(c.scenario==='closed'){
   dropped++;errors++;add('decision','T','No listener on UDP port','This modeled host generates ICMP Destination Unreachable, Port Unreachable (type 3, code 3). Actual hosts may suppress or rate-limit errors.',[['Destination port',c.destinationPort]],{label:'ICMP'});
   const q=icmpPacket(endpoints.T.ip,endpoints.C.ip,64,i,0,{error:{type:3,code:3},quoted:p.raw});const reply={...q,frame:wrap(q.raw,true)};wire(reply,true,false,'ICMP 3/3');return;
  }
  const exact=p.payload.every((b,j)=>b===p.original[j]);received.push({i,copy,exact,text:Array.from(p.payload,b=>String.fromCharCode(b)).join('')});
  add('delivered','T','Datagram #'+i+' delivered to application',exact?'Destination port identifies the listening application. Datagram boundaries are preserved.':'Checksum omitted: altered payload reaches application in this IPv4 example.',[['Payload bytes',p.payload.length],['Destination port',p.destinationPort],['Payload exact',exact?'Yes':'No']],{label:'RX',packet:p});
 }
 add('decision','C','Send UDP without handshake','UDP is connectionless. Each application message becomes an independent datagram; no SYN, ACK, sequence or retransmission mechanism is built in.',[['Source port',c.sourcePort],['Destination port',c.destinationPort],['Datagrams',c.count]],{label:'START'});
 for(let i=1;i<=c.count;i++){sent++;const p=datagram(c,i,c.scenario==='corrupt'&&i===target);
  add('decision','C','Build datagram #'+i,'UDP attaches an 8-byte header. The datagram number is a lab application label, not a UDP sequence field.',[['UDP length',p.length],['Checksum',p.checked?'0x'+p.checksum.toString(16).padStart(4,'0'):'0 (omitted)']],{label:'UDP',packet:p});
  if(c.scenario==='reorder'&&i===target&&i<c.count){held={i,p};add('decision','C','Datagram delayed','Illustrative network delay lets the next datagram arrive first.',[],{label:'DELAY'});continue;}
  deliver(i,p);
  if(c.scenario==='duplicate'&&i===target)deliver(i,p,true);
  if(held){deliver(held.i,held.p);held=null;}
 }
 add('decision','T','Transfer summary','UDP itself neither repairs losses nor restores order nor suppresses duplicates. Applications can add their own reliability mechanisms.',[['Sent by application',sent],['Received copies',received.length],['Discarded datagrams',dropped],['ICMP errors',errors]],{label:'RESULT'});
 return {events,captures,received,sent,dropped,errors,unique:new Set(received.map(x=>x.i)).size};
}
