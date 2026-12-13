import {routers,hosts,interfaces,links,topology as baseTopology} from './routingTable.js';
import {defaults as staticDefaults,ping} from './staticRoutes.js';
import {cidrInfo} from './cidr.js';
import {checksum} from './osi.js';
export {routers,hosts,links};
export const wan=links.filter(l=>routers.includes(l.a)&&routers.includes(l.b));
const edge=(a,b)=>links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a),iface=(a,b)=>interfaces[a].find(i=>i.peer===b);
export const networks=hosts.map(h=>{const owner=routers.find(r=>iface(r,h.id));const i=iface(owner,h.id);return {id:h.id,owner,network:cidrInfo(i.ip,i.prefix).network,prefix:i.prefix};});
export function defaults(){return {down:['R1-R3'],policy:'poison',rounds:20,fail:'C-R3',experiment:'failure'};}
const clone=x=>JSON.parse(JSON.stringify(x));
const peers=(c,r)=>wan.filter(l=>!c.down.includes(l.id)&&(l.a===r||l.b===r)).map(l=>l.a===r?l.b:l.a);
const direct=(c,r,n)=>n.owner===r&&!c.down.includes(edge(r,n.id).id);
export function initial(c){return Object.fromEntries(routers.map(r=>[r,Object.fromEntries(networks.map(n=>[n.id,{metric:direct(c,r,n)?0:16,via:null}]))]));}
export function advertise(c,table,r,p){return networks.flatMap(n=>{const x=table[r][n.id],reverse=x.via===p&&x.metric<16;if(reverse&&c.policy==='split')return [];return [{...n,metric:reverse&&c.policy==='poison'?16:Math.min(16,x.metric+1),reverse}];});}
export function round(c,previous){
 const next=initial(c),updates=[];
 for(const r of routers)for(const p of peers(c,r)){
  const entries=advertise(c,previous,r,p);updates.push({from:r,to:p,entries});
  for(const n of entries){const x=next[p][n.id];if(n.metric<16&&(n.metric<x.metric||n.metric===x.metric&&x.via&&r<x.via))next[p][n.id]={metric:n.metric,via:r};}
 }
 return {table:next,updates,changed:JSON.stringify(next)!==JSON.stringify(previous)};
}
export function converge(c,start=initial(c),limit=20){let t=clone(start),history=[];for(let i=0;i<limit;i++){const step=round(c,t);history.push(step);t=step.table;if(!step.changed)break;}return {table:t,history};}
export function topology(c){return {...baseTopology(c),mode:'rip'};}
const bytes=s=>s.split('.').map(Number);
export function response(from,to,entries){
 const rip=new Uint8Array(4+20*entries.length),v=new DataView(rip.buffer);rip[0]=2;rip[1]=2;
 entries.forEach((n,i)=>{const o=4+i*20;v.setUint16(o,2);rip.set(bytes(n.network),o+4);rip.set(bytes(cidrInfo(n.network,n.prefix).mask),o+8);v.setUint32(o+16,n.metric);});
 const udp=new Uint8Array(8+rip.length),u=new DataView(udp.buffer);u.setUint16(0,520);u.setUint16(2,520);u.setUint16(4,udp.length);udp.set(rip,8);
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=0x45;h.setUint16(2,20+udp.length);ip[8]=1;ip[9]=17;ip.set(bytes(iface(from,to).ip),12);ip.set([224,0,0,9],16);
 const pseudo=Uint8Array.from([...ip.slice(12,20),0,17,udp.length>>8,udp.length&255,...udp]);u.setUint16(6,checksum(pseudo)||65535);h.setUint16(10,checksum(ip));
 const verify=Uint8Array.from([...ip.slice(12,20),0,17,udp.length>>8,udp.length&255,...udp]);
 return {rip,udp,ip,raw:Uint8Array.from([...ip,...udp]),valid:checksum(ip)===0&&checksum(verify)===0};
}
export function forwarding(c,t){const cfg=staticDefaults(true);cfg.down=[...c.down];for(const r of routers)for(const n of networks){const x=t[r][n.id];if(x.metric>0&&x.metric<16&&x.via&&peers(c,r).includes(x.via))cfg.static[r].push({id:'rip-'+n.id,kind:'R',network:n.network,prefix:n.prefix,via:iface(x.via,r).ip,ad:120,metric:x.metric});}return cfg;}
export function journey(c,source='A',dest='C'){
 const events=[],baseline=converge(c).table;let current=clone(c),t=initial(c),steps=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,table:clone(t),config:clone(current),round:steps,...extra});
 if(c.experiment==='failure'){
  t=clone(baseline);add('decision','R1','Stable RIP network before failure','Distance vectors have converged. Direct LANs use internal metric 0; remote LANs show router hop count.',[],{label:'STABLE'});
  current={...c,down:[...new Set([...c.down,c.fail])]};
  for(const r of routers)for(const n of networks){const x=t[r][n.id];if(x.metric===0&&!direct(current,r,n)||x.via&&!peers(current,r).includes(x.via))t[r][n.id]={metric:16,via:null};}
  add('decision','R1','Link failure · '+c.fail,'Locally lost routes are immediately poisoned with metric 16. Neighbors may still advertise stale distances.',[],{label:'POISON'});
 }else add('decision','R1','Start with connected LANs','RIP routers initially know their directly connected LANs. Exchange distance vectors to discover remote networks.',[],{label:'START'});
 for(let i=0;i<c.rounds;i++){
  steps++;const step=round(current,t);
  for(const u of step.updates){if(!u.entries.length)continue;const p=response(u.from,u.to,u.entries);add('link',u.from,'RIPv2 response · '+u.from+' → '+u.to,'UDP port 520, multicast 224.0.0.9. Each entry includes network, mask and metric. Split horizon omits reverse routes; poisoned reverse advertises them as 16.',[['Round',steps],['Entries',u.entries.length],['Unreachable / poisoned',u.entries.filter(n=>n.metric===16).length]],{to:u.to,edge:edge(u.from,u.to).id,label:'RIP',packet:p,entries:u.entries});}
  t=step.table;add('decision','R1','Apply round '+steps,'Synchronous teaching update: select lowest advertised hop count, with deterministic next-hop tie break. Metric 16 is unreachable.',[['Changed',step.changed?'Yes':'No'],['Policy',c.policy]],{label:'RIB'});if(!step.changed)break;
 }
 const j=ping(forwarding(current,t),source,dest,16);events.push(...j.events.map(e=>({...e,table:clone(t),config:clone(current),round:steps})));
 return {events,table:t,rounds:steps,baseline,result:j};
}
export function reference(r){return ['configure terminal','router rip',' version 2',' no auto-summary',' passive-interface default',...interfaces[r].filter(i=>routers.includes(i.peer)).map(i=>' no passive-interface '+i.name),...new Set(interfaces[r].map(i=>' network '+(i.ip.startsWith('10.')?'10.0.0.0':i.ip.startsWith('172.')?'172.16.0.0':cidrInfo(i.ip,24).network))),'end','show ip protocols','show ip route rip'].join('\n');}
