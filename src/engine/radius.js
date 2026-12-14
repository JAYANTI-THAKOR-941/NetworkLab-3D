export const users={student:{role:'Student',vlan:20},staff:{role:'Staff',vlan:10},guest:{role:'Guest',vlan:30}};
export const devices=['P','L'];
export const defaults=()=>({online:true,secret:true,accounting:true,clock:0,next:1,sessions:{},logs:[],accepted:0,rejected:0,timeouts:0});
export const topology=s=>({type:'MAN',mode:'radius',nodes:[{id:'P',kind:'phone',label:'Phone',position:[-7,0,2]},{id:'L',kind:'laptop',label:'Laptop',position:[-7,0,-2]},{id:'N',kind:'ap',label:'802.1X authenticator / NAS',position:[-2.5,0,0],coverage:3},{id:'S',kind:'switch',label:'Campus switch',position:[2,0,0]},{id:'R',kind:'server',label:'RADIUS AAA server',position:[7,0,-3]},{id:'T',kind:'server',label:'Campus application',position:[7,0,3]}],links:[{id:'P-N',a:'P',b:'N',wireless:true},{id:'L-N',a:'L',b:'N',wireless:true},{id:'N-S',a:'N',b:'S'},{id:'S-R',a:'S',b:'R',down:!s.online},{id:'S-T',a:'S',b:'T'}],sites:[]});
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],device=a.device||'P';if(!devices.includes(device))throw Error('Choose a client');
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),...extra});
 const end=result=>{add('N',result,'Action completed in isolated AAA simulation.',[],{label:'RESULT'});return {state:s,events,result};};
 function hop(from,to,label,detail,fields=[]){const link=topology(s).links.find(l=>l.a===from&&l.b===to||l.b===from&&l.a===to);if(!link)throw Error('Invalid link');add(from,label,detail,fields,{kind:'link',to,edge:link.id,label});}
 function radius(label,reverse=false,acct=false,fields=[]){const path=reverse?['R','S','N']:['N','S','R'];const detail='Conceptual RADIUS message; '+(acct?'accounting UDP 1813':'authentication UDP 1812')+'. No live protocol or credential transmission.';for(let i=0;i<2;i++)hop(path[i],path[i+1],label,detail,[['Server port',acct?1813:1812],...fields]);}
 function log(type,session){if(!s.accounting)return;const fields=[['Session ID',session.id],['User',session.user],['Status',type]];radius('Accounting-Request '+type,false,true,fields);if(!s.online||!s.secret){add('N','Accounting timeout','No valid Accounting-Response received; local session state is retained.',[],{kind:'error',label:'TIMEOUT'});return;}s.logs.push({type,id:session.id,user:session.user,device:session.device,clock:s.clock,seconds:s.clock-session.start,bytes:session.bytes});radius('Accounting-Response',true,true,fields);}
 if(a.type==='settings'){if(!['online','secret','accounting'].includes(a.key)||typeof a.value!=='boolean')throw Error('Invalid setting');s[a.key]=a.value;return end('Settings updated');}
 if(a.type==='advance'){s.clock+=60;return end('Clock advanced 60 seconds');}
 if(a.type==='clear'){s.logs=[];return end('Accounting log cleared');}
 if(a.type==='login'){
 if(s.sessions[device])return end('Disconnect existing session first');
 const name=a.user;if(!Object.hasOwn(users,name)&&name!=='unknown')throw Error('Invalid synthetic identity');
 hop(device,'N','EAPOL start','Supplicant initiates modeled 802.1X authentication.');hop('N',device,'EAP identity request','Authenticator requests identity.');hop(device,'N','EAP identity response','Synthetic identity only; EAP method details are abstracted.',[['Identity',name]]);
 radius('Access-Request',false,false,[['Code',1],['Identity',name]]);
 if(!s.online||!s.secret){s.timeouts++;add('N','Authentication timeout','Server unavailable or no valid RADIUS response due to shared-secret mismatch.',[],{kind:'error',label:'TIMEOUT'});return end('Access unavailable');}
 radius('Access-Challenge',true,false,[['Code',11]]);hop('N',device,'EAP challenge','Conceptual EAP challenge forwarded to supplicant.');hop(device,'N','EAP response','Synthetic credential-match outcome; no actual password exchange.');radius('Access-Request',false,false,[['Code',1]]);
 if(!Object.hasOwn(users,name)||!a.match){radius('Access-Reject',true,false,[['Code',3]]);s.rejected++;hop('N',device,'EAP failure','Controlled port remains unauthorized.');return end('Access rejected');}
 const u=users[name];radius('Access-Accept',true,false,[['Code',2],['Role',u.role],['VLAN',u.vlan]]);
 s.sessions[device]={id:'LAB-'+String(s.next++).padStart(4,'0'),device,user:name,role:u.role,vlan:u.vlan,start:s.clock,bytes:0};s.accepted++;
 hop('N',device,'EAP success','Authenticator authorizes controlled port according to modeled VLAN and role attributes.');log('Start',s.sessions[device]);return end('Access accepted');
 }
 const session=s.sessions[device];if(!session)return end('No authorized session');
 if(a.type==='send'){if(a.service!=='campus'&&a.service!=='public')throw Error('Invalid service');hop(device,'N','Client data','Traffic enters the authorized access port.');if(session.role==='Guest'&&a.service==='campus'){add('N','Role policy denies campus access','Guest role has public service access only in this teaching policy.',[],{kind:'error',label:'DENY'});return end('Authorization denied service');}hop('N','S','VLAN '+session.vlan,'Apply session VLAN and modeled access policy.');hop('S','T','Application data','Deliver to simulated service.');session.bytes+=512;return end('Service accessed');}
 if(a.type==='interim'){log('Interim-Update',session);return end('Accounting update attempted');}
 if(a.type==='logout'){log('Stop',session);delete s.sessions[device];add('N','Controlled port closed','Local session removed even if accounting response is unavailable.',[],{label:'LOGOUT'});return end('Disconnected');}
 throw Error('Unsupported action');
}
