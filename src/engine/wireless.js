import {checksum,crc32} from './osi.js';
import {packet} from './nat.js';
export const clients=['L','P','M'],ssid='Prakshal-Lab',bssid='02:00:00:52:00:a1',serverMAC='02:00:00:52:00:fe';
export const mac=id=>'02:00:00:52:00:0'+(clients.indexOf(id)+1);
export const ip=id=>'192.168.52.'+(11+clients.indexOf(id));
export const defaults=()=>({online:true,channel:6,advertise:true,limit:3,stations:Object.fromEntries(clients.map((id,i)=>[id,{distance:[5,12,20][i],walls:0,associated:false,sequence:0}]))});
export function signal(s,id){const d=s.stations[id];return Math.round(-35-20*Math.log10(Math.max(1,d.distance))-8*d.walls);}
export const reachable=(s,id)=>s.online&&signal(s,id)>=-82;
export function topology(s){return {type:'MAN',mode:'wireless',nodes:[{id:'A',label:'AP · '+ssid,kind:'ap',position:[-1,0,0],coverage:4.5},...clients.map((id,i)=>{const d=s.stations[id].distance,r=1.7+d/10,angle=[2.5,1.57,.58][i];return {id,label:['Laptop','Phone','Tablet'][i]+' · '+signal(s,id)+' dBm',kind:['laptop','phone','tablet'][i],position:[-1+r*Math.cos(angle),0,r*Math.sin(angle)]}}),{id:'S',label:'LAN switch',kind:'switch',position:[3.5,0,-1.8]},{id:'T',label:'Wired server',kind:'server',position:[7,0,-1.8]}],links:[...clients.map(id=>({id:'A-'+id,a:'A',b:id,wireless:true,down:!reachable(s,id)})),{id:'A-S',a:'A',b:'S'},{id:'S-T',a:'S',b:'T'}],sites:[]};}
const join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x))),mb=s=>s.split(':').map(x=>parseInt(x,16)),le16=n=>[n&255,n>>8&255],broadcast='ff:ff:ff:ff:ff:ff';
const ascii=s=>Array.from(s,c=>c.charCodeAt(0)),ie=(id,b)=>[id,b.length,...b];
function fcs(b){const tail=new Uint8Array(4);new DataView(tail.buffer).setUint32(0,crc32(b),true);return join(b,tail);}
const rates=ie(1,[0x82,0x84,0x8b,0x96]);
export function management(type,id,s,seq=0,status=0){
 const codes={Beacon:0x80,'Probe Request':0x40,'Probe Response':0x50,'Authentication Request':0xb0,'Authentication Response':0xb0,'Association Request':0x00,'Association Response':0x10,Disassociation:0xa0};
 const ap=['Beacon','Probe Response','Authentication Response','Association Response'].includes(type),to=type==='Beacon'||type==='Probe Request'?broadcast:ap?mac(id):bssid,from=ap?bssid:mac(id),bss=type==='Probe Request'?broadcast:bssid;
 let body=[];const network=ie(0,ascii(type==='Beacon'&&!s.advertise?'':ssid)),channel=ie(3,[s.channel]);
 if(type==='Beacon'||type==='Probe Response')body=[...Array(8).fill(0),100,0,1,0,...network,...rates,...channel];
 else if(type==='Probe Request')body=[...network,...rates];
 else if(type.startsWith('Authentication'))body=[0,0,...le16(ap?2:1),...le16(status)];
 else if(type==='Association Request')body=[1,0,10,0,...network,...rates];
 else if(type==='Association Response')body=[1,0,...le16(status),...le16(status?0:0xc001+clients.indexOf(id)),...rates];
 else body=[8,0];
 return fcs(join([codes[type],0,0,0],mb(to),mb(from),mb(bss),le16((seq&4095)<<4),body));
}
export function dataFrame(id,q,reverse=false,seq=0){const a1=reverse?mac(id):bssid,a2=reverse?bssid:mac(id),a3=serverMAC;return fcs(join([8,reverse?2:1,0,0],mb(a1),mb(a2),mb(a3),le16((seq&4095)<<4),[0xaa,0xaa,3,0,0,0,8,0],q.header,q.udp));}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[],id=a.client||'L';if(!clients.includes(id))throw Error('Select a client');const d=s.stations[id];
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const finish=result=>{add('decision',id,result,'Action completed in the simulated WLAN.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 function air(type,reverse=false,status=0){const bytes=management(type,id,s,d.sequence++,status);captures.push({type,medium:'802.11',bytes});add('link',reverse?'A':id,type,'Illustrative IEEE 802.11 management frame with MAC addresses and FCS.',[['SSID',ssid],['BSSID',bssid],['Status',status]],{to:reverse?id:'A',edge:'A-'+id,label:type,bytes});}
 if(a.type==='settings'){if(a.key==='distance'&&[2,5,12,20,40,80].includes(a.value))d.distance=a.value;else if(a.key==='walls'&&[0,1,2,3].includes(a.value))d.walls=a.value;else if(a.key==='channel'&&[1,6,11].includes(a.value))s.channel=a.value;else if(a.key==='limit'&&[1,2,3].includes(a.value))s.limit=a.value;else if(['online','advertise'].includes(a.key)&&typeof a.value==='boolean')s[a.key]=a.value;else throw Error('Invalid settings');for(const p of clients)if(!reachable(s,p)||a.key==='channel')s.stations[p].associated=false;return finish('Settings updated');}
 if(a.type==='disconnect'){if(d.associated&&reachable(s,id))air('Disassociation');d.associated=false;return finish('Disconnected');}
 if(!reachable(s,id)){d.associated=false;add('error',id,'AP unreachable','Signal below modeled threshold or AP offline.',[['RSSI',signal(s,id)+' dBm']],{label:'NO SIGNAL'});return finish('No wireless connection');}
 if(a.type==='scan'||a.type==='connect'){
  if(s.advertise)air('Beacon',true);air('Probe Request');air('Probe Response',true);
  add('decision',id,'Network discovered','Directed probe requests can find this known SSID even when the beacon SSID is omitted.',[['SSID',ssid],['BSSID',bssid],['Channel',s.channel],['RSSI',signal(s,id)+' dBm']],{label:'SCAN'});
  if(a.type==='scan')return finish('Scan complete');if(d.associated)return finish('Already associated');
  air('Authentication Request');air('Authentication Response',true);
  add('decision',id,'Open System authentication','This legacy open WLAN exchange does not establish encryption or verify a password.',[],{label:'AUTH'});
  air('Association Request');const full=clients.filter(p=>s.stations[p].associated).length>=s.limit;air('Association Response',true,full?17:0);if(full)return finish('Association rejected: AP capacity');
  d.associated=true;add('delivered',id,'Associated with AP','Static demonstration IP is usable after association; DHCP and WPA are separate labs.',[['IP',ip(id)],['BSSID',bssid]],{label:'CONNECTED'});return finish('Associated');
 }
 if(a.type!=='send')throw Error('Unsupported action');if(!d.associated)return finish('Associate before sending data');
 const payload=Uint8Array.from([87,76,65,78,clients.indexOf(id)+1]),reply=Uint8Array.from([79,75]);const src=ip(id),dst='192.168.52.100';
 for(const reverse of [false,true]){
 const q=packet(reverse?dst:src,reverse?src:dst,reverse?9000:49152,reverse?49152:9000,64,reverse?reply:payload,reverse?serverMAC:mac(id),reverse?mac(id):serverMAC);
 const airBytes=dataFrame(id,q,reverse,d.sequence++),path=reverse?['T','S','A',id]:[id,'A','S','T'];
 for(let i=0;i<3;i++){const from=path[i],to=path[i+1],wireless=from===id||to===id,bytes=wireless?airBytes:q.frame;captures.push({type:reverse?'Reply':'UDP data',medium:wireless?'802.11':'Ethernet II',bytes,packet:q});add('link',from,(wireless?'Wireless frame':'Ethernet frame')+' · '+from+' → '+to,wireless?'Three-address infrastructure data frame with LLC/SNAP and IP payload.':'AP bridges the same IP datagram to wired Ethernet. TTL is unchanged; no routing occurs.',[['Medium',wireless?'802.11':'Ethernet II'],['TTL',64]],{to,edge:wireless?'A-'+id:from==='S'||to==='S'?(from==='T'||to==='T'?'S-T':'A-S'):'A-S',label:wireless?'WI-FI':'ETHERNET',bytes,packet:q});}
 }return finish('UDP reply delivered');
}
