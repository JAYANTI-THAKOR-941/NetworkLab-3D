import {packet} from './nat.js';
export const severity=['Emergency','Alert','Critical','Error','Warning','Notice','Informational','Debug'];
export const facilities={0:'kern',3:'daemon',4:'auth',16:'local0',17:'local1',18:'local2',19:'local3',20:'local4',21:'local5',22:'local6',23:'local7'};
export const devices=['R','S','T'];
export const addresses={R:'192.168.49.1',S:'192.168.49.2',T:'192.168.49.20',L:'192.168.49.50'};
const mac={R:'02:00:00:49:00:01',S:'02:00:00:49:00:02',T:'02:00:00:49:00:20',L:'02:00:00:49:00:50'};
export const presets=[
 {name:'System unavailable',severity:0,app:'SYSTEM',id:'UNAVAILABLE',message:'System unavailable in simulated device'},
 {name:'Immediate attention',severity:1,app:'SYSTEM',id:'ALERT',message:'Immediate operator attention required'},
 {name:'Critical temperature',severity:2,app:'ENV',id:'TEMP',message:'Critical temperature threshold exceeded'},
 {name:'Interface down',severity:3,app:'LINK',id:'DOWN',message:'Interface GigabitEthernet0/1 changed state to down'},
 {name:'High utilization',severity:4,app:'IF',id:'UTIL',message:'Interface utilization above 80 percent'},
 {name:'Configuration change',severity:5,app:'CONFIG',id:'CHANGE',message:'Configuration changed by lab operator'},
 {name:'Interface restored',severity:6,app:'LINK',id:'UP',message:'Interface GigabitEthernet0/1 changed state to up'},
 {name:'Debug event',severity:7,app:'DEBUG',id:'TRACE',message:'Diagnostic event generated'}
];
export const defaults=()=>({clock:0,nextId:1,online:true,loss:false,devices:Object.fromEntries(devices.map((d,i)=>[d,{name:['Edge-Router','Access-Switch','App-Server'][i],threshold:6,facility:23,offset:0}])),local:[],central:[]});
export function topology(s){return {type:'MAN',mode:'syslog',nodes:[...devices.map((r,i)=>({id:r,label:s.devices[r].name,kind:['router','switch','server'][i],position:[-5,0,(i-1)*3.2]})),{id:'H',label:'Management LAN',kind:'switch',position:[0,0,0]},{id:'L',label:'Central Syslog server'+(s.online?'':' · offline'),kind:'server',position:[6,0,0]}],links:[...devices.map(r=>({id:'H-'+r,a:r,b:'H'})),{id:'H-L',a:'H',b:'L',down:!s.online}],sites:[]};}
export function priority(f,s){if(!Number.isInteger(f)||f<0||f>23||!Number.isInteger(s)||s<0||s>7)throw Error('Invalid facility or severity');return 8*f+s;}
export function timestamp(seconds){return new Date(Date.UTC(2026,0,1)+seconds*1000).toISOString().replace('.000Z','Z');}
export function format(record){return '<'+priority(record.facility,record.severity)+'>1 '+record.timestamp+' '+record.hostname+' '+record.app+' - '+record.msgid+' - '+record.message;}
export function parse(text){const m=/^<([0-9]{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) - (.*)$/.exec(text);if(!m||+m[1]>191)throw Error('Unsupported RFC 5424 demo message');return {pri:+m[1],facility:Math.floor(+m[1]/8),severity:+m[1]%8,timestamp:m[2],hostname:m[3],app:m[4],procid:m[5],msgid:m[6],message:m[7]};}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];const d=a.device||'R';if(!devices.includes(d))throw Error('Select a device');
 const dev=s.devices[d];const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const finish=result=>{add('decision','L',result,'Action completed in the simulated network.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 if(a.type==='settings'){if(a.key==='online'||a.key==='loss'){if(typeof a.value!=='boolean')throw Error('Invalid setting');s[a.key]=a.value;}else if(a.key==='threshold'&&Number.isInteger(a.value)&&a.value>=0&&a.value<=7)dev.threshold=a.value;else if(a.key==='facility'&&Object.hasOwn(facilities,a.value))dev.facility=+a.value;else if(a.key==='offset'&&[-300,-60,0,60,300].includes(a.value))dev.offset=a.value;else throw Error('Invalid setting');return finish('Settings updated');}
 if(a.type==='advance'){s.clock+=60;return finish('Advanced 60 simulated seconds');}
 if(a.type==='clear'){s.local=[];s.central=[];return finish('Log buffers cleared');}
 if(a.type!=='emit'||!Number.isInteger(a.preset)||!presets[a.preset])throw Error('Select a log event');
 const p=presets[a.preset],record={id:s.nextId++,device:d,hostname:dev.name,facility:dev.facility,severity:p.severity,timestamp:timestamp(s.clock+dev.offset),receivedAt:null,app:p.app,msgid:p.id,message:p.message,outcome:'Local only'};
 record.raw=format(record);s.local.push(record);add('decision',d,'Generate '+severity[p.severity]+' event','Device writes a local log with its own clock and configured facility.',[['Facility',record.facility],['Severity',record.severity],['PRI',priority(record.facility,record.severity)],['Timestamp',record.timestamp]],{label:'LOG'});
 if(record.severity>dev.threshold){record.outcome='Filtered at source';add('decision',d,'Severity filter suppresses forwarding','Only severity values numerically less than or equal to the configured threshold are forwarded.',[['Severity',record.severity],['Threshold',dev.threshold]],{label:'FILTER'});return finish(record.outcome);}
 const bytes=Uint8Array.from(record.raw,c=>c.charCodeAt(0)),q=packet(addresses[d],addresses.L,49152,514,64,bytes,mac[d],mac.L);
 captures.push({from:d,to:'L',packet:q,raw:record.raw});
 add('link',d,'Syslog datagram → management LAN','RFC 5424 message carried over UDP destination port 514; no transport acknowledgment.',[['PRI',priority(record.facility,record.severity)],['Bytes',bytes.length]],{to:'H',edge:'H-'+d,label:'SYSLOG',packet:q,raw:record.raw});
 if(!s.online||s.loss){record.outcome=!s.online?'Collector offline':'UDP datagram lost';add('error','H',record.outcome,'UDP does not guarantee delivery. Local event remains available.',[],{label:'DROP'});return finish(record.outcome);}
 add('link','H','Switch forwards to collector','Ethernet frame arrives at the centralized log server.',[],{to:'L',edge:'H-L',label:'SYSLOG',packet:q,raw:record.raw});
 const decoded=parse(record.raw);record.outcome='Delivered';record.receivedAt=timestamp(s.clock);s.central.push({...record,...decoded});add('delivered','L','Collector parses and stores message','PRI is split into facility and severity. Device timestamp and collector arrival timestamp are stored separately.',[['Facility',decoded.facility],['Severity',decoded.severity],['Received',record.receivedAt]],{label:'STORE'});return finish('Delivered');
}
export function reference(s,d){const dev=s.devices[d];return ['configure terminal','service timestamps log datetime msec','logging host '+addresses.L,'logging trap '+dev.threshold,'logging facility '+(facilities[dev.facility]||'local7'),'end','show logging'].join('\n');}
