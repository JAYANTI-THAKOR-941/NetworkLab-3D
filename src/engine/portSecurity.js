import {makeFrame} from './macLearning.js';
export const devices=[
 {id:'A',label:'Office PC',kind:'pc',mac:'02:00:00:29:00:01',position:[-6,0,2]},
 {id:'B',label:'Guest PC',kind:'pc',mac:'02:00:00:29:00:02',position:[-3,0,2]},
 {id:'C',label:'Spare PC',kind:'pc',mac:'02:00:00:29:00:03',position:[0,0,2]},
 {id:'D',label:'Second office PC',kind:'pc',mac:'02:00:00:29:00:04',position:[3,0,2]},
 {id:'T',label:'File server',kind:'server',mac:'02:00:00:29:00:05',position:[6,0,2]}
];
export const modes=['protect','restrict','shutdown'];
export const ports=['Fa0/1','Fa0/2'];
const device=id=>devices.find(d=>d.id===id),clone=x=>JSON.parse(JSON.stringify(x));
const initialPort=()=>({enabled:true,sticky:true,maximum:1,mode:'shutdown',secure:[],errdisabled:false,violations:0,drops:0,forwarded:0});
export function defaults(){return {ports:Object.fromEntries(ports.map(p=>[p,initialPort()])),connections:{'Fa0/1':'A','Fa0/2':'D'},logs:[],frames:0};}
export function topology(s){return {type:'MAN',mode:'port-security',nodes:[...devices,{id:'S',label:'Access switch',kind:'switch',position:[0,0,-1]}],links:[...ports.filter(p=>s.connections[p]).map(p=>({id:p,a:s.connections[p],b:'S',down:s.ports[p].errdisabled})),{id:'server',a:'S',b:'T'}],sites:[]};}
export function operate(previous,action){
 const s=clone(previous),events=[];let outcome=null;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:clone(s),...extra});
 const p=s.ports[action.port];if(!p)throw Error('Unknown access port');
 const record=msg=>{s.logs.push(msg);};
 if(action.type==='configure'){
  const n={...p,...action.patch};if(!modes.includes(n.mode)||!Number.isInteger(n.maximum)||n.maximum<1||n.maximum>3||n.maximum<p.secure.length)throw Error('Maximum must be 1–3 and not lower than secure address count.');
  if(typeof n.enabled!=='boolean'||typeof n.sticky!=='boolean')throw Error('Invalid configuration');
  if(!n.enabled){n.secure=[];n.errdisabled=false;}else if(!n.sticky)n.secure=n.secure.map(e=>e.type==='sticky'?{...e,type:'dynamic'}:e);else if(!p.sticky)n.secure=n.secure.map(e=>e.type==='dynamic'?{...e,type:'sticky'}:e);
  s.ports[action.port]=n;add('decision','S','Port security configuration applied','Sticky learning converts learned dynamic addresses into sticky entries. Disabling security clears secure entries in this teaching model.',[['Port',action.port],['Maximum',n.maximum],['Mode',n.mode],['Sticky',n.sticky?'On':'Off']],{label:'CONFIG'});
 }else if(action.type==='connect'){
  const id=action.id;if(id!==null&&(!device(id)||id==='T'||ports.some(x=>x!==action.port&&s.connections[x]===id)))throw Error('Device unavailable or attached to another port.');
  s.connections[action.port]=id;
  // Model a cable replacement: dynamic secure addresses are removed on link-down.
  p.secure=p.secure.filter(e=>e.type!=='dynamic');
  add('decision','S',id?device(id).label+' attached to '+action.port:action.port+' disconnected','Cable replacement clears dynamic entries in this model; sticky and static entries remain. Err-disabled state still requires recovery.',[['Port',action.port],['Connected device',id?device(id).label:'None']],{label:'CABLE'});
 }else if(action.type==='static'){
  const d=device(action.id);if(!p.enabled||!d||d.id==='T')throw Error('Enable security and select a PC.');
  if(ports.some(x=>x!==action.port&&s.ports[x].enabled&&s.ports[x].secure.some(e=>e.mac===d.mac)))throw Error('MAC already secured on another port in this VLAN.');
  const existing=p.secure.find(e=>e.mac===d.mac);if(!existing&&p.secure.length>=p.maximum)throw Error('Secure MAC limit reached.');
  if(existing)existing.type='static';else p.secure.push({mac:d.mac,type:'static'});
  add('decision','S','Static secure MAC configured','This address is manually authorized on the selected port.',[['MAC',d.mac],['Port',action.port]],{label:'STATIC'});
 }else if(action.type==='clear'){
  p.secure=[];add('decision','S','Clear secure address list','Lab maintenance action removes static, sticky and dynamic entries; it does not recover an err-disabled port.',[['Port',action.port]],{label:'CLEAR'});
 }else if(action.type==='recover'){
  if(p.errdisabled){add('decision','S','Administrator issues shutdown','The port is administratively cycled for recovery.',[['Port',action.port]],{label:'SHUT'});p.errdisabled=false;p.secure=p.secure.filter(e=>e.type!=='dynamic');}
  add('decision','S','Administrator issues no shutdown','Port can receive again. Sticky/static addresses remain; an unauthorized source may trigger another violation.',[['Port',action.port]],{label:'RECOVER'});
 }else if(action.type==='send'){
  const d=device(s.connections[action.port]),server=device('T');s.frames++;
  if(!d||p.errdisabled){outcome='unavailable';add('error',d?.id||'S','Port unavailable','No ingress frame can be processed while the port is disconnected or err-disabled.',[['Port',action.port]],{label:'DOWN'});}
  else{
   const frame=makeFrame(d.mac,server.mac);add('link',d.id,'Ethernet frame enters '+action.port,'Source MAC is inspected before normal switching. Lab uses a teaching frame with experimental EtherType.',[['Source',d.mac],['Destination',server.mac]],{to:'S',edge:action.port,label:'FRAME',frame});
   const known=p.secure.some(e=>e.mac===d.mac),other=ports.find(x=>x!==action.port&&s.ports[x].enabled&&s.ports[x].secure.some(e=>e.mac===d.mac)),violation=p.enabled&&(!!other||!known&&p.secure.length>=p.maximum);
   if(violation){
    p.drops++;if(p.mode!=='protect'){p.violations++;record('%PORT_SECURITY: '+p.mode.toUpperCase()+' violation on '+action.port+' source '+d.mac);}if(p.mode==='shutdown')p.errdisabled=true;
    outcome='violation';add('error','S','Security violation · '+p.mode.toUpperCase(),other?'Source is secured on another port in the same VLAN.': 'Unrecognized source exceeds configured secure MAC limit.',[['Source',d.mac],['Action',p.mode==='shutdown'?'Drop and err-disable':p.mode==='restrict'?'Drop and count/log':'Silent drop'],['Violation count',p.violations],['Port state',p.errdisabled?'Err-disabled':'Secure-up']],{label:'DROP',frame});
   }else{
    if(p.enabled&&!known){p.secure.push({mac:d.mac,type:p.sticky?'sticky':'dynamic'});add('decision','S','Learn '+(p.sticky?'sticky':'dynamic')+' secure MAC','Available secure address capacity permits learning.',[['MAC',d.mac],['Secure count',p.secure.length+'/'+p.maximum]],{label:'LEARN'});}
    else add('decision','S',p.enabled?'Secure source accepted':'Port security disabled','Source passes the port-security check.',[['MAC',d.mac]],{label:'PASS'});
    p.forwarded++;outcome='delivered';add('link','S','Forward to file server','Destination MAC is prelearned in the lab; accepted frame follows normal Layer 2 forwarding.',[['FCS',frame.valid?'PASS':'FAIL']],{to:'T',edge:'server',label:'FORWARD',frame});add('delivered','T','Frame received','Server receives the authorized frame.',[],{label:'RX'});
   }
  }
 }else throw Error('Unknown action');
 add('decision','S','Action complete','Inspect secure address lists, counters and port state.',[['Port',action.port]],{label:'DONE'});return {state:s,events,outcome};
}
export function summary(s,port){const p=s.ports[port];return 'Switch# show port-security interface '+port+'\nPort Security : '+(p.enabled?'Enabled':'Disabled')+'\nPort Status : '+(p.errdisabled?'Secure-shutdown':!s.connections[port]?'Secure-down':p.enabled?'Secure-up':'Up')+'\nViolation Mode : '+p.mode+'\nMaximum MAC Addresses : '+p.maximum+'\nTotal MAC Addresses : '+p.secure.length+'\nSticky MAC Addresses : '+p.secure.filter(e=>e.type==='sticky').length+'\nSecurity Violation Count : '+p.violations;}
export function configText(s,port){const p=s.ports[port],fmt=m=>m.replaceAll(':','').match(/.{4}/g).join('.');return ['configure terminal','interface '+port,' switchport mode access',' switchport access vlan 10',p.enabled?' switchport port-security':' no switchport port-security',...(p.enabled?[' switchport port-security maximum '+p.maximum,' switchport port-security violation '+p.mode,...(p.sticky?[' switchport port-security mac-address sticky']:[]),...p.secure.filter(e=>e.type==='static'||e.type==='sticky').map(e=>' switchport port-security mac-address '+(e.type==='sticky'?'sticky ':'')+fmt(e.mac))]:[]),'end','show port-security interface '+port,'show port-security address'].join('\n');}
