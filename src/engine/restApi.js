export const defaults=()=>({online:true,devices:[{id:'R1',hostname:'HQ-Router',type:'router',managementIP:'192.0.2.1',enabled:true},{id:'S1',hostname:'Campus-Switch',type:'switch',managementIP:'192.0.2.2',enabled:true}],next:2,history:[]});
export const methods=['GET','POST','PUT','PATCH','DELETE'];
export const paths=['/api/devices','/api/devices/R1','/api/devices/S1','/api/devices/R2','/api/devices/UNKNOWN'];
export const topology=s=>({type:'MAN',mode:'rest-api',nodes:[{id:'C',kind:'laptop',label:'Automation client',position:[-7,0,2]},{id:'S',kind:'switch',label:'Management switch',position:[-3,0,0]},{id:'A',kind:'server',label:'REST API controller',position:[1,0,-3]},{id:'R',kind:'router',label:'Managed router',position:[6,0,-1]},{id:'W',kind:'switch',label:'Managed switch',position:[6,0,3]}],links:[{id:'C-S',a:'C',b:'S'},{id:'S-A',a:'S',b:'A',down:!s.online},{id:'S-R',a:'S',b:'R'},{id:'S-W',a:'S',b:'W'}],sites:[]});
const clone=x=>JSON.parse(JSON.stringify(x));
const ipv4=s=>typeof s==='string'&&s.split('.').length===4&&s.split('.').every(x=>/^\d{1,3}$/.test(x)&&+x<=255);
const valid=d=>typeof d.hostname==='string'&&/^[a-zA-Z0-9-]{1,32}$/.test(d.hostname)&&['router','switch'].includes(d.type)&&ipv4(d.managementIP)&&typeof d.enabled==='boolean';
const fields=['hostname','type','managementIP','enabled'];
const statusNames={200:'OK',201:'Created',204:'No Content',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',409:'Conflict',415:'Unsupported Media Type',422:'Unprocessable Content',503:'Service Unavailable'};
export const examples={GET:'',POST:JSON.stringify({id:'R2',hostname:'Branch-Router',type:'router',managementIP:'192.0.2.3',enabled:true},null,2),PUT:JSON.stringify({hostname:'Updated-Router',type:'router',managementIP:'192.0.2.10',enabled:true},null,2),PATCH:JSON.stringify({enabled:false},null,2),DELETE:''};
export function operate(previous,a){
 const s=clone(previous),events=[];let response=null;
 const add=(at,title,detail,f=[],extra={})=>events.push({kind:'decision',at,title,detail,fields:f,state:clone(s),response:response?clone(response):null,...extra});
 const end=result=>{add('C',result,'Action complete in local API simulator.',[],{label:'RESULT'});return {state:s,events,response,result};};
 const hop=(from,to,label,detail)=>{const l=topology(s).links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 if(a.type==='settings'){s.online=Boolean(a.online);return end('Controller availability updated');}
 if(a.type==='clear'){s.history=[];return end('Request history cleared');}
 if(a.type!=='request'||!methods.includes(a.method)||typeof a.path!=='string'||!['admin','viewer','none'].includes(a.role))throw Error('Invalid request');
 const {method,path,role}=a;
 const respond=(status,body=null,headers={})=>{response={status,statusText:statusNames[status],body,headers:{...(body!==null?{'Content-Type':'application/json'}:{}),...headers}};s.history.push({method,path,status,role});add('A',status+' '+response.statusText,'Controller returns the modeled HTTP response.',[['Status',status],['Content',body===null?'No response body':'JSON']],{label:String(status)});hop('A','S','HTTP response','Response travels back over management network.');hop('S','C','HTTP response','Client receives status and optional JSON body.');return end(status+' '+response.statusText);};
 add('C','Construct HTTP request','A REST-style resource request is built using method, path, headers and optional JSON.',[['Method',method],['Path',path],['Role',role]],{label:'REQUEST'});hop('C','S','HTTP request','Send request over isolated modeled management LAN.');
 if(!s.online){s.history.push({method,path,status:'Timeout',role});add('S','Controller unreachable','No HTTP response was received; a transport timeout is not an HTTP status.',[],{kind:'error',label:'TIMEOUT'});return end('Transport timeout');}
 hop('S','A','HTTP request','Controller receives request. Real deployments should use HTTPS.');
 if(role==='none')return respond(401,{error:'Authentication required'},{'WWW-Authenticate':'Bearer'});
 if(role==='viewer'&&method!=='GET')return respond(403,{error:'Read-only role'});
 const match=/^\/api\/devices(?:\/([A-Za-z0-9-]+))?$/.exec(path);
 if(!match)return respond(404,{error:'Unknown resource'});
 const id=match[1],index=s.devices.findIndex(d=>d.id===id);
 if(method==='GET')return id?(index<0?respond(404,{error:'Device not found'}):respond(200,s.devices[index])):respond(200,{devices:s.devices});
 if(method==='POST'&&id||method!=='POST'&&!id)return respond(405,{error:'Method not supported on this resource'},{Allow:id?'GET, PUT, PATCH, DELETE':'GET, POST'});
 if(method!=='POST'&&index<0)return respond(404,{error:'Device not found'});
 if(method==='DELETE'){s.devices.splice(index,1);return respond(204);}
 if(!a.json)return respond(415,{error:'Expected application/json'});
 let body;try{body=JSON.parse(a.body)}catch{return respond(400,{error:'Malformed JSON'});}
 if(!body||typeof body!=='object'||Array.isArray(body))return respond(422,{error:'Expected JSON object'});
 const permitted=method==='POST'?['id',...fields]:fields;
 if(Object.keys(body).some(k=>!permitted.includes(k)))return respond(422,{error:'Unknown or immutable field'});
 if(method==='POST'&&(typeof body.id!=='string'||!/^R[0-9]+$|^S[0-9]+$/.test(body.id)))return respond(422,{error:'Invalid device ID'});
 if(method==='POST'&&s.devices.some(d=>d.id===body.id))return respond(409,{error:'Device ID already exists'});
 const candidate=method==='PATCH'?{...s.devices[index],...body}:method==='PUT'?{id,...body}:{...body};
 if(!valid(candidate)||method==='PATCH'&&!Object.keys(body).length)return respond(422,{error:'Missing or invalid device fields'});
 if(s.devices.some((d,i)=>d.managementIP===candidate.managementIP&&(method==='POST'||i!==index)))return respond(409,{error:'Management IP already exists'});
 add('A','Validate and update resource','Schema and role checks passed; update local simulated inventory.',[['Device',candidate.id]],{label:'APPLY'});
 if(method==='POST'){s.devices.push(candidate);return respond(201,candidate,{Location:'/api/devices/'+candidate.id});}
 s.devices[index]=candidate;return respond(200,candidate);
}
