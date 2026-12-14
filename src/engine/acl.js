export const hosts={A:{ip:'192.168.10.10',label:'Staff PC'},B:{ip:'192.168.10.20',label:'Guest PC'},T:{ip:'192.168.20.10',label:'Web server'},D:{ip:'192.168.20.53',label:'DNS server'}};
export const topology={type:'MAN',mode:'acl',nodes:[{id:'A',kind:'pc',label:'Staff · .10',position:[-7,0,-2]},{id:'B',kind:'pc',label:'Guest · .20',position:[-7,0,2]},{id:'S',kind:'switch',label:'LAN switch',position:[-3.5,0,0]},{id:'R',kind:'router',label:'ACL router',position:[0,0,0]},{id:'V',kind:'switch',label:'Server switch',position:[3.5,0,0]},{id:'T',kind:'server',label:'Web server',position:[7,0,-2]},{id:'D',kind:'server',label:'DNS server',position:[7,0,2]}],links:[['A','S'],['B','S'],['S','R'],['R','V'],['V','T'],['V','D']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
export const blank=()=>({action:'permit',protocol:'ip',src:'0.0.0.0',srcWild:'255.255.255.255',dst:'0.0.0.0',dstWild:'255.255.255.255',port:''});
export const defaults=()=>({type:'extended',direction:'in',iface:'Gi0/0',enabled:true,rules:[{...blank(),action:'deny',protocol:'tcp',src:hosts.B.ip,srcWild:'0.0.0.0',dst:hosts.T.ip,dstWild:'0.0.0.0',port:'80'},{...blank()}],source:'B',destination:'T',protocol:'tcp',port:80,reverse:false});
export function ipNumber(s){const a=String(s).split('.');if(a.length!==4||a.some(x=>!/^\d{1,3}$/.test(x)||+x>255))throw Error('Invalid IPv4 address: '+s);return a.reduce((n,x)=>n*256+ +x,0)>>>0;}
export function wildcardMatch(ip,base,wild){return ((ipNumber(ip)^ipNumber(base))&~ipNumber(wild))===0;}
export function validate(r,type){if(!['permit','deny'].includes(r.action))throw Error('Invalid action');ipNumber(r.src);ipNumber(r.srcWild);if(type==='standard')return;if(!['ip','tcp','udp','icmp'].includes(r.protocol))throw Error('Invalid protocol');ipNumber(r.dst);ipNumber(r.dstWild);if(r.port!==''&&(!['tcp','udp'].includes(r.protocol)||!/^\d+$/.test(String(r.port))||+r.port<1||+r.port>65535))throw Error('Destination port requires TCP/UDP and 1–65535');}
export function evaluate(c,p){
 if(!c.enabled)return {permit:true,matched:null,checks:[],applied:false,reason:'ACL not attached'};
 const ingress=p.reverse?'Gi0/1':'Gi0/0',egress=p.reverse?'Gi0/0':'Gi0/1';
 if(c.iface!==(c.direction==='in'?ingress:egress))return {permit:true,matched:null,checks:[],applied:false,reason:'Packet does not traverse selected ACL direction'};
 const checks=[];
 for(let i=0;i<c.rules.length;i++){const r=c.rules[i];validate(r,c.type);const src=wildcardMatch(p.src,r.src,r.srcWild),protocol=c.type==='standard'||r.protocol==='ip'||r.protocol===p.protocol,dst=c.type==='standard'||wildcardMatch(p.dst,r.dst,r.dstWild),port=c.type==='standard'||r.port===''||+r.port===p.port;const match=src&&protocol&&dst&&port;checks.push({i,src,protocol,dst,port,match,action:r.action});if(match)return {permit:r.action==='permit',matched:i,checks,applied:true,reason:'First matching rule '+(i+1)};}
 return {permit:false,matched:null,checks,applied:true,reason:'Implicit deny'};
}
export function journey(c){
 if(!['standard','extended'].includes(c.type)||!['in','out'].includes(c.direction)||!['Gi0/0','Gi0/1'].includes(c.iface)||!['A','B'].includes(c.source)||!['T','D'].includes(c.destination)||!['tcp','udp','icmp'].includes(c.protocol))throw Error('Invalid configuration');
 c.rules.forEach(r=>validate(r,c.type));
 if(c.protocol!=='icmp'&&(!Number.isInteger(c.port)||c.port<1||c.port>65535))throw Error('Invalid destination port');
 const from=c.reverse?c.destination:c.source,to=c.reverse?c.source:c.destination,p={src:hosts[from].ip,dst:hosts[to].ip,protocol:c.protocol,port:c.protocol==='icmp'?null:c.port,reverse:c.reverse};const verdict=evaluate(c,p),events=[];
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,...extra});
 const path=c.reverse?[from,'V','R','S',to]:[from,'S','R','V',to];
 function hop(i){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);add(a,'Forward to '+b,'Packet traverses the selected interface.',[],{kind:'link',to:b,edge:l.id,label:c.protocol.toUpperCase()});}
 add(from,'Create packet','Source and destination headers are used for stateless ACL evaluation.',[['Source',p.src],['Destination',p.dst],['Protocol',p.protocol],['Destination port',p.port??'Not applicable']],{label:'START'});hop(0);hop(1);
 add('R','Router ingress / egress','Inbound ACL evaluates before forwarding; outbound ACL evaluates on selected egress after route lookup. Routes are fixed in this model.',[['Attached interface',c.iface],['Direction',c.direction]],{label:'ACL'});
 for(const x of verdict.checks)add('R','Rule '+(x.i+1)+' · '+(x.match?'MATCH':'NO MATCH'),'Evaluate wildcard masks and selected protocol fields. Stop at first matching rule.',[['Source',x.src?'Match':'No match'],['Destination',x.dst?'Match':'No match'],['Protocol',x.protocol?'Match':'No match'],['Port',x.port?'Match':'No match']],{label:x.match?x.action.toUpperCase():'NEXT'});
 add('R',verdict.reason,verdict.permit?'Packet permitted.':'Packet discarded; later rules cannot override a first match.',[],{kind:verdict.permit?'decision':'error',label:verdict.permit?'PERMIT':'DENY'});
 if(verdict.permit){hop(2);hop(3);add(to,'Packet delivered','One-way packet reached destination; reverse traffic is evaluated independently.',[],{kind:'delivered',label:'RX'});}
 return {events,p,verdict};
}
const address=(ip,w)=>w==='255.255.255.255'?'any':w==='0.0.0.0'?'host '+ip:ip+' '+w;
export function cli(c){const lines=['configure terminal','ip access-list '+c.type+' LAB'];for(const r of c.rules){lines.push(' '+r.action+' '+(c.type==='standard'?address(r.src,r.srcWild):r.protocol+' '+address(r.src,r.srcWild)+' '+address(r.dst,r.dstWild)+(r.port!==''?' eq '+r.port:'')));}lines.push('exit','interface '+c.iface,(c.enabled?' ip access-group LAB ':' no ip access-group LAB ')+c.direction,'end','show access-lists');return lines.join('\n');}
