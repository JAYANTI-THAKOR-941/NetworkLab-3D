export const deviceModes={
 hub:{name:'Hub',layer:'Layer 1 · Physical',description:'Hub ek multiport repeater hai. Incoming signal ko baaki connected ports par repeat karta hai. MAC address learning ya filtering nahi karta.'},
 switch:{name:'Switch',layer:'Layer 2 · Data Link',description:'Switch source MAC se port learn karta hai. Unknown unicast aur broadcast flood hote hain; known unicast sirf destination port par forward hota hai.'},
 router:{name:'Router',layer:'Layer 3 · Network',description:'Router destination IP aur routing table ke basis par next hop choose karta hai. Har routed hop par TTL decrement aur Ethernet header replace hota hai.'}
};
const mac=n=>'02:00:00:00:00:'+n.toString(16).padStart(2,'0');
export function deviceTopology(mode){
 if(!deviceModes[mode])throw Error('Unknown mode');
 const hosts=[1,2,3,4].map((n,i)=>({id:'PC'+n,label:'PC-'+n,kind:'pc',ip:'192.168.'+(mode==='router'&&n>2?2:1)+'.'+(10+n),mac:mac(n),position:mode==='router'?[-3.3,-1.7,1.7,3.3].map(x=>[x,0,2])[i]:[[-3.1,0,2],[-1.05,0,2],[1.05,0,2],[3.1,0,2]][i]}));
 const nodes=[...hosts],links=[];
 const link=(a,b,port)=>links.push({id:a+'--'+b,a,b,port});
 if(mode!=='router'){nodes.push({id:'D',label:mode==='hub'?'Hub-01':'Switch-01',kind:mode,position:[0,0,-.5]});hosts.forEach((h,i)=>link(h.id,'D','Fa0/'+(i+1)));}
 else{nodes.push({id:'S1',label:'Switch-A',kind:'switch',position:[-2.5,0,0]},{id:'S2',label:'Switch-B',kind:'switch',position:[2.5,0,0]},{id:'R',label:'Router-01',kind:'router',position:[0,0,-2]});hosts.forEach((h,i)=>link(h.id,i<2?'S1':'S2','Fa0/'+(i%2+1)));link('S1','R','G0/0');link('S2','R','G0/1');}
 return {type:'LAN',mode,nodes,hosts,links,sites:[{id:1,label:mode==='router'?'TWO ROUTED SUBNETS':'ONE SHARED LAN',network:mode==='router'?'192.168.1.0/24 & 192.168.2.0/24':'192.168.1.0/24',position:[0,0,0]}]};
}
export function deviceJourney(mode,sourceId,destinationId,{traffic='unicast',gateway=true}={}){
 const t=deviceTopology(mode),a=t.hosts.find(n=>n.id===sourceId),b=t.hosts.find(n=>n.id===destinationId);if(!a||!b||a===b)throw Error('Choose distinct hosts');
 const events=[],table={},broadcast=traffic==='broadcast',get=id=>t.nodes.find(n=>n.id===id);
 const edge=(a,b)=>t.links.find(l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a)).id;
 const port=id=>t.links.find(l=>l.a===id).port;
 const push=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,table:Object.entries(table).map(([mac,port])=>({mac,port})),...extra});
 const send=(from,targets,title,detail,fields=[],label='FRAME')=>push('link',from,title,detail,fields,{targets,edges:targets.map(to=>edge(from,to)),to:targets[0],edge:edge(from,targets[0]),label});
 const hosts=t.hosts.map(n=>n.id),subnet=h=>h.ip.split('.')[2],same=subnet(a)===subnet(b);
 push('decision',a.id,broadcast?'Create ARP broadcast':'Prepare unicast communication',broadcast?'ARP request local broadcast domain mein sabko send hoti hai. Target IPv4 address ka owner hi ARP reply dega; ye demo request tak limited hai.':'Sender destination IP aur MAC determine karta hai. Unicast frame ka destination MAC ek device ka hota hai.',[['Source IP',a.ip],['Target IP',b.ip],['Traffic',broadcast?'ARP broadcast request':'IPv4 unicast'],['ARP cache',broadcast?'Target MAC unknown':'Next-hop MAC assumed resolved']]);
 if(mode==='hub'||mode==='switch'){
  function round(src,dst,phase,isBroadcast=false){
   const targetMAC=isBroadcast?'FF:FF:FF:FF:FF:FF':dst.mac;
   send(src.id,['D'],phase+' · '+src.label+' sends',mode==='hub'?'NIC signal hub ke ingress port par bhejta hai.':'Ethernet frame switch ke ingress port par aata hai.',[['Source MAC',src.mac],['Destination MAC',targetMAC],['Ingress port',port(src.id)]],mode==='hub'?'BITS':'FRAME');
   if(mode==='switch'){
    table[src.mac]=port(src.id);
    push('decision','D','Learn source MAC','Switch incoming frame ka source MAC aur ingress port MAC address table mein store/update karta hai.',[['Learned MAC',src.mac],['Ingress',port(src.id)]],{label:'LEARN'});
   }
   const known=mode==='switch'&&!isBroadcast&&table[dst.mac],targets=known?[dst.id]:hosts.filter(id=>id!==src.id);
   send('D',targets,mode==='hub'?'Hub repeats to every other port':isBroadcast?'Switch broadcasts to all other ports':known?'Switch forwards known unicast':'Switch floods unknown unicast',mode==='hub'?'Hub bits repeat karta hai; destination MAC inspect nahi karta.':known?'Destination MAC table mein mil gaya, isliye sirf ek egress port use hota hai.':'Broadcast ya unknown destination MAC ke liye ingress ke alawa sab ports par frame copy hoti hai.',[['Ingress',port(src.id)],['Egress ports',targets.map(port).join(', ')],['Copies / repeated paths',targets.length],['Destination MAC',targetMAC]],mode==='hub'?'BITS':isBroadcast?'ARP':known?'UNICAST':'FLOOD');
   push('decision',dst.id,isBroadcast?'ARP request received':'Destination accepts frame',isBroadcast?'All receiving hosts ARP request process karte hain; sirf target IP owner reply kar sakta hai. Reply is demonstration mein omitted hai.':'Correct destination NIC frame accept karti hai. Other recipients destination MAC mismatch ki wajah se ignore karte hain.',[['Accepted by',isBroadcast?'All reached hosts (ARP processing)':dst.label],['Other recipients',isBroadcast?'Non-target hosts do not reply':targets.filter(x=>x!==dst.id).map(x=>get(x).label).join(', ')||'None']],{label:isBroadcast?'ARP':'ACCEPT'});
  }
  round(a,b,'First transmission',broadcast);
  if(!broadcast&&mode==='switch'){round(b,a,'Return transmission');round(a,b,'Repeat transmission');}
  push('delivered',b.id,broadcast?'Broadcast demonstration complete':'Communication demonstration complete',mode==='hub'?'Hub har unicast transmission sab other ports par repeat karta hai.':broadcast?'Switch broadcast ko MAC table hone par bhi flood karta hai.':'Return traffic ke baad both MACs learned hain; repeated unicast only correct port par gaya.',[['MAC entries',Object.keys(table).length],['Result',broadcast?'ARP request demonstrated':'Unicast received']],{label:'DONE'});
 }else{
  const s1=subnet(a)==='1'?'S1':'S2',s2=subnet(b)==='1'?'S1':'S2',routerMAC1=mac(101),routerMAC2=mac(102),ingressMAC=subnet(a)==='1'?routerMAC1:routerMAC2,egressMAC=subnet(b)==='1'?routerMAC1:routerMAC2;
  if(broadcast){
   const neighbor=hosts.filter(id=>id!==a.id&&subnet(get(id))===subnet(a));
   send(a.id,[s1],'Send ARP broadcast','Local switch receives Ethernet broadcast.',[['Destination MAC','FF:FF:FF:FF:FF:FF']],'ARP');
   send(s1,[...neighbor,'R'],'Flood within source LAN','Broadcast source subnet ke hosts aur router interface tak pahunchti hai.',[['Local recipients',[...neighbor,'R'].join(', ')],['Other subnet','No copy']],'ARP');
   push('delivered','R','Router stops Layer 2 broadcast','Router normal Ethernet broadcast ko doosre IP subnet par forward nahi karta. ARP reply is demo mein omitted hai.',[['Target in local subnet',same?'Yes':'No'],['Remote LAN','Not forwarded']],{label:'BOUNDARY'});
  }else if(!same&&!gateway){push('error',a.id,'Missing default gateway','Remote IP ke liye next hop nahi milta; host packet send nahi kar sakta.',[['Destination',b.ip],['Gateway','Missing']],{label:'STOP'});}
  else{
   const route=same?[a.id,s1,b.id]:[a.id,s1,'R',s2,b.id];let ttl=64;
   push('decision',a.id,same?'Direct local delivery':'Select default gateway',same?'Same subnet hai, router required nahi.':'Remote subnet ke liye frame destination MAC gateway interface ka hota hai; destination IP remote PC ka hi rehta hai.',[['Next hop',same?b.ip:'192.168.'+subnet(a)+'.1'],['Destination MAC',same?b.mac:ingressMAC]]);
   for(let i=0;i<route.length-1;i++){
    const from=route[i],to=route[i+1],r=from==='R',after=route.indexOf('R')>=0&&i>=route.indexOf('R');if(r){ttl--;push('decision','R','Routing table lookup & re-encapsulation','Router destination subnet ko connected route se match karta hai. Old link header remove, TTL decrement, IPv4 checksum update aur next-link Ethernet header create hota hai.',[['Matched route','192.168.'+subnet(b)+'.0/24'],['Egress',subnet(b)==='1'?'G0/0':'G0/1'],['TTL','64 → 63'],['New destination MAC',b.mac]],{label:'ROUTE'});}
    send(from,[to],get(from).label+' → '+get(to).label,r?'New Ethernet frame outgoing subnet mein send hota hai.':get(from).kind==='switch'?'Learned MAC table se local unicast forward hota hai; TTL unchanged.':'Host Ethernet frame transmit karta hai.',[['Source IP',a.ip],['Destination IP',b.ip],['Source MAC',after?egressMAC:a.mac],['Destination MAC',same||after?b.mac:ingressMAC],['TTL',ttl]],'FRAME');
   }
   push('delivered',b.id,'Destination receives IP packet','Receiver frame accept karta hai. End-to-end IP unchanged; router hop hua toh TTL kam hua.',[['Final TTL',ttl],['Router hops',64-ttl]],{label:'RECEIVED'});
  }
 }
 return {topology:t,events,broadcast,source:a,destination:b,success:events.at(-1).kind==='delivered'};
}
