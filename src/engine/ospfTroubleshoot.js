export const routers=['R1','R2','R3'];
export const links=[{id:'R1-R2',a:'R1',b:'R2',network:'10.0.12.0/30'},{id:'R2-R3',a:'R2',b:'R3',network:'10.0.23.0/30'},{id:'R1-R3',a:'R1',b:'R3',network:'10.0.13.0/30'}];
export const lans={R1:'192.168.69.0/24',R2:'192.168.70.0/24',R3:'192.168.71.0/24'};
const clone=x=>JSON.parse(JSON.stringify(x));
const iface=()=>({area:0,hello:10,dead:40,passive:false});
export const defaults=()=>({enabled:{R1:true,R2:true,R3:true},advertise:{R1:true,R2:true,R3:true},links:Object.fromEntries(links.map(l=>[l.id,{up:l.id!=='R1-R3',cost:10,ends:{[l.a]:iface(),[l.b]:iface()}}]))});
export const presets={healthy:defaults,area:()=>{const c=defaults();c.links['R2-R3'].ends.R3.area=1;return c;},timer:()=>{const c=defaults();c.links['R1-R2'].ends.R2.hello=30;c.links['R1-R2'].ends.R2.dead=120;return c;},passive:()=>{const c=defaults();c.links['R2-R3'].ends.R2.passive=true;return c;},missing:()=>{const c=defaults();c.advertise.R3=false;return c;},disabled:()=>{const c=defaults();c.enabled.R2=false;return c;},down:()=>{const c=defaults();c.links['R2-R3'].up=false;return c;},alternate:()=>{const c=defaults();c.links['R2-R3'].up=false;c.links['R1-R3'].up=true;return c;}};
export function adjacency(c,l){const p=c.links[l.id],a=p.ends[l.a],b=p.ends[l.b];if(!p.up)return 'Link down';if(!c.enabled[l.a]||!c.enabled[l.b])return 'OSPF disabled';if(a.passive||b.passive)return 'Passive interface';if(a.area!==b.area)return 'Area mismatch';if(a.hello!==b.hello||a.dead!==b.dead)return 'Hello/Dead mismatch';if(a.area!==0)return 'Outside supported area 0';return 'FULL';}
export function spf(c,source){
 const dist=Object.fromEntries(routers.map(id=>[id,Infinity])),paths={[source]:[source]},visited=new Set();dist[source]=0;
 while(visited.size<routers.length){const u=routers.filter(id=>!visited.has(id)).sort((a,b)=>dist[a]-dist[b])[0];if(!Number.isFinite(dist[u]))break;visited.add(u);
 for(const l of links.filter(l=>(l.a===u||l.b===u)&&adjacency(c,l)==='FULL')){const v=l.a===u?l.b:l.a,d=dist[u]+c.links[l.id].cost;if(d<dist[v]){dist[v]=d;paths[v]=[...paths[u],v];}}
 }return {dist,paths};
}
export function table(c,source){const {dist,paths}=spf(c,source);return routers.filter(id=>id===source||c.advertise[id]&&Number.isFinite(dist[id])).map(id=>({router:id,network:lans[id],type:id===source?'C':'O',ad:id===source?0:110,metric:id===source?0:dist[id]+1,next:paths[id]?.[1]||'Connected',path:paths[id]||[id]}));}
export function topology(c){return {type:'MAN',mode:'ospf-troubleshoot',nodes:[{id:'A',kind:'pc',label:'HQ PC · 192.168.69.10',position:[-8,0,3]},{id:'R1',kind:'router',label:'R1 · HQ',position:[-4.5,0,0]},{id:'R2',kind:'router',label:'R2 · Transit',position:[0,0,-3]},{id:'R3',kind:'router',label:'R3 · Branch',position:[4.5,0,0]},{id:'B',kind:'server',label:'Branch server · 192.168.71.10',position:[8,0,3]}],links:[{id:'A-R1',a:'A',b:'R1'},{id:'R3-B',a:'R3',b:'B'},...links.map(l=>({...l,down:!c.links[l.id].up,blocked:c.links[l.id].up&&adjacency(c,l)!=='FULL'}))],sites:[]};}
export function journey(c){
 const events=[];let success=false,requestDelivered=false;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,requestDelivered,...extra});
 const end=result=>{add('A',result,'End of isolated routing test.',[],{label:'RESULT'});return {events,result,success,requestDelivered};};
 const fail=(at,reason)=>{add(at,reason,'Packet cannot complete the modeled route.',[],{kind:'error',label:'DROP'});return end(reason);};
 const hop=(from,to,label,detail)=>{const l=topology(c).links.find(l=>l.a===from&&l.b===to||l.a===to&&l.b===from);if(!l)throw Error('Missing link');add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 add('R1','Inspect OSPF configuration','Process IDs are local; area and Hello/Dead parameters must agree on a link.',[],{label:'CHECK'});
 for(const l of links){const state=adjacency(c,l);if(c.links[l.id].up&&c.enabled[l.a]&&c.enabled[l.b]&&!c.links[l.id].ends[l.a].passive&&!c.links[l.id].ends[l.b].passive){hop(l.a,l.b,'HELLO','Conceptual OSPF Hello exchange.');hop(l.b,l.a,'HELLO','Peer advertises its interface parameters.');}add(l.a,l.id+' · '+state,state==='FULL'?'Adjacency established in converged model.':'No usable area-0 adjacency on this link.',[['Area A/B',c.links[l.id].ends[l.a].area+' / '+c.links[l.id].ends[l.b].area],['Hello A/B',c.links[l.id].ends[l.a].hello+' / '+c.links[l.id].ends[l.b].hello],['Dead A/B',c.links[l.id].ends[l.a].dead+' / '+c.links[l.id].ends[l.b].dead]],{label:state==='FULL'?'FULL':'CHECK'});}
 for(const id of routers)add(id,'Recalculate SPF · '+id,'Converged single-area link-state view. Only FULL links contribute to modeled shortest paths.',[['Reachable routers',Object.keys(spf(c,id).paths).join(', ')],['Installed routes',table(c,id).map(r=>r.type+' '+r.network).join(' · ')]],{label:'SPF'});
 function forward(from,to,label){const start=from==='A'?'R1':'R3',target=to==='B'?'R3':'R1';hop(from,start,label,'Host sends to its correct default gateway; ARP abstracted.');
 const route=table(c,start).find(r=>r.router===target);if(!route)return {at:start,reason:label+' failed: missing route to '+lans[target]};
 for(let i=0;i<route.path.length-1;i++){const u=route.path[i],v=route.path[i+1];add(u,'Route lookup','Use installed OSPF route toward destination LAN.',[['Destination',lans[target]],['Next hop',v]],{label:'ROUTE'});hop(u,v,label,'Forward along shortest path.');}
 hop(target,to,label,'Deliver on directly connected LAN.');return null;
 }
 let error=forward('A','B','ICMP ECHO');if(error)return fail(error.at,error.reason);requestDelivered=true;add('B','Echo request received','Return path requires an independently installed route.',[],{label:'RX'});
 error=forward('B','A','ICMP REPLY');if(error)return fail(error.at,error.reason);success=true;return end('Ping successful');
}
export function cli(c,id){const n=Number(id.slice(1)),p=['configure terminal','router ospf 1',' router-id '+[n,n,n,n].join('.')];if(c.advertise[id])p.push(' network '+lans[id].split('/')[0]+' 0.0.0.255 area 0');for(const l of links.filter(l=>l.a===id||l.b===id)){const x=c.links[l.id].ends[id];p.push(' network '+l.network.split('/')[0]+' 0.0.0.3 area '+x.area);if(x.passive)p.push(' ! Set matching interface passive');}p.push('end','show ip ospf neighbor','show ip ospf interface brief','show ip route ospf');return p.join('\n');}
