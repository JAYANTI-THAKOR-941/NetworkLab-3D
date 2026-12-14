import {packet} from './nat.js';
import {build,mac} from './dhcp.js';
export const clients=['P1','P2','P3'];
export const servers={D:{ip:'192.168.43.2',gateway:'192.168.43.1',mac:'02:00:00:43:00:fe',label:'Authorized DHCP'},U:{ip:'192.168.43.66',gateway:'192.168.43.66',mac:'02:00:00:43:00:66',label:'Unauthorized DHCP'}};
export const defaults=()=>({enabled:true,protectedVlan:10,vlan:10,trusted:{D:true,U:false},online:{D:true,U:true},clock:0,nextXid:0x58000001,lease:120,leases:{},bindings:{},drops:0,forwarded:0});
export function topology(s){return {type:'MAN',mode:'dhcp-snooping',nodes:[...clients.map((id,i)=>({id,kind:'pc',label:id+' · '+(s.leases[id]?.ip||'No IP'),position:[(i-1)*4,0,3]})),{id:'S',kind:'switch',label:'DHCP snooping switch',position:[0,0,0]},{id:'D',kind:'server',label:'Authorized DHCP',position:[-5,0,-3]},{id:'U',kind:'server',label:'Unauthorized DHCP',position:[5,0,-3]}],links:[...clients.map(id=>({id:id+'-S',a:id,b:'S'})),...Object.keys(servers).map(id=>({id:'S-'+id,a:'S',b:id,down:!s.online[id]}))],sites:[]};}
export const active=s=>s.enabled&&s.vlan===s.protectedVlan;
const addr=(id,p)=>'192.168.43.'+((id==='D'?100:200)+clients.indexOf(p));
function make(s,p,type,xid,id='D'){
 const reply=['OFFER','ACK'].includes(type),server=servers[id],q=build(s,p,type,xid,{offered:reply?addr(id,p):undefined,requested:type==='REQUEST'?addr(id,p):undefined,serverId:type==='REQUEST'});
 const payload=q.payload.slice();
 for(let i=240;i<payload.length;){const k=payload[i++];if(k===255)break;if(k===0)continue;const n=payload[i++];if(n===4&&(k===54||k===3)){payload.set((k===54?server.ip:server.gateway).split('.').map(Number),i);}i+=n;}
 return {...packet(reply?server.ip:'0.0.0.0','255.255.255.255',reply?67:68,reply?68:67,64,payload,reply?server.mac:mac(p),'ff:ff:ff:ff:ff:ff'),payload};
}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[],p=a.client||'P1';if(!clients.includes(p))throw Error('Invalid client');
 const prune=()=>{for(const table of [s.leases,s.bindings])for(const k of Object.keys(table))if(table[k].expires<=s.clock)delete table[k];};prune();
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const end=result=>{add('decision','S',result,'Action complete in simulated VLAN.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 if(a.type==='settings'){
 if(a.key==='enabled'&&typeof a.value==='boolean')s.enabled=a.value;
 else if(['vlan','protectedVlan'].includes(a.key)&&[10,20].includes(a.value))s[a.key]=a.value;
 else if(['trusted','online'].includes(a.key)&&servers[a.server]&&typeof a.value==='boolean')s[a.key][a.server]=a.value;
 else throw Error('Invalid setting');
 if(!active(s)||a.key==='vlan'||a.key==='protectedVlan')s.bindings={};return end('Settings updated');
 }
 if(a.type==='advance'){s.clock+=60;prune();return end('Advanced 60 seconds');}
 if(a.type==='release'){delete s.leases[p];delete s.bindings[p];return end('Client lease and binding cleared (lab reset)');}
 if(a.type!=='discover')throw Error('Invalid operation');
 if(s.leases[p])return end('Release existing lease before new discovery');
 const xid=s.nextXid++;
 function clientWire(type,id='D'){const q=make(s,p,type,xid,id);captures.push({type,from:p,packet:q,drop:false});add('link',p,type+' → switch','Client message on untrusted access port is permitted.',[['UDP','68 → 67'],['VLAN',s.vlan]],{to:'S',edge:p+'-S',label:type,packet:q});const targets=Object.keys(servers).filter(id=>s.online[id]);if(targets.length)add('link','S','Forward '+type,'Broadcast toward DHCP server ports.',[],{targets,edges:targets.map(id=>'S-'+id),label:type,packet:q});}
 function serverWire(type,id){const q=make(s,p,type,xid,id),drop=active(s)&&!s.trusted[id];captures.push({type,from:id,packet:q,drop});add('link',id,type+' from '+servers[id].label,'Server-to-client DHCP message reaches switch ingress.',[['Ingress',id],['UDP','67 → 68'],['Trusted',s.trusted[id]?'Yes':'No']],{to:'S',edge:'S-'+id,label:type,packet:q});
 if(drop){s.drops++;add('error','S','DROP '+type,'Snooping rejects server replies received on an untrusted port in the protected VLAN.',[],{label:'DROP',packet:q});return false;}
 s.forwarded++;add('link','S','Forward '+type,'Server reply permitted; broadcast delivery is illustrated toward the requesting client only.',[],{to:p,edge:p+'-S',label:type,packet:q});return true;}
 clientWire('DISCOVER');const offers=[];
 for(const id of ['U','D'])if(s.online[id]&&serverWire('OFFER',id))offers.push(id);
 if(!offers.length)return end('No accepted DHCP offer');
 const chosen=offers[0];add('decision',p,'Select first accepted offer','The model sends the unauthorized offer first to demonstrate the defensive decision; real client selection varies.',[['Server',servers[chosen].ip],['Offered IP',addr(chosen,p)]],{label:'SELECT'});
 clientWire('REQUEST',chosen);if(!serverWire('ACK',chosen))return end('ACK blocked');
 const lease={ip:addr(chosen,p),mac:mac(p),vlan:s.vlan,port:p,server:chosen,gateway:servers[chosen].gateway,expires:s.clock+s.lease};s.leases[p]=lease;
 if(active(s)&&s.trusted[chosen]){s.bindings[p]={...lease};add('decision','S','Learn DHCP snooping binding','Trusted server ACK establishes IP/MAC/VLAN/port/lease association for the untrusted client port.',[['IP',lease.ip],['MAC',lease.mac],['Port',p],['Lease',s.lease+' s']],{label:'BINDING'});}
 add('delivered',p,'Client configured','Client installs selected IP and gateway.',[['IP',lease.ip],['Gateway',lease.gateway]],{label:'BOUND'});return end(chosen==='D'?'Authorized lease acquired':'Unauthorized lease acquired');
}
