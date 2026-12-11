import {buildPacket,checksum,crc32,endpoints,steps} from './osi.js';
import {receiveFrame} from './layerFlow.js';
const join=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
const ip=s=>s.split('.').map(Number),mac=s=>s.split(':').map(x=>parseInt(x,16));
const dv=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const A={ip:endpoints.sourceIP,mac:endpoints.sourceMAC,port:endpoints.sourcePort};
const B={ip:endpoints.destinationIP,mac:endpoints.destinationMAC,port:endpoints.destinationPort};
function wrap(dst,src,type,payload){const h=join(mac(dst),mac(src),[type>>8,type&255]);const body=join(h,payload,new Uint8Array(Math.max(0,46-payload.length)));const f=new Uint8Array(4);dv(f).setUint32(0,crc32(body),true);return join(body,f);}
function arp(reply){const a=reply?B:A,b=reply?A:B;const payload=join([0,1,8,0,6,4,0,reply?2:1],mac(a.mac),ip(a.ip),reply?mac(b.mac):[0,0,0,0,0,0],ip(b.ip));return wrap(reply?b.mac:'ff:ff:ff:ff:ff:ff',a.mac,0x0806,payload);}
function tcp(reverse,seq,ack,flags,id){const a=reverse?B:A,b=reverse?A:B,t=new Uint8Array(20),v=dv(t);v.setUint16(0,a.port);v.setUint16(2,b.port);v.setUint32(4,seq);v.setUint32(8,ack);t[12]=0x50;t[13]=flags;v.setUint16(14,64240);v.setUint16(16,checksum(join(ip(a.ip),ip(b.ip),[0,6,0,20],t)));const h=new Uint8Array(20),i=dv(h);h[0]=0x45;i.setUint16(2,40);i.setUint16(4,id);i.setUint16(6,0x4000);h[8]=64;h[9]=6;h.set(ip(a.ip),12);h.set(ip(b.ip),16);i.setUint16(10,checksum(h));return wrap(b.mac,a.mac,0x0800,join(h,t));}
export function classroomEvents(message,{cable=true,listening=true}={}){
 const p=buildPacket(message),received=receiveFrame(p.frame).text;
 const layer=(i)=>({kind:'layer',layer:i,title:steps[i].side+' · L'+steps[i].layer.n+' '+steps[i].layer.name,detail:steps[i].description,at:steps[i].side==='Receiver'?'B':'A',phase:i<7?'Encapsulation':i===7?'Transmission':'Decapsulation'});
 const wire=(title,protocol,from,to,frame,detail,fields)=>({kind:'wire',title,protocol,from,to,frame,detail,fields,phase:protocol==='ARP'?'Address resolution':protocol==='DATA'?'Transmission':'TCP connection'});
 const events=[layer(0),layer(1)];
 if(!cable){events.push({kind:'error',title:'Link down — transmission stopped',detail:'Sender NIC cannot establish an Ethernet link. No ARP frame can leave this PC. Reconnect the sender cable and retry.',at:'A',phase:'Physical fault'});return {events,packet:p,received:null};}
 events.push(wire('ARP request · Who has 192.168.1.20?','ARP','A','ALL',arp(false),'Sender knows the receiver IP but not its MAC. Broadcast reaches every other port; only PC B owns the requested IP.',[['Destination MAC','FF:FF:FF:FF:FF:FF'],['Target IP',B.ip],['Switch','Learn A MAC on port 1; flood ports 2 and 3']]));
 events.push(wire('ARP reply · Receiver MAC resolved','ARP','B','A',arp(true),'PC B replies with its MAC address. Both hosts can learn the peer address; switch learns B on port 2.',[['Sender MAC',B.mac],['Target MAC',A.mac],['Switch','Learn B MAC on port 2; forward to port 1']]));
 events.push(wire('TCP SYN · Request connection','TCP','A','B',tcp(false,999,0,2,2),'Sender requests a TCP connection to destination port 8080.',[['Flags','SYN'],['SEQ',999],['ACK','Not set'],['TCP state','A: SYN-SENT']]));
 if(!listening){events.push(wire('TCP RST + ACK · Connection refused','TCP','B','A',tcp(true,0,1000,20,3),'Receiver has no listening service on port 8080. The connection is refused; no application data is delivered.',[['Flags','RST + ACK'],['ACK',1000],['TCP state','Connection refused']]));events.push({kind:'error',title:'Application delivery failed',detail:'Enable the receiver service and retry. A valid IP address does not guarantee an open application port.',at:'A',phase:'Transport fault'});return {events,packet:p,received:null};}
 events.push(wire('TCP SYN + ACK · Connection accepted','TCP','B','A',tcp(true,1999,1000,18,3),'The listening receiver acknowledges the sender SYN and supplies its own initial sequence number.',[['Flags','SYN + ACK'],['SEQ',1999],['ACK',1000],['TCP state','B: SYN-RECEIVED']]));
 events.push(wire('TCP ACK · Connection established','TCP','A','B',tcp(false,1000,2000,16,4),'Sender acknowledges the receiver SYN. Both ends now have an established connection.',[['Flags','ACK'],['SEQ',1000],['ACK',2000],['TCP state','ESTABLISHED']]));
 for(let i=2;i<=6;i++)events.push(layer(i));
 events.push({...wire('Application data crosses Ethernet LAN','DATA','A','B',p.frame,'Switch forwards the complete Ethernet frame to port 2. The observer receives no copy of this known unicast frame.',[['TCP flags','PSH + ACK'],['SEQ',1000],['Payload',p.payload.length+' bytes'],['Frame size',p.frame.length+' bytes'],['TTL','64 → 64']]),layer:7});
 for(let i=8;i<=11;i++)events.push(layer(i));
 events.push(wire('TCP ACK · Receiver confirms bytes','TCP','B','A',tcp(true,2000,1000+p.payload.length,16,5),'Receiver acknowledges the next expected byte. This confirms TCP receipt, not that a person has read the message.',[['Flags','ACK'],['SEQ',2000],['ACK',1000+p.payload.length],['Acknowledged payload',p.payload.length+' bytes']]));
 for(let i=12;i<=14;i++)events.push(layer(i));
 return {events,packet:p,received};
}
export function captureRows(events,index){return events.slice(0,index+1).map((e,i)=>({...e,eventIndex:i})).filter(e=>e.kind==='wire');}
export function networkState(events,index){
 const seen=events.slice(0,index+1),req=seen.some(e=>e.protocol==='ARP'&&e.from==='A'),reply=seen.some(e=>e.protocol==='ARP'&&e.from==='B'),connected=seen.some(e=>e.title.startsWith('TCP ACK · Connection established')),refused=seen.some(e=>e.title.includes('Connection refused')),syn=seen.some(e=>e.title.startsWith('TCP SYN ·')),acked=seen.some(e=>e.title.includes('confirms bytes'));
 return {macTable:[...(req?[{port:'Fa0/1',mac:A.mac}]:[]),...(reply?[{port:'Fa0/2',mac:B.mac}]:[])],arp:reply?[{host:'PC A',ip:B.ip,mac:B.mac},{host:'PC B',ip:A.ip,mac:A.mac}]:[],tcp:refused?'REFUSED':connected?'ESTABLISHED':syn?'CONNECTING':'CLOSED',acked,delivered:seen.some(e=>e.layer===14)};
}
