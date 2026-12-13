import {checksum} from './osi.js';
import {packet,topology as base} from './icmp.js';
export const topology={...base,mode:'fragmentation'};
export const source='192.168.1.10',destination='192.168.2.10';
const join=(a,b)=>Uint8Array.from([...a,...b]);
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
export function datagram(payload,{offset=0,mf=false,df=false,ttl=64,id=0x1234}={}){
 const header=new Uint8Array(20),v=view(header);header[0]=0x45;v.setUint16(2,20+payload.length);v.setUint16(4,id);v.setUint16(6,(df?0x4000:0)|(mf?0x2000:0)|offset);header[8]=ttl;header[9]=1;header.set([192,168,1,10,192,168,2,10],12);v.setUint16(10,checksum(header));
 return {header,payload,raw:join(header,payload),offset,mf,df,ttl,id,total:20+payload.length,valid:checksum(header)===0};
}
export function fragment(p,mtu){
 if(!Number.isInteger(mtu)||mtu<68||mtu>65535)throw Error('Invalid IPv4 MTU');
 if(p.total<=mtu)return [p];if(p.df)return null;
 const chunk=Math.floor((mtu-20)/8)*8,parts=[];
 for(let i=0;i<p.payload.length;i+=chunk){const end=Math.min(i+chunk,p.payload.length);parts.push(datagram(p.payload.slice(i,end),{offset:p.offset+i/8,mf:end<p.payload.length||p.mf,ttl:p.ttl,id:p.id}));}return parts;
}
export function reassemble(parts){
 if(!parts.length)return null;const sorted=[...parts].sort((a,b)=>a.offset-b.offset),id=sorted[0].id;let pos=0;
 for(let i=0;i<sorted.length;i++){const p=sorted[i];if(!p.valid||p.id!==id||p.offset*8!==pos||p.mf!==(i<sorted.length-1)||p.mf&&p.payload.length%8!==0)return null;pos+=p.payload.length;}
 const data=new Uint8Array(pos);for(const p of sorted)data.set(p.payload,p.offset*8);return data;
}
function tooBig(p,mtu){const q=packet('10.0.12.2',source,64,1,0,{error:{type:3,code:4},quoted:p.raw});const v=view(q.icmp);v.setUint16(6,mtu);v.setUint16(2,0);v.setUint16(2,checksum(q.icmp));q.raw=join(q.header,q.icmp);q.valid=checksum(q.icmp)===0&&checksum(q.header)===0;return q;}
const edge=(a,b)=>topology.links.find(l=>l.a===a&&l.b===b||l.b===a&&l.a===b).id;
export function fragmentationJourney({size=4000,mtu=1500,df=false,loss=false,reorder=false}={}){
 if(!Number.isInteger(size)||size<28||size>9000||!Number.isInteger(mtu)||mtu<576||mtu>9000)throw Error('Invalid size or MTU');
 const payload=packet(source,destination,64,1,size-28).icmp,original=datagram(payload,{df}),events=[],received=[];let parts=[],errorPacket=null,result='pending';
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,received:received.map(p=>p.offset),...extra});
 const fields=p=>[['IPv4 total length',p.total+' bytes'],['Identification','0x'+p.id.toString(16)],['DF',+p.df],['MF',+p.mf],['Fragment offset',p.offset+' (× 8 bytes)'],['Payload bytes',p.payload.length],['TTL',p.ttl]];
 const send=(a,b,p,label)=>add('link',a,label+' · '+a+' → '+b,'IPv4 packet travels along this link. The displayed header checksum is calculated from the current header.',fields(p),{to:b,edge:edge(a,b),label,packet:p});
 const hop=p=>datagram(p.payload,{...p,ttl:p.ttl-1});
 add('decision','A1','Create IPv4 datagram','Size includes 20-byte IPv4 header and 8-byte ICMP Echo header. Access links and other router links use a modeled 9000-byte IP MTU.',fields(original),{label:'ORIGINAL',packet:original});
 send('A1','SA',original,'ORIGINAL');send('SA','R1',original,'ORIGINAL');const first=hop(original);send('R1','R2',first,'ORIGINAL');
 add('decision','R2','Compare packet size with outgoing MTU','R2 checks the outgoing R2–R3 link MTU. If needed, IPv4 fragmentation is allowed only when DF is clear.',[['Packet length',first.total],['Outgoing MTU',mtu],['DF',+df],['Max aligned fragment payload',Math.floor((mtu-20)/8)*8]],{label:'MTU CHECK',packet:first});
 parts=fragment(hop(first),mtu);
 if(!parts){
  errorPacket=tooBig(first,mtu);add('error','R2','DF set · fragmentation needed','Router drops the oversized datagram and generates ICMP Destination Unreachable Type 3 Code 4 with next-hop MTU. Sender can use this information for Path MTU Discovery.',[['ICMP type/code','3/4'],['Next-hop MTU',mtu]],{label:'DF DROP',errorPacket});
  for(const [a,b,t] of [['R2','R1',64],['R1','SA',63],['SA','A1',63]]){const p={...errorPacket,header:errorPacket.header.slice()};p.header[8]=t;const v=view(p.header);v.setUint16(10,0);v.setUint16(10,checksum(p.header));p.raw=join(p.header,p.icmp);p.valid=checksum(p.header)===0&&checksum(p.icmp)===0;add('link',a,'ICMP error · '+a+' → '+b,'ICMP error returns toward source with its own TTL.',[['Type/code','3/4'],['Next-hop MTU',mtu],['TTL',t]],{to:b,edge:edge(a,b),label:'ICMP ERROR',errorPacket:p});}
  result='df-drop';add('error','A1','Original packet not delivered','Reduce packet size to the discovered MTU or allow fragmentation. No destination reassembly occurs.',[['Suggested maximum IPv4 size',mtu]],{label:'STOP'});return {events,original,parts:[],received,result,errorPacket,mtu};
 }
 add('decision','R2',parts.length>1?'Split datagram into '+parts.length+' fragments':'Packet fits · no fragmentation','Each fragment gets its own IPv4 header. All share Identification; all non-final payloads are multiples of eight bytes. Offsets refer to the original IP payload.',[['Fragments',parts.length],['Original payload',payload.length],['Total transmitted IP bytes',parts.reduce((n,p)=>n+p.total,0)]],{label:parts.length>1?'FRAGMENT':'FITS'});
 const order=parts.map((p,i)=>({p,i}));if(reorder)order.reverse();
 const dropIndex=loss?Math.floor(parts.length/2):-1;
 for(const {p,i} of order){const label=parts.length===1?'DATAGRAM':'FRAG '+(i+1);send('R2','R3',p,label);
  if(i===dropIndex){add('error','R3',label+' dropped','Illustrative packet loss; this payload range will be missing at destination.',fields(p),{label:'DROP',packet:p});continue;}
  const q=hop(p);send('R3','SB',q,label);send('SB','B1',q,label);received.push(q);add('decision','B1',label+' stored','Destination buffers payload by byte offset. Intermediate routers do not reassemble these fragments.',fields(q),{label:'BUFFER',packet:q});
 }
 const data=reassemble(received),success=!!data&&data.length===payload.length&&data.every((v,i)=>v===payload[i])&&checksum(data)===0;result=success?'delivered':'incomplete';
 add(success?'delivered':'error','B1',success?'Original ICMP message recovered':'Reassembly incomplete','Destination '+(success?'reconstructs the complete IP payload and validates ICMP checksum.':'cannot reconstruct all payload bytes. Incomplete reassembly is discarded after a modeled timeout.'),[['Expected payload',payload.length],['Received payload',received.reduce((n,p)=>n+p.payload.length,0)],['ICMP checksum',success?'PASS':'Not validated']],{label:success?'REASSEMBLED':'TIMEOUT'});
 return {events,original,parts,received,result,errorPacket,mtu};
}
