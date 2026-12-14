import {segment,increment,defaults as tcpDefaults,topology as baseTopology,endpoints} from './tcpHandshake.js';
import {packet} from './nat.js';
export const defaults=()=>({protocol:'ftp',mode:'passive',direction:'download',size:1024,scenario:'normal'});
export const scenarios={normal:'Successful transfer',missing:'File not found (download)',blocked:'Data connection / initial request blocked',loss:'First data transmission lost',ack:'First data acknowledgment lost'};
export const topology={...baseTopology,mode:'ftp',nodes:baseTopology.nodes.map(n=>n.id==='T'?{...n,label:'File server'}:n.id==='C'?{...n,label:'File client'}:n)};
const bytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0)),join=(...x)=>Uint8Array.from(x.flatMap(a=>Array.from(a))),u16=n=>[n>>8&255,n&255];
export function tftpMessage(op,block=0,data=new Uint8Array(0)){if(op===1||op===2)return join(u16(op),bytes('networklab.bin'),[0],bytes('octet'),[0]);if(op===3)return join(u16(op),u16(block),data);if(op===4)return join(u16(op),u16(block));return join([0,5,0,1],bytes('File not found'),[0]);}
export function journey(c){
 if(!['ftp','tftp'].includes(c.protocol)||!['active','passive'].includes(c.mode)||!['upload','download'].includes(c.direction)||![100,512,1024,1300,2048].includes(c.size)||!Object.hasOwn(scenarios,c.scenario))throw Error('Invalid transfer settings');
 const events=[],captures=[],original=Uint8Array.from({length:c.size},(_,i)=>65+i%26),received=[];let phase='setup',id=0,retries=0,doneBytes=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,phase,doneBytes,retries,captureCount:captures.length,...extra});
 const finish=result=>{const exact=received.length===original.length&&received.every((b,i)=>b===original[i]);add(exact?'delivered':'error','C',result,'Transfer simulation finished.',[['Received bytes',received.length],['Exact file match',exact?'Yes':'No'],['Retries',retries]],{label:'RESULT'});return {events,captures,result,exact,received:Uint8Array.from(received),original,retries};};
 function hop(reverse,p,label,drop=false,channel=''){const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];captures.push({id:++id,from:path[0],to:path[3],packet:p,label,channel,drop});for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);if(drop&&i===1){add('error',a,label+' lost','Modeled packet discard on inter-switch link.',[],{label:'DROP',packet:p});return false;}add('link',a,label+' · '+a+' → '+b,'Ethernet forwarding preserves transport fields.',[],{to:b,edge:l.id,label,packet:p});}return true;}
 const reverse=c.direction==='download';
 add('decision','C','File transfer request','Synthetic file networklab.bin; '+c.direction+'. No live connections or real credentials.',[['File bytes',c.size],['Protocol',c.protocol.toUpperCase()]],{label:'START'});
 if(c.protocol==='tftp'){
  const clientPort=49152,serverTid=42000;
  function send(rev,op,block=0,data=new Uint8Array(0),drop=false,initial=false){const payload=tftpMessage(op,block,data),a=endpoints[rev?'T':'C'],b=endpoints[rev?'C':'T'];const p=packet(a.ip,b.ip,rev?serverTid:clientPort,rev?clientPort:initial?69:serverTid,64,payload,a.mac,b.mac);return hop(rev,p,['','RRQ','WRQ','DATA '+block,'ACK '+block,'ERROR'][op],drop,'TFTP');}
  if(!send(false,reverse?1:2,0,new Uint8Array(0),c.scenario==='blocked',true))return finish('Initial TFTP request timed out');
  if(reverse&&c.scenario==='missing'){send(true,5);return finish('TFTP ERROR 1: file not found');}
  phase='data';if(!reverse)send(true,4,0);
  for(let block=1,offset=0;;block++,offset+=512){const chunk=original.slice(offset,offset+512),drop=c.scenario==='loss'&&block===1;let ok=send(reverse,3,block,chunk,drop);if(!ok){retries++;add('decision',reverse?'T':'C','DATA timeout','Retransmit same TFTP block number.',[],{label:'RETRY'});send(reverse,3,block,chunk);}
   received.push(...chunk);doneBytes=received.length;add('decision',reverse?'C':'T','Accept block '+block,'Append each block only once.',[['Block bytes',chunk.length],['Total',doneBytes]],{label:'BLOCK'});
   const ackLost=c.scenario==='ack'&&block===1;send(!reverse,4,block,new Uint8Array(0),ackLost);
   if(ackLost){retries++;add('decision',reverse?'T':'C','ACK timeout','Retransmit DATA; receiver recognizes duplicate and re-ACKs without appending.',[],{label:'RETRY'});send(reverse,3,block,chunk);send(!reverse,4,block);}
   if(chunk.length<512){add('decision',reverse?'C':'T','Final short block','A block shorter than 512 bytes ends transfer, including a zero-byte block for exact multiples.',[],{label:'EOF'});break;}
  }return finish('TFTP transfer complete');
 }
 const control={...tcpDefaults(),serverPort:21},data={...tcpDefaults(),clientPort:49153,serverPort:c.mode==='active'?20:42000};
 function connection(cfg,name,initiator=false){
  let sc=1000,st=5000;
  function send(rev,flags,payload=new Uint8Array(0),label='ACK',drop=false){const p=segment(cfg,rev,rev?st:sc,flags&16?(rev?sc:st):0,flags,1,payload);const ok=hop(rev,p,label,drop,name);if(ok){const n=payload.length+(flags&2?1:0)+(flags&1?1:0);if(rev)st=increment(st,n);else sc=increment(sc,n);}return ok;}
  function open(blocked=false){if(!send(initiator,2,new Uint8Array(0),'SYN',blocked))return false;send(!initiator,18,new Uint8Array(0),'SYN ACK');send(initiator,16);return true;}
  function line(rev,text){send(rev,24,bytes(text+'\r\n'),rev?'FTP REPLY':'FTP COMMAND');send(!rev,16);}
  function close(rev){send(rev,17,new Uint8Array(0),'FIN');send(!rev,16);send(!rev,17,new Uint8Array(0),'FIN');send(rev,16);}
  return {send,open,line,close};
 }
 const ctl=connection(control,'Control');ctl.open();ctl.line(true,'220 NetworkLab FTP');ctl.line(false,'USER lab-user');ctl.line(true,'331 Password required');ctl.line(false,'PASS demo-only');ctl.line(true,'230 Login successful');ctl.line(false,'TYPE I');ctl.line(true,'200 Binary mode');
 if(c.mode==='passive'){ctl.line(false,'PASV');ctl.line(true,'227 Entering Passive Mode (192,168,38,20,164,16)');}else{ctl.line(false,'PORT 192,168,38,10,192,1');ctl.line(true,'200 PORT accepted');}
 ctl.line(false,(reverse?'RETR':'STOR')+' networklab.bin');
 if(reverse&&c.scenario==='missing'){ctl.line(true,'550 File unavailable');ctl.line(false,'QUIT');ctl.line(true,'221 Goodbye');ctl.close(false);return finish('FTP 550: file not found');}
 const dc=connection(data,'Data',c.mode==='active');phase='data';
 if(!dc.open(c.scenario==='blocked')){ctl.line(true,'425 Cannot open data connection');ctl.close(false);return finish('FTP 425: data connection failed');}
 ctl.line(true,'150 Opening binary data connection');
 for(let offset=0;offset<original.length;offset+=512){const chunk=original.slice(offset,offset+512),loss=c.scenario==='loss'&&offset===0;if(!dc.send(reverse,24,chunk,'FILE DATA',loss)){retries++;add('decision',reverse?'T':'C','TCP timeout','Retry same sequence range.',[],{label:'RETRY'});dc.send(reverse,24,chunk,'RETRANSMIT');}
  received.push(...chunk);doneBytes=received.length;
  if(!dc.send(!reverse,16,new Uint8Array(0),'TCP ACK',c.scenario==='ack'&&offset===0)){retries++;add('decision',reverse?'T':'C','ACK recovery','Illustrative later duplicate ACK confirms the bytes; no duplicate file bytes appended.',[],{label:'RETRY'});dc.send(!reverse,16,new Uint8Array(0),'TCP ACK');}
 }
 dc.close(reverse);phase='close';ctl.line(true,'226 Transfer complete');ctl.line(false,'QUIT');ctl.line(true,'221 Goodbye');ctl.close(false);return finish('FTP transfer complete');
}
