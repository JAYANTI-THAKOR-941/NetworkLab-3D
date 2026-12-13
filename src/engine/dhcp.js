import {checksum,crc32} from './osi.js';
export const clients=['P1','P2','P3','P4','P5'],serverIP='192.168.43.2',gateway='192.168.43.1',dns='192.168.43.53',mask='255.255.255.0';
export const mac=p=>'02:00:00:43:00:0'+p.slice(1);
const serverMAC='02:00:00:43:00:fe',broadcast='255.255.255.255',bmac='ff:ff:ff:ff:ff:ff',zero='0.0.0.0';
export const kinds={DISCOVER:1,OFFER:2,REQUEST:3,DECLINE:4,ACK:5,NAK:6,RELEASE:7};
export const defaults=()=>({clock:0,nextXid:0x43000001,pool:3,lease:120,online:true,leases:{}});
const address=i=>'192.168.43.'+(100+i);
export function topology(s){return {type:'MAN',mode:'dhcp',nodes:[...clients.map((p,i)=>({id:p,label:p+' · '+(s.leases[p]&&!s.leases[p].released?s.leases[p].ip:'Unconfigured'),kind:'pc',position:[(i-2)*3,0,2.8]})),{id:'S',label:'LAN switch',kind:'switch',position:[0,0,0]},{id:'D',label:'DHCP server',kind:'server',position:[0,0,-3]}],links:[...clients.map(p=>({id:p+'-S',a:p,b:'S'})),{id:'S-D',a:'S',b:'D',down:!s.online}],sites:[]};}
const join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x))),ip=s=>s.split('.').map(Number),mb=s=>s.split(':').map(x=>parseInt(x,16)),u32=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255];
export function build(s,p,type,xid,{offered=zero,requested=null,serverId=false,ciaddr=zero,unicast=false}={}){
 const reply=['OFFER','ACK','NAK'].includes(type),body=new Uint8Array(240),v=new DataView(body.buffer);
 body[0]=reply?2:1;body[1]=1;body[2]=6;v.setUint32(4,xid);v.setUint16(10,unicast?0:0x8000);body.set(ip(ciaddr),12);body.set(ip(offered),16);body.set(mb(mac(p)),28);body.set([99,130,83,99],236);
 const opts=[],opt=(n,b)=>opts.push(n,b.length,...b);opt(53,[kinds[type]]);
 if(!reply)opt(61,[1,...mb(mac(p))]);
 if(requested)opt(50,ip(requested));
 if(serverId||reply)opt(54,ip(serverIP));
 if(type==='DISCOVER'||type==='REQUEST')opt(55,[1,3,6,51,58,59]);
 if(type==='OFFER'||type==='ACK'){opt(1,ip(mask));opt(3,ip(gateway));opt(6,ip(dns));opt(51,u32(s.lease));opt(58,u32(Math.floor(s.lease/2)));opt(59,u32(Math.floor(s.lease*7/8)));}
 opts.push(255);const payload=join(body,opts,new Uint8Array(Math.max(0,300-240-opts.length)));
 const src=reply?serverIP:ciaddr,dst=reply?(unicast?ciaddr:broadcast):(unicast?serverIP:broadcast);
 const udp=new Uint8Array(8+payload.length),u=new DataView(udp.buffer);u.setUint16(0,reply?67:68);u.setUint16(2,reply?68:67);u.setUint16(4,udp.length);udp.set(payload,8);
 const header=new Uint8Array(20),h=new DataView(header.buffer);header[0]=69;h.setUint16(2,20+udp.length);header[8]=64;header[9]=17;header.set(ip(src),12);header.set(ip(dst),16);
 const pseudo=join(header.slice(12,20),[0,17,udp.length>>8,udp.length&255]);u.setUint16(6,checksum(join(pseudo,udp))||65535);h.setUint16(10,checksum(header));
 const srcMac=reply?serverMAC:mac(p),dstMac=unicast?(reply?mac(p):serverMAC):bmac;
 const eth=join(mb(dstMac),mb(srcMac),[8,0],header,udp),fcs=new Uint8Array(4);new DataView(fcs.buffer).setUint32(0,crc32(eth),true);const frame=join(eth,fcs);
 return {payload,udp,header,frame,type,xid,src,dst,ciaddr,offered,requested,valid:checksum(header)===0&&checksum(join(pseudo,udp))===0&&crc32(frame.slice(0,-4))===new DataView(frame.buffer).getUint32(frame.length-4,true)};
}
export function operate(previous,action){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];let result='';
 const clean=()=>{for(const p of clients)if(s.leases[p]?.expires<=s.clock)delete s.leases[p];};clean();
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const finish=(status,p='S')=>{result=status;add(status==='Bound'||status==='Renewed'?'delivered':'decision',p,status,'Action completed in the simulated DHCP network.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 if(action.type==='settings'){
  const n={...s,...action.patch};if(!Number.isInteger(n.pool)||n.pool<1||n.pool>10||![60,120,300,600].includes(n.lease)||typeof n.online!=='boolean')throw Error('Invalid DHCP settings');
  if(Object.values(s.leases).some(l=>+l.ip.split('.').at(-1)>=100+n.pool))throw Error('Release active leases outside the new pool before shrinking.');
  s.pool=n.pool;s.lease=n.lease;s.online=n.online;return finish('Settings updated');
 }
 if(action.type==='advance'){if(!Number.isInteger(action.seconds)||action.seconds<1||action.seconds>3600)throw Error('Advance 1–3600 seconds');s.clock+=action.seconds;clean();return finish('Clock advanced');}
 const p=action.client;if(!clients.includes(p))throw Error('Select client');const old=s.leases[p],xid=s.nextXid++;
 function wire(type,options={}){
  const q=build(s,p,type,xid,options),reply=['OFFER','ACK','NAK'].includes(type),from=reply?'D':p,to=reply?p:'D',drop=!s.online;captures.push({type,from,to,packet:q,drop});
  add('link',from,type+' · '+from+' → S','UDP ports '+(reply?'67 → 68':'68 → 67')+'. '+(options.unicast?'Unicast':'Broadcast')+' DHCP message.',[['XID','0x'+xid.toString(16)],['Source IP',q.src],['Destination IP',q.dst],['yiaddr',q.offered]],{to:'S',edge:reply?'S-D':p+'-S',label:type,packet:q});
  if(drop){add('error','S','DHCP server unavailable','Client broadcast reaches local switch, but server is disconnected.',[],{label:'DROP',packet:q});return false;}
  const targets=options.unicast?[to]:reply?clients:[...clients.filter(x=>x!==p),'D'];
  add('link','S',type+' · switch '+(options.unicast?'unicast':'broadcast'),'Other clients ignore transactions not matching their client identity and XID.',[],{to,targets,edges:targets.map(x=>x==='D'?'S-D':x+'-S'),label:type,packet:q});return true;
 }
 const bind=(addr,status)=>{s.leases[p]={ip:addr,start:s.clock,expires:s.clock+s.lease,t1:s.clock+Math.floor(s.lease/2),t2:s.clock+Math.floor(s.lease*7/8)};add('delivered',p,'Client configured','Subnet mask, default gateway, DNS and lease timers installed.',[['IP',addr],['Mask',mask],['Gateway',gateway],['DNS',dns]],{label:'BOUND'});return finish(status,p);};
 if(action.type==='release'){if(!old)return finish('No active lease',p);const ok=wire('RELEASE',{ciaddr:old.ip,serverId:true,unicast:true});if(ok)delete s.leases[p];else {old.released=true;}return finish(ok?'Lease released':'Release not received; server lease retained',p);}
 if(action.type==='renew'){
  if(!old||old.released)return finish('No active client lease; use DORA',p);
  const rebinding=s.clock>=old.t2;
  if(s.clock<old.t1)return finish('T1 not reached; advance simulated clock',p);
  add('decision',p,rebinding?'REBINDING at T2':'RENEWING at T1','Client retains address until expiration. At T2 request is broadcast; at T1 it is unicast to original server.',[['IP',old.ip]],{label:rebinding?'T2':'T1'});
  if(!wire('REQUEST',{ciaddr:old.ip,unicast:!rebinding}))return finish('No renewal reply; lease retained until expiry',p);
  wire('ACK',{ciaddr:old.ip,offered:old.ip,unicast:!rebinding});return bind(old.ip,'Renewed');
 }
 if(action.type!=='discover'&&action.type!=='nak')throw Error('Unsupported action');
 if(old)return finish('Existing server lease; renew, release or wait for expiry',p);
 if(!wire('DISCOVER'))return finish('No DHCP offer; client remains unconfigured',p);
 const used=new Set(Object.values(s.leases).map(l=>l.ip)),addr=Array.from({length:s.pool},(_,i)=>address(i)).find(a=>!used.has(a));
 if(!addr){add('error','D','Address pool exhausted','No free address to offer. Existing leases are not reassigned.',[],{label:'POOL FULL'});return finish('No free address',p);}
 wire('OFFER',{offered:addr});
 const requested=action.type==='nak'?'192.168.44.100':addr;
 wire('REQUEST',{requested,serverId:true});
 if(action.type==='nak'){wire('NAK');return finish('NAK: invalid requested subnet',p);}
 wire('ACK',{offered:addr});return bind(addr,'Bound');
}
export function leaseStatus(s,p){const l=s.leases[p];return !l?'INIT':l.released?'Released locally':s.clock>=l.t2?'REBINDING due':s.clock>=l.t1?'RENEWING due':'BOUND';}
