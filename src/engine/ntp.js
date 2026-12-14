import {packet} from './nat.js';
export const defaults=()=>({offset:120,forward:30,reverse:30,processing:10,stratum:2,scenario:'normal'});
export const scenarios={normal:'Healthy server',timeout:'Server unreachable',unsync:'Server unsynchronized',kiss:'Rate limited (KoD)',origin:'Originate timestamp mismatch'};
export const topology={type:'MAN',mode:'ntp',nodes:[{id:'C',label:'Client PC',kind:'pc',position:[-7,0,2]},{id:'S',label:'LAN switch',kind:'switch',position:[-4,0,0]},{id:'R',label:'Gateway router',kind:'router',position:[0,0,0]},{id:'T',label:'NTP server',kind:'server',position:[6,0,0]},{id:'U',label:'Upstream time source',kind:'server',position:[6,0,-3]}],links:[['C','S'],['S','R'],['R','T'],['T','U']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
const epoch=3970000000;
const macs={C:'02:00:00:47:00:01',R:'02:00:00:47:00:02',W:'02:00:00:47:00:03',T:'02:00:00:47:00:04'};
export function writeTimestamp(v,o,ms){const sec=Math.floor(ms/1000);v.setUint32(o,(epoch+sec)>>>0);v.setUint32(o+4,Math.floor((ms-sec*1000)*4294967296/1000));}
export function calculate(t1,t2,t3,t4){return {offset:((t2-t1)+(t3-t4))/2,delay:(t4-t1)-(t3-t2)};}
export function timestamps(c){const t1=10000+c.offset,t2=10000+c.forward,t3=t2+c.processing,t4=10000+c.forward+c.processing+c.reverse+c.offset;return {t1,t2,t3,t4,...calculate(t1,t2,t3,t4)};}
export function message(c,response,t){const b=new Uint8Array(48),v=new DataView(b.buffer);b[0]=(response&&c.scenario==='unsync'?3:0)*64+4*8+(response?4:3);b[1]=response?(c.scenario==='kiss'?0:c.scenario==='unsync'?16:c.stratum):0;b[2]=6;b[3]=236;if(response){if(c.scenario==='kiss')b.set([82,65,84,69],12);else if(c.stratum===1)b.set([71,80,83,0],12);else b.set([192,0,2,1],12);writeTimestamp(v,16,t.t2-1000);writeTimestamp(v,24,t.t1+(c.scenario==='origin'?1:0));writeTimestamp(v,32,t.t2);writeTimestamp(v,40,t.t3);}else writeTimestamp(v,40,t.t1);return b;}
export function journey(c){
 if(!Object.hasOwn(scenarios,c.scenario)||!Number.isInteger(c.stratum)||c.stratum<1||c.stratum>15||![c.offset,c.forward,c.reverse,c.processing].every(Number.isFinite)||c.forward<0||c.reverse<0||c.processing<0)throw Error('Invalid NTP configuration');
 const t=timestamps(c),events=[],captures=[];let result='pending',corrected=null;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,captureCount:captures.length,...extra});
 function send(reverse){const payload=message(c,reverse,t),path=reverse?['T','R','S','C']:['C','S','R','T'];for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);if(!reverse&&c.scenario==='timeout'&&i===2){add('error','R','NTP request lost','No server reply; client keeps its existing clock.',[],{label:'DROP'});return;}
 const src=reverse?'203.0.113.47':'192.168.47.10',dst=reverse?'192.168.47.10':'203.0.113.47',ttl=reverse?(i===0?64:63):(i===2?63:64),sm=reverse?(i===0?macs.T:macs.R):(i===2?macs.W:macs.C),dm=reverse?(i===0?macs.W:macs.C):(i===2?macs.T:macs.R);
 const p=packet(src,dst,reverse?123:49152,reverse?49152:123,ttl,payload,sm,dm);captures.push({from:a,to:b,packet:p,payload});add('link',a,(reverse?'NTP response':'NTP request')+' · '+a+' → '+b,'NTPv4 over UDP; switches forward frames and router changes TTL and link-layer addresses.',[['Mode',reverse?4:3],['UDP ports',p.sport+' → '+p.dport]],{to:b,edge:l.id,label:reverse?'NTP REPLY':'NTP QUERY',packet:p,payload});}}
 function finish(r){result=r;add(r==='Synchronized'?'delivered':'error','C',r,'Single-sample teaching result. No operating-system clock changes.',[],{label:'RESULT'});return {events,captures,t,result,corrected};}
 add('decision','C','Client clock differs from reference','Positive configured offset means client is ahead of reference time. Server is assumed accurate in the model.',[['Client error',c.offset+' ms'],['Server stratum',c.stratum]],{label:'START'});
 add('decision','T','NTP hierarchy','Stratum 0 is a reference clock, not a network NTP server. Stratum 1 is directly attached to a reference; subsequent servers increment stratum.',[['Server stratum',c.stratum]],{label:'STRATUM'});
 add('decision','C','T1 · client transmit','Record local transmit timestamp.',[['T1',t.t1+' ms']],{label:'T1'});send(false);
 if(c.scenario==='timeout')return finish('Timeout: no synchronization');
 add('decision','T','T2 and T3 · receive and transmit','Server timestamps arrival and departure; processing time is excluded from network round-trip delay.',[['T2',t.t2+' ms'],['T3',t.t3+' ms']],{label:'T2 / T3'});send(true);
 add('decision','C','T4 · client receive','Record local arrival time and validate response.',[['T4',t.t4+' ms']],{label:'T4'});
 if(c.scenario==='unsync')return finish('Rejected: server unsynchronized');
 if(c.scenario==='kiss')return finish('Rejected: RATE Kiss-o-Death; back off');
 if(c.scenario==='origin')return finish('Rejected: originate timestamp mismatch');
 if(c.stratum===15)return finish('Rejected: resulting client stratum 16');
 add('decision','C','Calculate clock correction','Offset = ((T2 − T1) + (T3 − T4)) / 2. Delay = (T4 − T1) − (T3 − T2). Symmetric paths give exact correction in this ideal model.',[['Estimated correction',t.offset+' ms'],['Round-trip network delay',t.delay+' ms']],{label:'OFFSET'});
 corrected=c.offset+t.offset;add('decision','C','Apply illustrative correction','Real NTP filters multiple samples and may slew instead of stepping the clock.',[['Remaining clock error',corrected+' ms'],['Client stratum',c.stratum+1]],{label:'SYNC'});return finish('Synchronized');
}
