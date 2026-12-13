import {crc32} from './osi.js';
export const members=[1,2,3].map(n=>({id:'L'+n,port:'Gi0/'+n,via:[[-2,0,(n-2)*1.35],[2,0,(n-2)*1.35]]}));
export const hosts=['A','B'].flatMap((side,s)=>[1,2,3].map((n,i)=>({id:side+n,label:'PC-'+side+n,kind:'pc',ip:'192.168.10.'+(10+s*10+n),mac:'02:00:00:27:0'+(s+1)+':0'+n,position:[s===0?-7:7,0,(i-1)*2.5]})));
export const modes=['active','passive','on'];
export function defaults(){return {left:'active',right:'passive',down:[],mismatch:[],rate:1000,minLinks:1,hash:'ip'};}
export function negotiate(c){
 const lacp=c.left!=='on'&&c.right!=='on'&&(c.left==='active'||c.right==='active'),staticBundle=c.left==='on'&&c.right==='on',compatible=lacp||staticBundle;
 const rows=members.map(m=>({...m,status:c.down.includes(m.id)?'Down':c.mismatch.includes(m.id)?'Suspended':!compatible?'Not bundled':'Bundled'}));
 const eligible=rows.filter(m=>m.status==='Bundled').map(m=>m.id),up=eligible.length>=c.minLinks&&eligible.length>0,active=up?eligible:[];
 return {rows,eligible,active,up,lacp,staticBundle,capacity:active.length*c.rate};
}
const systemMAC=s=>'02:00:00:27:ff:0'+(s==='S1'?1:2);
const bytes=m=>m.split(':').map(x=>parseInt(x,16));
export function lacpdu(c,s,member,selected=false,initial=false){
 const peer=s==='S1'?'S2':'S1',mode=s==='S1'?c.left:c.right,peerMode=s==='S1'?c.right:c.left,body=new Uint8Array(110),v=new DataView(body.buffer),port=Number(member.slice(1));body[0]=1;body[1]=1;
 const state=m=>(m==='active'?1:0)|4|(selected?0x38:0);
 function info(at,type,device,m,unknown){body[at]=type;body[at+1]=20;if(unknown)return;v.setUint16(at+2,32768);body.set(bytes(systemMAC(device)),at+4);v.setUint16(at+10,1);v.setUint16(at+12,128);v.setUint16(at+14,port);body[at+16]=state(m);}
 info(2,1,s,mode,false);info(22,2,peer,peerMode,initial);if(initial)body[18]|=0x40;body[42]=3;body[43]=16; // collector, followed by terminator and reserved zeroes
 const frame=new Uint8Array(128);frame.set([...bytes('01:80:c2:00:00:02'),...bytes(systemMAC(s)),0x88,0x09]);frame.set(body,14);new DataView(frame.buffer).setUint32(124,crc32(frame.slice(0,124)),true);
 return {body,frame,actorState:body[18],partnerState:body[38],valid:crc32(frame.slice(0,124))===new DataView(frame.buffer).getUint32(124,true)};
}
function flowHash(a,b,method,sport=49152,dport=443){const key=method==='mac'?a.mac+'|'+b.mac:method==='ip'?a.ip+'|'+b.ip:a.ip+'|'+b.ip+'|'+sport+'|'+dport;let h=2166136261;for(const x of key){h^=x.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
export function chooseMember(active,a,b,method,sport=49152,dport=443){const h=flowHash(a,b,method,sport,dport);return {hash:h,member:active.length?active[h%active.length]:null};}
export function topology(c,p=negotiate(c)){return {type:'MAN',mode:'etherchannel',nodes:[...hosts,{id:'S1',label:'Switch 1 · Po1',kind:'switch',position:[-4,0,0]},{id:'S2',label:'Switch 2 · Po1',kind:'switch',position:[4,0,0]}],links:[...hosts.map(h=>({id:h.id+'-access',a:h.id,b:h.id[0]==='A'?'S1':'S2'})),...members.map(m=>({id:m.id,a:'S1',b:'S2',via:m.via,down:c.down.includes(m.id),blocked:!p.active.includes(m.id)}))],sites:[]};}
export function journey(c,source='A1',destination='B1',flowCount=12){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a.id[0]===b.id[0])throw Error('Choose PCs on opposite switches');
 const p=negotiate(c),events=[],counts=Object.fromEntries(members.map(m=>[m.id,0])),flows=[];let delivered=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,counts:{...counts},delivered,...extra});
 add('decision','S1','Compare channel modes','LACP requires active/active or active/passive. Passive/passive does not initiate; static on/on skips LACP. Mixed static/LACP is treated as unavailable in this lab.',[['S1',c.left],['S2',c.right]],{label:'MODE'});
 for(const m of members){
  if(c.down.includes(m.id)){add('error','S1',m.port+' disconnected','Member cannot carry control or data traffic.',[],{label:'DOWN'});continue;}
  if(c.left==='active'||c.right==='active'){
   const from=c.left==='active'?'S1':'S2',to=from==='S1'?'S2':'S1',bpdu=lacpdu(c,from,m.id,false,true);
   const send=(s,d,pdu,title)=>add('link',s,title,'LACP slow-protocol frame on individual physical member. Actor and partner system, key, port and state fields describe aggregation.',[['Member',m.id],['Actor state','0x'+pdu.actorState.toString(16)],['Partner state','0x'+pdu.partnerState.toString(16)]],{to:d,edge:m.id,via:s==='S1'?m.via:[...m.via].reverse(),label:'LACP',pdu});
   send(from,to,bpdu,'LACP advertisement · '+m.id);
   if(p.lacp){send(to,from,lacpdu(c,to,m.id,p.eligible.includes(m.id)),'Partner response · '+m.id);send(from,to,lacpdu(c,from,m.id,p.eligible.includes(m.id)),'Actor update · '+m.id);}
  }
  add(p.eligible.includes(m.id)?'decision':'error','S1',m.id+' · '+p.rows.find(r=>r.id===m.id).status,c.mismatch.includes(m.id)?'Simulated incompatible member parameters (speed or channel settings); exclude it from aggregation.':'Member selection follows the configured mode and link state.',[['Port',m.port]],{label:'SELECT'});
 }
 add(p.up?'decision':'error','S1',p.up?'Port-Channel 1 operational':'Port-Channel unavailable','The logical bundle is usable only when enough compatible links are selected. STP treats a correctly formed bundle as one logical port.',[['Active members',p.active.join(', ')||'None'],['Minimum links',c.minLinks],['Aggregate capacity per direction',p.capacity+' Mbps']],{label:p.up?'PO1 UP':'PO1 DOWN'});
 const from=a.id[0]==='A'?'S1':'S2',to=from==='S1'?'S2':'S1';
 for(let i=0;i<flowCount;i++){
  // First flow uses selected endpoints; subsequent flows vary hosts and TCP source port.
  const src=i===0?a:hosts.filter(h=>h.id[0]===a.id[0])[i%3],dst=i===0?b:hosts.filter(h=>h.id[0]===b.id[0])[Math.floor(i/3)%3],sport=49152+i;
  const pick=chooseMember(p.active,src,dst,c.hash,sport),f={id:i+1,source:src.id,destination:dst.id,sport,...pick};flows.push(f);
  if(!pick.member){add('error',from,'Flow '+f.id+' dropped','Logical port-channel is down.',[['Flow',f.id]],{label:'DROP'});continue;}
  add('link',src.id,'Flow '+f.id+' enters switch','One representative frame from this flow.',[['Source',src.ip],['Destination',dst.ip]],{to:from,edge:src.id+'-access',label:'FRAME'});
  add('decision',from,'Hash flow '+f.id,'A deterministic teaching hash maps a flow to one active member; it does not stripe individual frames of that flow.',[['Hash',pick.hash],['Member',pick.member],['TCP source port',sport]],{label:'HASH'});
  const m=members.find(m=>m.id===pick.member);counts[m.id]++;
  add('link',from,'Flow '+f.id+' · '+m.port,'Selected member carries the frame. Other members can carry other flows concurrently.',[['Member',m.id],['Flow',f.id]],{to,edge:m.id,via:from==='S1'?m.via:[...m.via].reverse(),label:'FLOW '+f.id});
  delivered++;add('link',to,'Deliver flow '+f.id,'Frame exits the destination access link.',[['Destination',dst.id]],{to:dst.id,edge:dst.id+'-access',label:'DELIVER'});
 }
 add(p.up?'delivered':'error','S1','Transmission summary','Counts show representative frames per member, not measured throughput. Changing member count can remap flows.',[['Delivered',delivered+'/'+flowCount],['Aggregate capacity',p.capacity+' Mbps']],{label:'RESULT'});
 return {plan:p,events,counts,flows,delivered};
}
export function configText(c,s){const mode=s==='S1'?c.left:c.right;return 'configure terminal\ninterface range gi0/1 - 3\n channel-group 1 mode '+mode+'\nexit\ninterface port-channel 1\n switchport mode trunk\n port-channel min-links '+c.minLinks+'\nend\nshow etherchannel summary\nshow lacp neighbor';}
