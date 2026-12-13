import {makeFrame,broadcast} from './macLearning.js';
export const hosts=Array.from({length:6},(_,i)=>({id:'PC'+(i+1),label:'PC-'+(i+1),kind:'pc',port:'Fa0/'+(i+1),mac:'02:00:00:00:22:0'+(i+1),department:['HR','HR','IT','IT','Sales','Sales'][i],position:[(i-2.5)*2.25,0,2.1]}));
export const colors=['#376e47','#397eae','#b48836','#8065a5','#629653'];
export function defaults(){return {vlans:{1:'default',10:'HR',20:'IT',30:'Sales'},ports:Object.fromEntries(hosts.map((h,i)=>[h.port,{vlan:[10,10,20,20,30,30][i],up:true}]))};}
export function topology(config){return {type:'MAN',mode:'vlan-access',nodes:[...hosts.map(h=>({...h,label:h.label+' · V'+config.ports[h.port].vlan})),{id:'S',label:'Access switch',kind:'switch',position:[0,0,-1]}],links:hosts.map(h=>({id:h.id+'-S',a:h.id,b:'S'})),sites:[]};}
const clone=x=>JSON.parse(JSON.stringify(x));
const validId=n=>Number.isInteger(n)&&n>=2&&n<=1001;
const validName=s=>/^[A-Za-z0-9_-]{1,32}$/.test(s);
export function createVlan(config,id,name){if(!validId(id)||!validName(name))throw Error('Use VLAN ID 2–1001 and a 1–32 character name (letters, numbers, _ or -).');const c=clone(config);c.vlans[id]=name;return c;}
export function deleteVlan(config,id){if(!validId(id)||!config.vlans[id])throw Error('Select an existing non-default VLAN.');const c=clone(config);delete c.vlans[id];return c;}
export function assignPort(config,port,vlan){if(!config.ports[port]||!config.vlans[vlan])throw Error('Port and VLAN must exist.');const c=clone(config);c.ports[port].vlan=+vlan;return c;}
export function setPort(config,port,up){if(!config.ports[port])throw Error('Unknown port');const c=clone(config);c.ports[port].up=!!up;return c;}
export function showVlans(c){return 'VLAN  Name                             Status    Ports\n'+Object.entries(c.vlans).map(([id,name])=>id.padEnd(6)+name.padEnd(33)+'active    '+hosts.filter(h=>c.ports[h.port].vlan===+id).map(h=>h.port).join(', ')).join('\n')+'\n'+hosts.filter(h=>!c.vlans[c.ports[h.port].vlan]).map(h=>h.port+' inactive: VLAN '+c.ports[h.port].vlan+' missing').join('\n');}
export function showPorts(c){return hosts.map(h=>h.port+'  static access  VLAN '+c.ports[h.port].vlan+'  '+(!c.ports[h.port].up?'administratively down':!c.vlans[c.ports[h.port].vlan]?'inactive VLAN':'up')).join('\n');}
export function applyCommands(config,script){
 let c=clone(config),mode='exec',vlan=null,port=null;const output=[];
 for(const raw of script.split(/\r?\n/)){const line=raw.trim();if(!line||line.startsWith('!'))continue;const low=line.toLowerCase();let m;
  if(low==='enable')continue;
  if(low==='configure terminal'||low==='conf t'){mode='config';continue;}
  if(low==='end'){mode='exec';continue;}
  if(low==='exit'){mode=mode==='config'?'exec':'config';continue;}
  if(low==='show vlan brief'||low==='do show vlan brief'){output.push(showVlans(c));continue;}
  if(low==='show interfaces switchport'||low==='do show interfaces switchport'){output.push(showPorts(c));continue;}
  if(mode==='exec')throw Error('Enter configure terminal before: '+line);
  if((m=low.match(/^vlan (\d+)$/))){vlan=+m[1];c=createVlan(c,vlan,c.vlans[vlan]||'VLAN'+vlan);mode='vlan';continue;}
  if((m=low.match(/^no vlan (\d+)$/))){c=deleteVlan(c,+m[1]);mode='config';continue;}
  if(mode==='vlan'&&(m=line.match(/^name (\S+)$/i))){c=createVlan(c,vlan,m[1]);continue;}
  if((m=low.match(/^interface (?:fa|fastethernet)0\/([1-6])$/))){port='Fa0/'+m[1];mode='interface';continue;}
  if(mode==='interface'&&low==='switchport mode access')continue;
  if(mode==='interface'&&(m=low.match(/^switchport access vlan (\d+)$/))){c=assignPort(c,port,+m[1]);continue;}
  if(mode==='interface'&&(low==='shutdown'||low==='no shutdown')){c=setPort(c,port,low==='no shutdown');continue;}
  throw Error('Unsupported command or mode: '+line);
 }
 return {config:c,output:output.join('\n\n')||'Configuration applied.'};
}
export function journey(config,source,destination,traffic='known'){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);
 if(!a||!b||a===b||!['known','unknown','broadcast'].includes(traffic))throw Error('Invalid traffic selection');
 const p=config.ports[a.port],q=config.ports[b.port],vid=p.vlan,events=[],accepted=[];
 const frame=makeFrame(a.mac,traffic==='broadcast'?broadcast:b.mac);
 const active=h=>config.ports[h.port].up&&!!config.vlans[config.ports[h.port].vlan];
 const members=hosts.filter(h=>active(h)&&config.ports[h.port].vlan===vid&&h.id!==a.id);
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,accepted:[...accepted],...extra});
 const result=()=>({events,accepted,success:traffic==='broadcast'?accepted.length>0:accepted.includes(b.id),vlan:vid,frame});
 add('decision',a.id,'Prepare untagged Ethernet frame','PC does not add an 802.1Q tag on this ordinary access link. Department label is not a VLAN membership decision.',[['Source MAC',a.mac],['Destination MAC',frame.dest],['Physical port',a.port]],{label:'FRAME',frame});
 if(!active(a)){add('error',a.id,'Source access port unavailable',!p.up?'Port administratively shut down.':'Assigned VLAN has been deleted; port is inactive.',[['Port',a.port],['VLAN',vid]],{label:'DROP'});return result();}
 add('link',a.id,'Ingress · '+a.port,'Frame enters the access switch untagged.',[['Wire format','Untagged'],['FCS','PASS']],{to:'S',edge:a.id+'-S',label:'UNTAGGED',frame});
 add('decision','S','Classify ingress into VLAN '+vid,'Access port membership determines internal VLAN context. MAC lookup is scoped to that VLAN.',[['Ingress',a.port],['Internal VLAN',vid],['Name',config.vlans[vid]],['Other VLANs','Excluded']],{label:'VLAN '+vid,frame});
 const known=traffic==='known'&&active(b)&&q.vlan===vid,targets=known?[b]:members;
 add('decision','S',known?'Known unicast within VLAN':traffic==='broadcast'?'Broadcast within VLAN':'Unknown destination within this VLAN',known?'Prelearned destination MAC in this VLAN selects one port.':'No matching entry in this VLAN (or broadcast). Flood only active ports in this VLAN, excluding ingress. No inter-VLAN forwarding.',[['VLAN',vid],['Egress ports',targets.map(h=>h.port).join(', ')||'None'],['Excluded ports',hosts.filter(h=>h.id!==a.id&&!targets.includes(h)).map(h=>h.port).join(', ')||'None']],{label:known?'UNICAST':'VLAN FLOOD',frame});
 if(targets.length){add('link','S','Access egress · VLAN '+vid,'Frame leaves each selected access port untagged. VLAN classification is internal; no trunk or router exists.',[['Recipients',targets.map(h=>h.label).join(', ')],['Wire format','Untagged']],{to:targets[0].id,targets:targets.map(h=>h.id),edges:targets.map(h=>h.id+'-S'),edge:targets[0].id+'-S',label:known?'UNICAST':'FLOOD',frame});
 for(const h of targets){const ok=traffic==='broadcast'||h.id===b.id;if(ok)accepted.push(h.id);add(ok?'delivered':'decision',h.id,ok?'NIC accepts frame':'NIC ignores unrelated unicast',ok?'Destination MAC matches or broadcast.':'Frame is not addressed to this NIC.',[['VLAN',vid],['MAC',h.mac]],{label:ok?'ACCEPT':'IGNORE'});}}
 const success=traffic==='broadcast'?accepted.length>0:accepted.includes(b.id);
 add(success?'delivered':'error',a.id,success?'Layer 2 delivery complete':'No intended recipient reached',success?'Only same-VLAN active ports can receive this transmission.':traffic==='broadcast'?'No other active port in this VLAN.':q.vlan!==vid?'Destination belongs to a different VLAN. Inter-VLAN routing would be required for IP communication.':'Destination access port is unavailable.',[['Accepted',accepted.join(', ')||'None'],['Ingress VLAN',vid]],{label:success?'RESULT':'ISOLATED'});
 return result();
}
