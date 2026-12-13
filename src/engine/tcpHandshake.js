import {checksum,crc32} from './osi.js';
export const endpoints={C:{ip:'192.168.38.10',mac:'02:00:00:38:00:10'},T:{ip:'192.168.38.20',mac:'02:00:00:38:00:20'}};
export const scenarios={normal:'Healthy connection',syn:'First SYN lost',synack:'First SYN-ACK lost',ack:'First final ACK lost',closed:'Server port closed',filtered:'Firewall silently drops SYN',half:'All final ACKs lost'};
export const topology={type:'MAN',mode:'tcp-handshake',nodes:[{id:'C',label:'Client PC',kind:'pc',position:[-7,0,2]},{id:'P',label:'Other PC',kind:'pc',position:[-7,0,-2]},{id:'S1',label:'Access switch',kind:'switch',position:[-3.5,0,0]},{id:'S2',label:'Server switch',kind:'switch',position:[3.5,0,0]},{id:'T',label:'Application server',kind:'server',position:[7,0,2]}],links:[['C','S1'],['P','S1'],['S1','S2'],['S2','T']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
export const defaults=()=>({clientISN:1000,serverISN:5000,clientPort:49152,serverPort:443,window:64240,retries:3,scenario:'normal'});
export const increment=(n,k=1)=>(n+k)>>>0;
const bytes=s=>s.split('.').map(Number),mac=s=>s.split(':').map(x=>parseInt(x,16)),join=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
export function segment(c,reverse,seq,ack,flags,id=1,payload=new Uint8Array(0)){
 const a=endpoints[reverse?'T':'C'],b=endpoints[reverse?'C':'T'],tcp=new Uint8Array(20+payload.length),v=new DataView(tcp.buffer);
 v.setUint16(0,reverse?c.serverPort:c.clientPort);v.setUint16(2,reverse?c.clientPort:c.serverPort);v.setUint32(4,seq);v.setUint32(8,ack);tcp[12]=0x50;tcp[13]=flags;v.setUint16(14,flags&4?0:c.window);tcp.set(payload,20);
 const pseudo=join(bytes(a.ip),bytes(b.ip),[0,6,tcp.length>>8,tcp.length&255]);v.setUint16(16,checksum(join(pseudo,tcp)));
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=0x45;h.setUint16(2,20+tcp.length);h.setUint16(4,id);h.setUint16(6,0x4000);ip[8]=64;ip[9]=6;ip.set(bytes(a.ip),12);ip.set(bytes(b.ip),16);h.setUint16(10,checksum(ip));
 const body=join(mac(b.mac),mac(a.mac),[8,0],ip,tcp,new Uint8Array(Math.max(0,46-ip.length-tcp.length))),fcs=new Uint8Array(4);new DataView(fcs.buffer).setUint32(0,crc32(body),true);
 const frame=join(body,fcs),label=[[2,'SYN'],[16,'ACK'],[4,'RST'],[8,'PSH'],[1,'FIN']].filter(([bit])=>flags&bit).map(x=>x[1]).join(' + ');
 return {tcp,ip,frame,seq:seq>>>0,ack:ack>>>0,flags,label,sourcePort:v.getUint16(0),destinationPort:v.getUint16(2),window:v.getUint16(14),valid:checksum(ip)===0&&checksum(join(pseudo,tcp))===0&&crc32(frame.slice(0,-4))===new DataView(frame.buffer).getUint32(frame.length-4,true)};
}
export function journey(c){
 if(!Object.hasOwn(scenarios,c.scenario)||!Number.isInteger(c.retries)||c.retries<1||c.retries>3||![c.clientISN,c.serverISN].every(n=>Number.isInteger(n)&&n>=0&&n<=4294967295)||![c.clientPort,c.serverPort,c.window].every(n=>Number.isInteger(n)&&n>=1&&n<=65535))throw Error('Invalid configuration');
 const events=[],captures=[];let client='CLOSED',server=c.scenario==='closed'?'CLOSED':'LISTEN',clock=0,id=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,client,server,clock,captureCount:captures.length,...extra});
 function send(reverse,seq,ack,flags,drop=false,retransmit=false){
  const p=segment(c,reverse,seq,ack,flags,++id),path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];captures.push({id,clock,from:path[0],to:path[3],...p,drop,retransmit});
  for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
   if(drop&&i===1){add('error',a,p.label+' lost','Modeled discard on the inter-switch link. Receiver does not process this segment.',[['SEQ',p.seq],['ACK',flags&16?p.ack:'Not set']],{label:'DROP',packet:p});return false;}
   add('link',a,(retransmit?'Retransmit ':'')+p.label+' · '+a+' → '+b,'Switches forward Ethernet frames without changing TCP sequence numbers or IPv4 TTL. ARP and MAC learning are pre-resolved.',[['Flags',p.label],['SEQ',p.seq],['ACK',flags&16?p.ack:'Not set'],['Ports',p.sourcePort+' → '+p.destinationPort]],{to:b,edge:l.id,label:p.label,packet:p});
  }return true;
 }
 const x=c.clientISN,y=c.serverISN,x1=increment(x),y1=increment(y);
 const wait=(at,n,detail)=>{clock+=2**n;add('decision',at,'Retransmission timeout',detail,[['Simulated clock',clock+' s']],{label:'RTO'});};
 add('decision','T',server==='LISTEN'?'Server listening':'Server port closed','Server uses destination port '+c.serverPort+'. Client opens an active connection.',[['Client ISN',x],['Server ISN',y]],{label:'START'});
 client='SYN-SENT';add('decision','C','Active open · SYN-SENT','SYN consumes one sequence number even without payload.',[],{label:'SYN-SENT'});
 let synOK=false;
 for(let n=0;n<=c.retries;n++){synOK=send(false,x,0,2,c.scenario==='filtered'||c.scenario==='syn'&&n===0,n>0);if(synOK)break;wait('C',n,'No SYN-ACK arrived; retransmit same initial sequence number if retries remain.');}
 let result='timeout';
 if(!synOK){client='CLOSED';add('error','C','Connection timed out','SYN retry budget exhausted. No TCP connection established.',[],{label:'TIMEOUT'});}
 else if(c.scenario==='closed'){
  send(true,0,x1,20);client='CLOSED';result='refused';add('error','C','Connection refused','Closed port returns RST + ACK acknowledging SYN sequence + 1.',[],{label:'RST'});
 }else{
  server='SYN-RECEIVED';add('decision','T','SYN received · SYN-RECEIVED','Server allocates connection state and acknowledges the client SYN.',[],{label:'SYN-RCVD'});
  let established=false;
  for(let n=0;n<=c.retries;n++){
   const received=send(true,y,x1,18,c.scenario==='synack'&&n===0,n>0);
   if(!received){wait('T',n,'SYN-ACK was lost; server retransmits its SYN-ACK in this model.');continue;}
   if(client!=='ESTABLISHED'){client='ESTABLISHED';add('decision','C','Client enters ESTABLISHED','Valid SYN-ACK acknowledges client ISN + 1. Client sends final ACK of server ISN + 1.',[],{label:'ESTABLISHED'});}
   if(send(false,x1,y1,16,c.scenario==='half'||c.scenario==='ack'&&n===0,n>0)){server='ESTABLISHED';established=true;add('delivered','T','Server enters ESTABLISHED','Final ACK does not consume a sequence number. Both endpoints can now exchange application bytes.',[['Client next SEQ',x1],['Server next SEQ',y1]],{label:'CONNECTED'});break;}
   wait('T',n,'Server has not received final ACK, so it retransmits SYN-ACK. Established client responds with another ACK.');
  }
  if(established)result='established';
  else {server='LISTEN';result=client==='ESTABLISHED'?'half-open':'timeout';if(client!=='ESTABLISHED')client='CLOSED';add('error','T','Server retry budget exhausted','Half-open server state discarded. A client that already entered ESTABLISHED may not know until later traffic fails.',[],{label:'TIMEOUT'});}
 }
 add(result==='established'?'delivered':'decision','C','Connection result','Handshake only; application data transfer is covered in the next practical.',[['Client',client],['Server',server],['Result',result]],{label:'RESULT'});
 return {events,captures,result,client,server,clock};
}
