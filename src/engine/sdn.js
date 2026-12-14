export const links=[{id:'A-S1',a:'A',b:'S1'},{id:'S1-S2',a:'S1',b:'S2'},{id:'S2-S4',a:'S2',b:'S4'},{id:'S1-S3',a:'S1',b:'S3'},{id:'S3-S4',a:'S3',b:'S4'},{id:'S4-B',a:'S4',b:'B'}];
export const core=links.slice(1,5).map(l=>l.id);
export const switches=['S1','S2','S3','S4'];
const nodes=[{id:'M',kind:'laptop',label:'Network application',position:[-7,0,-4]},{id:'C',kind:'server',label:'SDN controller',position:[0,0,-5]},{id:'A',kind:'pc',label:'Host A · 10.64.1.10',position:[-8,0,2]},{id:'S1',kind:'switch',label:'S1',position:[-4.5,0,2]},{id:'S2',kind:'switch',label:'S2',position:[0,0,0]},{id:'S3',kind:'switch',label:'S3',position:[0,0,4.5]},{id:'S4',kind:'switch',label:'S4',position:[4.5,0,2]},{id:'B',kind:'server',label:'Host B · 10.64.1.20',position:[8,0,2]}];
const control=[{id:'M-C',a:'M',b:'C'},...switches.map(id=>({id:'C-'+id,a:'C',b:id}))];
export const defaults=()=>({online:true,policy:'allow',preference:'upper',down:[],rules:{},clock:0,idle:60,delivered:0,dropped:0});
const clone=x=>JSON.parse(JSON.stringify(x));
export function topology(s){return {type:'WAN',mode:'sdn',nodes,links:[...links.map(l=>({...l,down:s.down.includes(l.id)})),...control.map(l=>({...l,down:!s.online,wireless:true}))],sites:[]};}
export function path(s){const order=s.preference==='upper'?['S2','S3']:['S3','S2'];for(const mid of order){if(!s.down.includes('S1-'+mid)&&!s.down.includes(mid+'-S4'))return ['S1',mid,'S4'];}return null;}
export function operate(previous,a){
 const s=clone(previous),events=[];
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:clone(s),...extra});
 const end=result=>{add('M',result,'Action complete in isolated SDN model.',[],{label:'RESULT'});return {state:s,events,result};};
 const hop=(from,to,label,detail)=>{const l=topology(s).links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);if(!l)throw Error('Missing link');add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 const drop=(at,reason)=>{s.dropped++;add(at,reason,'Frame dropped in model.',[],{kind:'error',label:'DROP'});return end(reason);};
 const flush=()=>{for(const id of Object.keys(s.rules)){hop('C',id,'FLOW DELETE','Conceptual controller flow removal.');delete s.rules[id];}};
 if(a.type==='settings'){
  if(a.key==='online'&&typeof a.value==='boolean'){s.online=a.value;return end('Controller availability updated');}
  if(!s.online)return end('Controller unavailable; policy unchanged');
  if(a.key==='policy'&&['allow','deny'].includes(a.value)||a.key==='preference'&&['upper','lower'].includes(a.value)){hop('M','C','NORTHBOUND','Application sends desired policy using conceptual northbound API.');s[a.key]=a.value;flush();return end('Policy updated; old rules removed');}
  throw Error('Invalid setting');
 }
 if(a.type==='link'){if(!core.includes(a.id))throw Error('Unknown core link');s.down=s.down.includes(a.id)?s.down.filter(x=>x!==a.id):[...s.down,a.id];add(links.find(l=>l.id===a.id).a,'Link state changed','Physical forwarding topology changed.',[['Link',a.id],['State',s.down.includes(a.id)?'Down':'Up']],{label:'LINK'});if(s.online){hop(links.find(l=>l.id===a.id).a,'C','PORT STATUS','Controller receives conceptual link-state notification.');flush();}return end('Link state updated');}
 if(a.type==='advance'){s.clock+=30;for(const id of Object.keys(s.rules))if(s.rules[id].expires<=s.clock)delete s.rules[id];return end('Idle timeout check complete');}
 if(a.type==='clear'){if(!s.online)return end('Controller unavailable');flush();return end('Flow tables cleared');}
 if(a.type!=='send')throw Error('Invalid operation');
 hop('A','S1','DATA','Host A sends synthetic IPv4 frame toward Host B.');
 let current='S1',visited=[];
 if(!s.rules.S1){
  add('S1','Table miss','No matching destination flow entry.',[],{label:'MISS'});
  if(!s.online)return drop('S1','Controller unavailable: table miss');
  hop('S1','C','PACKET IN','Conceptual southbound request for forwarding decision.');
  if(s.policy==='deny'){hop('C','S1','DROP DECISION','Controller policy denies this flow.');return drop('S1','Controller policy denied flow');}
  const route=path(s);if(!route)return drop('S1','No available path');
  add('C','Compute forwarding path','Choose preferred live two-hop core route.',[['Path',route.join(' → ')]],{label:'PATH'});
  for(let i=route.length-1;i>=0;i--){const id=route[i],next=route[i+1]||'B';hop('C',id,'FLOW MOD','Install conceptual destination match and output action.');s.rules[id]={match:'10.64.1.20/32',out:next,expires:s.clock+s.idle,hits:0};add(id,'Flow installed','Rule matches destination IPv4 address in this simplified model.',[['Output',next]],{label:'RULE'});}
  hop('C','S1','PACKET OUT','Release buffered first packet for forwarding.');
 }
 while(current!=='B'){
  if(visited.includes(current))return drop(current,'Forwarding loop detected');visited.push(current);
  const r=s.rules[current];if(!r)return drop(current,'Downstream table miss (simplified)');
  const l=links.find(x=>x.a===current&&x.b===r.out||x.b===current&&x.a===r.out);if(!l||s.down.includes(l.id))return drop(current,'Installed rule points to failed link');
  r.hits++;r.expires=s.clock+s.idle;hop(current,r.out,'FLOW HIT','Forward using installed data-plane entry without consulting controller.');current=r.out;
 }
 s.delivered++;add('B','Packet delivered','Host B receives modeled data.',[],{kind:'delivered',label:'RX'});return end('Packet delivered');
}
