import {cidrInfo,ipToNumber} from './cidr.js';
import {packet} from './icmp.js';
export const routers=['R1','R2','R3'];
export const hosts=[
 {id:'A',label:'Office PC',kind:'pc',ip:'192.168.1.10',position:[-7,0,2.3]},
 {id:'B',label:'Branch server',kind:'server',ip:'192.168.2.10',position:[0,0,-4]},
 {id:'C',label:'Data center server',kind:'server',ip:'172.16.10.20',position:[7,0,2.3]},
 {id:'D',label:'Internet demo server',kind:'server',ip:'203.0.113.10',position:[7,0,-3.5]}
];
export const interfaces={
 R1:[{name:'Gi0/0',ip:'192.168.1.1',prefix:24,peer:'A'},{name:'Gi0/1',ip:'10.0.12.1',prefix:30,peer:'R2'},{name:'Gi0/2',ip:'10.0.13.1',prefix:30,peer:'R3'}],
 R2:[{name:'Gi0/0',ip:'192.168.2.1',prefix:24,peer:'B'},{name:'Gi0/1',ip:'10.0.12.2',prefix:30,peer:'R1'},{name:'Gi0/2',ip:'10.0.23.1',prefix:30,peer:'R3'}],
 R3:[{name:'Gi0/0',ip:'172.16.10.1',prefix:24,peer:'C'},{name:'Gi0/1',ip:'10.0.23.2',prefix:30,peer:'R2'},{name:'Gi0/2',ip:'10.0.13.2',prefix:30,peer:'R1'},{name:'Gi0/3',ip:'203.0.113.1',prefix:24,peer:'D'}]
};
export const links=[['A','R1'],['B','R2'],['C','R3'],['D','R3'],['R1','R2'],['R2','R3'],['R1','R3']].map(([a,b])=>({id:a+'-'+b,a,b}));
export const nodes=[...hosts,{id:'R1',kind:'router',label:'Router R1',position:[-4,0,0]},{id:'R2',kind:'router',label:'Router R2',position:[0,0,-1.8]},{id:'R3',kind:'router',label:'Router R3',position:[4,0,0]}];
const edge=(a,b)=>links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a);
export function topology(c){return {type:'MAN',mode:'routing-table',nodes,links:links.map(l=>({...l,down:c.down.includes(l.id)})),sites:[]};}
const route=(id,network,prefix,via,ad=1)=>({id,network,prefix,via,ad,kind:'S'});
export function defaults(){return {down:[],static:{
 R1:[route('s1','192.168.2.0',24,'10.0.12.2'),route('s2','172.16.0.0',16,'10.0.12.2'),route('s3','172.16.10.0',24,'10.0.13.2',120),route('s4','0.0.0.0',0,'10.0.13.2')],
 R2:[route('s5','192.168.1.0',24,'10.0.12.1'),route('s6','172.16.0.0',16,'10.0.23.2'),route('s7','0.0.0.0',0,'10.0.23.2')],
 R3:[route('s8','192.168.1.0',24,'10.0.13.1'),route('s9','192.168.2.0',24,'10.0.23.1')]
 }};}
