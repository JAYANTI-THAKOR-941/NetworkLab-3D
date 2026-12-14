import {packet} from './nat.js';
export const agents=['R','S','T'];
export const addresses={M:'192.168.48.10',R:'192.168.48.1',S:'192.168.48.2',T:'192.168.48.20'};
const mac={M:'02:00:00:48:00:10',R:'02:00:00:48:00:01',S:'02:00:00:48:00:02',T:'02:00:00:48:00:20'};
export const objects=[
 {name:'sysDescr.0',oid:'1.3.6.1.2.1.1.1.0',type:'OctetString',access:'read-only'},
 {name:'sysUpTime.0',oid:'1.3.6.1.2.1.1.3.0',type:'TimeTicks',access:'read-only'},
 {name:'sysName.0',oid:'1.3.6.1.2.1.1.5.0',type:'OctetString',access:'read-write'},
 {name:'ifNumber.0',oid:'1.3.6.1.2.1.2.1.0',type:'Integer',access:'read-only'},
 {name:'ifAdminStatus.1',oid:'1.3.6.1.2.1.2.2.1.7.1',type:'Integer',access:'read-write'},
 {name:'ifOperStatus.1',oid:'1.3.6.1.2.1.2.2.1.8.1',type:'Integer',access:'read-only'},
 {name:'ifInOctets.1',oid:'1.3.6.1.2.1.2.2.1.10.1',type:'Counter32',access:'read-only'},
 {name:'ifOutOctets.1',oid:'1.3.6.1.2.1.2.2.1.16.1',type:'Counter32',access:'read-only'}
];
const uptime=objects[1].oid,admin=objects[4].oid,oper=objects[5].oid;
const trapOid='1.3.6.1.6.3.1.1.4.1.0';
export const defaults=()=>({clock:0,nextId:1,devices:Object.fromEntries(agents.map((r,i)=>[r,{name:['Edge-Router','Access-Switch','Application-Server'][i],description:['Lab router','Lab managed switch','Lab server'][i],admin:1,physical:true,online:true,write:false,traps:true,inOctets:1024*(i+1),outOctets:2048*(i+1)}])),notifications:[]});
const status=d=>d.admin===1&&d.physical?1:2;
export function topology(s){return {type:'MAN',mode:'snmp',nodes:[{id:'M',label:'NMS manager',kind:'pc',position:[-6,0,0]},{id:'H',label:'Management LAN',kind:'switch',position:[-2,0,0]},...agents.map((r,i)=>({id:r,label:s.devices[r].name+(s.devices[r].online?'':' · offline'),kind:['router','switch','server'][i],position:[4,0,(i-1)*3.2]}))],links:['M',...agents].map(r=>({id:'H-'+r,a:'H',b:r,down:r!=='M'&&!s.devices[r].online})),sites:[]};}
export function mib(s,r){const d=s.devices[r];return objects.map((o,i)=>({...o,value:[d.description,(s.clock*100)>>>0,d.name,1,d.admin,status(d),d.inOctets,d.outOctets][i]}));}
export function compareOid(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return x.length-y.length;}
const join=(...x)=>Uint8Array.from(x.flatMap(a=>Array.from(a)));
const textBytes=s=>Uint8Array.from(Array.from(s),x=>x.charCodeAt(0));
function length(n){if(n<128)return [n];const b=[];while(n){b.unshift(n&255);n=Math.floor(n/256);}return [128+b.length,...b];}
export function ber(tag,body){return join([tag],length(body.length),body);}
function number(n){if(!Number.isInteger(n)||n<0||n>4294967295)throw Error('Unsigned demo integer out of range');const b=[];do{b.unshift(n%256);n=Math.floor(n/256);}while(n);if(b[0]&128)b.unshift(0);return b;}
function int(n,tag=2){return ber(tag,number(n));}
function subid(n){const b=[n%128];n=Math.floor(n/128);while(n){b.unshift(128+n%128);n=Math.floor(n/128);}return b;}
export function oid(s){const a=s.split('.').map(Number);return ber(6,[...subid(a[0]*40+a[1]),...a.slice(2).flatMap(subid)]);}
function value(v){switch(v.type){case 'Integer':return int(v.value);case 'TimeTicks':return int(v.value,67);case 'Counter32':return int(v.value,65);case 'OctetString':return ber(4,textBytes(v.value));case 'OID':return oid(v.value);case 'noSuchObject':return ber(128,[]);case 'endOfMibView':return ber(130,[]);default:return ber(5,[]);}}
export const tags={GET:160,GETNEXT:161,RESPONSE:162,SET:163,TRAP:167};
export function encode({type,id,community='lab-read',bindings,error=0,errorIndex=0}){const vars=ber(48,join(...bindings.map(b=>ber(48,join(oid(b.oid),value(b))))));return ber(48,join(int(1),ber(4,textBytes(community)),ber(tags[type],join(int(id),int(error),int(errorIndex),vars))));}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];const r=a.agent||'R';if(!agents.includes(r))throw Error('Select a managed device');
 const d=s.devices[r];const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),captureCount:captures.length,...extra});
 const finish=result=>{add('decision','M',result,'Action complete in the simulated network.',[],{label:'RESULT'});return {state:s,events,captures,result};};
 function wire(from,to,msg,drop=false){const bytes=encode(msg),response=msg.type==='RESPONSE',trap=msg.type==='TRAP',sport=trap?49153:response?161:49152,dport=trap?162:response?49152:161;const p=packet(addresses[from],addresses[to],sport,dport,64,bytes,mac[from],mac[to]);captures.push({from,to,msg,bytes,packet:p,drop});
 add('link',from,msg.type+' · '+from+' → management LAN','SNMPv2c message encoded using ASN.1 BER. UDP '+sport+' → '+dport+'.', [['Request ID',msg.id],['PDU',msg.type],['Error status',msg.error||0]],{to:'H',edge:'H-'+from,label:msg.type,packet:p,bytes});
 if(drop){add('error','H','Agent did not respond','Simulated unreachable agent or community mismatch; no response is generated.',[],{label:'TIMEOUT'});return false;}
 add('link','H',msg.type+' · management LAN → '+to,'Management switch forwards the Ethernet frame.',[],{to,edge:'H-'+to,label:msg.type,packet:p,bytes});return true;}
 function notify(old){const now=status(d);if(old===now)return;const name=now===1?'linkUp':'linkDown';add('decision',r,name+' detected','Operational status changed on the monitored interface; management connectivity is separate.',[['ifOperStatus',now]],{label:'FAULT'});if(!d.traps||!d.online){add('decision',r,'Notification not sent','Trap destination disabled or agent offline.',[],{label:'NO TRAP'});return;}
 const bindings=[{oid:uptime,type:'TimeTicks',value:(s.clock*100)>>>0},{oid:trapOid,type:'OID',value:'1.3.6.1.6.3.1.1.5.'+(now===1?4:3)},{oid:'1.3.6.1.2.1.2.2.1.1.1',type:'Integer',value:1},{oid:admin,type:'Integer',value:d.admin},{oid:oper,type:'Integer',value:now}];
 wire(r,'M',{type:'TRAP',id:s.nextId++,bindings,community:'lab-read'});s.notifications.push({time:s.clock,agent:r,name,status:now});add('delivered','M','NMS receives '+name,'SNMPv2-Trap is unacknowledged; a manager can log it or raise an alert.',[],{label:'ALERT'});}
 if(a.type==='settings'){if(!['online','write','traps'].includes(a.key)||typeof a.value!=='boolean')throw Error('Invalid setting');d[a.key]=a.value;return finish('Agent settings updated');}
 if(a.type==='advance'){s.clock+=10;for(const dev of Object.values(s.devices))if(dev.online&&status(dev)===1){dev.inOctets=(dev.inOctets+1500)>>>0;dev.outOctets=(dev.outOctets+1000)>>>0;}return finish('Advanced 10 simulated seconds');}
 if(a.type==='fault'){const old=status(d);d.physical=!d.physical;notify(old);return finish(d.physical?'Physical link restored':'Physical link failed');}
 if(!['GET','GETNEXT','SET','WALK'].includes(a.type))throw Error('Unsupported operation');
 const selected=objects.find(o=>o.oid===a.oid);if(!selected)throw Error('Select a MIB object');
 const community=a.wrong?'incorrect-demo':a.type==='SET'?'lab-write':'lab-read';
 function query(type,requested){const id=s.nextId++,set=type==='SET',binding=set?{oid:requested,type:selected.type,value:selected.type==='OctetString'?String(a.value??''):Number(a.value)}:{oid:requested,type:'Null'};
 if(set&&selected.type==='OctetString'&&(!/^[ -~]{1,40}$/.test(binding.value)))throw Error('Use 1–40 printable ASCII characters');
 if(set&&selected.type!=='OctetString'&&(!Number.isInteger(binding.value)||binding.value<0||binding.value>4294967295))throw Error('Use a nonnegative integer');
 if(!wire('M',r,{type,id,community,bindings:[binding]},!d.online||a.wrong))return {timeout:true};
 const old=status(d);let error=0,errorIndex=0,result=mib(s,r).find(x=>x.oid===requested);
 if(type==='GETNEXT')result=mib(s,r).find(x=>compareOid(x.oid,requested)>0)||{oid:requested,type:'endOfMibView'};
 if(set){if(!d.write||selected.access!=='read-write')error=17;else if(selected.oid===admin&&![1,2].includes(binding.value))error=10;else{if(selected.oid===admin)d.admin=binding.value;else d.name=binding.value;result=mib(s,r).find(x=>x.oid===requested);}if(error){errorIndex=1;result=binding;}}
 if(!result)result={oid:requested,type:'noSuchObject'};
 add('decision',r,'Agent processes '+type,'Agent checks community/access, reads or updates the modeled MIB and selects the next numeric OID when requested.',[['OID',result.oid],['Value',result.value??result.type],['Error status',error]],{label:'MIB'});
 wire(r,'M',{type:'RESPONSE',id,community,bindings:[result],error,errorIndex});if(set&&!error)notify(old);return {result,error};}
 if(a.type==='WALK'){let current='1.3.6.1.2.1';for(let i=0;i<=objects.length;i++){const x=query('GETNEXT',current);if(x.timeout)return finish('Timeout');if(x.result.type==='endOfMibView')return finish('MIB walk complete');current=x.result.oid;}return finish('Walk limit reached');}
 const x=query(a.type,a.oid);return finish(x.timeout?'Timeout':x.error?'SET rejected · error '+x.error:x.result.type==='endOfMibView'?'End of MIB view':a.type+' successful');
}
