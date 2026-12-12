export const topologyModes={
 star:{name:'Star',role:'Central switch · Ethernet LAN',description:'Har PC dedicated cable se central switch ko connect hota hai. Ek access cable fail hone par sirf us device ka connection affect hota hai; central switch failure sabko affect karta hai.'},
 bus:{name:'Bus',role:'Shared coaxial backbone · legacy Ethernet',description:'Sab stations ek shared backbone par connected hain. Signal dono directions mein propagate hota hai; terminators reflections reduce karte hain. Shared backbone fault poore bus ko disrupt kar sakta hai.'},
 ring:{name:'Ring',role:'Single directional logical token ring (legacy)',description:'Stations circular path mein connected hain. Token access control ka concept use hota hai; frame next station se pass hota hai, receiver copy karta hai aur sender returned frame remove karta hai.'},
 mesh:{name:'Mesh',role:'Full mesh of routed core devices',description:'Core routers har other core router se connected hain. Multiple paths provide redundancy. Is demo mein failed link exclude karke shortest-hop alternate route calculate hota hai.'}
};
export function topologyGraph(mode){
 if(!topologyModes[mode])throw Error('Unknown topology');
 const nodes=[],links=[],hosts=[];
 const add=(id,label,kind,x,z)=>{const n={id,label,kind,position:[x,0,z]};nodes.push(n);return n};
 const host=(i,x,z)=>{const n=add('PC'+i,'PC-'+i,'pc',x,z);n.ip='192.168.'+(mode==='mesh'?i:10)+'.10';if(mode!=='mesh')n.ip='192.168.10.'+(10+i);hosts.push(n);return n.id};
 const link=(a,b,kind='access')=>links.push({id:a+'--'+b,a,b,kind});
 if(mode==='star'){add('SW','Central switch','switch',0,0);for(let i=1;i<=6;i++){const angle=(i-1)*Math.PI/3;link(host(i,3.45*Math.cos(angle),2.65*Math.sin(angle)),'SW');}}
 if(mode==='bus'){for(let i=1;i<=6;i++){const x=-3.75+(i-1)*1.5;add('T'+i,'Tap '+i,'tap',x,0);link(host(i,x,i%2?1.85:-1.85),'T'+i);if(i>1)link('T'+(i-1),'T'+i,'backbone');}add('L','Terminator A','terminator',-4.55,0);add('R','Terminator B','terminator',4.55,0);link('L','T1','backbone');link('T6','R','backbone');}
 if(mode==='ring'){for(let i=1;i<=6;i++){const a=(i-1)*Math.PI/3;host(i,3.45*Math.cos(a),2.65*Math.sin(a));}for(let i=1;i<=6;i++)link('PC'+i,'PC'+(i%6+1),'ring');}
 if(mode==='mesh'){const coords=[[-2,-1.25],[2,-1.25],[2,1.25],[-2,1.25]];for(let i=1;i<=4;i++){const [x,z]=coords[i-1];add('R'+i,'Router '+i,'router',x,z);link(host(i,x*1.8,z*2),'R'+i);}for(let i=1;i<=4;i++)for(let j=i+1;j<=4;j++)link('R'+i,'R'+j,'core');}
 return {type:'LAN',mode,nodes,links,hosts,sites:[]};
}
function route(t,a,b,failed=''){
 const q=[[a]],seen=new Set([a]);while(q.length){const p=q.shift(),last=p.at(-1);if(last===b)return p;for(const l of t.links){if(l.id===failed)continue;const n=l.a===last?l.b:l.b===last?l.a:null;if(n&&!seen.has(n)){seen.add(n);q.push([...p,n]);}}}return [];
}
export function topologyJourney(mode,source,destination,{failedLink='',centralDown=false}={}){
 const t=topologyGraph(mode),a=t.hosts.find(n=>n.id===source),b=t.hosts.find(n=>n.id===destination);
 if(!a||!b||a===b)throw Error('Choose distinct stations');
 const events=[],get=id=>t.nodes.find(n=>n.id===id),edge=(a,b)=>t.links.find(l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a));
 const failed=t.links.find(l=>l.id===failedLink);
 const push=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,...extra});
 const send=(from,targets,title,detail,fields=[],label='FRAME')=>push('link',from,title,detail,fields,{targets,to:targets[0],edges:targets.map(to=>edge(from,to).id),edge:edge(from,targets[0]).id,label});
 const stop=(at,title,detail)=>push('error',at,title,detail,[['Result','Communication failed']],{label:'STOP'});
 const base=route(t,source,destination),active=route(t,source,destination,failedLink);
 let copied=false;
 push('decision',source,'Prepare communication',topologyModes[mode].description,[['Source',a.label+' · '+a.ip],['Destination',b.label+' · '+b.ip],['Link status',failed?failed.id:'All links up']]);
 if(mode==='star'){
  if(edge(source,'SW').id===failedLink)stop(source,'Source cable disconnected','Source frame cannot reach central switch.');
  else{send(source,['SW'],'Source → central switch','Frame central switch ke ingress port par aata hai.',[['Source',a.label],['Destination',b.label]]);
   if(centralDown)stop('SW','Central switch offline','Central device down hone se all attached devices isolated hain.');
   else if(edge('SW',destination).id===failedLink)stop('SW','Destination access cable disconnected','Destination port unavailable hai; other access links unaffected.');
   else{send('SW',[destination],'Forward to destination port','Learned destination MAC assumed. Switch sirf correct port par frame forward karta hai.',[['Other ports','Idle']]);copied=true;}
  }
 }else if(mode==='bus'){
  const st='T'+source.slice(2),dt='T'+destination.slice(2);
  if(edge(source,st).id===failedLink)stop(source,'Source tap disconnected','Source cannot inject a signal onto the bus.');
  else if(failed?.kind==='backbone')stop(st,'Shared backbone disrupted','Open coaxial backbone or disconnected terminator can cause impedance mismatch and reflections. This lab models it as an unusable shared bus; exact electrical behavior is not simulated.');
  else{
   send(source,[st],'Inject signal onto shared bus','NIC shared coaxial cable par signal transmit karti hai.',['Shared medium'].map(v=>['Medium',v]),'BITS');
   const start=Number(st.slice(1));let frontier=[start],seen=new Set([start]);
   while(frontier.length){const next=[];for(const i of frontier){const id='T'+i,targets=[];if(i===1)targets.push('L');if(i===6)targets.push('R');for(const k of [i-1,i+1])if(k>=1&&k<=6&&!seen.has(k)){seen.add(k);next.push(k);targets.push('T'+k);}const h='PC'+i;if(h!==source&&edge(id,h).id!==failedLink)targets.push(h);
    if(targets.length)send(id,targets,'Signal reaches tap '+i,'Signal backbone par spread hota hai aur attached NIC tak pahunchta hai. Terminator signal absorb karta hai; tap switch nahi hai.',[['Attached station',h],['Destination filtering',h===destination?'Accept if connected':'Other NIC ignores unicast'],['Transmission','Conceptual propagation; events shown sequentially']],'BITS');
   }frontier=next;}
   if(edge(dt,destination).id===failedLink)stop(dt,'Destination tap disconnected','Backbone still works, but selected destination is isolated.');else copied=true;
  }
 }else if(mode==='ring'){
  let current=Number(source.slice(2));
  push('decision',source,'Token access','Sender free token acquire karta hai (assumed). Single direction mein data frame circulate hoga.',[['Direction','PC1 → PC2 → … → PC6 → PC1']]);
  for(let i=0;i<6;i++){
   const from='PC'+current,to='PC'+(current%6+1);if(edge(from,to).id===failedLink){stop(from,'Ring continuity broken','Single ring mein bypass ya protection nahi hai. Frame circulation incomplete hai; token recovery not modeled.');break;}
   send(from,[to],get(from).label+' → '+get(to).label,'Station frame ko next neighbor par relay karta hai. Destination station frame copy karta hai; others relay.',[['Direction','One-way'],['Receiver copied',copied?'Yes':'Not yet']],'RING FRAME');
   if(to===destination){copied=true;push('decision',to,'Destination copies frame','Destination payload copy karta hai, frame ring par continue karta hai.',[['Frame','Continues toward source']],{label:'COPY'});}
   current=current%6+1;
  }
  if(events.at(-1).kind!=='error')push('decision',source,'Sender strips returned frame','Frame full loop complete karta hai. Sender returned frame remove karta hai aur token release ka concept demonstrate hota hai.',[['Token','Released (conceptual)']],{label:'TOKEN'});
 }else{
  if(!active.length)stop(source,'No available path','Failed access link isolates endpoint; core redundancy cannot repair a disconnected host.');
  else{push('decision',source,base.join()!==active.join()?'Alternate path selected':'Shortest-hop path selected','Fixed graph mein available links se BFS shortest-hop path choose kiya gaya. Real routing protocol convergence simulate nahi hoti.',[['Original path',base.join(' → ')],['Available path',active.join(' → ')],['Core links','Full mesh']],{label:'ROUTE'});
   let ttl=64;for(let i=0;i<active.length-1;i++){const from=active[i],to=active[i+1],router=get(from).kind==='router';if(router)ttl--;send(from,[to],get(from).label+' → '+get(to).label,router?'Router next-hop interface par new frame send karta hai; IP TTL decrement hota hai.':'Host local gateway ko packet send karta hai.',[['TTL',ttl],['Destination IP',b.ip],['Path link',edge(from,to).id]],'IP PACKET');}copied=true;
  }
 }
 if(events.at(-1).kind!=='error'&&copied)push('delivered',destination,'Communication complete','Selected destination ne data receive kiya. Topology ke forwarding behavior ko compare karo.',[['Result','Success']],{label:'RECEIVED'});
 return {topology:t,events,base,active,success:events.at(-1).kind==='delivered',copied};
}