const up=(c,r,i)=>!c.down.includes(edge(r,i.peer).id);
export function nextHop(c,r,via){
 const n=ipToNumber(via);if(n===null)return null;
 for(const i of interfaces[r]){
  if(!up(c,r,i)||!routers.includes(i.peer))continue;
  const peer=interfaces[i.peer].find(p=>p.peer===r);
  if(peer.ip===via)return {out:i.name,peer:i.peer,ip:via};
 }return null;
}
export function table(c,r){
 const connected=interfaces[r].filter(i=>up(c,r,i)).map(i=>({id:'c-'+i.name,network:cidrInfo(i.ip,i.prefix).network,prefix:i.prefix,kind:'C',ad:0,via:'direct',out:i.name,peer:i.peer,active:true}));
 const local=interfaces[r].filter(i=>up(c,r,i)).map(i=>({id:'l-'+i.name,network:i.ip,prefix:32,kind:'L',ad:0,via:'local',out:i.name,peer:r,active:true}));
 const candidates=[...connected,...local,...c.static[r].map(s=>{const hop=nextHop(c,r,s.via);return {...s,out:hop?.out||'—',peer:hop?.peer||null,active:!!hop,reason:hop?'':'Next hop unavailable (direct adjacency required)'};})];
 const best={};for(const x of candidates.filter(x=>x.active)){const k=x.network+'/'+x.prefix;if(best[k]===undefined||x.ad<best[k])best[k]=x.ad;}
 return candidates.map(x=>({...x,installed:x.active&&x.ad===best[x.network+'/'+x.prefix],reason:!x.active?x.reason:x.ad!==best[x.network+'/'+x.prefix]?'Higher administrative distance for same prefix':'Installed'}));
}
export function lookup(c,r,dest){
 const n=ipToNumber(dest);if(n===null)throw Error('Enter a valid IPv4 destination');
 const rows=table(c,r).map(x=>{const range=cidrInfo(x.network,x.prefix);return {...x,match:n>=range.start&&n<=range.end};});
 const matching=rows.filter(x=>x.installed&&x.match).sort((a,b)=>b.prefix-a.prefix||a.ad-b.ad||a.id.localeCompare(b.id));
 return {rows,selected:matching[0]||null};
}
export function addRoute(c,r,network,prefix,via,ad){
 if(!routers.includes(r)||ipToNumber(network)===null||!Number.isInteger(prefix)||prefix<0||prefix>32||!Number.isInteger(ad)||ad<1||ad>254||ipToNumber(via)===null)throw Error('Use IPv4 addresses, prefix 0–32 and AD 1–254.');
 const net=cidrInfo(network,prefix).network;if(network!==net)throw Error('Network address must be '+net+'/'+prefix);
 if(!interfaces[r].some(i=>routers.includes(i.peer)&&interfaces[i.peer].find(p=>p.peer===r).ip===via))throw Error('Choose a directly connected router next hop from the list.');
 const list=c.static[r];if(list.some(s=>s.network===net&&s.prefix===prefix&&s.via===via))throw Error('This route already exists.');
 const id='manual-'+(Math.max(0,...list.map(x=>Number(x.id.split('-')[1])||0))+1);
 return {...c,static:{...c.static,[r]:[...list,route(id,net,prefix,via,ad)]}};
}
export function journey(c,destination='172.16.10.20',ttl=8){
 if(ipToNumber(destination)===null||!Number.isInteger(ttl)||ttl<1||ttl>64)throw Error('Valid IPv4 destination and TTL 1–64 required.');
 const source=hosts[0].ip,target=hosts.find(h=>h.ip===destination),events=[],path=['A'];let result='pending',remaining=ttl;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,path:[...path],remaining,...extra});
 const finish=(at,reason,detail)=>{result=reason;add(reason==='delivered'||reason==='local'?'delivered':'error',at,reason==='delivered'?'Packet delivered':reason==='ttl'?'TTL expired':reason==='local'?'Router local delivery':'Packet not delivered',detail,[],{label:reason.toUpperCase()});return {events,path,result,ttl:remaining};};
 if(destination===source)return finish('A','delivered','Destination is the source PC itself.');
 if(cidrInfo(source,24).network===cidrInfo(destination,24).network&&destination!=='192.168.1.1')return finish('A','unreachable','Destination is on the local LAN but no other host owns this IP in the model.');
 if(c.down.includes('A-R1'))return finish('A','unreachable','Default gateway access link is disconnected.');
 add('link','A','Send IPv4 packet to gateway','Host resolves the default gateway at Layer 2; ARP is pre-resolved in this lab.',[['Source IP',source],['Destination IP',destination],['TTL',ttl]],{to:'R1',edge:'A-R1',label:'IP',packet:packet(source,destination,ttl,1,16)});
 let r='R1';
 for(let hop=0;hop<=64;hop++){
  path.push(r);const q=lookup(c,r,destination),x=q.selected;
  add('decision',r,'Routing lookup at '+r,'Compare destination against installed prefixes. Longest matching prefix wins; AD only selects routes for the same prefix.',[['Destination',destination],['Matching installed routes',q.rows.filter(x=>x.match&&x.installed).length],['Selected',x?x.network+'/'+x.prefix:'None'],['Current TTL',remaining]],{label:'LOOKUP',lookup:q});
  if(!x)return finish(r,'no-route','No matching route and no usable default route. Router discards packet.');
  if(x.kind==='L')return finish(r,'local','Destination is an IP address of this router; packet is delivered locally without forwarding.');
  if(remaining<=1)return finish(r,'ttl','Router cannot forward a packet with TTL 1. In a real network ICMP Time Exceeded may be returned.');
  remaining--;
  const next=x.peer,l=edge(r,next);if(!l||c.down.includes(l.id))return finish(r,'unreachable','Outgoing link unavailable.');
  if(x.kind==='C'&&(!target||target.id!==next)&&!(routers.includes(next)&&interfaces[next].some(i=>i.peer===r&&i.ip===destination)))return finish(r,'unreachable','Connected subnet matched but no modeled host owns destination IP; ARP would fail.');
  add('link',r,'Forward via '+x.out,'Router decrements TTL and updates IPv4 header checksum. Source and destination IPv4 addresses remain unchanged.',[['Matched prefix',x.network+'/'+x.prefix],['Next hop',x.via==='direct'?destination:x.via],['Interface',x.out],['TTL',remaining]],{to:next,edge:l.id,label:'/'+x.prefix,packet:packet(source,destination,remaining,1,16)});
  if(!routers.includes(next)){path.push(next);return finish(next,'delivered','Destination receives the one-way IPv4 / ICMP Echo Request. Reply routing is not modeled here.');}
  r=next;
 }return finish(r,'ttl','Safety hop limit reached.');
}
export function showRoutes(c,r){return r+'# show ip route\n'+table(c,r).filter(x=>x.installed).map(x=>x.kind+'  '+x.network+'/'+x.prefix+' '+(x.kind==='S'?'['+x.ad+'/0] via '+x.via:'is directly connected')+', '+x.out).join('\n');}
