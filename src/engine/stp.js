import {crc32} from './osi.js';
export const bridges=['S1','S2','S3','S4'];
export const hosts=bridges.map((s,i)=>({id:'P'+(i+1),label:'PC-'+(i+1),kind:'pc',switch:s,position:[[-7,-4,4,7][i],0,3.2]}));
const positions=[[-5,0,-2.8],[0,0,-3.5],[0,0,.2],[5,0,-2.8]];
export const links=[['S1','S2'],['S1','S3'],['S2','S3'],['S2','S4'],['S3','S4']].map(([a,b],i)=>({id:a+'-'+b,a,b,ports:{[a]:i+1,[b]:i+1}}));
export const bridgeMAC=id=>'02:00:00:00:25:0'+id.slice(1);
export function defaults(){return {priorities:{S1:24576,S2:32768,S3:32768,S4:32768},costs:Object.fromEntries(links.map(l=>[l.id,4])),failed:'',enabled:true};}
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bid=(c,s)=>c.priorities[s]+1; // VLAN 1 extended system ID
const compareBridge=(c,a,b)=>cmp(bid(c,a),bid(c,b))||cmp(bridgeMAC(a),bridgeMAC(b));
const other=(l,s)=>l.a===s?l.b:l.a;
export function compute(c){
 const active=links.filter(l=>l.id!==c.failed),roots={},distance={},parent={},roles={};
 const unvisited=new Set(bridges);
 while(unvisited.size){
  const seed=[...unvisited][0],component=[seed];unvisited.delete(seed);
  for(let i=0;i<component.length;i++)for(const l of active.filter(l=>l.a===component[i]||l.b===component[i])){const n=other(l,component[i]);if(unvisited.delete(n))component.push(n);}
  const root=[...component].sort((a,b)=>compareBridge(c,a,b))[0];
  for(const s of component){roots[s]=root;distance[s]=s===root?0:Infinity;}
  for(let i=0;i<component.length-1;i++)for(const l of active.filter(l=>component.includes(l.a))){distance[l.a]=Math.min(distance[l.a],distance[l.b]+c.costs[l.id]);distance[l.b]=Math.min(distance[l.b],distance[l.a]+c.costs[l.id]);}
  for(const s of component)if(s!==root){const candidates=active.filter(l=>(l.a===s||l.b===s)&&distance[other(l,s)]+c.costs[l.id]===distance[s]).sort((x,y)=>compareBridge(c,other(x,s),other(y,s))||x.ports[other(x,s)]-y.ports[other(y,s)]||x.ports[s]-y.ports[s]);parent[s]=candidates[0]?.id;}
 }
 for(const l of links){
  if(l.id===c.failed){roles[l.id]={[l.a]:'Down',[l.b]:'Down'};continue;}
  const d=distance[l.a]-distance[l.b]||compareBridge(c,l.a,l.b),designated=d<=0?l.a:l.b,non=other(l,designated);
  roles[l.id]={[designated]:'Designated',[non]:parent[non]===l.id?'Root':'Blocking'};
 }
 const forwarding=active.filter(l=>!c.enabled||Object.values(roles[l.id]).every(r=>r!=='Blocking')).map(l=>l.id);
 return {roots,distance,parent,roles,forwarding,blocked:active.filter(l=>c.enabled&&!forwarding.includes(l.id)).map(l=>l.id)};
}
export function topology(c,plan=compute(c)){return {type:'MAN',mode:'stp',nodes:[...bridges.map((s,i)=>({id:s,label:s+(c.enabled&&plan.roots[s]===s?' · ROOT':''),kind:'switch',position:positions[i]})),...hosts],links:[...links.map(l=>({...l,blocked:plan.blocked.includes(l.id)})),...hosts.map(h=>({id:h.id+'-'+h.switch,a:h.id,b:h.switch}))],sites:[]};}
const bytes=mac=>mac.split(':').map(x=>parseInt(x,16));
export function bpdu(c,plan,s,l){
 const root=plan.roots[s],body=new Uint8Array(35),v=new DataView(body.buffer);
 // Classic configuration BPDU: protocol 0, version 0, type 0, flags 0.
 v.setUint16(5,bid(c,root));body.set(bytes(bridgeMAC(root)),7);v.setUint32(13,plan.distance[s]);v.setUint16(17,bid(c,s));body.set(bytes(bridgeMAC(s)),19);v.setUint16(25,0x8000|l.ports[s]);
 v.setUint16(27,s===root?0:256);v.setUint16(29,20*256);v.setUint16(31,2*256);v.setUint16(33,15*256);
 const llc=[0x42,0x42,0x03,...body],eth=Uint8Array.from([...bytes('01:80:c2:00:00:00'),...bytes(bridgeMAC(s)),0,llc.length,...llc,...Array(46-llc.length).fill(0)]),frame=new Uint8Array(64);frame.set(eth);new DataView(frame.buffer).setUint32(60,crc32(eth),true);
 return {body,frame,valid:crc32(frame.slice(0,60))===new DataView(frame.buffer).getUint32(60,true),root,sender:s,cost:plan.distance[s],port:l.ports[s]};
}
export function journey(c,source='P1'){
 const src=hosts.find(h=>h.id===source);if(!src)throw Error('Unknown source');
 const plan=compute(c),events=[],counts=Object.fromEntries(hosts.map(h=>[h.id,0]));let copies=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,counts:{...counts},copies,...extra});
 if(c.enabled){
  add('decision',plan.roots[src.switch],'Elect root bridge','Lowest Bridge ID wins: priority including VLAN system ID, then MAC address. Model calculates converged roles for one spanning-tree instance.',bridges.map(s=>[s,(bid(c,s))+' / '+bridgeMAC(s)]),{label:'ROOT'});
  for(const l of links.filter(l=>l.id!==c.failed)){const sender=[l.a,l.b].find(s=>plan.roles[l.id][s]==='Designated'),receiver=other(l,sender),p=bpdu(c,plan,sender,l);add('link',sender,'Configuration BPDU · '+sender+' → '+receiver,'Designated bridge advertises its selected root ID and path cost. Blocking ports still receive BPDUs. These are illustrative steady-state configuration BPDUs, not a timed election trace.',[['Root ID',p.root],['Sender',sender],['Root path cost',p.cost],['Port ID','0x'+(0x8000|p.port).toString(16)],['Destination MAC','01:80:c2:00:00:00']],{to:receiver,edge:l.id,label:'BPDU',bpdu:p});}
  for(const s of bridges)add('decision',s,s+' · root path and port roles','Root port is the lowest-cost path toward root; equal costs use upstream bridge ID, then port IDs. On each segment the better advertised path is designated.',[['Root',plan.roots[s]],['Path cost',plan.distance[s]],['Root port',plan.parent[s]||'None'],...links.filter(l=>l.a===s||l.b===s).map(l=>[l.id,plan.roles[l.id][s]])],{label:'ROLES'});
  add('decision',src.switch,'Converged forwarding tree','Blocking ports do not forward user data. Root and designated ports forward after classic STP transitions. Lab skips real convergence timers.',[['Forwarding links',plan.forwarding.join(', ')],['Blocked links',plan.blocked.join(', ')||'None']],{label:'TREE'});
 }else add('decision',src.switch,'STP disabled · all active links forward','Redundant Layer 2 links can loop broadcast frames. Ethernet has no hop limit. Lab caps the visualization at six waves to avoid an infinite simulation.',[['Active links',plan.forwarding.join(', ')]],{label:'LOOP RISK'});
 add('link',src.id,'Send one broadcast','Source PC transmits one broadcast frame.',[['Destination','ff:ff:ff:ff:ff:ff']],{to:src.switch,edge:src.id+'-'+src.switch,label:'BROADCAST'});
 let wave=[{sw:src.switch,from:null}];
 for(let w=0;wave.length&&w<6;w++){
  const next=[];
  for(const {sw,from} of wave){
   const h=hosts.find(h=>h.switch===sw);if(h.id!==src.id||from!==null){counts[h.id]++;copies++;add('link',sw,'Broadcast copy to '+h.label,'Each copy reaches this access port. Repeated copies indicate a loop.',[['Wave',w+1],['Copies received',counts[h.id]]],{to:h.id,edge:h.id+'-'+sw,label:'BROADCAST'});}
   const out=links.filter(l=>plan.forwarding.includes(l.id)&&(l.a===sw||l.b===sw)&&other(l,sw)!==from);
   if(out.length){const targets=out.map(l=>other(l,sw));copies+=out.length;add('link',sw,'Flood forwarding links · wave '+(w+1),'Flood except ingress. STP blocking ports are excluded when enabled.',[['Egress',out.map(l=>l.id).join(', ')],['Copies',out.length]],{to:targets[0],targets,edges:out.map(l=>l.id),edge:out[0].id,label:'FLOOD'});targets.forEach(n=>next.push({sw:n,from:sw}));}
  }wave=next;
 }
 const looping=wave.length>0;
 add(looping?'error':'delivered',src.switch,looping?'Broadcast loop · demonstration capped':'Broadcast transmission complete',looping?'Copies are still circulating after six simulated waves. The cap is a lab safeguard, not an Ethernet TTL.':'No further copies remain; reachable PCs receive the broadcast once in a loop-free tree.',[['Total modeled egress copies',copies],['Continuing loop',looping?'Yes':'No']],{label:looping?'LOOP':'DONE'});
 return {plan,events,counts,copies,looping};
}
