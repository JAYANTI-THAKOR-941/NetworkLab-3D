import {mediaJourney,mediaProfiles} from './media.js';
export const campusHosts=[
 {id:'A1',label:'Lab PC 1',site:'A',ip:'192.168.1.10',port:1},
 {id:'A2',label:'Lab PC 2',site:'A',ip:'192.168.1.11',port:2},
 {id:'A3',label:'Lab PC 3',site:'A',ip:'192.168.1.12',port:3},
 {id:'B1',label:'Office PC 1',site:'B',ip:'192.168.1.20',port:1},
 {id:'B2',label:'Office PC 2',site:'B',ip:'192.168.1.21',port:2},
 {id:'B3',label:'Office PC 3',site:'B',ip:'192.168.1.22',port:3}
];
export const campusLinks=[...campusHosts.map(h=>({id:h.id+'-SW',a:h.id,b:'SW'+h.site,label:h.label+' → SW-'+h.site+' Gi0/'+h.port})),{id:'uplink',a:'SWA',b:'SWB',label:'SW-A ↔ SW-B uplink'}];
export function campusJourney(mode,message,options={}){
 const {accessFault='',...linkOptions}=options;
 // Reuse the exact frame endpoint pair from the packet engine; other hosts are background traffic-free devices.
 const base=mediaJourney(mode,message,linkOptions),p=mediaProfiles[mode],events=[];
 const add=(title,detail,fields=[],phase='prepare',extra={})=>events.push({title,detail,fields,phase,...extra});
 const finish=(success,received=null,rx=null)=>({...base,events,success,received,rx,activePath:['A1','SWA','SWB','B1']});
 const stop=(at,link,title)=>add(title,'Selected access cable disconnected hai. Is link par frame transfer nahi hota; baaki connected devices aur uplink independently available hain.',[['Failed link',campusLinks.find(l=>l.id===link).label],['Result','No delivery']],'error',{at,link});
 add('Lab PC 1 prepares Ethernet frame',base.events[0].detail,[...base.events[0].fields,['Source IP','192.168.1.10'],['Destination IP','192.168.1.20']],'prepare',{at:'A1'});
 if(accessFault==='A1-SW'){stop('A1','A1-SW','Sender patch cable disconnected');return finish(false);}
 add('Lab PC 1 → SW-A · copper access','PC NIC electrical signal ko Cat 6 patch cable se switch ke Gi0/1 port tak transmit karta hai.',[['Medium','1000BASE-T · Cat 6'],['Access length','5 m (example)'],['Frame bytes',base.packet.frame.length]],'access',{at:'A1',to:'SWA',link:'A1-SW'});
 add('SW-A validates and forwards','Store-and-forward switch ingress FCS check karta hai. Destination MAC learned maan kar uplink Gi0/24 select karta hai. IP TTL unchanged; no routing.',[['Ingress','Gi0/1'],['Egress','Gi0/24'],['TTL','64 → 64'],['MAC table','Assumed learned']],'switch',{at:'SWA'});
 for(const e of base.events.slice(1)){
  if(e.phase==='delivered')break;
  const at=['decode','verify'].includes(e.phase)||e.phase==='error'&&base.rx?'SWB':'SWA';
  events.push({...e,at,link:'uplink',...(e.phase==='travel'?{to:'SWB'}:{})});
 }
 if(!base.success)return finish(false,null,base.rx);
 add('SW-B forwards to office PC','Receiving switch uplink se recovered Ethernet frame validate karta hai, destination MAC lookup karta hai aur Gi0/1 access port select karta hai.',[['Ingress','Gi0/24'],['Egress','Gi0/1'],['Frame bytes',base.packet.frame.length],['IP TTL','64 (unchanged)']],'switch',{at:'SWB'});
 if(accessFault==='B1-SW'){stop('SWB','B1-SW','Receiver patch cable disconnected');return finish(false,null,base.rx);}
 add('SW-B → Office PC 1 · copper access','Frame copper PHY se electrical symbols mein transmit hota hai. Destination NIC original Ethernet frame recover karti hai.',[['Medium','1000BASE-T · Cat 6'],['Access length','8 m (example)']],'access',{at:'SWB',to:'B1',link:'B1-SW'});
 add('Office PC 1 receives message','Destination NIC FCS validate karti hai, TCP/IP headers process hote hain aur original UTF-8 message application ko milta hai.',[['Message',base.received],['Final TTL','64'],['Delivery','Successful']],'delivered',{at:'B1'});
 return finish(true,base.received,base.rx);
}
