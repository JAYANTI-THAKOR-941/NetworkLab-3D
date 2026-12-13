import {checksum,crc32} from './osi.js';
export const clients=['P1','P2','P3','P4'],privateIP=p=>'192.168.46.'+(10+Number(p.slice(1))),publicIP='198.51.100.10',serverIP='203.0.113.80';
export const defaults=()=>({mode:'pat',pool:2,ports:4,timeout:60,clock:0,entries:[],enabled:true});
export const topology={type:'MAN',mode:'nat',nodes:[...clients.map((p,i)=>({id:p,label:p+' · '+privateIP(p),kind:'pc',position:[-7+i*2.4,0,3]})),{id:'S',label:'Inside LAN switch',kind:'switch',position:[-3.4,0,0]},{id:'R',label:'NAT gateway',kind:'router',position:[0,0,0]},{id:'I',label:'ISP router',kind:'router',position:[3.5,0,0]},{id:'T',label:'Public server',kind:'server',position:[7,0,0]}],links:[...clients.map(p=>({id:p+'-S',a:p,b:'S'})),...['S-R','R-I','I-T'].map(id=>({id,a:id[0],b:id[2]}))],sites:[]};
const ip=s=>s.split('.').map(Number),mac=s=>s.split(':').map(x=>parseInt(x,16)),join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x))),m=(p)=>'02:00:00:46:00:0'+p.slice(1);
const insideMAC='02:00:00:46:01:01',outsideMAC='02:00:00:46:02:01',ispLeft='02:00:00:46:02:02',ispRight='02:00:00:46:03:01',serverMAC='02:00:00:46:03:02';
export function packet(src,dst,sport,dport,ttl,payload,srcMac,dstMac){
 const udp=new Uint8Array(8+payload.length),u=new DataView(udp.buffer);u.setUint16(0,sport);u.setUint16(2,dport);u.setUint16(4,udp.length);udp.set(payload,8);
 const header=new Uint8Array(20),v=new DataView(header.buffer);header[0]=69;v.setUint16(2,20+udp.length);header[8]=ttl;header[9]=17;header.set(ip(src),12);header.set(ip(dst),16);
 const pseudo=join(header.slice(12,20),[0,17,udp.length>>8,udp.length&255]);u.setUint16(6,checksum(join(pseudo,udp))||65535);v.setUint16(10,checksum(header));
 const body=join(mac(dstMac),mac(srcMac),[8,0],header,udp,new Uint8Array(Math.max(0,46-header.length-udp.length))),fcs=new Uint8Array(4);new DataView(fcs.buffer).setUint32(0,crc32(body),true);
 return {src,dst,sport,dport,ttl,header,udp,frame:join(body,fcs),valid:checksum(header)===0&&checksum(join(pseudo,udp))===0};
}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];let result='';
 s.entries=s.entries.filter(x=>x.expires===null||x.expires>s.clock);
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const finish=r=>{result=r;add(r==='Reply delivered'?'delivered':'decision','R',r,'Simulation action complete.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 if(a.type==='settings'){const n={...s,...a.patch};if(!['static','dynamic','pat'].includes(n.mode)||![1,2,3,4].includes(n.pool)||![1,2,4,8].includes(n.ports)||![30,60,120].includes(n.timeout)||typeof n.enabled!=='boolean')throw Error('Invalid settings');Object.assign(s,n,{entries:[]});if(s.mode==='static'&&s.enabled)s.entries=[{client:'P1',local:privateIP('P1'),global:publicIP,localPort:null,globalPort:null,expires:null}];return finish('Configuration applied; translations reset');}
 if(a.type==='advance'){if(!Number.isInteger(a.seconds)||a.seconds<1||a.seconds>3600)throw Error('Invalid time');s.clock+=a.seconds;s.entries=s.entries.filter(x=>x.expires===null||x.expires>s.clock);return finish('Idle translations expired');}
 if(a.type==='clear'){s.entries=s.entries.filter(x=>x.expires===null);return finish('Dynamic translations cleared');}
 const p=a.client,port=a.port??50000;if(!clients.includes(p)||!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid client or port');
 const payload=Uint8Array.from([78,65,84,Number(p.slice(1))]),reply=Uint8Array.from([79,75,Number(p.slice(1))]);
 function hop(at,to,q,label){const l=topology.links.find(l=>l.a===at&&l.b===to||l.a===to&&l.b===at);captures.push({at,to,label,packet:q});add('link',at,label+' · '+at+' → '+to,'Inspect IP addresses, ports and TTL on this link.',[['Source',q.src+':'+q.sport],['Destination',q.dst+':'+q.dport],['TTL',q.ttl]],{to,edge:l.id,label,packet:q});}
 if(a.type==='inbound'){const q=packet(serverIP,publicIP,9000,port,64,reply,serverMAC,ispRight);hop('T','I',q,'UNSOLICITED');hop('I','R',packet(serverIP,publicIP,9000,port,63,reply,ispLeft,outsideMAC),'INBOUND');const e=s.entries.find(x=>x.global===publicIP&&(x.globalPort===null||x.globalPort===port));if(!s.enabled||!e)return finish('No matching translation');const localPort=e.localPort??port;const back=packet(serverIP,e.local,9000,localPort,62,reply,insideMAC,m(e.client));hop('R','S',back,'DNAT');hop('S',e.client,back,'DELIVER');return finish('Reply delivered');}
 if(a.type!=='send')throw Error('Unsupported action');
 const local=privateIP(p),out=packet(local,serverIP,port,9000,64,payload,m(p),insideMAC);hop(p,'S',out,'UDP');hop('S','R',out,'INSIDE');
 if(!s.enabled)return finish('NAT disabled; private source not routed in lab WAN');
 let entry=s.entries.find(x=>x.client===p&&(s.mode!=='pat'||x.localPort===port));
 if(!entry){
  if(s.mode==='static'){if(p!=='P1')return finish('No static mapping for client');entry={client:p,local,global:publicIP,localPort:null,globalPort:null,expires:null};}
  if(s.mode==='dynamic'){const global=Array.from({length:s.pool},(_,i)=>'198.51.100.'+(10+i)).find(x=>!s.entries.some(e=>e.global===x));if(!global)return finish('Public address pool exhausted');entry={client:p,local,global,localPort:null,globalPort:null,expires:s.clock+s.timeout};}
  if(s.mode==='pat'){const globalPort=Array.from({length:s.ports},(_,i)=>40000+i).find(x=>!s.entries.some(e=>e.globalPort===x));if(!globalPort)return finish('PAT port pool exhausted');entry={client:p,local,global:publicIP,localPort:port,globalPort,expires:s.clock+s.timeout};}
  s.entries.push(entry);
 }
 if(entry.expires!==null)entry.expires=s.clock+s.timeout;
 const externalPort=entry.globalPort??port;
 add('decision','R','Source NAT / PAT','Rewrite inside local address to inside global address. PAT also rewrites source port. Recompute IPv4 and UDP checksums.',[['Before',local+':'+port],['After',entry.global+':'+externalPort]],{label:'SNAT'});
 hop('R','I',packet(entry.global,serverIP,externalPort,9000,63,payload,outsideMAC,ispLeft),'OUTSIDE');hop('I','T',packet(entry.global,serverIP,externalPort,9000,62,payload,ispRight,serverMAC),'FORWARD');
 add('decision','T','Server generates reply','Server sees only the translated source address and port.',[['Reply destination',entry.global+':'+externalPort]],{label:'REPLY'});
 hop('T','I',packet(serverIP,entry.global,9000,externalPort,64,reply,serverMAC,ispRight),'REPLY');hop('I','R',packet(serverIP,entry.global,9000,externalPort,63,reply,ispLeft,outsideMAC),'RETURN');
 add('decision','R','Reverse translation','Match public destination and PAT port, then restore original private destination and client port.',[['Before',entry.global+':'+externalPort],['After',local+':'+port]],{label:'DNAT'});
 const back=packet(serverIP,local,9000,port,62,reply,insideMAC,m(p));hop('R','S',back,'INSIDE');hop('S',p,back,'DELIVER');return finish('Reply delivered');
}
export function reference(s){const base=['configure terminal','interface gi0/0',' ip nat inside','exit','interface gi0/1',' ip nat outside','exit'];if(!s.enabled)return base.concat('end','! NAT disabled').join('\n');if(s.mode==='static')base.push('ip nat inside source static 192.168.46.11 '+publicIP);else{base.push('access-list 1 permit 192.168.46.0 0.0.0.255');if(s.mode==='dynamic')base.push('ip nat pool LAB 198.51.100.10 198.51.100.'+(9+s.pool)+' netmask 255.255.255.0','ip nat inside source list 1 pool LAB');else base.push('ip nat inside source list 1 interface gi0/1 overload');}return base.concat('end','show ip nat translations','show ip nat statistics').join('\n');}
