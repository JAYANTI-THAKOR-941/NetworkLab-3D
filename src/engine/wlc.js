export const aps=['A','B','C'];
export const clients=['P','L'];
export const defaults=()=>({online:true,trust:true,ssid:'Prakshal-Campus',vlan:20,enabled:true,aps:Object.fromEntries(aps.map((id,i)=>[id,{online:true,joined:false,channel:[1,6,11][i],profile:null}])),clients:{P:{zone:'A',ap:null},L:{zone:'C',ap:null}}});
export function topology(s){return {type:'MAN',mode:'wlc',nodes:[{id:'W',kind:'server',label:'WLC · '+(s.online?'Online':'Offline'),position:[0,0,-4]},{id:'S',kind:'switch',label:'Distribution switch',position:[0,0,-1.8]},{id:'T',kind:'server',label:'Campus server',position:[8,0,-3]},...aps.map((id,i)=>({id,kind:'ap',label:'AP '+id+' · '+(s.aps[id].joined?'Joined':'Unjoined'),position:[(i-1)*5,0,1],coverage:2.8})),...clients.map((id,i)=>({id,kind:i?'laptop':'phone',label:i?'Laptop':'Phone',position:[(aps.indexOf(s.clients[id].zone)-1)*5+(i?.7:-.7),0,3.5]}))],links:[{id:'W-S',a:'W',b:'S',down:!s.online},{id:'S-T',a:'S',b:'T'},...aps.map(id=>({id:'S-'+id,a:'S',b:id,down:!s.aps[id].online})),...clients.map(id=>({id:s.clients[id].zone+'-'+id,a:s.clients[id].zone,b:id,wireless:true,down:!s.aps[s.clients[id].zone].online}))],sites:[]};}
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[];const ap=a.ap||'A',client=a.client||'P';if(!aps.includes(ap)||!clients.includes(client))throw Error('Invalid device');
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),...extra});
 const end=result=>{add('W',result,'Action complete in simulated campus WLAN.',[],{label:'RESULT'});return {state:s,events,result};};
 const hop=(from,to,label,detail)=>{const l=topology(s).links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);if(!l)throw Error('Missing topology link');add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 const clear=id=>{s.aps[id].joined=false;s.aps[id].profile=null;for(const c of clients)if(s.clients[c].ap===id)s.clients[c].ap=null;};
 const sync=id=>{s.aps[id].profile={ssid:s.ssid,vlan:s.vlan,enabled:s.enabled};};
 const control=(id,rev,label)=>{const path=rev?['W','S',id]:[id,'S','W'];for(let i=0;i<2;i++)hop(path[i],path[i+1],label,'Conceptual CAPWAP control exchange over UDP 5246; DTLS protects the established control channel. Discovery precedes DTLS.');};
 if(a.type==='settings'){
  if(a.key==='online'&&typeof a.value==='boolean'){s.online=a.value;if(!s.online)aps.forEach(clear);}
  else if(a.key==='trust'&&typeof a.value==='boolean')s.trust=a.value;
  else if(a.key==='apOnline'&&typeof a.value==='boolean'){s.aps[ap].online=a.value;if(!a.value)clear(ap);}
  else throw Error('Invalid setting');return end('Settings updated');
 }
 if(a.type==='join'){
  if(!s.aps[ap].online)return end('AP powered off');if(s.aps[ap].joined)return end('AP already joined');
  add(ap,'AP obtains management connectivity','Management addressing and controller address discovery are preconfigured in this lab.',[],{label:'BOOT'});
  hop(ap,'S','Discovery Request','CAPWAP controller discovery on UDP 5246.');
  if(!s.online)return end('Discovery timeout: controller unavailable');
  hop('S','W','Discovery Request','Forward discovery to known controller.');control(ap,true,'Discovery Response');
  control(ap,false,'DTLS handshake');if(!s.trust)return end('Join failed: modeled certificate trust rejection');
  control(ap,false,'Join Request');control(ap,true,'Join Response');s.aps[ap].joined=true;sync(ap);control(ap,true,'Configuration update');add(ap,'AP operational','Controller supplies WLAN profile and radio settings.',[['SSID',s.ssid],['VLAN',s.vlan]],{label:'RUN'});return end('AP joined');
 }
 if(a.type==='profile'){
  if(!s.online)return end('Controller offline');
  if(!['Prakshal-Campus','Prakshal-Guest'].includes(a.ssid)||![20,30].includes(a.vlan)||typeof a.enabled!=='boolean')throw Error('Invalid WLAN profile');
  const changed=s.ssid!==a.ssid||s.vlan!==a.vlan||s.enabled!==a.enabled;Object.assign(s,{ssid:a.ssid,vlan:a.vlan,enabled:a.enabled});
  for(const id of aps.filter(id=>s.aps[id].joined)){sync(id);control(id,true,'WLAN configuration');}
  if(changed)for(const id of clients)s.clients[id].ap=null;
  return end('WLAN profile pushed to joined APs');
 }
 const c=s.clients[client];
 if(a.type==='move'){if(!aps.includes(a.zone))throw Error('Invalid zone');const old=c.ap;c.zone=a.zone;if(old===a.zone)return end('Client remains in current cell');c.ap=null;add(client,'Client moves into new cell','Client chooses next AP in this schematic coverage model.',[['Old AP',old||'None'],['New zone',a.zone]],{label:'MOVE'});if(!old)return end('Client moved; associate first');}
 if(a.type==='connect'||a.type==='move'){
  const target=c.zone,d=s.aps[target];if(!s.online||!d.online||!d.joined||!d.profile?.enabled)return end('Association unavailable');
  hop(client,target,'Association request','WLAN security authentication is assumed successful in this lab.');control(target,false,'Client association event');control(target,true,'Client authorization');c.ap=target;hop(target,client,'Association accepted','Client authorized on the centrally configured WLAN.');return end(a.type==='move'?'Roamed to AP '+target:'Associated to AP '+target);
 }
 if(a.type==='send'){
  if(!s.online||!c.ap||!s.aps[c.ap].joined||!s.enabled)return end('No authorized data path');
  const id=c.ap;hop(client,id,'Wireless data','802.11 data reaches associated AP.');hop(id,'S','CAPWAP data','Conceptual centrally switched data tunnel on UDP 5247.');hop('S','W','CAPWAP data','Controller terminates tunnel. Data channel encryption is deployment-dependent.');hop('W','S','VLAN '+s.vlan,'Controller forwards client traffic onto mapped wired VLAN.');hop('S','T','Ethernet data','Campus server receives payload.');return end('Data delivered');
 }
 throw Error('Unknown action');
}
