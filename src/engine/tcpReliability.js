import {segment,increment,topology as baseTopology,defaults as tcpDefaults} from './tcpHandshake.js';
export const topology={...baseTopology,mode:'tcp-reliability'};
export const scenarios={normal:'Healthy transfer',loss:'One data segment lost',ack:'One ACK lost',reorder:'Out-of-order arrival',duplicate:'Duplicate data segment',persistent:'Repeated data loss'};
export function defaults(){return {bytes:1000,mss:100,window:5,lossIndex:2,scenario:'loss',clientISN:1000,serverISN:5000};}
export function journey(c){
 if(!Object.hasOwn(scenarios,c.scenario)||!Number.isInteger(c.bytes)||c.bytes<1||c.bytes>2400||!Number.isInteger(c.mss)||c.mss<1||c.mss>600||Math.ceil(c.bytes/c.mss)>24||!Number.isInteger(c.window)||c.window<1||c.window>8||!Number.isInteger(c.lossIndex)||c.lossIndex<1||![c.clientISN,c.serverISN].every(x=>Number.isInteger(x)&&x>=0&&x<=4294967295))throw Error('Invalid settings: 1–24 segments, window 1–8, valid 32-bit ISNs.');
 const original=Uint8Array.from({length:c.bytes},(_,i)=>65+i%26),parts=[];
 for(let offset=0;offset<c.bytes;offset+=c.mss)parts.push({offset,data:original.slice(offset,offset+c.mss)});
 const n=parts.length,target=Math.min(n-1,c.lossIndex-1),base=increment(c.clientISN),serverSeq=increment(c.serverISN),offset=i=>i<n?parts[i].offset:c.bytes,seq=i=>increment(base,offset(i)),events=[],captures=[],buffer=new Map(),assembled=[];
 let una=0,next=0,expected=0,dup=0,clock=0,fast=0,timeouts=0,retransmissions=0,id=0,ackLost=false,failed=false,held=null;
 const attempts=Array(n).fill(0),windowBytes=c.window*c.mss,config={...tcpDefaults(),window:windowBytes};
 const snap=()=>({una,next,expected,dup,clock,fast,timeouts,retransmissions,buffered:[...buffer.keys()].sort((a,b)=>a-b),attempts:[...attempts],assembled:assembled.length});
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:snap(),captureCount:captures.length,...extra});
 function wire(reverse,p,drop,label,retry=false,i=null){
  const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];captures.push({id,from:path[0],to:path[3],packet:p,drop,label,retry,index:i,clock});
  for(let k=0;k<3;k++){const a=path[k],b=path[k+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.b===a&&x.a===b);if(drop&&k===1){add('error',a,label+' dropped','Simulated loss on the inter-switch link.',[['SEQ',p.seq],['ACK',p.ack]],{label:'DROP',packet:p});return false;}
   add('link',a,label+' · '+a+' → '+b,'Ethernet forwarding preserves TCP sequence and acknowledgment numbers.',[['SEQ',p.seq],['ACK',p.ack],['Payload bytes',p.tcp.length-20]],{to:b,edge:l.id,label:reverse?'ACK':retry?'RETX':'DATA',packet:p});
  }return true;
 }
 function sendAck(){
  const drop=c.scenario==='ack'&&!ackLost&&expected>=target+1;
  if(drop)ackLost=true;
  const p=segment(config,true,serverSeq,seq(expected),16,++id);
  if(!wire(true,p,drop,'Cumulative ACK '+p.ack))return;
  if(expected>una){una=expected;dup=0;add('decision','C','Sliding window advances','Cumulative ACK confirms every byte before the next expected sequence number.',[['SND.UNA',seq(una)],['Outstanding bytes',offset(next)-offset(una)]],{label:'SLIDE'});}
  else if(una<next){dup++;add('decision','C','Duplicate ACK '+dup,'The cumulative ACK did not advance while unacknowledged data remains.',[['ACK',seq(una)],['Duplicate ACKs',dup]],{label:'DUP ACK'});}
 }
 function receive(i,p){
  if(i<expected||buffer.has(i)){add('decision','T','Duplicate segment ignored','Already received bytes are not appended twice.',[['Segment',i+1]],{label:'DUP DATA'});}
  else {buffer.set(i,p.tcp.slice(20));add('decision','T',i===expected?'In-order segment received':'Out-of-order segment buffered','Receiver retains bytes until all preceding bytes are present.',[['Segment',i+1],['Next expected SEQ',seq(expected)]],{label:i===expected?'RECEIVE':'BUFFER'});}
  while(buffer.has(expected)){assembled.push(...buffer.get(expected));buffer.delete(expected);expected++;}
  add('decision','T','Reassembly state','Deliver only contiguous bytes to the application; ACK points to the first missing byte.',[['Reassembled bytes',assembled.length+'/'+c.bytes],['Next expected',seq(expected)]],{label:'REASSEMBLE'});sendAck();
 }
 function sendData(i,retry=false,delay=false){
  attempts[i]++;if(retry)retransmissions++;
  const p=segment(config,false,seq(i),serverSeq,16,++id,parts[i].data);
  const drop=i===target&&(c.scenario==='persistent'||c.scenario==='loss'&&attempts[i]===1);
  if(delay){held={i,p};add('decision','C','Segment '+(i+1)+' delayed','Teaching scheduler holds this segment until a later one arrives; its sequence range is already outstanding.',[],{label:'DELAY'});return;}
  if(wire(false,p,drop,(retry?'Retransmit ':'Data ')+'#'+(i+1),retry,i))receive(i,p);
  if(c.scenario==='duplicate'&&i===target&&attempts[i]===1){const q=segment(config,false,seq(i),serverSeq,16,++id,parts[i].data);if(wire(false,q,false,'Duplicate data #'+(i+1),false,i))receive(i,q);}
 }
 add('decision','C','Established TCP connection','Handshake already completed. Sender segments the byte stream using the chosen MSS. The fixed advertised window allows several outstanding segments.',[['Total bytes',c.bytes],['MSS',c.mss],['Window bytes',windowBytes]],{label:'START'});
 for(let guard=0;guard<200&&una<n;guard++){
  if(dup>=3&&una<next){fast++;dup=0;add('decision','C','Fast retransmission','Three duplicate ACKs indicate a missing segment. Retransmit the oldest unacknowledged bytes without waiting for RTO.',[['Segment',una+1],['SEQ',seq(una)]],{label:'FAST RETX'});if(attempts[una]>=4){failed=true;break;}sendData(una,true);continue;}
  if(next<n&&offset(next+1)-offset(una)<=windowBytes){const i=next++;const delay=c.scenario==='reorder'&&i===target&&i+1<n&&c.window>=2&&offset(i+2)-offset(una)<=windowBytes;sendData(i,false,delay);
   if(held&&i>held.i){const h=held;held=null;if(wire(false,h.p,false,'Delayed data #'+(h.i+1),false,h.i))receive(h.i,h.p);}continue;}
  if(held){const h=held;held=null;if(wire(false,h.p,false,'Delayed data #'+(h.i+1),false,h.i))receive(h.i,h.p);continue;}
  if(una<next){if(attempts[una]>=4){failed=true;break;}timeouts++;clock+=2**Math.min(timeouts-1,4);dup=0;add('decision','C','Retransmission timeout','No advancing ACK and no three-duplicate-ACK signal. Retry oldest outstanding data after illustrative timeout.',[['Clock',clock+' s'],['Segment',una+1]],{label:'RTO'});sendData(una,true);}
  else break;
 }
 const exact=assembled.length===original.length&&assembled.every((v,i)=>v===original[i]),success=!failed&&una===n&&exact;
 add(success?'delivered':'error','C',success?'Reliable transfer complete':'Transfer incomplete',success?'All original bytes reconstructed exactly and cumulatively acknowledged.':'Sender exhausted the modeled retry budget or transfer could not complete.',[['Acknowledged bytes',offset(una)],['Reassembled bytes',assembled.length],['Fast retransmissions',fast],['Timeouts',timeouts]],{label:'RESULT'});
 return {events,captures,parts:parts.map((p,i)=>({index:i,offset:p.offset,seq:seq(i),length:p.data.length})),original,assembled:Uint8Array.from(assembled),success,exact,acknowledged:offset(una),fast,timeouts,retransmissions,windowBytes};
}
