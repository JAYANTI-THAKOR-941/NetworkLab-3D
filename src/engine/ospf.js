import {routers,hosts,interfaces,links,topology as baseTopology,table} from './routingTable.js';
import {defaults as staticDefaults,ping} from './staticRoutes.js';
import {cidrInfo} from './cidr.js';
import {checksum} from './osi.js';
export {routers,hosts,interfaces,links};
export const wan=links.filter(l=>routers.includes(l.a)&&routers.includes(l.b));
export const rid=r=>r.slice(1)+'.'+r.slice(1)+'.'+r.slice(1)+'.'+r.slice(1);
export function defaults(){return {down:[],costs:{'R1-R2':10,'R2-R3':10,'R1-R3':30},hello:Object.fromEntries(routers.map(r=>[r,10])),enabled:Object.fromEntries(routers.map(r=>[r,true])),passive:[],ttl:8};}
const other=(l,r)=>l.a===r?l.b:l.a,iface=(r,p)=>interfaces[r].find(i=>i.peer===p),edge=(a,b)=>links.find(l=>l.a===a&&l.b===b||l.b===a&&l.a===b);
export function adjacency(c,l){if(c.down.includes(l.id))return 'Link down';if(!c.enabled[l.a]||!c.enabled[l.b])return 'OSPF disabled';if(c.passive.includes(l.id))return 'Passive interface';if(c.hello[l.a]!==c.hello[l.b])return 'Hello/dead mismatch';return 'FULL';}
export function topology(c){return {...baseTopology(c),mode:'ospf',links:links.map(l=>({...l,down:c.down.includes(l.id),blocked:wan.includes(l)&&!c.down.includes(l.id)&&adjacency(c,l)!=='FULL'}))};}
export function database(c){
 return routers.filter(r=>c.enabled[r]).map(r=>({router:r,id:rid(r),type:1,neighbors:wan.filter(l=>(l.a===r||l.b===r)&&adjacency(c,l)==='FULL').map(l=>({router:other(l,r),cost:c.costs[l.id]})),stubs:interfaces[r].filter(i=>!routers.includes(i.peer)&&!c.down.includes(edge(r,i.peer).id)).map(i=>({network:cidrInfo(i.ip,i.prefix).network,prefix:i.prefix,cost:1,host:i.peer}))}));
}
export function spf(c,source){
 const db=database(c),distance=Object.fromEntries(routers.map(r=>[r,r===source?0:Infinity])),paths={[source]:[source]},visited=[],steps=[];
 while(true){
  const r=routers.filter(r=>!visited.includes(r)&&Number.isFinite(distance[r])).sort((a,b)=>distance[a]-distance[b]||a.localeCompare(b))[0];if(!r)break;
  visited.push(r);const updates=[];
  for(const n of db.find(x=>x.router===r)?.neighbors||[]){if(visited.includes(n.router))continue;const candidate=distance[r]+n.cost;if(candidate<distance[n.router]){distance[n.router]=candidate;paths[n.router]=[...paths[r],n.router];updates.push(n.router+' = '+candidate);}}
  steps.push({router:r,visited:[...visited],distance:{...distance},updates});
 }
 return {distance,paths,steps,lsdb:db.filter(x=>Number.isFinite(distance[x.router]))};
}
export function routes(c){
 const config=staticDefaults(true);config.down=[...c.down];const all={};
 for(const r of routers){const p=spf(c,r);all[r]=[];
  for(const d of p.lsdb.filter(x=>x.router!==r))for(const n of d.stubs){
   const peer=p.paths[d.router][1],via=iface(peer,r).ip,out=iface(r,peer).name,cost=p.distance[d.router]+n.cost;
   all[r].push({network:n.network,prefix:n.prefix,via,out,cost,peer,path:p.paths[d.router],ad:110});
   config.static[r].push({id:'ospf-'+n.host,network:n.network,prefix:n.prefix,via,ad:110,kind:'O',metric:cost});
  }
 }return {config,all};
}
const bytes=ip=>ip.split('.').map(Number);
export function helloPacket(c,r,peer,seen=false){
 const i=iface(r,peer),body=new Uint8Array(seen?24:20),b=new DataView(body.buffer);
 body.set([255,255,255,252]);b.setUint16(4,c.hello[r]);body[6]=2;body[7]=0;b.setUint32(8,c.hello[r]*4);if(seen)body.set(bytes(rid(peer)),20);
 const ospf=new Uint8Array(24+body.length),v=new DataView(ospf.buffer);ospf[0]=2;ospf[1]=1;v.setUint16(2,ospf.length);ospf.set(bytes(rid(r)),4);ospf.set(body,24);v.setUint16(12,checksum(ospf));
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=0x45;h.setUint16(2,20+ospf.length);ip[8]=1;ip[9]=89;ip.set(bytes(i.ip),12);ip.set([224,0,0,5],16);h.setUint16(10,checksum(ip));
 return {ospf,ip,raw:Uint8Array.from([...ip,...ospf]),valid:checksum(ospf)===0&&checksum(ip)===0};
}
export function journey(c,source='A',destination='C'){
 const events=[],model=routes(c);const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,...extra});
 for(const l of wan){
  const status=adjacency(c,l);
  if(c.down.includes(l.id)||c.passive.includes(l.id)){add('error',l.a,l.id+' · '+status,'No OSPF adjacency can form on this link.',[],{label:'DOWN'});continue;}
  for(const r of [l.a,l.b])if(c.enabled[r]){const p=other(l,r);add('link',r,'Hello · '+r+' → '+p,'OSPFv2 Hello advertises router ID, area, and timers. IP protocol 89, multicast 224.0.0.5.',[['Router ID',rid(r)],['Area','0.0.0.0'],['Hello / Dead',c.hello[r]+' / '+c.hello[r]*4+' s']],{to:p,edge:l.id,label:'HELLO',hello:helloPacket(c,r,p)});}
  if(status!=='FULL'){add('error',l.a,'Adjacency rejected · '+status,'Both ends need compatible OSPF configuration.',[],{label:'REJECT'});continue;}
  for(const r of [l.a,l.b]){const p=other(l,r);add('link',r,'Two-way Hello · '+r,'Neighbor router ID appears in Hello, confirming bidirectional communication.',[['Neighbor',rid(p)]],{to:p,edge:l.id,label:'2-WAY',hello:helloPacket(c,r,p,true)});}
  add('decision',l.a,l.id+' · ExStart → Exchange → Loading → Full','Conceptual database description, LSR, LSU and LSAck exchange. Point-to-point neighbors become fully adjacent; no DR/BDR election.',[['Neighbor',l.b],['Final state','FULL']],{label:'FULL'});
 }
 const db=database(c);
 for(const d of db)for(const r of routers.filter(r=>r!==d.router)){
  const path=spf(c,d.router).paths[r];if(!path)continue;
  // Representative LSA delivery along an available path; not a full flood trace.
  for(let i=0;i<path.length-1;i++)add('link',path[i],'Router-LSA '+d.id+' · representative flood','Type 1 router-LSA describes links and costs. Flooding shares topology within the connected area; this visualization omits duplicate suppression and acknowledgement timing.',[['Advertising router',d.id],['Area',0]],{to:path[i+1],edge:edge(path[i],path[i+1]).id,label:'LSU'});
 }
 for(const r of routers){const p=spf(c,r);for(const step of p.steps)add('decision',r,'SPF · '+r+' settles '+step.router,'Dijkstra selects the lowest tentative cost and relaxes neighboring links.',[['Settled',step.visited.join(', ')],['Distances',routers.map(x=>x+': '+(Number.isFinite(step.distance[x])?step.distance[x]:'∞')).join(' · ')],['Updates',step.updates.join(', ')||'None']],{label:'SPF',spf:step});
  add('decision',r,'Install OSPF routes · '+r,'Remote advertised LANs use total router path cost plus the destination stub-interface cost (1). Connected routes remain preferred.',[['OSPF routes',model.all[r].length],['Administrative distance',110]],{label:'RIB'});
 }
 const j=ping(model.config,source,destination,c.ttl);events.push(...j.events);
 return {events,...model,result:j};
}
export function reference(c,r){return ['configure terminal','router ospf 1',' router-id '+rid(r),' passive-interface default',...interfaces[r].filter(i=>routers.includes(i.peer)&&!c.passive.includes(edge(r,i.peer).id)).map(i=>' no passive-interface '+i.name),...interfaces[r].map(i=>' network '+cidrInfo(i.ip,i.prefix).network+' '+cidrInfo(i.ip,i.prefix).wildcard+' area 0'),'exit',...interfaces[r].filter(i=>routers.includes(i.peer)).flatMap(i=>['interface '+i.name,' ip ospf network point-to-point',' ip ospf cost '+c.costs[edge(r,i.peer).id],' ip ospf hello-interval '+c.hello[r],' ip ospf dead-interval '+c.hello[r]*4,'exit']),...(c.enabled[r]?[]:['no router ospf 1']),'end','show ip ospf neighbor','show ip route ospf'].join('\n');}
