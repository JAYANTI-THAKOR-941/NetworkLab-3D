import {checksum,crc32} from './osi.js';
import {sameSubnet} from './networkTypes.js';
const join=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const ip=s=>s.split('.').map(Number);
const mac=s=>s.split(':').map(x=>parseInt(x,16));
const hex=n=>n.toString(16).padStart(2,'0');
export function createTopology(type){
 if(!['LAN','MAN','WAN'].includes(type))throw Error('Unknown topology');
 const nodes=[],links=[],segments={},sites=[];
 const add=(id,label,kind,x,z,site=null)=>{const n={id,label,kind,position:[x,0,z],site,interfaces:[]};nodes.push(n);return n;};
 const edge=(a,b,segment)=>{links.push({id:a+'--'+b,a,b,segment});};
 const seg=(id,network,prefix)=>{segments[id]={id,network,prefix};};
 const iface=(id,segment,address)=>{const n=nodes.find(n=>n.id===id);const i=n.interfaces.length;n.interfaces.push({segment,ip:address,mac:'02:00:'+hex(nodes.indexOf(n)+1)+':00:00:'+hex(i+1)});};
 function site(k,x,z,routed=true){
  const prefix='192.168.'+k,lan='site'+k,letter=String.fromCharCode(64+k);
  seg(lan,prefix+'.0',24);sites.push({id:k,label:type==='LAN'?'PRAKSHAL CAMPUS':'SITE '+letter,network:prefix+'.0/24',position:[x,0,z]});
  const h=(name,kind,dx,dz,num,sw)=>{const id=letter+name;add(id,letter+'-'+name,kind,x+dx,z+dz,k);iface(id,lan,prefix+'.'+num);edge(id,sw,lan);return id;};
  const s1=letter+'SW1',s2=letter+'SW2',r=letter+'R';
  add(s1,letter+'-SW1','switch',x-1.6,z,k);add(s2,letter+'-SW2','switch',x+1.6,z,k);edge(s1,s2,lan);
  h('PC1','pc',-3.1,2.25,10,s1);h('PC2','pc',-1.05,2.25,11,s1);h('PC3','pc',1.05,2.25,12,s2);h('SERVER','server',3.1,2.25,20,s2);h('PRINTER','printer',-2.1,-2.05,30,s1);
  if(routed){add(r,letter+'-GW','router',x+1.6,z-2.1,k);iface(r,lan,prefix+'.1');edge(s2,r,lan);}
  else h('PC4','pc',2.1,-2.05,13,s2);
  return r;
 }
 if(type==='LAN')site(1,0,0,false);
 if(type==='MAN'){
  const a=site(1,-5.1,1),b=site(2,5.1,1);add('M1','Metro SW1','switch',-2.2,-3.4);add('M2','Metro SW2','switch',2.2,-3.4);
  seg('metro','10.10.0.0',30);edge(a,'M1','metro');edge('M1','M2','metro');edge('M2',b,'metro');iface(a,'metro','10.10.0.1');iface(b,'metro','10.10.0.2');
 }
 if(type==='WAN'){
  const a=site(1,-5.2,2.4),b=site(2,5.2,2.4),c=site(3,0,-5.4);add('P1','ISP-R1','router',-1.6,-1.2);add('P2','ISP-R2','router',1.6,-1.2);
  const transit=(a,b,k)=>{const id='wan'+k,base=(k-1)*4;seg(id,'10.20.0.'+base,30);edge(a,b,id);iface(a,id,'10.20.0.'+(base+1));iface(b,id,'10.20.0.'+(base+2));};
  transit(a,'P1',1);transit('P1','P2',2);transit('P2',b,3);transit('P2',c,4);
 }
 return {type,nodes,links,segments,sites,endpoints:nodes.filter(n=>['pc','server','printer'].includes(n.kind))};
}
function pathBetween(topology,source,destination){
 const queue=[[source]],seen=new Set([source]);while(queue.length){const path=queue.shift(),last=path.at(-1);if(last===destination)return path;for(const e of topology.links){const next=e.a===last?e.b:e.b===last?e.a:null;if(next&&!seen.has(next)){seen.add(next);queue.push([...path,next]);}}}return [];
}
function makeUDP(source,destination,message){
 const payload=new TextEncoder().encode(message),udp=new Uint8Array(8),v=view(udp),length=8+payload.length;
 v.setUint16(0,49152);v.setUint16(2,9000);v.setUint16(4,length);v.setUint16(6,checksum(join(ip(source),ip(destination),[0,17,length>>8,length&255],udp,payload))||65535);
 return {payload,datagram:join(udp,payload)};
}
function buildFrame(source,destination,datagram,ttl,srcMAC,dstMAC){
 const h=new Uint8Array(20),v=view(h);h[0]=0x45;v.setUint16(2,20+datagram.length);v.setUint16(4,1);v.setUint16(6,0x4000);h[8]=ttl;h[9]=17;h.set(ip(source),12);h.set(ip(destination),16);v.setUint16(10,checksum(h));
 const packet=join(h,datagram),ethernet=join(mac(dstMAC),mac(srcMAC),[8,0]),padding=new Uint8Array(Math.max(0,46-packet.length)),body=join(ethernet,packet,padding),fcs=new Uint8Array(4);view(fcs).setUint32(0,crc32(body),true);
 return {frame:join(body,fcs),header:h,packet,padding};
}
export function enterpriseJourney(topology,sourceId,destinationId,message,{failedLink='',gateway=true}={}){
 const get=id=>topology.nodes.find(n=>n.id===id),source=get(sourceId),dest=get(destinationId);
 if(!source||!dest||sourceId===destinationId||!topology.endpoints.includes(source)||!topology.endpoints.includes(dest))throw Error('Select two different endpoints');
 const src=source.interfaces[0],dst=dest.interfaces[0],local=sameSubnet(src.ip,dst.ip),path=pathBetween(topology,sourceId,destinationId);
 const {payload,datagram}=makeUDP(src.ip,dst.ip,message),events=[];
 const event=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,...extra});
 const firstGateway=topology.nodes.find(n=>n.kind==='router'&&n.interfaces.some(i=>i.segment===src.segment))?.interfaces.find(i=>i.segment===src.segment);
 event('decision',sourceId,'Subnet and next-hop decision',local?'Destination same subnet mein hai. Host destination device ke MAC ko use karta hai.':'Remote subnet hai. Host default gateway ko local next hop choose karta hai.',[['Source IP',src.ip+'/24'],['Destination IP',dst.ip+'/24'],['Same subnet',local?'Yes':'No'],['Next hop',local?dst.ip:gateway?firstGateway?.ip||'Not configured':'Not configured'],['Transport','UDP · demo port 9000'],['ARP','Assumed resolved']]);
 const finish=(delivered)=>({source,dest,path,events,payload,local,delivered});
 if(!local&&!gateway){event('error',sourceId,'Default gateway missing','Host remote subnet ko packet forward nahi kar sakta.',[['Delivery','Failed']]);return finish(false);}
 if(!path.length){event('error',sourceId,'No path','No connected path exists.');return finish(false);}
 let ttl=64,previousFrame=null;
 for(let i=0;i<path.length-1;i++){
  const from=get(path[i]),to=get(path[i+1]),link=topology.links.find(e=>(e.a===from.id&&e.b===to.id)||(e.b===from.id&&e.a===to.id)),segment=link.segment,router=from.kind==='router',oldTTL=ttl;
  if(link.id===failedLink){event('error',from.id,'Link down · '+from.label+' → '+to.label,'Is selected link par communication stop ho gaya. Is demo topology mein alternate route configured nahi hai.',[['Failed link',link.id],['Delivery','Failed']],{edge:link.id});return finish(false);}
  if(router)ttl--;
  const left=path.slice(0,i+1).reverse().map(get).find(n=>n.interfaces.some(f=>f.segment===segment));
  const right=path.slice(i+1).map(get).find(n=>n.interfaces.some(f=>f.segment===segment));
  const a=left.interfaces.find(f=>f.segment===segment),b=right.interfaces.find(f=>f.segment===segment);
  const f=buildFrame(src.ip,dst.ip,datagram,ttl,a.mac,b.mac);
  event('link',from.id,from.label+' → '+to.label,router?'Router destination IP se outgoing route choose karta hai; old Ethernet frame remove karke naya next-hop frame banata hai aur TTL decrement karta hai.':from.kind==='switch'?'Switch learned destination MAC ke port par frame forward karta hai. IP TTL aur MAC header same rehte hain.':'Host UDP datagram ko IPv4 packet aur Ethernet frame mein encapsulate karta hai.',[['Source IP',src.ip],['Destination IP',dst.ip],['Source MAC',a.mac],['Destination MAC',b.mac],['Link subnet',topology.segments[segment].network+'/'+topology.segments[segment].prefix],['TTL',router?oldTTL+' → '+ttl:ttl+' (unchanged)'],['Frame bytes',f.frame.length],['Forwarding',router?'Layer 3 · new frame':from.kind==='switch'?'Layer 2 · same frame':'Host encapsulation']],{from:from.id,to:to.id,edge:link.id,ttl,frame:f.frame,header:f.header,previousFrame,segment});
  previousFrame=f.frame;
 }
 const f=previousFrame,h=f.slice(14,34),total=view(h).getUint16(2),udp=f.slice(34,14+total),received=new TextDecoder().decode(udp.slice(8));
 const valid=crc32(f.slice(0,-4))===view(f).getUint32(f.length-4,true)&&checksum(h)===0&&checksum(join(h.slice(12,20),[0,17,udp.length>>8,udp.length&255],udp))===0&&mac(dst.mac).every((v,i)=>f[i]===v)&&ip(dst.ip).every((v,i)=>h[16+i]===v)&&view(udp).getUint16(2)===9000&&view(udp).getUint16(4)===udp.length;
 event(valid?'delivered':'error',dest.id,valid?'Message received · '+dest.label:'Packet validation failed',valid?'Receiver Ethernet FCS, IPv4 aur UDP checksum validate karta hai aur payload decode karta hai. UDP delivery acknowledgment provide nahi karta.':'Receiver invalid packet reject karta hai.',[['Final TTL',ttl],['Router hops',64-ttl],['Payload',valid?received:'Rejected'],['Checksum validation',valid?'PASS':'FAIL']],{ttl,received:valid?received:null});
 return finish(valid);
}
