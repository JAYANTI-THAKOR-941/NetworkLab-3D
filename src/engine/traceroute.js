import {hosts,topology as base,packet} from './icmp.js';
export {hosts};
export const topology={...base,mode:'trace'};
export const scenarios={normal:'Healthy routed network',silent:'R2 does not reply to expired probes',slow:'High latency at R2',loss:'One probe per hop times out',unreachable:'R2 has no route to destination',blocked:'Destination blocks Echo Reply'};
export const interfaces={R1:{A:'192.168.1.1',B:'10.0.12.1'},R2:{A:'10.0.12.2',B:'10.0.23.1'},R3:{A:'10.0.23.2',B:'192.168.2.1'}};
const edge=(a,b)=>topology.links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a).id;
export function parseTrace(command){
 const tokens=command.trim().split(/\s+/);if(tokens.shift()?.toLowerCase()!=='tracert')throw Error('Use tracert [-d] [-h max-hops] [-w timeout-ms] lab-IP');
 const opts={target:'',maxHops:8,timeout:1000};while(tokens.length){const t=tokens.shift().toLowerCase();if(t==='-d')continue;if(t==='-h'||t==='-w'){const v=tokens.shift(),max=t==='-h'?12:10000;if(!v||!/^\d+$/.test(v)||+v<1||+v>max)throw Error(t+' range: 1–'+max);opts[t==='-h'?'maxHops':'timeout']=+v;}else if(!opts.target&&hosts.some(h=>h.ip===t))opts.target=t;else throw Error('Only listed lab addresses and -d -h -w are supported.');}if(!opts.target)throw Error('Enter a lab destination IP.');return opts;
}
export function traceJourney(source,command,scenario='normal'){
 const opts=parseTrace(command),a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.ip===opts.target);if(!a||!b||a===b)throw Error('Choose a different destination PC.');if(!scenarios[scenario])throw Error('Invalid scenario');
 const local=a.site===b.site,rs=local?[]:a.site==='A'?['R1','R2','R3']:['R3','R2','R1'],path=local?[a.id,'S'+a.site,b.id]:[a.id,'S'+a.site,...rs,'S'+b.site,b.id];
 const events=[],rows=[],probes=[];let reached=false,terminal=false;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,rows:rows.map(r=>({...r,times:[...r.times]})),...extra});
 const transfer=(from,to,p,ttl,probe,label,detail)=>add('link',from,label+' · '+from+' → '+to,detail,[['Probe TTL',ttl],['Probe number',probe],['IPv4 source',p.source],['IPv4 destination',p.destination],['Packet TTL',p.ttl],['ICMP type/code',p.type+'/'+p.code]],{to,edge:edge(from,to),label,packet:p});
 add('decision',a.id,'Start traceroute','Windows-style ICMP traceroute sends three Echo Request probes per TTL, starting at 1. Switches are Layer 2 and do not appear as IP hops.',[['Command',command],['Maximum hops',opts.maxHops],['Wait per probe',opts.timeout+' ms']],{label:'START'});
 for(let ttl=1;ttl<=opts.maxHops&&!terminal;ttl++){
  const times=[],responses=[];let address=null,hopNode=null,unreachable=false;
  for(let probe=1;probe<=3;probe++){
   const seq=(ttl-1)*3+probe;let remaining=ttl,at=b.id,reason='destination',quote=null;
   add('decision',a.id,'Hop '+ttl+' · probe '+probe,'A new Echo Request starts with TTL '+ttl+'. A router that cannot forward it due to TTL expiration may return ICMP Time Exceeded.',[['Initial TTL',ttl],['Sequence',seq]],{label:'TTL '+ttl});
   for(let i=0;i<path.length-1;i++){
    const from=path[i],to=path[i+1],router=rs.includes(from);
    if(router&&remaining<=1){at=from;reason='expired';quote=packet(a.ip,b.ip,remaining,seq,32).raw;break;}
    if(router&&scenario==='unreachable'&&from==='R2'){at=from;reason='unreachable';quote=packet(a.ip,b.ip,remaining,seq,32).raw;break;}
    if(router)remaining--;
    transfer(from,to,packet(a.ip,b.ip,remaining,seq,32),ttl,probe,'ECHO REQUEST',router?'Router forwards after decrementing TTL and recomputing IPv4 checksum.':'Host or switch transmits; Layer 2 does not decrement TTL.');
   }
   const isRouter=reason!=='destination',responseIP=isRouter?interfaces[at][a.site]:b.ip,err=reason==='expired'?{type:11,code:0}:reason==='unreachable'?{type:3,code:0}:null;
   const noResponse=(scenario==='silent'&&at==='R2'&&reason==='expired')||(scenario==='blocked'&&reason==='destination')||(scenario==='loss'&&probe===2);
   const rtt=(local?2:isRouter?4+rs.indexOf(at)*7:26)+probe-1+(scenario==='slow'&&at==='R2'?1500:0);
   add(noResponse?'error':'decision',at,reason==='expired'?'TTL expires at '+at:reason==='unreachable'?'No route at '+at:'Destination receives Echo Request',noResponse?'This modeled probe receives no answer. A silent intermediate router can still forward later probes with larger TTL.':reason==='expired'?'Router discards original probe and originates a new ICMP Type 11 Code 0 message.':reason==='unreachable'?'Router originates ICMP Type 3 Code 0.':'Destination originates ICMP Echo Reply (Type 0).',[['Remaining request TTL',remaining],['Response',noResponse?'Suppressed':err?'Type '+err.type+' Code '+err.code:'Echo Reply']],{label:noResponse?'NO REPLY':reason==='expired'?'TTL EXPIRED':reason==='unreachable'?'UNREACHABLE':'DESTINATION'});
   if(!noResponse){
    const reverse=path.slice(0,path.indexOf(at)+1).reverse();let retTTL=64;
    for(let i=0;i<reverse.length-1;i++){const from=reverse[i],to=reverse[i+1];if(i>0&&rs.includes(from))retTTL--;const p=packet(responseIP,a.ip,retTTL,seq,32,{reply:!err,error:err,quoted:quote});transfer(from,to,p,ttl,probe,err?'ICMP ERROR':'ECHO REPLY','New response packet travels back toward the source with its own TTL.');}
   }
   const timely=!noResponse&&rtt<=opts.timeout;
   if(timely){address=responseIP;hopNode=at;if(reason==='destination')reached=true;if(reason==='unreachable')unreachable=true;}
   times.push(timely?rtt:null);responses.push(timely?reason:'timeout');probes.push({ttl,probe,at,reason,timely,rtt:timely?rtt:null});
   add('decision',a.id,'Probe '+probe+' result',timely?'Response from '+responseIP+' in '+rtt+' ms.':'* — no response within '+opts.timeout+' ms.',[['Hop',ttl],['RTT',timely?rtt+' ms':'*'],['Response',timely?reason:'timeout']],{label:timely?'RESULT':'TIMEOUT'});
  }
  rows.push({hop:ttl,address,hopNode,times,responses});add('decision',a.id,'Hop '+ttl+' complete',address?'Three probes finished; hop address shown from a timely response.':'All probes timed out. Continue with a higher TTL unless the maximum is reached.',[['Hop',ttl],['Address',address||'*'],['RTT',times.map(t=>t===null?'*':t+' ms').join(' / ')]],{label:'HOP '+ttl});
  terminal=reached||unreachable;
 }
 const status=reached?'destination-reached':terminal?'unreachable':'max-hops';
 add(reached?'delivered':'error',a.id,reached?'Trace complete':terminal?'Destination unreachable':'Maximum hops reached',reached?'Destination Echo Reply confirms the path reached the target.':terminal?'A timely Destination Unreachable response ended this lab trace.':'Trace ended without a destination Echo Reply. Silence alone does not prove a broken link.',[['Result',status],['Hops tested',rows.length]],{label:'SUMMARY'});
 return {events,rows,probes,reached,status,opts,destination:b.id};
}
