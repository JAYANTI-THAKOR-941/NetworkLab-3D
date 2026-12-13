import {hosts as baseHosts,topology as baseTopology,defaults,routerPorts} from './ipv4Lab.js';
import {crc32} from './osi.js';
const cfg=defaults();
export const hosts=baseHosts.map(h=>({...h,...cfg[h.id]}));
export const topology={...baseTopology,mode:'arp',nodes:baseTopology.nodes.map(n=>hosts.find(h=>h.id===n.id)||n)};
export const broadcast='ff:ff:ff:ff:ff:ff',zero='00:00:00:00:00:00';
const mac=m=>m.split(':').map(x=>parseInt(x,16)),ip=s=>s.split('.').map(Number);
export function arpFrame(sender,target,reply=false){
 const dest=reply?target.mac:broadcast,arp=Uint8Array.from([0,1,8,0,6,4,0,reply?2:1,...mac(sender.mac),...ip(sender.ip),...mac(reply?target.mac:zero),...ip(target.ip)]);
 const raw=Uint8Array.from([...mac(dest),...mac(sender.mac),8,6,...arp,...Array(18).fill(0)]),frame=new Uint8Array(64);frame.set(raw);new DataView(frame.buffer).setUint32(60,crc32(raw),true);
 return {arp,frame,sourceMAC:sender.mac,destMAC:dest,sourceIP:sender.ip,targetIP:target.ip,opcode:reply?2:1,valid:crc32(frame.slice(0,60))===new DataView(frame.buffer).getUint32(60,true)};
}
const port=site=>({...routerPorts.find(p=>p.site===site),id:'R'});
const edge=(a,b)=>topology.links.find(l=>l.a===a&&l.b===b||l.b===a&&l.a===b).id;
export function arpJourney(source,destination,{repeat=false,offline=false,missingGateway=false}={}){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b)throw Error('Select distinct hosts');
 const local=a.site===b.site,cache={},events=[],captures=[];let requestCount=0,replyCount=0,delivered=0;
 const key=h=>h.id==='R'?'R · '+h.site:h.id;
 const learn=(h,other)=>{cache[key(h)]={...cache[key(h)],[other.ip]:other.mac};};
 const lookup=(h,other)=>cache[key(h)]?.[other.ip]===other.mac;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,cache:JSON.parse(JSON.stringify(cache)),requestCount,replyCount,delivered,...extra});
 const fail=(at,title,detail)=>{add('error',at,title,detail,[],{label:'STOP'});return false;};
 function send(from,to,title,detail,fields,label,capture){add('link',from,title,detail,fields,{to,edge:edge(from,to),label,capture});}
 function resolve(h,t){
  if(lookup(h,t)){add('decision',h.id,'ARP cache hit · '+t.ip,'Existing dynamic mapping use hoti hai; is hop ke liye broadcast repeat nahi hota.',[['Next-hop IP',t.ip],['MAC',t.mac]],{label:'HIT'});return true;}
  add('decision',h.id,'ARP cache miss · '+t.ip,'Ethernet frame bhejne se pehle next-hop IPv4 ka MAC resolve karna zaroori hai.',[['Next-hop IP',t.ip]],{label:'MISS'});
  const sw='S'+h.site,recipients=[...hosts.filter(x=>x.site===h.site&&x.id!==h.id&&!(offline&&x.id===b.id)).map(x=>x.id),...(h.id==='R'?[]:['R'])];
  const request=arpFrame(h,t),cap={...request,id:captures.length+1,title:'ARP request'};captures.push(cap);requestCount++;
  const fields=[['EtherType','0x0806'],['Opcode',1],['Sender IP',h.ip],['Sender MAC',h.mac],['Target IP',t.ip],['Target MAC',zero],['Ethernet destination',broadcast]];
  send(h.id,sw,'ARP request · who has '+t.ip+'?','Sender broadcast Ethernet frame send karta hai; ARP payload target IPv4 specify karta hai.',fields,'ARP REQ',cap);
  add('link',sw,'Broadcast within LAN '+h.site,'Switch floods all other active ports in the same broadcast domain. Router broadcast ko doosre LAN par forward nahi karta.',[['Recipients',recipients.join(', ')]],{to:recipients[0],targets:recipients,edges:recipients.map(n=>edge(sw,n)),label:'BROADCAST',capture:cap});
  if(offline&&t.id===b.id)return fail(h.id,'ARP resolution timeout','Destination PC offline hai; koi matching ARP reply nahi aata. Retries/timers are simplified.');
  learn(t,h);
  const reply=arpFrame(t,h,true),rc={...reply,id:captures.length+1,title:'ARP reply'};captures.push(rc);replyCount++;
  const rf=[['Opcode',2],['Sender IP',t.ip],['Sender MAC',t.mac],['Target IP',h.ip],['Target MAC',h.mac],['Ethernet destination',h.mac]];
  send(t.id,sw,'ARP reply · '+t.ip+' is at '+t.mac,'Target owner learns sender mapping and returns unicast reply.',rf,'ARP REPLY',rc);
  send(sw,h.id,'Unicast ARP reply delivered','Switch forwards reply to requesting device. Non-target hosts do not reply.',rf,'ARP REPLY',rc);
  learn(h,t);add('decision',h.id,'Dynamic ARP cache updated','Next-hop IP-to-MAC mapping stored. Entries remain valid during this short demo.',[['IPv4',t.ip],['MAC',t.mac]],{label:'CACHE'});return true;
 }
 function direction(src,dst,round){
  const same=src.site===dst.site,g=port(src.site),out=port(dst.site),next=same?dst:g;
  add('decision',src.id,'Transmission '+round+' · next-hop selection','Same subnet mein destination MAC resolve hota hai. Remote subnet mein gateway MAC resolve hota hai; final destination IP unchanged.',[['Source IP',src.ip],['Destination IP',dst.ip],['Next-hop IP',next.ip],['Subnet','/24']],{label:'ROUTE'});
  if(!same&&missingGateway)return fail(src.id,'Missing default gateway','Remote IP ke liye next hop unavailable; ARP cannot start.');
  if(!resolve(src,next))return false;
  const fields=(sm,dm,ttl)=>[['Source IP',src.ip],['Destination IP',dst.ip],['Source MAC',sm],['Destination MAC',dm],['TTL',ttl]];
  send(src.id,'S'+src.site,'IPv4 data to next hop','ARP result used as Ethernet destination. Switch MAC learning is assumed.',fields(src.mac,next.mac,64),'IP DATA');
  send('S'+src.site,next.id,'Switch forwards data','Known unicast egress port selected.',fields(src.mac,next.mac,64),'IP DATA');
  if(!same){
   add('decision','R','Router selects outgoing LAN','Router connected route lookup karta hai. ARP for outgoing LAN is independent.',[['Outgoing interface',out.port],['Destination IP',dst.ip]],{label:'ROUTE'});
   if(!resolve(out,dst))return false;
   send('R','S'+dst.site,'Router rebuilds Ethernet frame','Source MAC becomes outgoing router MAC; destination MAC becomes receiving PC MAC. TTL decreases; end-to-end IPs unchanged.',fields(out.mac,dst.mac,63),'IP DATA');
   send('S'+dst.site,dst.id,'Destination switch forwards','Data frame reaches destination PC.',fields(out.mac,dst.mac,63),'IP DATA');
  }
  delivered++;add('delivered',dst.id,'Data delivered · transmission '+round,'Destination receives the modeled IPv4 data. ARP requests are not end-to-end routable packets.',[['ARP requests so far',requestCount],['Data deliveries',delivered]],{label:'RX'});return true;
 }
 add('decision',a.id,'Start with empty dynamic ARP caches','All devices on two /24 LANs are preconfigured. Compare cold-cache and repeated one-way IPv4 data transmissions.',[['Source',a.ip],['Destination',b.ip]],{label:'START'});
 const success=direction(a,b,1)&&(!repeat||direction(a,b,2));return {events,captures,success,requestCount,replyCount,delivered,cache,local,failedLink:offline?b.id+'-S'+b.site:''};
}
