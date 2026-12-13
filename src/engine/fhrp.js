import {packet} from './icmp.js';
import {crc32} from './osi.js';
export const routers=['R1','R2'],clients=['P1','P2','P3','P4'],vip='192.168.37.254';
export const protocols={hsrp:{name:'HSRP v1',primary:'Active',backup:'Standby',hello:'3 s',hold:'10 s',destination:'224.0.0.2 · UDP 1985'},vrrp:{name:'VRRP v2 (IPv4 legacy)',primary:'Master',backup:'Backup',hello:'1 s',hold:'Master down interval (priority dependent)',destination:'224.0.0.18 · IP protocol 112'},glbp:{name:'GLBP',primary:'AVG',backup:'Standby AVG',hello:'3 s',hold:'10 s',destination:'224.0.0.102 · UDP 3222'}};
const rip=r=>'192.168.37.'+r.slice(1),cip=p=>'192.168.37.'+(10+Number(p.slice(1))),cmac=p=>'02:00:00:37:00:0'+p.slice(1);
const server='172.16.37.10',serverMAC='02:00:00:37:ff:01',wanMAC=r=>'02:00:00:37:aa:0'+r.slice(1);
export const links=[...clients.map(p=>({id:p+'-S',a:p,b:'S'})),...routers.flatMap(r=>[{id:'lan-'+r,a:'S',b:r},{id:'wan-'+r,a:r,b:'W'}]),{id:'W-T',a:'W',b:'T'}];
export function defaults(){return {protocol:'hsrp',priority:{R1:110,R2:100},preempt:{R1:true,R2:true},track:true,decrement:30,lan:{R1:true,R2:true},wan:{R1:true,R2:true},fault:'lan-R1',experiment:'cycle'};}
export function virtualMac(protocol,slot=1){return protocol==='hsrp'?'00:00:0c:07:ac:25':protocol==='vrrp'?'00:00:5e:00:01:25':'00:07:b4:00:25:0'+slot;}
export function effective(c,r){return Math.max(1,c.priority[r]-(c.protocol!=='glbp'&&c.track&&!c.wan[r]?c.decrement:0));}
export function elect(c,previous=null){
 const ranked=routers.filter(r=>c.lan[r]).sort((a,b)=>effective(c,b)-effective(c,a)||b.localeCompare(a));
 const preferred=ranked[0]||null,incumbent=ranked.includes(previous)?previous:null;
 const active=incumbent&&(preferred===incumbent||!c.preempt[preferred]||effective(c,preferred)<=effective(c,incumbent))?incumbent:preferred;
 const standby=ranked.find(r=>r!==active)||null;
 const avfs=ranked.filter(r=>c.protocol==='glbp'&&(!c.track||c.wan[r]));
 const owners={1:avfs.includes('R1')?'R1':avfs[0]||null,2:avfs.includes('R2')?'R2':avfs[0]||null};
 return {active,standby,owners,effective:Object.fromEntries(routers.map(r=>[r,effective(c,r)]))};
}
export function topology(c,e){return {type:'MAN',mode:'fhrp',nodes:[...clients.map((p,i)=>({id:p,label:'PC-'+(i+1),kind:'pc',position:[(i-1.5)*3.4,0,3.2]})),{id:'S',label:'Access switch',kind:'switch',position:[0,0,1.1]},...routers.map((r,i)=>({id:r,label:r+' · '+(!c.lan[r]?'Down':e.active===r?protocols[c.protocol].primary:e.standby===r?protocols[c.protocol].backup:'Listen'),kind:'router',position:[i?3:-3,0,-1.3]})),{id:'W',label:'Server switch',kind:'switch',position:[0,0,-3.5]},{id:'T',label:'Remote server',kind:'server',position:[6,0,-3.5]}],links:links.map(l=>({...l,down:l.id.startsWith('lan-')?!c.lan[l.id.slice(4)]:l.id.startsWith('wan-')?!c.wan[l.id.slice(4)]:false})),sites:[]};}
const bytes=s=>s.split(':').map(x=>parseInt(x,16)),ipbytes=s=>s.split('.').map(Number);
function frame(src,dst,type,payload){const body=Uint8Array.from([...bytes(dst),...bytes(src),type>>8,type&255,...payload,...Array(Math.max(0,46-payload.length)).fill(0)]),raw=new Uint8Array(body.length+4);raw.set(body);new DataView(raw.buffer).setUint32(body.length,crc32(body),true);return {raw,valid:crc32(raw.slice(0,-4))===new DataView(raw.buffer).getUint32(raw.length-4,true)};}
export function arp(p,mac,reply=false){const body=Uint8Array.from([0,1,8,0,6,4,0,reply?2:1,...bytes(reply?mac:cmac(p)),...ipbytes(reply?vip:cip(p)),...bytes(reply?cmac(p):'00:00:00:00:00:00'),...ipbytes(reply?cip(p):vip)]);return frame(reply?mac:cmac(p),reply?cmac(p):'ff:ff:ff:ff:ff:ff',0x0806,body);}
export function journey(c){
 const events=[],results=[],cache={};let previous=null;
 const stages=[{name:'Initial election',config:c}];
 if(c.experiment==='cycle'){const [kind,r]=c.fault.split('-');stages.push({name:'Failure',config:{...c,[kind]:{...c[kind],[r]:false}}},{name:'Restoration',config:c});}
 stages.forEach(({name,config:s},stage)=>{
  const e=elect(s,previous),old=previous;previous=e.active;
  const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,stage,config:s,election:e,cache:{...cache},...extra});
  add('decision','S',name,'Converged election snapshot; role changes are immediate in the teaching model.',[['Old leader',old||'None'],['New leader',e.active||'None'],['Backup',e.standby||'None']],{label:'ELECTION'});
  for(const r of routers.filter(r=>s.lan[r]&&(s.protocol!=='vrrp'||r===e.active))){
   add('link',r,protocols[s.protocol].name+' · control advertisement','Conceptual control message; peer roles and timers are illustrated, not encoded or executed in real time.',[['Priority',e.effective[r]],['Destination',protocols[s.protocol].destination]],{to:'S',edge:'lan-'+r,label:'CONTROL'});
   const peer=routers.find(p=>p!==r&&s.lan[p]);if(peer)add('link','S','Control message received by '+peer,'Shared LAN delivers the control message.',[],{to:peer,edge:'lan-'+peer,label:'CONTROL'});
  }
  if(old!==e.active&&e.active)add('decision',e.active,'Virtual gateway ownership changed','The new leader takes ownership of the virtual IP/MAC. Conceptual gratuitous ARP / switch relearning updates forwarding. Hosts retain the same gateway IP.',[['Virtual IP',vip]],{label:'TAKEOVER'});
  if(s.protocol==='glbp')add('decision',e.active||'S','AVG / AVF assignment','AVG answers ARP with different virtual MACs; each virtual forwarder slot can be taken over by another router. Tracking is represented as a simple eligibility threshold.',[['Slot 1 owner',e.owners[1]||'None'],['Slot 2 owner',e.owners[2]||'None']],{label:'AVF'});
  let delivered=0;const outcomes=[];
  for(const [i,p] of clients.entries()){
   const slot=s.protocol==='glbp'?i%2+1:1,mac=virtualMac(s.protocol,slot),owner=s.protocol==='glbp'?e.owners[slot]:e.active;
   if(!cache[p]&&e.active){
    const req=arp(p,mac),resp=arp(p,mac,true);
    add('link',p,'ARP request · '+vip,'Host resolves the virtual default gateway.',[['Target IP',vip]],{to:'S',edge:p+'-S',label:'ARP REQ',frame:req});
    const targets=routers.filter(r=>s.lan[r]);if(targets.length)add('link','S','Broadcast ARP to routers','Only the elected gateway/AVG responds in the modeled group.',[],{to:targets[0],targets,edges:targets.map(r=>'lan-'+r),label:'ARP REQ',frame:req});
    add('link',e.active,'Virtual gateway ARP reply','ARP reply advertises virtual MAC, not the physical router MAC.',[['Virtual MAC',mac]],{to:'S',edge:'lan-'+e.active,label:'ARP REPLY',frame:resp});
    cache[p]=mac;add('link','S','Host learns virtual MAC','Cache persists through the failure and restoration stages.',[],{to:p,edge:p+'-S',label:'ARP REPLY',frame:resp});
   }
   const result=!!owner&&s.lan[owner]&&s.wan[owner]&&!!cache[p];outcomes.push({client:p,owner,mac,success:result});
   if(!owner||!cache[p]){add('error',p,'No virtual gateway available','No active forwarder owns the required virtual MAC.',[],{label:'DROP'});continue;}
   const path=[p,'S',owner,'W','T'];
   function transfer(route,reply){let ttl=64;for(let k=0;k<route.length-1;k++){
    const a=route[k],b=route[k+1],l=links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
    if(a===owner){if(!s.wan[owner]&&!reply){add('error',owner,'Upstream path unavailable','Gateway remains active but cannot reach server. Enable tracking and peer preemption to compare.',[],{label:'DROP'});return false;}ttl--;}
    const q=packet(reply?server:cip(p),reply?cip(p):server,ttl,i+1,32,{reply});
    const eth=reply?(k<2?frame(serverMAC,wanMAC(owner),0x0800,q.raw):frame(mac,cmac(p),0x0800,q.raw)):(k<2?frame(cmac(p),mac,0x0800,q.raw):frame(wanMAC(owner),serverMAC,0x0800,q.raw));
    add('link',a,(reply?'Echo reply':'Echo request')+' · '+a+' → '+b,'Same IP endpoints; gateway rewrites Ethernet header and decrements TTL. Return route is fixed via the selected forwarder.',[['TTL',ttl],['Gateway MAC',mac]],{to:b,edge:l.id,label:reply?'REPLY':'PING',packet:q,frame:eth});
   }return true;}
   if(transfer(path,false)&&transfer([...path].reverse(),true)){delivered++;add('delivered',p,'Ping successful','Echo reply received through virtual gateway.',[],{label:'RX'});}
  }
  add(delivered===clients.length?'delivered':'decision','S','Stage result','Compare client connectivity across the three stages.',[['Delivered',delivered+'/'+clients.length]],{label:'RESULT'});
  results.push({name,election:e,delivered,outcomes});
 });
 return {events,results};
}
export function reference(c,r){const p=c.protocol,n=37,cmd=p==='hsrp'?'standby':p==='vrrp'?'vrrp':'glbp';return ['configure terminal','interface gi0/0',' ip address '+rip(r)+' 255.255.255.0',...(p==='hsrp'?[' standby version 1']:[]),' '+cmd+' '+n+' ip '+vip,' '+cmd+' '+n+' priority '+c.priority[r],c.preempt[r]?' '+cmd+' '+n+' preempt':' no '+cmd+' '+n+' preempt','end','show '+(p==='hsrp'?'standby':p)].join('\n');}
