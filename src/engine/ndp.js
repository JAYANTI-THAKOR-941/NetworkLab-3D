import {parseIPv6,compressed,asBig,asWords,echoPacket} from './ipv6.js';
export const devices=[{id:'H',label:'New PC',kind:'pc',position:[-3.3,0,2.1],mac:'02:00:00:00:00:a1'},{id:'P1',label:'PC-02',kind:'pc',position:[-1.1,0,2.1],mac:'02:00:00:00:00:b1',local:'fe80::b1',global:'2001:db8:15::b1'},{id:'P2',label:'PC-03',kind:'pc',position:[1.1,0,2.1],mac:'02:00:00:00:00:b2',local:'fe80::b2',global:'2001:db8:15::b2'},{id:'P3',label:'PC-04',kind:'pc',position:[3.3,0,2.1],mac:'02:00:00:00:00:b3',local:'fe80::b3',global:'2001:db8:15::b3'},{id:'S',label:'Access switch',kind:'switch',position:[0,0,0]},{id:'R',label:'IPv6 router',kind:'router',position:[0,0,-2.3],mac:'02:00:00:00:00:01',local:'fe80::1',global:'2001:db8:15::1'}];
export const topology={type:'LAN',mode:'ndp',nodes:devices,links:devices.filter(d=>d.id!=='S').map(d=>({id:d.id+'-S',a:d.id,b:'S'})),sites:[]};
const get=id=>devices.find(d=>d.id===id);
const bytes=ip=>parseIPv6(ip).flatMap(n=>[n>>8,n&255]);
const macBytes=mac=>mac.split(':').map(n=>parseInt(n,16));
const option=(type,mac)=>[type,1,...macBytes(mac)];
const u32=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
function checksum(b){let sum=0;for(let i=0;i<b.length;i+=2)sum+=(b[i]<<8)|(b[i+1]||0);while(sum>65535)sum=(sum&65535)+(sum>>>16);return (~sum)&65535;}
export function solicitedNode(ip){const n=asBig(parseIPv6(ip));return compressed(asWords(asBig(parseIPv6('ff02::1:ff00:0'))|(n&0xffffffn)));}
export function multicastMAC(ip){return '33:33:'+bytes(ip).slice(-4).map(n=>n.toString(16).padStart(2,'0')).join(':');}
export function ndPacket(type,source,dest,{target,mac,autonomous=true,lifetime=1800,dad=false,router=false}={}){
 let body;
 if(type===133)body=[0,0,0,0,...(mac?option(1,mac):[])];
 else if(type===134)body=[64,0,lifetime>>8,lifetime&255,...u32(0),...u32(0),...(mac?option(1,mac):[]),3,4,64,autonomous?0xc0:0x80,...u32(86400),...u32(14400),...u32(0),...bytes('2001:db8:15::')];
 else if(type===135)body=[0,0,0,0,...bytes(target),...(mac?option(1,mac):[])];
 else if(type===136)body=[(router?0x80:0)|(dad?0:0x40)|0x20,0,0,0,...bytes(target),...(mac?option(2,mac):[])];
 else throw Error('Unknown NDP message');
 const icmp=Uint8Array.from([type,0,0,0,...body]),s=bytes(source),d=bytes(dest),pseudo=[...s,...d,...u32(icmp.length),0,0,0,58],cs=checksum([...pseudo,...icmp]);icmp[2]=cs>>8;icmp[3]=cs&255;
 const header=Uint8Array.from([0x60,0,0,0,icmp.length>>8,icmp.length&255,58,255,...s,...d]);return {header,icmp,valid:checksum([...pseudo,...icmp])===0,type,source,dest};
}
export const scenarios={normal:'Normal SLAAC',silent:'Router advertisements unavailable',noauto:'RA autonomous flag off',nogateway:'RA router lifetime zero',dupLocal:'Duplicate link-local address',dupGlobal:'Duplicate SLAAC address'};
export function ndpJourney({scenario='normal',peer='P1'}={}){
 if(!scenarios[scenario]||!['P1','P2','P3'].includes(peer))throw Error('Invalid lab selection');
 const h=get('H'),r=get('R'),p=get(peer),events=[],messages=[],state={local:'Not assigned',global:'Not assigned',route:'None',prefix:'None',neighbors:{},status:'Starting'},local='fe80::a1',global='2001:db8:15::a1';
 const snapshot=()=>({...state,neighbors:{...state.neighbors}});
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:snapshot(),...extra});
 function transfer(from,recipients,title,detail,packet,label,destinationMAC){
  const capture={title,packet,label,destinationMAC,number:messages.length+1};messages.push(capture);
  const fields=[['IPv6 source',packet.source],['IPv6 destination',packet.dest],['Ethernet destination',destinationMAC],['ICMPv6 type',packet.type??packet.icmp[0]],['Hop Limit',packet.header[7]],['Checksum',packet.valid?'PASS':'FAIL']];
  add('link',from,title,detail,fields,{to:'S',edge:from+'-S',label,capture});
  add('link','S',label+' · switch forwarding',recipients.length>1?'Teaching model without multicast snooping: switch floods multicast within this LAN. NICs process only subscribed multicast groups.':'Switch forwards toward selected recipient.',fields,{to:recipients[0],targets:recipients,edge:recipients[0]+'-S',edges:recipients.map(x=>x+'-S'),label,capture});
 }
 const allExcept=id=>devices.filter(d=>d.id!=='S'&&d.id!==id).map(d=>d.id);
 function dad(target,isLocal){
  state[isLocal?'local':'global']=target+' (tentative)';
  add('decision','H','Create tentative '+(isLocal?'link-local':'SLAAC')+' address','Host interface identifier a1 is a fixed teaching example, not a mandatory MAC-derived IID.',[['Tentative address',target],['State','Tentative']],{label:'DAD'});
  const dest=solicitedNode(target);
  transfer('H',allExcept('H'),'DAD · Neighbor Solicitation','Source ::, solicited-node multicast destination, no source link-layer option. Wait for evidence of a duplicate.',ndPacket(135,'::',dest,{target}),'DAD NS',multicastMAC(dest));
  if(scenario===(isLocal?'dupLocal':'dupGlobal')){
   transfer(peer,allExcept(peer),'Duplicate owner · Neighbor Advertisement','Existing peer is configured with the same target address for this fault. DAD response uses all-nodes multicast and Solicited flag 0.',ndPacket(136,target,'ff02::1',{target,mac:p.mac,dad:true}),'DAD NA',multicastMAC('ff02::1'));
   state[isLocal?'local':'global']='Duplicate — rejected';state.status='DAD failed';add('error','H','Duplicate address detected','Tentative address must not be assigned. This lab stops the failed configuration attempt.',[['Target',target]],{label:'STOP'});return false;
  }
  state[isLocal?'local':'global']=target;add('decision','H','DAD completes · address assigned','No conflicting NS/NA observed during illustrative DAD wait. Address becomes usable.',[['Assigned address',target]],{label:'DAD OK'});return true;
 }
 const finish=()=>({events,messages,final:snapshot(),success:state.status==='Local ping complete'});
 add('decision','H','Connect new computer','NIC comes up; initialize IPv6 interface. Other PCs and router are already configured.',[['MAC',h.mac],['IPv6','Not yet configured']],{label:'LINK UP'});
 if(!dad(local,true))return finish();
 transfer('H',allExcept('H'),'Router Solicitation (RS)','Host requests router information using all-routers multicast ff02::2. Source link-local address is now assigned.',ndPacket(133,local,'ff02::2',{mac:h.mac}),'RS',multicastMAC('ff02::2'));
 if(scenario==='silent'){state.status='RA unavailable · link-local only';add('error','H','No Router Advertisement received','After conceptual solicitation timeout, no SLAAC prefix or default route is learned. Link-local can still be used.',[['Link-local',local]],{label:'TIMEOUT'});return finish();}
 const autonomous=scenario!=='noauto',lifetime=scenario==='nogateway'?0:1800;
 transfer('R',allExcept('R'),'Router Advertisement (RA)','Router announces prefix information and router lifetime. Prefix A flag controls SLAAC; L flag indicates on-link prefix.',ndPacket(134,r.local,'ff02::1',{mac:r.mac,autonomous,lifetime}),'RA',multicastMAC('ff02::1'));
 state.prefix='2001:db8:15::/64 (on-link)';state.route=lifetime?'::/0 via fe80::1':'None (router lifetime 0)';state.neighbors[r.local]=r.mac+' · STALE';
 add('decision','H','Process router advertisement','Learn on-link prefix and router link-layer address. Default router eligibility is independent of the A flag.',[['Prefix','2001:db8:15::/64'],['A flag',autonomous?'1':'0'],['L flag','1'],['Router lifetime',lifetime+' s'],['Default route',state.route]],{label:'RA'});
 if(!autonomous){state.status='SLAAC unavailable · A=0';add('decision','H','Autonomous configuration disabled','RA can still establish on-link prefix/default route, but A=0 prevents forming a SLAAC address from this prefix.',[['Global address','Not assigned']],{label:'A=0'});return finish();}
 if(!dad(global,false))return finish();
 const target=p.global,dest=solicitedNode(target);
 transfer('H',allExcept('H'),'Neighbor Solicitation (NS)','Host resolves target on-link IPv6 address to its MAC. Unlike DAD, source address is assigned and SLLA option is included.',ndPacket(135,global,dest,{target,mac:h.mac}),'NS',multicastMAC(dest));
 transfer(peer,['H'],'Neighbor Advertisement (NA)','Target replies unicast with its link-layer address. Solicited flag set; receiver can mark neighbor reachable.',ndPacket(136,target,global,{target,mac:p.mac}),'NA',h.mac);
 state.neighbors[target]=p.mac+' · REACHABLE';add('decision','H','Neighbor cache updated','IPv6-to-MAC mapping now available. No ARP is used for IPv6.',[['Neighbor',target],['MAC',p.mac]],{label:'CACHE'});
 for(const [from,to,src,dst,reply,mac] of [['H',peer,global,target,false,p.mac],[peer,'H',target,global,true,h.mac]]){const packet={...echoPacket(src,dst,reply),source:src,dest:dst};transfer(from,[to],reply?'ICMPv6 Echo Reply':'ICMPv6 Echo Request','On-link ping uses resolved MAC. The peer learned the sender MAC from its NS source link-layer option (assumed cached). Router not involved.',packet,reply?'REPLY':'PING',mac);}
 state.status='Local ping complete';add('delivered','H','IPv6 configuration and local ping complete',lifetime?'SLAAC address and default route installed. Local peer ping succeeded.':'SLAAC address installed and local ping succeeds, even without a default router.',[['Local ping','Success'],['Default route',state.route]],{label:'SUCCESS'});return finish();
}
