export const hosts={A:{ip:'192.168.67.10',gateway:'192.168.67.1',lan:'L'},B:{ip:'192.168.67.20',gateway:'192.168.67.1',lan:'L'},C:{ip:'192.168.68.10',gateway:'192.168.68.1',lan:'R'},D:{ip:'192.168.68.20',gateway:'192.168.68.1',lan:'R'}};
export const ids=Object.keys(hosts);
export const gateways={L:'192.168.67.1',R:'192.168.68.1'};
export const defaults=()=>({gateway:Object.fromEntries(ids.map(id=>[id,id==='A'?'':hosts[id].gateway])),up:{L:true,R:true}});
export const presets={missing:defaults,healthy:()=>({...defaults(),gateway:Object.fromEntries(ids.map(id=>[id,hosts[id].gateway]))}),wrong:()=>({...defaults(),gateway:{...defaults().gateway,A:'192.168.67.254'}}),offlink:()=>({...defaults(),gateway:{...defaults().gateway,A:'192.168.68.1'}}),return:()=>({...defaults(),gateway:{...defaults().gateway,A:hosts.A.gateway,C:''}}),down:()=>({...defaults(),gateway:{...defaults().gateway,A:hosts.A.gateway},up:{L:true,R:false}})};
const nodes=[{id:'A',kind:'pc',label:'PC A · 192.168.67.10',position:[-8,0,-2.5]},{id:'B',kind:'pc',label:'PC B · 192.168.67.20',position:[-8,0,2.5]},{id:'L',kind:'switch',label:'LAN A switch',position:[-4,0,0]},{id:'R0',kind:'router',label:'Router · two LANs',position:[0,0,0]},{id:'R',kind:'switch',label:'LAN B switch',position:[4,0,0]},{id:'C',kind:'pc',label:'PC C · 192.168.68.10',position:[8,0,-2.5]},{id:'D',kind:'server',label:'Server D · 192.168.68.20',position:[8,0,2.5]}];
const edges=[['A','L'],['B','L'],['L','R0'],['R0','R'],['R','C'],['R','D']].map(([a,b])=>({id:a+'-'+b,a,b}));
export function topology(c){return {type:'MAN',mode:'gateway',nodes,links:edges.map(l=>({...l,down:l.id==='L-R0'&&!c.up.L||l.id==='R0-R'&&!c.up.R})),sites:[]};}
const valid=s=>typeof s==='string'&&s.split('.').length===4&&s.split('.').every(x=>/^\d{1,3}$/.test(x)&&+x<=255);
const network=s=>s.split('.').slice(0,3).map(Number).join('.')+'.0/24';
const norm=s=>s.split('.').map(Number).join('.');
export function diagnose(c,id){const g=c.gateway[id],h=hosts[id];if(!g)return 'Missing default gateway';if(!valid(g))return 'Invalid IPv4 gateway';if(network(g)!==network(h.ip))return 'Gateway outside local subnet';if(norm(g)!==gateways[h.lan])return 'Gateway is not the configured router interface';if(!c.up[h.lan])return 'Router interface down';return 'Correct gateway';}
export function journey(c,source='A',dest='C'){
 if(!ids.includes(source)||!ids.includes(dest)||source===dest)throw Error('Select distinct endpoints');
 const events=[];let success=false,requestDelivered=false;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,requestDelivered,...extra});
 const end=result=>{add(source,result,'End of simulated ping test.',[],{label:'RESULT'});return {events,success,requestDelivered,result};};
 const fail=(at,reason,detail)=>{add(at,reason,detail,[],{kind:'error',label:'FAIL'});return end(reason);};
 const hop=(from,to,label,detail)=>{const l=edges.find(x=>x.a===from&&x.b===to||x.b===from&&x.a===to);if(!l)throw Error('No link');add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 const a=hosts[source],b=hosts[dest],local=a.lan===b.lan;
 add(source,'Inspect connected network','Apply /24 subnet mask and choose local delivery or a default route.',[['Source',a.ip],['Destination',b.ip],['Source subnet',network(a.ip)],['Destination subnet',network(b.ip)],['Next hop',local?b.ip:c.gateway[source]||'None']],{label:'ROUTE'});
 function route(from,to,label){const x=hosts[from],y=hosts[to];if(x.lan===y.lan){hop(from,x.lan,'ARP REQUEST','Resolve local destination MAC. Default gateway is not needed.');hop(x.lan,to,'ARP REQUEST','Forward broadcast within local LAN.');hop(to,x.lan,'ARP REPLY','Destination replies.');hop(x.lan,from,'ARP REPLY','Learn local destination MAC.');hop(from,x.lan,label,'Send directly to destination MAC.');hop(x.lan,to,label,'Forward local packet.');return null;}
 const diagnosis=diagnose(c,from);
 add(from,'Default route lookup','Remote destination requires a reachable next-hop router on the local LAN.',[['Default gateway',c.gateway[from]||'None'],['Diagnostic',diagnosis]],{label:'GATEWAY'});
 if(diagnosis==='Missing default gateway'||diagnosis==='Invalid IPv4 gateway'||diagnosis==='Gateway outside local subnet')return {at:from,reason:diagnosis,detail:'No usable default route in this model.'};
 hop(from,x.lan,'ARP GATEWAY','Resolve the configured gateway MAC on local LAN.');
 if(diagnosis!=='Correct gateway')return {at:x.lan,reason:diagnosis,detail:'Configured next hop does not resolve to an available router in this lab. Other local devices are not modeled as routers.'};
 hop(x.lan,'R0','ARP GATEWAY','Broadcast reaches router interface.');hop('R0',x.lan,'ARP REPLY','Router replies with interface MAC.');hop(x.lan,from,'ARP REPLY','Host learns next-hop MAC.');
 hop(from,x.lan,label,'IP destination remains remote host; Ethernet destination is gateway.');hop(x.lan,'R0',label,'Router receives packet.');
 add('R0','Routing table lookup','Connected route selects destination LAN; TTL is conceptually decremented and link header replaced.',[['Connected route',network(y.ip)],['Egress',y.lan]],{label:'ROUTE'});
 if(!c.up[y.lan])return {at:'R0',reason:'Destination router interface down',detail:'Destination connected LAN is unreachable through this router.'};
 hop('R0',y.lan,'ARP REQUEST','Resolve remote LAN host MAC on egress.');hop(y.lan,to,'ARP REQUEST','Broadcast on destination LAN.');hop(to,y.lan,'ARP REPLY','Destination responds.');hop(y.lan,'R0','ARP REPLY','Router learns destination MAC.');
 hop('R0',y.lan,label,'Route original IP packet with new Ethernet header.');hop(y.lan,to,label,'Deliver to destination host.');return null;
 }
 let error=route(source,dest,'ICMP ECHO');if(error)return fail(error.at,'Request: '+error.reason,error.detail);
 requestDelivered=true;add(dest,'Echo request received','Return direction needs its own independent forwarding decision.',[],{label:'RETURN'});
 error=route(dest,source,'ICMP REPLY');if(error)return fail(error.at,'Reply: '+error.reason,error.detail);
 success=true;return end('Ping successful');
}
