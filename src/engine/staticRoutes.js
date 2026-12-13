import {hosts,routers,interfaces,links,topology as baseTopology,lookup,table,showRoutes,addRoute} from './routingTable.js';
import {cidrInfo,ipToNumber} from './cidr.js';
import {packet} from './icmp.js';
export {hosts,routers,interfaces,links,table,showRoutes};
const edge=(a,b)=>links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a);
const gateway=h=>routers.find(r=>interfaces[r].some(i=>i.peer===h));
export function defaults(blank=false){return {down:[],gateways:Object.fromEntries(hosts.map(h=>[h.id,'correct'])),static:blank?{R1:[],R2:[],R3:[]}:{R1:[{id:'s1',network:'192.168.2.0',prefix:24,via:'10.0.12.2',ad:1,kind:'S'},{id:'s2',network:'0.0.0.0',prefix:0,via:'10.0.13.2',ad:1,kind:'S'}],R2:[{id:'s3',network:'192.168.1.0',prefix:24,via:'10.0.12.1',ad:1,kind:'S'},{id:'s4',network:'0.0.0.0',prefix:0,via:'10.0.23.2',ad:1,kind:'S'}],R3:[{id:'s5',network:'192.168.1.0',prefix:24,via:'10.0.13.1',ad:1,kind:'S'},{id:'s6',network:'192.168.2.0',prefix:24,via:'10.0.23.1',ad:1,kind:'S'}]}};}
export function topology(c){return {...baseTopology(c),mode:'static-routes'};}
export function gatewayIP(h){return interfaces[gateway(h)].find(i=>i.peer===h).ip;}
export function parseMask(mask){for(let p=0;p<=32;p++)if(cidrInfo('0.0.0.0',p).mask===mask)return p;throw Error('Invalid contiguous subnet mask: '+mask);}
export function cli(c,r,script){
 if(!routers.includes(r))throw Error('Choose a router');
 let n=JSON.parse(JSON.stringify(c)),mode='exec',out=[];
 for(const raw of script.split(/\r?\n/)){
  const line=raw.trim(),parts=line.split(/\s+/),cmd=line.toLowerCase();
  if(!line||line.startsWith('!')||cmd==='enable')continue;
  if(cmd==='configure terminal'||cmd==='conf t'){mode='config';continue;}
  if(cmd==='end'||cmd==='exit'){mode='exec';continue;}
  if(cmd==='show ip route'||cmd==='do show ip route'){out.push(showRoutes(n,r));continue;}
  if(cmd==='show ip interface brief'||cmd==='do show ip interface brief'){out.push(interfaces[r].map(i=>i.name+'  '+i.ip+'  '+(n.down.includes(edge(r,i.peer).id)?'down/down':'up/up')).join('\n'));continue;}
  if(mode!=='config')throw Error('Enter configure terminal before editing routes.');
  const remove=parts[0].toLowerCase()==='no';if(remove)parts.shift();
  if(parts[0]?.toLowerCase()!=='ip'||parts[1]?.toLowerCase()!=='route'||parts.length<5||parts.length>6)throw Error('Unsupported command: '+line);
  const [, ,net,mask,via,adText]=parts,prefix=parseMask(mask),ad=adText===undefined?1:Number(adText);
  if(ipToNumber(net)===null||cidrInfo(net,prefix).network!==net||ipToNumber(via)===null||!Number.isInteger(ad)||ad<1||ad>254)throw Error('Invalid route: '+line);
  if(remove){const list=n.static[r],matches=list.filter(s=>s.network===net&&s.prefix===prefix&&s.via===via&&(adText===undefined||s.ad===ad));if(!matches.length)throw Error('Route not found: '+line);n.static[r]=list.filter(s=>!matches.includes(s));}
  else n=addRoute(n,r,net,prefix,via,ad);
 }
 return {config:n,output:out.join('\n\n')||'Configuration applied.'};
}
export function commands(c,r){return ['configure terminal',...c.static[r].map(s=>'ip route '+s.network+' '+cidrInfo(s.network,s.prefix).mask+' '+s.via+(s.ad===1?'':' '+s.ad)),'end','show ip route'].join('\n');}
export function ping(c,source='A',destination='C',ttl=8){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b||!Number.isInteger(ttl)||ttl<1||ttl>64)throw Error('Select different endpoints and valid TTL.');
 const events=[];let request=false,reply=false,phase='request',remaining=ttl,path=[],requestPath=[],replyPath=[],failure='';
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,phase,path:[...path],remaining,request,reply,...extra});
 function stop(at,reason,detail){failure=reason;add('error',at,reason,detail,[],{label:'DROP'});return false;}
 function direction(src,dst,isReply){
  phase=isReply?'reply':'request';remaining=ttl;path=[src.id];const label=isReply?'ECHO REPLY':'ECHO REQ',r0=gateway(src.id),g=gatewayIP(src.id);
  add('decision',src.id,label+' · gateway selection','Destination is on a different /24 network. Source uses its configured default gateway.',[['Source',src.ip],['Destination',dst.ip],['Gateway',c.gateways[src.id]==='correct'?g:c.gateways[src.id]==='wrong'?g.replace(/\.1$/,'.254'):'None']],{label:'GATEWAY'});
  if(c.gateways[src.id]!=='correct')return stop(src.id,c.gateways[src.id]==='wrong'?'Wrong default gateway':'Missing default gateway','No usable gateway; wrong address has no ARP responder in this lab.');
  const access=edge(src.id,r0);if(c.down.includes(access.id))return stop(src.id,'Access link down','Cannot reach the local router.');
  const send=(from,to,l,detail,fields)=>{const p=packet(src.ip,dst.ip,remaining,1,32,{reply:isReply});add('link',from,label+' · '+from+' → '+to,detail,[...fields,['TTL',remaining]],{to,edge:l.id,label,packet:p});};
  send(src.id,r0,access,'Pre-resolved gateway MAC; IPv4 source and destination are end-to-end.',[['Next hop',g]]);
  let r=r0;
  for(let i=0;i<=64;i++){
   path.push(r);const q=lookup(c,r,dst.ip),x=q.selected;
   add('decision',r,'Route lookup at '+r,'Connected, static and default routes are checked. Longest installed matching prefix wins.',[['Destination',dst.ip],['Selected',x?x.network+'/'+x.prefix:'None'],['Next hop',x?x.via:'None'],['Interface',x?.out||'—']],{label:'LOOKUP',lookup:q});
   if(!x)return stop(r,'No route','Configure a route toward '+dst.ip+' or a usable default route.');
   if(remaining<=1)return stop(r,'TTL expired','Routing loop or insufficient initial TTL. No ICMP error packet is generated in this lab.');
   const next=x.peer,l=edge(r,next);if(!l||c.down.includes(l.id))return stop(r,'Next hop unreachable','Outgoing path unavailable.');
   if(x.kind==='C'&&next!==dst.id)return stop(r,'Destination unreachable','No modeled endpoint owns this address on the selected link.');
   remaining--;send(r,next,l,'Router rewrites link-layer next hop conceptually, decrements TTL and recalculates IPv4 checksum.',[['Route',x.network+'/'+x.prefix],['Next hop',x.via==='direct'?dst.ip:x.via],['Interface',x.out]]);
   if(next===dst.id){path.push(next);add('delivered',next,label+' received','IPv4 and ICMP checksums generated and validated.',[['TTL',remaining]],{label:'RX'});return true;}
   if(!routers.includes(next))return stop(r,'Wrong outgoing network','Packet did not reach intended host.');
   r=next;
  }return stop(r,'TTL expired','Safety hop limit reached.');
 }
 request=direction(a,b,false);requestPath=[...path];if(request){reply=direction(b,a,true);replyPath=[...path];}
 add(reply?'delivered':'error',source,'Ping result',reply?'Echo request and echo reply completed.':request?'Request arrived, but return path failed.':'Echo request did not arrive.',[['Request',request?'Received':'Failed'],['Reply',reply?'Received':'Failed'],['Failure',failure||'None']],{label:'RESULT'});
 return {events,request,reply,success:reply,requestPath,replyPath,failure};
}
