import {crc32} from './osi.js';
import {packet} from './icmp.js';
import {arpFrame} from './arp.js';
import {tagFrame,inspect} from './trunking.js';
export const vlans=[10,20,30],names={10:'HR',20:'IT',30:'Sales'};
export const hosts=Array.from({length:6},(_,i)=>{const vlan=vlans[Math.floor(i/2)];return {id:'P'+(i+1),label:'PC-'+(i+1)+' · V'+vlan,kind:'pc',vlan,ip:'192.168.'+vlan+'.'+(10+i%2),mac:'02:00:00:00:24:0'+(i+1),port:'Fa0/'+(i+1),position:[(i-2.5)*2.25,0,2.1]};});
export function defaults(){return {mode:'router',routing:true,trunk:true,allowed:[...vlans],interfaces:{10:true,20:true,30:true},gateways:Object.fromEntries(hosts.map(h=>[h.id,'correct']))};}
export function gateway(vlan,mode){return {id:mode==='router'?'R':'S',vlan,ip:'192.168.'+vlan+'.1',mac:'02:00:00:24:'+vlan.toString(16).padStart(2,'0')+':01'};}
export function topology(c){return {type:'MAN',mode:'inter-vlan-'+c.mode,nodes:[...hosts,{id:'S',label:c.mode==='router'?'Access switch':'Layer 3 switch',kind:'switch',position:[0,0,-.5]},...(c.mode==='router'?[{id:'R',label:'Router · 802.1Q',kind:'router',position:[0,0,-3]}]:[])],links:[...hosts.map(h=>({id:h.id+'-S',a:h.id,b:'S'})),...(c.mode==='router'?[{id:'trunk',a:'S',b:'R'}]:[])],sites:[]};}
const mac=m=>m.split(':').map(x=>parseInt(x,16));
function dataFrame(a,b,p){const body=Uint8Array.from([...mac(b.mac),...mac(a.mac),8,0,...p.raw,...Array(Math.max(0,46-p.raw.length)).fill(0)]),raw=new Uint8Array(body.length+4);raw.set(body);new DataView(raw.buffer).setUint32(body.length,crc32(body),true);return raw;}
export function connected(c,v){return !!c.interfaces[v]&&(c.mode==='svi'||c.trunk&&c.allowed.includes(v));}
export function configs(c){
 const sw=['configure terminal',...vlans.flatMap(v=>['vlan '+v,' name '+names[v],'exit']),...hosts.flatMap(h=>['interface '+h.port,' switchport mode access',' switchport access vlan '+h.vlan,' no shutdown','exit'])];
 if(c.mode==='router')sw.push('interface gi0/1',' switchport mode trunk',' switchport trunk allowed vlan '+(c.allowed.join(',')||'none'),c.trunk?' no shutdown':' shutdown','exit','end');
 else sw.push(c.routing?'ip routing':'no ip routing',...vlans.flatMap(v=>['interface vlan '+v,' ip address '+gateway(v,c.mode).ip+' 255.255.255.0',c.interfaces[v]?' no shutdown':' shutdown','exit']),'end','show ip route');
 const r=['configure terminal','interface gi0/0',' no shutdown','exit',...vlans.flatMap(v=>['interface gi0/0.'+v,' encapsulation dot1Q '+v,' ip address '+gateway(v,c.mode).ip+' 255.255.255.0',c.interfaces[v]?' no shutdown':' shutdown','exit']),'end','show ip route'];
 return {switch:sw.join('\n'),router:c.mode==='router'?r.join('\n'):''};
}
export function journey(c,source,destination){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b||!['router','svi'].includes(c.mode))throw Error('Invalid lab selection');
 const events=[],cache={},l3=c.mode==='router'?'R':'S';let requestReached=false,replyReached=false;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,cache:JSON.parse(JSON.stringify(cache)),...extra});
 const learn=(h,t)=>{const k=h.id==='S'||h.id==='R'?h.id+' V'+h.vlan:h.id;cache[k]={...cache[k],[t.ip]:t.mac};};
 const fail=(at,title,detail)=>{add('error',at,title,detail,[],{label:'DROP'});return false;};
 const link=(from,to,raw,v,label,detail,targets)=>{const f=inspect(raw),tos=targets||[to],edges=tos.map(t=>from==='R'||t==='R'?'trunk':(from==='S'?t:from)+'-S');add('link',from,label+' · '+from+' → '+tos.join(', '),detail,[['VLAN',v],['Wire',f.tagged?'Tagged VID '+f.vid:'Untagged'],['Frame bytes',raw.length],['FCS',f.valid?'PASS':'FAIL']],{to:tos[0],targets:tos,edge:edges[0],edges,label,raw});};
 const isGW=h=>h.id==='S'||h.id==='R';
 function exchange(from,to,raw,v,label,isBroadcast=false){
  const srcGW=isGW(from),dstGW=isGW(to),usable=connected(c,v);
  if(srcGW&&!usable)return false;
  if(srcGW&&c.mode==='router')link('R','S',tagFrame(raw,v),v,label,'Router subinterface inserts 802.1Q tag; switch classifies VID.');
  if(!srcGW)link(from.id,'S',raw,v,label,'Untagged access link; switch classifies ingress VLAN.');
  if(isBroadcast){const ts=hosts.filter(h=>h.vlan===v&&h.id!==from.id).map(h=>h.id);if(ts.length)link('S',ts[0],raw,v,label,'Broadcast only within this VLAN; no inter-VLAN broadcast forwarding.',ts);}
  else if(!dstGW)link('S',to.id,raw,v,label,'Access egress is untagged.');
  if(!srcGW&&dstGW&&usable&&c.mode==='router')link('S','R',tagFrame(raw,v),v,label,'Switch tags frame on the trunk for the router subinterface.');
  return !dstGW||usable;
 }
 function resolve(from,to){
  const key=isGW(from)?from.id+' V'+from.vlan:from.id;
  if(cache[key]?.[to.ip]===to.mac){add('decision',from.id,'ARP cache hit','Use the previously learned next-hop MAC.',[['IP',to.ip],['MAC',to.mac]],{label:'CACHE'});return true;}
  add('decision',from.id,'ARP request · '+to.ip,'Resolve next hop inside VLAN '+from.vlan+'. Remote endpoint MAC is not resolved across a router.',[['Target IP',to.ip]],{label:'ARP'});
  const req=arpFrame(from,to).frame;
  if(!exchange(from,to,req,from.vlan,'ARP REQ',true))return fail(from.id,'ARP timeout','Gateway interface or VLAN trunk path unavailable.');
  learn(to,from);
  const rep=arpFrame(to,from,true).frame;
  if(!exchange(to,from,rep,from.vlan,'ARP REPLY'))return fail(from.id,'ARP reply unavailable','VLAN path inactive.');
  learn(from,to);add('decision',from.id,'Next-hop MAC learned','ARP cache updated.',[['IPv4',to.ip],['MAC',to.mac]],{label:'CACHE'});return true;
 }
 function direction(src,dst,reply){
  const same=src.vlan===dst.vlan,ing=gateway(src.vlan,c.mode),out=gateway(dst.vlan,c.mode),label=reply?'ECHO REPLY':'ECHO REQ';
  add('decision',src.id,label+' · subnet decision',same?'Same /24 subnet: resolve destination directly.':'Remote /24 subnet: send to local default gateway.',[['Source IP',src.ip],['Destination IP',dst.ip],['Next hop',same?dst.ip:c.gateways[src.id]==='correct'?ing.ip:c.gateways[src.id]==='wrong'?'192.168.'+src.vlan+'.254':'None']],{label:'ROUTE'});
  if(!same&&c.gateways[src.id]!=='correct'){
   if(c.gateways[src.id]==='wrong'){const fake={id:'R',vlan:src.vlan,ip:'192.168.'+src.vlan+'.254',mac:'00:00:00:00:00:00'};const raw=arpFrame(src,fake).frame;exchange(src,fake,raw,src.vlan,'ARP REQ',true);return fail(src.id,'Wrong default gateway','No device owns the configured .254 address; ARP times out.');}
   return fail(src.id,'Missing default gateway','No next hop for remote subnet.');
  }
  if(!resolve(src,same?dst:ing))return false;
  const p=packet(src.ip,dst.ip,64,1,32,{reply});
  if(!exchange(src,same?dst:ing,dataFrame(src,same?dst:ing,p),src.vlan,label))return fail(src.id,'Gateway unavailable','Ingress VLAN cannot reach Layer 3 interface.');
  if(!same){
   if(!c.routing)return fail(l3,'IP routing disabled','Layer 3 switch receives the packet but cannot route between SVIs.');
   if(!connected(c,dst.vlan))return fail(l3,'Destination VLAN interface unavailable','Connected egress interface or trunk VLAN is unavailable.');
   add('decision',l3,c.mode==='router'?'Router subinterface routing':'SVI routing','Connected route matches destination /24. Decrement TTL; rebuild Ethernet header using egress gateway MAC and next-hop MAC.',[['Ingress VLAN',src.vlan],['Egress VLAN',dst.vlan],['Destination route','192.168.'+dst.vlan+'.0/24'],['TTL','64 → 63'],['Source IP unchanged',src.ip],['Destination IP unchanged',dst.ip]],{label:'ROUTE'});
   if(!resolve(out,dst))return false;
   const routed=packet(src.ip,dst.ip,63,1,32,{reply});if(!exchange(out,dst,dataFrame(out,dst,routed),dst.vlan,label))return fail(l3,'Egress unavailable','Cannot send to destination VLAN.');
  }
  add('delivered',dst.id,label+' received','ICMP checksum valid; destination accepts the packet.',[['TTL',same?64:63],['ICMP checksum','PASS']],{label:'RX'});return true;
 }
 requestReached=direction(a,b,false);if(requestReached)replyReached=direction(b,a,true);
 add(replyReached?'delivered':'error',a.id,'Ping result',replyReached?'Echo request and reply completed.':requestReached?'Request reached target, but reply path failed.':'Request did not reach destination.',[['Request',requestReached?'Received':'Failed'],['Reply',replyReached?'Received':'Failed']],{label:'RESULT'});
 return {events,cache,requestReached,replyReached,success:replyReached};
}
