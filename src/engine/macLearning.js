import {crc32} from './osi.js';
export const switches=['S1','S2'],broadcast='ff:ff:ff:ff:ff:ff';
export const hosts=['A','B'].flatMap((side,s)=>[1,2,3].map((n,i)=>({id:side+n,label:'PC-'+side+n,kind:'pc',mac:'02:00:00:00:0'+(s+1)+':0'+n,position:[(s===0?-4.6:4.6)+(i-1)*2,0,2.1]})));
export const agingSeconds=300;
export function initialState(){return {time:0,moved:false,tables:{S1:{},S2:{}},sent:0,accepted:0,floods:0};}
export function network(state){
 const nodes=[...hosts.map(h=>h.id==='A3'&&state.moved?{...h,position:[1.7,0,3.5]}:h),{id:'S1',label:'Switch 1',kind:'switch',position:[-4.6,0,-.6]},{id:'S2',label:'Switch 2',kind:'switch',position:[4.6,0,-.6]}];
 const links=hosts.map(h=>{const sw=h.id==='A3'&&state.moved?'S2':h.id[0]==='A'?'S1':'S2';return {id:h.id+'-'+sw,a:h.id,b:sw,ports:{[sw]:'Fa0/'+(h.id==='A3'&&state.moved?4:h.id[1]),[h.id]:'NIC'}};});
 links.push({id:'uplink',a:'S1',b:'S2',ports:{S1:'Gi0/1',S2:'Gi0/1'}});
 return {type:'MAN',mode:'mac-learning',nodes,links,sites:[]};
}
const macBytes=s=>s.split(':').map(x=>parseInt(x,16));
export function makeFrame(source,dest){const payload=Uint8Array.from({length:46},(_,i)=>(i+65)%256);const body=Uint8Array.from([...macBytes(dest),...macBytes(source),0x88,0xb5,...payload]);const raw=new Uint8Array(64);raw.set(body);new DataView(raw.buffer).setUint32(60,crc32(body),true);return {raw,source,dest,valid:crc32(raw.slice(0,60))===new DataView(raw.buffer).getUint32(60,true)};}
export function runAction(previous,action){
 const state=JSON.parse(JSON.stringify(previous)),events=[],deliveries=[],decisions=[];
 const snap=()=>JSON.parse(JSON.stringify(state));
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:snap(),...extra});
 const expire=()=>{for(const sw of switches){const removed=[];for(const [mac,entry] of Object.entries(state.tables[sw]))if(state.time-entry.lastSeen>=agingSeconds){delete state.tables[sw][mac];removed.push(mac);}if(removed.length)add('decision',sw,'Age out '+removed.length+' entries','Dynamic entries expire after 300 simulated seconds without a source frame refreshing them. Destination lookup alone does not refresh the timer.',[['Removed MACs',removed.join(', ')],['Clock',state.time+' s']],{label:'AGED'});}};
 if(action.type==='advance'){
  if(!Number.isInteger(action.seconds)||action.seconds<1||action.seconds>3600)throw Error('Invalid time advance');state.time+=action.seconds;add('decision','S1','Advance simulation clock','No real waiting is required. Dynamic CAM entries are checked against the simulated clock.',[['Time',state.time+' s']],{label:'CLOCK'});expire();
 }else if(action.type==='clear'){
  for(const sw of switches){state.tables[sw]={};add('decision',sw,'Clear dynamic MAC table','Only this switch table is cleared; physical links stay connected.',[['Entries',0]],{label:'CLEAR'});}
 }else if(action.type==='move'){
  const old=state.moved?'S2':'S1',oldPort=state.moved?'Fa0/4':'Fa0/3';state.moved=!state.moved;const next=state.moved?'S2':'S1',nextPort=state.moved?'Fa0/4':'Fa0/3';
  for(const [mac,entry] of Object.entries(state.tables[old]))if(entry.port===oldPort)delete state.tables[old][mac];
  add('decision','A3','Move PC-A3 to '+next+' '+nextPort,'Old access port goes down and its dynamic entries are flushed on that switch. Other switch may still have a stale uplink mapping. Send a frame FROM A3 to update its location.',[['Old port',old+' '+oldPort],['New port',next+' '+nextPort],['MAC',hosts.find(h=>h.id==='A3').mac]],{label:'MOVE'});
 }else if(action.type==='send'){
  const a=hosts.find(h=>h.id===action.source),b=hosts.find(h=>h.id===action.destination);
  if(!a||(!action.broadcast&&(!b||a===b)))throw Error('Select different endpoints');
  const dest=action.broadcast?broadcast:b.mac,frame=makeFrame(a.mac,dest),t=network(state);state.sent++;expire();
  const linksAt=id=>t.links.filter(l=>l.a===id||l.b===id),other=(l,id)=>l.a===id?l.b:l.a;
  const send=(from,links,label,detail)=>{const targets=links.map(l=>other(l,from));add('link',from,label+' · '+from+' → '+targets.join(', '),detail,[['Source MAC',a.mac],['Destination MAC',dest],['Egress ports',links.map(l=>l.ports[from]).join(', ')],['Copies',links.length]],{to:targets[0],targets,edge:links[0].id,edges:links.map(l=>l.id),label,frame});};
  add('decision',a.id,'Build Ethernet frame','Source NIC creates a teaching Ethernet frame using local experimental EtherType 0x88B5. Destination MAC is selected directly; ARP is not part of this lab.',[['Source',a.mac],['Destination',dest],['FCS',frame.valid?'PASS':'FAIL']],{label:'FRAME',frame});
  function ingress(sw,link){
   const port=link.ports[sw],table=state.tables[sw],old=table[a.mac];
   table[a.mac]={port,lastSeen:state.time};
   add('decision',sw,old?(old.port===port?'Refresh source MAC':'MAC move · relearn source MAC'):'Learn new source MAC','Switch learns from the source MAC and ingress port, never from destination MAC alone.',[['Source MAC',a.mac],['Previous port',old?.port||'Unknown'],['Ingress port',port],['Last seen',state.time+' s']],{label:old&&old.port!==port?'RELEARN':'LEARN'});
   const found=table[dest],ports=linksAt(sw);let out,mode;
   if(dest===broadcast){out=ports.filter(l=>l.id!==link.id);mode='broadcast';}
   else if(!found){out=ports.filter(l=>l.id!==link.id);mode='unknown';}
   else if(found.port===port){out=[];mode='filter';}
   else{out=ports.filter(l=>l.ports[sw]===found.port);mode='known';}
   decisions.push({sw,mode,ingress:port,egress:out.map(l=>l.ports[sw])});
   if(mode==='broadcast'||mode==='unknown')state.floods++;
   add('decision',sw,mode==='unknown'?'Unknown unicast · flood':mode==='broadcast'?'Broadcast · flood':mode==='filter'?'Same-port filtering':'Known unicast · forward',mode==='filter'?'Destination is learned on ingress port; the switch does not send the frame back.':mode==='known'?'Destination MAC lookup selects exactly one egress port.':'Flood all other connected ports in this one VLAN; do not send back on ingress.',[['Destination MAC',dest],['Lookup',found?.port||'No unicast entry'],['Ingress',port],['Egress',out.map(l=>l.ports[sw]).join(', ')||'None']],{label:mode.toUpperCase(),frame});
   if(!out.length)return;
   send(sw,out,mode==='known'?'UNICAST':'FLOOD','One frame copy per selected egress port.');
   for(const l of out){const target=other(l,sw);if(switches.includes(target))ingress(target,l);else{const h=hosts.find(h=>h.id===target),accepted=dest===broadcast||h.mac===dest;if(accepted){deliveries.push(target);state.accepted++;}add(accepted?'delivered':'decision',target,accepted?'NIC accepts frame':'NIC ignores frame',accepted?'Destination MAC matches this NIC or broadcast.':'Flooded unknown unicast is not addressed to this NIC.',[['NIC MAC',h.mac],['Frame destination',dest]],{label:accepted?'ACCEPT':'IGNORE'});}}
  }
  const first=linksAt(a.id)[0];send(a.id,[first],'FRAME','NIC transmits to access port.');ingress(other(first,a.id),first);
  add(deliveries.length?'delivered':'error',a.id,'Transmission complete',deliveries.length?'Accepted by '+deliveries.join(', ')+'.':'No NIC accepted this frame. Inspect stale MAC mappings and send from the moved host to relearn.',[['Accepted by',deliveries.join(', ')||'None'],['Switch decisions',decisions.length]],{label:'RESULT'});
 }else throw Error('Unknown action');
 return {state,events,deliveries,decisions};
}
