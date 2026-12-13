import {segment,increment,topology as baseTopology,defaults as tcpDefaults} from './tcpHandshake.js';
export const topology={...baseTopology,mode:'tcp-termination'};
export const scenarios={normal:'Graceful four-way close',fin:'First FIN lost',ack:'Final ACK lost',half:'Half-close with remaining data',simultaneous:'Simultaneous close',reset:'Abort with RST'};
export const defaults=()=>({scenario:'normal',initiator:'C',clientSeq:1001,serverSeq:5001,halfBytes:32,msl:30});
export function journey(c){
 if(!Object.hasOwn(scenarios,c.scenario)||!['C','T'].includes(c.initiator)||![c.clientSeq,c.serverSeq].every(x=>Number.isInteger(x)&&x>=0&&x<=4294967295)||!Number.isInteger(c.halfBytes)||c.halfBytes<1||c.halfBytes>512||![15,30,60].includes(c.msl))throw Error('Invalid TCP settings');
 const A=c.initiator,B=A==='C'?'T':'C',states={C:'ESTABLISHED',T:'ESTABLISHED'},seq={C:c.clientSeq,T:c.serverSeq},expected={C:c.serverSeq,T:c.clientSeq},events=[],captures=[];let time=0,id=0,retries=0,received=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,states:{...states},seq:{...seq},expected:{...expected},time,retries,received,captureCount:captures.length,...extra});
 const state=(r,s,why)=>{states[r]=s;add('decision',r,r+' · '+s,why,[['Client',states.C],['Server',states.T]],{label:s});};
 function send(from,flags,{sequence=seq[from],ack=expected[from],drop=false,retry=false,payload=new Uint8Array(0)}={}){
  const to=from==='C'?'T':'C',p=segment(tcpDefaults(),from==='T',sequence,ack,flags,++id,payload),path=from==='C'?['C','S1','S2','T']:['T','S2','S1','C'];if(retry)retries++;
  captures.push({id,from,to,p,drop,retry,time});
  for(let k=0;k<3;k++){const a=path[k],b=path[k+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
   if(drop&&k===1){add('error',a,p.label+' lost','The segment is discarded before reaching its peer.',[['SEQ',p.seq],['ACK',p.ack]],{label:'DROP',packet:p});return false;}
   add('link',a,(retry?'Retransmit ':'')+p.label+' · '+a+' → '+b,'TCP endpoints manage connection state; Ethernet switches simply forward frames.',[['SEQ',p.seq],['ACK',p.ack],['Payload',payload.length+' bytes']],{to:b,edge:l.id,label:p.label,packet:p});
  }return true;
 }
 function wait(r){time++;add('decision',r,'Retransmission timeout','Illustrative one-second timer; actual TCP RTO depends on measured network conditions.',[['Time',time+' s']],{label:'RTO'});}
 function fin(r,drop=false){const n=seq[r];seq[r]=increment(n);return {n,ok:send(r,17,{sequence:n,drop})};}
 function expire(rs){time+=2*c.msl;for(const r of rs)state(r,'CLOSED','Illustrative 2 × MSL TIME_WAIT interval has elapsed.');}
 add('decision','C','Established connection','All earlier application bytes are acknowledged. SEQ fields are next send sequence numbers.',[['Client SEQ',seq.C],['Server SEQ',seq.T]],{label:'START'});
 if(c.scenario==='reset'){
  send(A,20);state(A,'CLOSED','Local application aborts the connection.');state(B,'CLOSED','Peer accepts the in-window RST; no FIN exchange or TIME_WAIT in this modeled abort.');
 }else if(c.scenario==='simultaneous'){
  state(A,'FIN-WAIT-1','Application initiates close.');state(B,'FIN-WAIT-1','Peer independently initiates close before receiving the other FIN.');
  const a=seq[A],b=seq[B];seq[A]=increment(a);seq[B]=increment(b);
  send(A,17,{sequence:a});send(B,17,{sequence:b});expected[A]=increment(b);expected[B]=increment(a);
  state(A,'CLOSING','Received peer FIN before own FIN was acknowledged.');state(B,'CLOSING','Received peer FIN before own FIN was acknowledged.');
  send(A,16);state(B,'TIME-WAIT','Peer ACK confirms local FIN.');send(B,16);state(A,'TIME-WAIT','Peer ACK confirms local FIN.');expire([A,B]);
 }else{
  state(A,'FIN-WAIT-1','Active closer sends FIN; FIN consumes one sequence number.');
  const f=fin(A,c.scenario==='fin');if(!f.ok){wait(A);send(A,17,{sequence:f.n,retry:true});}
  expected[B]=increment(f.n);state(B,'CLOSE-WAIT','Peer received FIN; inbound byte stream ended but its outbound direction remains open.');
  send(B,16);state(A,'FIN-WAIT-2','Own FIN acknowledged; wait for peer FIN.');
  if(c.scenario==='half'){
   const payload=Uint8Array.from({length:c.halfBytes},(_,i)=>65+i%26),n=seq[B];seq[B]=increment(n,payload.length);send(B,24,{sequence:n,payload});expected[A]=seq[B];received=payload.length;
   add('decision',A,'Half-close: remaining bytes delivered','Active closer can still receive and acknowledge peer application bytes.',[['Bytes',received]],{label:'HALF-CLOSE'});send(A,16);
  }
  state(B,'LAST-ACK','Peer application closes its sending direction.');const last=fin(B);expected[A]=increment(last.n);
  state(A,'TIME-WAIT','Peer FIN received; final ACK is sent while retaining connection state.');
  const ok=send(A,16,{drop:c.scenario==='ack'});if(!ok){wait(B);send(B,17,{sequence:last.n,retry:true});add('decision',A,'Duplicate FIN in TIME_WAIT','Acknowledge retransmitted FIN again and restart the modeled TIME_WAIT interval.',[],{label:'RESTART 2MSL'});send(A,16);}
  state(B,'CLOSED','Final ACK confirms peer FIN.');expire([A]);
 }
 add('delivered','C','Connection closed',c.scenario==='reset'?'Aborted with RST.':'Both TCP directions closed gracefully.',[['Client',states.C],['Server',states.T],['Retransmissions',retries]],{label:'RESULT'});
 return {events,captures,states,seq,time,retries,received,result:c.scenario==='reset'?'reset':'graceful'};
}
