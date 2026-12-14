import {arpFrame} from './arp.js';
export const hosts={P1:{ip:'192.168.43.100',mac:'02:00:00:43:00:01',label:'Staff PC'},P2:{ip:'192.168.43.101',mac:'02:00:00:43:00:02',label:'Student PC'},P3:{ip:'192.168.43.102',mac:'02:00:00:43:00:03',label:'Guest PC'},R:{ip:'192.168.43.1',mac:'02:00:00:43:00:fe',label:'Gateway'}};
export const ids=Object.keys(hosts);
export const defaults=()=>({enabled:true,vlan:10,protectedVlan:10,clock:0,trusted:{P1:false,P2:false,P3:false,R:true},bindings:Object.fromEntries(ids.filter(id=>id!=='R').map(id=>[id,{...hosts[id],port:id,vlan:10,expires:120}])),cache:{},allowed:0,blocked:0});
export const topology={type:'MAN',mode:'dai',nodes:[...ids.filter(id=>id!=='R').map((id,i)=>({id,kind:'pc',label:hosts[id].label,position:[(i-1)*5,0,3]})),{id:'S',kind:'switch',label:'DAI switch',position:[0,0,0]},{id:'R',kind:'router',label:'Trusted gateway',position:[0,0,-3]}],links:ids.map(id=>({id:'S-'+id,a:'S',b:id})),sites:[]};
export function inspect(s,port,claim){
 if(!s.enabled||s.vlan!==s.protectedVlan)return {permit:true,reason:'Inspection inactive for VLAN'};
 if(s.trusted[port])return {permit:true,reason:'Trusted ingress bypasses inspection'};
 const b=s.bindings[port];
 if(!b||b.expires<=s.clock||b.vlan!==s.vlan)return {permit:false,reason:'No current binding for ingress port and VLAN'};
 if(b.ip!==claim.ip||b.mac!==claim.mac)return {permit:false,reason:'Sender IP/MAC does not match binding'};
 return {permit:true,reason:'Sender IP/MAC/VLAN/port match'};
}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const end=result=>{add('S',result,'Action completed in the simulated VLAN.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 if(a.type==='settings'){if(a.key==='enabled'&&typeof a.value==='boolean')s.enabled=a.value;else if(['vlan','protectedVlan'].includes(a.key)&&[10,20].includes(a.value))s[a.key]=a.value;else if(a.key==='trusted'&&ids.includes(a.port)&&typeof a.value==='boolean')s.trusted[a.port]=a.value;else throw Error('Invalid configuration');return end('Configuration updated');}
 if(a.type==='advance'){s.clock+=60;for(const id of Object.keys(s.bindings))if(s.bindings[id].expires<=s.clock)delete s.bindings[id];return end('Advanced 60 seconds; expired bindings removed');}
 if(a.type==='refresh'){for(const id of ids.filter(id=>id!=='R'))s.bindings[id]={...hosts[id],port:id,vlan:s.vlan,expires:s.clock+120};return end('Synthetic DHCP bindings refreshed');}
 if(a.type==='clear'){s.cache={};return end('ARP observations cleared');}
 if(a.type!=='frame'||!ids.includes(a.port)||!ids.includes(a.target)||a.port===a.target||!['request','reply'].includes(a.op)||!['valid','wrong-ip','wrong-mac'].includes(a.sample))throw Error('Select distinct endpoints and sample');
 const {port,target,op,sample}=a;
 // Invalid samples are fixed synthetic mismatches, not traffic against real devices.
 const claim={...hosts[port]};
 if(sample==='wrong-ip')claim.ip='192.168.43.250';
 if(sample==='wrong-mac')claim.mac='02:00:00:43:00:99';
 const frame=arpFrame(claim,hosts[target],op==='reply'),v=inspect(s,port,claim);
 captures.push({...frame,decision:v.reason,permit:v.permit});
 add(port,'ARP '+op+' arrives at switch','Generated Ethernet/ARP teaching frame.',[['Sender IP',claim.ip],['Sender MAC',claim.mac],['Target IP',hosts[target].ip]],{kind:'link',to:'S',edge:'S-'+port,label:'ARP',frame});
 add('S','Inspect ingress ARP','Compare claimed sender fields against DHCP snooping binding. Requests and replies are inspected in protected VLANs.',[['VLAN',s.vlan],['Ingress',port],['Trusted',s.trusted[port]?'Yes':'No'],['Binding IP',s.bindings[port]?.ip||'None'],['Binding MAC',s.bindings[port]?.mac||'None']],{label:'INSPECT'});
 if(!v.permit){s.blocked++;add('S','DROP · '+v.reason,'Frame is discarded before reaching destination.',[],{kind:'error',label:'DROP',frame});return end('ARP blocked');}
 s.allowed++;add('S','ALLOW · '+v.reason,'Permitted frame is forwarded. Request broadcast remains within modeled VLAN.',[],{label:'ALLOW'});
 const targets=op==='request'?ids.filter(id=>id!==port):[target];
 add('S','Forward ARP '+op,'Forwarding permitted frame to modeled recipients.',[],{kind:'link',targets,edges:targets.map(id=>'S-'+id),to:targets[0],label:'ARP',frame});
 if(op==='reply')s.cache[claim.ip]={mac:claim.mac,receiver:target,verified:sample==='valid'};
 add(target,'Frame received','ARP observation is illustrative; actual host cache acceptance varies.',[],{kind:'delivered',label:'RX'});return end('ARP permitted');
}
