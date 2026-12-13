import {crc32,checksum} from './osi.js';
export const protocols={CDP:{interval:60,ttl:180,dest:'01:00:0c:cc:cc:cc'},LLDP:{interval:30,ttl:120,dest:'01:80:c2:00:00:0e'}};
export const devices=[
 {id:'R',label:'EdgeR1',kind:'router',vendor:'Cisco',ip:'192.168.99.1',position:[0,0,-3.8]},
 {id:'S1',label:'CoreSW',kind:'switch',vendor:'Cisco',ip:'192.168.99.2',position:[0,0,-.8]},
 {id:'S2',label:'AccessSW',kind:'switch',vendor:'Cisco',ip:'192.168.99.3',position:[-5,0,1.5]},
 {id:'S3',label:'OpenSW',kind:'switch',vendor:'Other',ip:'192.168.99.4',position:[5,0,1.5]},
 {id:'H',label:'LabPC1',kind:'pc',vendor:'Other',ip:'192.168.99.10',position:[-5,0,4.1]},
 {id:'P',label:'LabPC2',kind:'pc',vendor:'Other',ip:'192.168.99.11',position:[5,0,4.1]}
].map((d,i)=>({...d,mac:'02:00:00:28:00:0'+(i+1)}));
export const links=[['R','S1','Gi0/0','Gi0/1'],['S1','S2','Gi0/2','Gi0/1'],['S1','S3','Gi0/3','Gi0/1'],['S2','H','Fa0/1','eth0'],['S3','P','Fa0/1','eth0']].map(([a,b,pa,pb],i)=>({id:'L'+(i+1),a,b,ports:{[a]:pa,[b]:pb}}));
const dev=id=>devices.find(d=>d.id===id);
const octets=s=>s.split(':').map(x=>parseInt(x,16)),ip=s=>s.split('.').map(Number),ascii=s=>Array.from(s,ch=>ch.charCodeAt(0)),u16=n=>[n>>8&255,n&255],u32=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255];
const tlv=(t,b)=>[...u16(t<<9|b.length),...b],cdptlv=(t,b)=>[...u16(t),...u16(b.length+4),...b];
export function advertisement(proto,id,port){
 const d=dev(id),p=protocols[proto];if(!d||!p)throw Error('Invalid advertisement');let body,header,fields;
 if(proto==='LLDP'){
  const cap=d.kind==='router'?16:d.kind==='switch'?4:128;
  body=Uint8Array.from([...tlv(1,[4,...octets(d.mac)]),...tlv(2,[5,...ascii(port)]),...tlv(3,u16(p.ttl)),...tlv(5,ascii(d.label)),...tlv(6,ascii(d.vendor+' teaching device')),...tlv(7,[...u16(cap),...u16(cap)]),...tlv(8,[5,1,...ip(d.ip),1,...u32(0),0]),0,0]);header=[...octets(p.dest),...octets(d.mac),0x88,0xcc];fields=['Chassis ID','Port ID','TTL','System name','System description','System capabilities','Management address','End'];
 }else{
  const cap=d.kind==='router'?1:8,platform='Cisco Lab';
  let payload=[...cdptlv(1,ascii(d.label)),...cdptlv(2,[...u32(1),1,1,0xcc,0,4,...ip(d.ip)]),...cdptlv(3,ascii(port)),...cdptlv(4,u32(cap)),...cdptlv(5,ascii('Lab IOS 1.0')),...cdptlv(6,ascii(platform))];
  // Use an even-length version string if needed to avoid CDP's odd-byte checksum convention.
  if(payload.length%2)payload=[...cdptlv(1,ascii(d.label)),...cdptlv(2,[...u32(1),1,1,0xcc,0,4,...ip(d.ip)]),...cdptlv(3,ascii(port)),...cdptlv(4,u32(cap)),...cdptlv(5,ascii('Lab IOS 1.0 ')),...cdptlv(6,ascii(platform))];
  body=Uint8Array.from([2,p.ttl,0,0,...payload]);new DataView(body.buffer).setUint16(2,checksum(body));header=[...octets(p.dest),...octets(d.mac),...u16(body.length+8),0xaa,0xaa,3,0,0,0x0c,0x20,0];fields=['Device ID','Addresses','Port ID','Capabilities','Version','Platform'];
 }
 const raw=new Uint8Array(Math.max(60,header.length+body.length)+4);raw.set(header);raw.set(body,header.length);new DataView(raw.buffer).setUint32(raw.length-4,crc32(raw.slice(0,-4)),true);
 return {body,raw,fields,valid:crc32(raw.slice(0,-4))===new DataView(raw.buffer).getUint32(raw.length-4,true)&&(proto!=='CDP'||checksum(body)===0)};
}
export function defaults(){return {time:0,down:[],settings:Object.fromEntries(devices.map(d=>[d.id,{CDP:d.vendor==='Cisco',LLDPtx:true,LLDPrx:true}])),tables:Object.fromEntries(devices.map(d=>[d.id,{}])),next:{CDP:0,LLDP:0}};}
export function topology(s){return {type:'MAN',mode:'discovery',nodes:devices,links:links.map(l=>({...l,down:s.down.includes(l.id)})),sites:[]};}
const clone=s=>JSON.parse(JSON.stringify(s));
export function operate(previous,action){
 const s=clone(previous),events=[];const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:clone(s),...extra});
 const expire=()=>{for(const d of devices)for(const [key,n] of Object.entries(s.tables[d.id]))if(n.expires<=s.time){delete s.tables[d.id][key];add('decision',d.id,'Neighbor expired · '+n.name,'No fresh advertisement arrived before advertised hold time elapsed.',[['Protocol',n.protocol],['Clock',s.time+' s'],['Neighbor',n.name]],{label:'EXPIRED'});}};
 function send(proto){const p=protocols[proto];for(const l of links){if(s.down.includes(l.id))continue;for(const [a,b] of [[l.a,l.b],[l.b,l.a]]){
 const tx=proto==='CDP'?s.settings[a].CDP:s.settings[a].LLDPtx,rx=proto==='CDP'?s.settings[b].CDP:s.settings[b].LLDPrx;if(!tx)continue;
 const packet=advertisement(proto,a,l.ports[a]);add('link',a,proto+' advertisement · '+dev(a).label+' → '+dev(b).label,'Link-local Layer 2 advertisement; not forwarded through the next switch.',[['Destination MAC',p.dest],['Local port',l.ports[a]],['Hold time',p.ttl+' s']],{to:b,edge:l.id,label:proto,packet});
 if(!rx){add('decision',b,'Advertisement ignored','Receiving protocol disabled or unsupported on this modeled device.',[['Protocol',proto]],{label:'IGNORE'});continue;}
 const d=dev(a),key=proto+'|'+l.ports[b]+'|'+d.mac+'|'+l.ports[a];s.tables[b][key]={protocol:proto,id:a,name:d.label,local:l.ports[b],remote:l.ports[a],ip:d.ip,cap:d.kind,platform:proto==='CDP'?d.vendor+' Lab':'—',expires:s.time+p.ttl};
 add('delivered',b,'Neighbor table updated','Advertisement creates or refreshes only the directly connected neighbor entry.',[['Neighbor',d.label],['Management IPv4',d.ip],['Local / remote port',l.ports[b]+' / '+l.ports[a]],['Expires at',s.time+p.ttl+' s']],{label:'LEARN'});
 }}}
 if(action.type==='advertise'){for(const p of Object.keys(protocols))send(p);for(const p of Object.keys(protocols))s.next[p]=s.time+protocols[p].interval;}
 else if(action.type==='advance'){
  const end=s.time+action.seconds;if(!Number.isInteger(action.seconds)||action.seconds<1||action.seconds>240)throw Error('Advance 1–240 seconds');
  if(action.periodic){while(Math.min(...Object.values(s.next))<=end){s.time=Math.max(s.time,Math.min(...Object.values(s.next)));expire();for(const p of Object.keys(protocols))if(s.next[p]<=s.time){send(p);s.next[p]=s.time+protocols[p].interval;}}}
  s.time=end;expire();if(!action.periodic)for(const p of Object.keys(protocols))s.next[p]=s.time+protocols[p].interval;
  add('decision','S1','Clock advanced to '+s.time+' seconds',action.periodic?'Enabled transmitters refresh neighbors on the modeled advertisement intervals.':'Advertisements paused; remaining neighbor entries age without refresh.',[['Periodic advertisements',action.periodic?'On':'Paused']],{label:'CLOCK'});
 }else if(action.type==='link'){s.down=action.up?s.down.filter(x=>x!==action.id):[...new Set([...s.down,action.id])];add('decision','S1',action.id+(action.up?' reconnected':' disconnected'),'This lab retains cached neighbors until holdtime expiry to demonstrate aging. Real platforms may flush entries immediately on link-down.',[],{label:action.up?'UP':'DOWN'});}
 else if(action.type==='settings'){const d=dev(action.id);if(!d)throw Error('Unknown device');s.settings[d.id]={...s.settings[d.id],...action.patch};if(d.vendor!=='Cisco')s.settings[d.id].CDP=false;add('decision',d.id,'Discovery settings updated','Configuration affects future advertisements and reception; existing entries age out in this model.',[],{label:'CONFIG'});}
 else throw Error('Unknown action');
 add('decision','S1','Action complete','Inspect a device to see its current neighbor table.',[['Time',s.time+' s']],{label:'DONE'});return {state:s,events};
}
export function neighbors(s,id,proto){return Object.values(s.tables[id]||{}).filter(n=>!proto||n.protocol===proto).map(n=>({...n,remaining:Math.max(0,n.expires-s.time)}));}
export function cli(s,id,proto){return dev(id).label+'# show '+proto.toLowerCase()+' neighbors detail\n'+(neighbors(s,id,proto).map(n=>'Device ID: '+n.name+'\nManagement IP: '+n.ip+'\nLocal Intf: '+n.local+'  Port ID: '+n.remote+'\nCapability: '+n.cap+'  Hold time: '+n.remaining+' sec').join('\n\n')||'No neighbors');}
