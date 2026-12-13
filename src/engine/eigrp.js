import {routers,hosts,interfaces,links,topology as baseTopology} from './routingTable.js';
import {defaults as staticDefaults,ping} from './staticRoutes.js';
import {cidrInfo} from './cidr.js';
import {checksum} from './osi.js';
export {routers,hosts,links};
export const wan=links.filter(l=>routers.includes(l.a)&&routers.includes(l.b));
const edge=(a,b)=>links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a),iface=(a,b)=>interfaces[a].find(i=>i.peer===b);
export const networks=hosts.map(h=>{const owner=routers.find(r=>iface(r,h.id));return {id:h.id,owner,network:cidrInfo(h.ip,24).network,prefix:24};});
export function defaults(){return {down:[],as:{R1:100,R2:100,R3:100},bandwidth:100000,delay:{'R1-R2':15,'R2-R3':15,'R1-R3':20},fail:'R1-R3',experiment:'failure'};}
export function metric(bw,delay){if(!Number.isFinite(bw)||bw<=0||!Number.isFinite(delay)||delay<0)throw Error('Positive bandwidth and nonnegative delay required');return 256*(Math.floor(10000000/bw)+delay);}
export function adjacent(c,l){return !c.down.includes(l.id)&&c.as[l.a]===c.as[l.b];}
const peers=(c,r)=>wan.filter(l=>adjacent(c,l)&&(l.a===r||l.b===r)).map(l=>l.a===r?l.b:l.a);
export function topology(c){return {...baseTopology(c),mode:'eigrp',links:links.map(l=>({...l,down:c.down.includes(l.id),blocked:wan.includes(l)&&!c.down.includes(l.id)&&!adjacent(c,l)}))};}
function best(c,src,n){
 if(c.down.includes(edge(n.owner,n.id).id))return null;
 let paths=[];function visit(path,delay){const r=path.at(-1);if(r===n.owner){paths.push({path,delay,metric:metric(c.bandwidth,delay)});return;}for(const p of peers(c,r))if(!path.includes(p))visit([...path,p],delay+c.delay[edge(r,p).id]);}
 visit([src],10);return paths.sort((a,b)=>a.metric-b.metric||a.path.join().localeCompare(b.path.join()))[0]||null;
}
export function model(c){
 const all={};for(const r of routers){all[r]={};for(const n of networks){
  const optimum=best(c,r,n),fd=optimum?.metric??null,rows=peers(c,r).flatMap(p=>{const reported=best(c,p,n);if(!reported)return [];const distance=metric(c.bandwidth,reported.delay+c.delay[edge(r,p).id]),loop=reported.path.includes(r);
   return [{peer:p,rd:reported.metric,distance,loop,path:[r,...reported.path],feasible:fd!==null&&reported.metric<fd&&!loop}];}).sort((a,b)=>a.distance-b.distance||a.peer.localeCompare(b.peer));
  const successor=n.owner!==r?rows.find(x=>!x.loop&&x.distance===fd)||null:null;
  all[r][n.id]={fd,successor,rows:rows.map(x=>({...x,role:x.peer===successor?.peer?'Successor':x.feasible?'Feasible successor':x.loop?'Via self / rejected':'Not feasible'})),connected:n.owner===r&&fd!==null};
 }}return all;
}
export function forwarding(c,m=model(c)){const cfg=staticDefaults(true);cfg.down=[...c.down];for(const r of routers)for(const n of networks){const x=m[r][n.id];if(x.successor)cfg.static[r].push({id:'eigrp-'+n.id,kind:'D',network:n.network,prefix:n.prefix,via:iface(x.successor.peer,r).ip,ad:90,metric:x.fd});}return cfg;}
const bytes=s=>s.split('.').map(Number);
export function hello(c,from,to){
 const eigrp=new Uint8Array(32),v=new DataView(eigrp.buffer);eigrp[0]=2;eigrp[1]=5;v.setUint16(18,c.as[from]);v.setUint16(20,1);v.setUint16(22,12);eigrp[24]=1;eigrp[26]=1;v.setUint16(30,15);v.setUint16(2,checksum(eigrp));
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=0x45;h.setUint16(2,52);ip[8]=2;ip[9]=88;ip.set(bytes(iface(from,to).ip),12);ip.set([224,0,0,10],16);h.setUint16(10,checksum(ip));
 return {eigrp,ip,raw:Uint8Array.from([...ip,...eigrp]),valid:checksum(eigrp)===0&&checksum(ip)===0};
}
export function journey(c,source='A',dest='C',inspectRouter='R1'){
 const events=[],before=model(c),n=networks.find(x=>x.id===dest),old=before[inspectRouter][dest];let current=c,m=before;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,config:current,model:m,...extra});
 for(const l of wan){if(c.down.includes(l.id))continue;for(const r of [l.a,l.b]){const p=l.a===r?l.b:l.a;add('link',r,'EIGRP Hello · '+r+' → '+p,'IPv4 protocol 88, multicast 224.0.0.10; classic K1/K3 enabled and hold time 15 s.',[['AS',c.as[r]],['Neighbor',adjacent(c,l)?'Compatible':'AS mismatch']],{to:p,edge:l.id,label:'HELLO',packet:hello(c,r,p)});}
 if(adjacent(c,l))add('decision',l.a,l.id+' · adjacency formed','Matching AS and fixed K values permit neighbor formation. Update exchange is conceptual.',[],{label:'NEIGHBOR'});}
 for(const r of routers)for(const p of peers(c,r))add('link',r,'Update · '+r+' → '+p,'Representative routing update shares destination metrics with neighbors. Full reliable transport and Update TLVs are not implemented.',[['AS',c.as[r]]],{to:p,edge:edge(r,p).id,label:'UPDATE'});
 add('decision',inspectRouter,'Topology table · stable PASSIVE state','The lowest calculated distance is used as the historical FD at the beginning of this stable-state experiment. A non-successor is feasible only if its RD is strictly below FD.',[['Destination',n.network],['FD',old.fd??'Unreachable'],['Successor',old.successor?.peer||'None'],['Feasible successors',old.rows.filter(x=>x.role==='Feasible successor').map(x=>x.peer).join(', ')||'None']],{label:'PASSIVE'});
 let transition='No failure requested';
 if(c.experiment==='failure'){
  current={...c,down:[...new Set([...c.down,c.fail])]};
  add('error',inspectRouter,'Link failure · '+c.fail,'Remove failed physical adjacency or destination LAN. Compare the pre-failure feasible candidates with the new reachable topology.',[],{label:'FAIL'});
  const after=model(current),now=after[inspectRouter][dest],kept=old.successor&&now.successor?.peer===old.successor.peer&&now.fd===old.fd;
  const backup=old.rows.find(x=>x.role==='Feasible successor'&&now.successor?.peer===x.peer&&now.fd===x.distance);
  if(kept||old.connected&&now.connected){transition='Successor unchanged';add('decision',inspectRouter,transition,'Selected route remains available.',[],{label:'PASSIVE'});}
  else if(backup){transition='Feasible successor promoted';add('decision',inspectRouter,transition,'Previously known loop-free candidate remains reachable at its advertised metric. Local repair can avoid a diffusing computation.',[['New successor',backup.peer],['Previous FD',old.fd],['Reported distance',backup.rd]],{label:'PROMOTE'});}
  else if(old.fd!==null&&!old.connected){transition='Active / Query–Reply';add('decision',inspectRouter,'Route enters ACTIVE','No retained feasible candidate can immediately replace the old route in this example. Illustrative diffusing computation queries surviving neighbors.',[],{label:'ACTIVE'});
   for(const p of peers(current,inspectRouter)){const l=edge(inspectRouter,p);add('link',inspectRouter,'Query → '+p,'Conceptual Query asks about the affected prefix.',[['Prefix',n.network]],{to:p,edge:l.id,label:'QUERY'});add('link',p,'Reply → '+inspectRouter,'Conceptual Reply resolves reachability. This is not a distributed DUAL state machine.',[],{to:inspectRouter,edge:l.id,label:'REPLY'});}
  }else transition='Reachability recomputed';
  m=after;add('decision',inspectRouter,'New stable topology · PASSIVE','Recompute the converged distance vectors and install reachable routes. FD here is reset to the new stable metric for teaching; real DUAL maintains historical feasible distance.',[['Successor',now.successor?.peer||'None'],['New stable metric',now.fd??'Unreachable']],{label:'RIB'});
 }
 const j=ping(forwarding(current,m),source,dest,16);events.push(...j.events.map(e=>({...e,config:current,model:m})));
 return {events,before,after:m,transition,result:j};
}
export function reference(c,r){return ['configure terminal','router eigrp '+c.as[r],' no auto-summary',' passive-interface default',...interfaces[r].filter(i=>routers.includes(i.peer)).map(i=>' no passive-interface '+i.name),...interfaces[r].map(i=>' network '+cidrInfo(i.ip,i.prefix).network+' '+cidrInfo(i.ip,i.prefix).wildcard),'exit',...interfaces[r].flatMap(i=>['interface '+i.name,' bandwidth '+c.bandwidth,' delay '+(routers.includes(i.peer)?c.delay[edge(r,i.peer).id]:10),'exit']),'end','show ip eigrp neighbors','show ip eigrp topology','show ip route eigrp'].join('\n');}
