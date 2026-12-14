export const hosts={A:{side:'S1',ip:'192.168.68.10'},B:{side:'S1',ip:'192.168.68.20'},C:{side:'S2',ip:'192.168.68.30'},D:{side:'S2',ip:'192.168.68.40'}};
export const ids=Object.keys(hosts),vlans=[10,20,99];
export const defaults=()=>({access:{A:10,B:10,C:20,D:10},ports:{S1:{mode:'trunk',native:99,allowed:[10,20,99],access:10},S2:{mode:'trunk',native:99,allowed:[10,20,99],access:10}},up:true});
export const presets={wrong:defaults,healthy:()=>({...defaults(),access:{A:10,B:10,C:10,D:10}}),allowed:()=>{const c=presets.healthy();c.ports.S2.allowed=[20,99];return c;},mode:()=>{const c=presets.healthy();c.ports.S2.mode='access';c.ports.S2.access=20;return c;},native:()=>{const c=presets.healthy();c.ports.S1.native=10;c.ports.S2.native=20;return c;},down:()=>({...presets.healthy(),up:false})};
export function topology(c){return {type:'MAN',mode:'vlan-troubleshoot',nodes:[{id:'A',kind:'pc',label:'PC A · VLAN '+c.access.A,position:[-8,0,-2.5]},{id:'B',kind:'pc',label:'PC B · VLAN '+c.access.B,position:[-8,0,2.5]},{id:'S1',kind:'switch',label:'Switch 1',position:[-3,0,0]},{id:'S2',kind:'switch',label:'Switch 2',position:[3,0,0]},{id:'C',kind:'pc',label:'PC C · VLAN '+c.access.C,position:[8,0,-2.5]},{id:'D',kind:'pc',label:'PC D · VLAN '+c.access.D,position:[8,0,2.5]}],links:[...ids.map(id=>({id:id+'-'+hosts[id].side,a:id,b:hosts[id].side})),{id:'S1-S2',a:'S1',b:'S2',down:!c.up}],sites:[]};}
export function crossing(c,from,vlan){
 const to=from==='S1'?'S2':'S1',p=c.ports[from],q=c.ports[to];
 if(!c.up)return {ok:false,reason:'Inter-switch link down',tag:null,received:null};
 if(p.mode==='trunk'&&!p.allowed.includes(vlan))return {ok:false,reason:'VLAN not allowed on egress trunk',tag:null,received:null};
 if(p.mode==='access'&&p.access!==vlan)return {ok:false,reason:'Egress access VLAN mismatch',tag:null,received:null};
 const tag=p.mode==='trunk'&&p.native!==vlan?vlan:null;
 if(q.mode==='access'&&tag!==null)return {ok:false,reason:'Tagged frame rejected by access port (lab model)',tag,received:null};
 const received=q.mode==='access'?q.access:tag===null?q.native:tag;
 if(q.mode==='trunk'&&!q.allowed.includes(received))return {ok:false,reason:'VLAN not allowed on ingress trunk',tag,received};
 return {ok:true,reason:received===vlan?'VLAN preserved':'Untagged frame classified into different VLAN',tag,received};
}
export function journey(c,source='A',dest='C'){
 if(!ids.includes(source)||!ids.includes(dest)||source===dest)throw Error('Select different endpoints');
 if(ids.some(id=>!vlans.includes(c.access[id]))||['S1','S2'].some(id=>!['trunk','access'].includes(c.ports[id].mode)||!vlans.includes(c.ports[id].native)||!vlans.includes(c.ports[id].access)))throw Error('Invalid VLAN configuration');
 const events=[];let success=false,requestDelivered=false;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,requestDelivered,...extra});
 const end=result=>{add(source,result,'End of isolated Layer 2 connectivity test.',[],{label:'RESULT'});return {events,result,success,requestDelivered};};
 const fail=(at,title,detail)=>{add(at,title,detail,[],{kind:'error',label:'DROP'});return end(title);};
 const hop=(from,to,label,detail,fields=[])=>{const l=topology(c).links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);add(from,label,detail,fields,{kind:'link',to,edge:l.id,label});};
 function forward(from,to,label){
  const a=hosts[from].side,b=hosts[to].side,v=c.access[from];let received=v;
  hop(from,a,label,'Host sends untagged Ethernet frame; access switch assigns ingress VLAN.',[['Ingress VLAN',v]]);
  if(a!==b){
   const x=crossing(c,a,v);
   add(a,'Egress port decision',x.reason,[['Port mode',c.ports[a].mode],['Frame on link',x.tag===null?'Untagged': '802.1Q VID '+x.tag]],{label:'VLAN'});
   if(!x.ok)return {at:a,reason:x.reason};
   hop(a,b,x.tag===null?'UNTAGGED':'VID '+x.tag,'Forward frame across inter-switch connection.');
   received=x.received;
   add(b,'Ingress VLAN classification',x.reason,[['Original VLAN',v],['Received VLAN',received]],{label:'CLASSIFY'});
  }
  if(received!==c.access[to])return {at:b,reason:'Destination access VLAN mismatch'};
  hop(b,to,label,'Switch delivers frame untagged on matching access port.',[['VLAN',received]]);
  return null;
 }
 add(source,'Check LAN connectivity','All PCs use one synthetic IPv4 subnet to isolate Layer 2 faults. No inter-VLAN routing.',[['Source VLAN',c.access[source]],['Destination VLAN',c.access[dest]]],{label:'CHECK'});
 for(const [from,to,label] of [[source,dest,'ARP REQUEST'],[dest,source,'ARP REPLY'],[source,dest,'ICMP ECHO'],[dest,source,'ICMP REPLY']]){
  const error=forward(from,to,label);if(error)return fail(error.at,label+' failed: '+error.reason,'Frame does not reach the intended host through the configured VLAN path.');
  if(label==='ICMP ECHO'){requestDelivered=true;add(dest,'Echo request received','Return direction requires its own VLAN path.',[],{label:'RX'});}
 }
 success=true;return end('Ping successful');
}
export function cli(c,id){const p=c.ports[id];return ['! Switch '+id,...vlans.flatMap(v=>['vlan '+v,'exit']),...ids.filter(k=>hosts[k].side===id).flatMap((k,i)=>['interface FastEthernet0/'+(i+1),' switchport mode access',' switchport access vlan '+c.access[k],'exit']),'interface GigabitEthernet0/1',' switchport mode '+p.mode,...(p.mode==='trunk'?[' switchport trunk native vlan '+p.native,' switchport trunk allowed vlan '+(p.allowed.join(',')||'none')]:[' switchport access vlan '+p.access]),' '+(c.up?'no shutdown':'shutdown'),'end','show vlan brief','show interfaces trunk'].join('\n');}
