export const defaults=()=>({dhcp:true,dns:true,pool:2,wrongDNS:false,record:true,clientDNS:'auto',clients:{},clock:0,cache:{}});
export const ids=['P1','P2','P3'];
export const name='portal.example.test',webIP='192.168.70.80',dnsIP='192.168.70.53',gateway='192.168.70.1';
export const topology=s=>({type:'MAN',mode:'dns-dhcp-troubleshoot',nodes:[...ids.map((id,i)=>({id,kind:'pc',label:id+' · '+(s.clients[id]?.ip||'No address'),position:[-7,0,(i-1)*3]})),{id:'S',kind:'switch',label:'LAN switch',position:[-2,0,0]},{id:'H',kind:'server',label:'DHCP · .2',position:[3,0,-3]},{id:'N',kind:'server',label:'DNS · .53',position:[7,0,-2]},{id:'T',kind:'server',label:'Web · .80',position:[7,0,3]}],links:[...ids.map(id=>({id:id+'-S',a:id,b:'S'})),{id:'S-H',a:'S',b:'H',down:!s.dhcp},{id:'S-N',a:'S',b:'N',down:!s.dns},{id:'S-T',a:'S',b:'T'}],sites:[]});
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[],id=a.client||'P1';
 if(!ids.includes(id))throw Error('Invalid client');
 for(const k of ids)if(s.clients[k]?.expires!=null&&s.clients[k].expires<=s.clock)delete s.clients[k];
 for(const k of ids)if(s.cache[k]?.expires<=s.clock)delete s.cache[k];
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),...extra});
 const end=result=>{add(id,result,'Action complete in isolated teaching network.',[],{label:'RESULT'});return {state:s,events,result};};
 const fail=(at,result,detail)=>{add(at,result,detail,[],{kind:'error',label:'FAIL'});return end(result);};
 const hop=(from,to,label,detail)=>{const l=topology(s).links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);add(from,label,detail,[],{kind:'link',to,edge:l.id,label});};
 const send=(to,label)=>{hop(id,'S',label,'Client sends modeled message.');hop('S',to,label,'Switch forwards message toward service.');};
 const reply=(from,label)=>{hop(from,'S',label,'Service responds.');hop('S',id,label,'Switch delivers response.');};
 if(a.type==='settings'){
 if(['dhcp','dns','wrongDNS','record'].includes(a.key)&&typeof a.value==='boolean')s[a.key]=a.value;
 else if(a.key==='pool'&&[1,2,3].includes(a.value))s.pool=a.value;
 else if(a.key==='clientDNS'&&['auto','correct','wrong'].includes(a.value))s.clientDNS=a.value;
 else throw Error('Invalid setting');
 return end('Settings updated; existing leases and cache retained');
 }
 if(a.type==='advance'){s.clock+=60;for(const k of ids){if(s.clients[k]?.expires!=null&&s.clients[k].expires<=s.clock)delete s.clients[k];if(s.cache[k]?.expires<=s.clock)delete s.cache[k];}return end('Advanced 60 seconds');}
 if(a.type==='flush'){delete s.cache[id];return end('DNS cache flushed');}
 if(a.type==='release'){delete s.clients[id];delete s.cache[id];return end('Client address released (local model)');}
 if(a.type==='renew'){
 const existing=s.clients[id],active=existing?.kind==='DHCP';
 if(active&&!s.dhcp)return fail('S','Renewal unanswered; valid lease retained','A DHCP outage does not immediately remove an existing valid lease.');
 if(active&&s.dhcp){send('H','DHCP REQUEST');reply('H','DHCP ACK');s.clients[id]={...existing,dns:s.wrongDNS?'192.168.70.99':dnsIP,expires:s.clock+120};return end('Existing DHCP lease renewed');}
 hop(id,'S','DHCP DISCOVER','Broadcast discovery starts address acquisition.');
 const used=new Set(ids.filter(k=>k!==id).map(k=>s.clients[k]?.ip));const free=Array.from({length:s.pool},(_,i)=>'192.168.70.'+(100+i)).find(ip=>!used.has(ip));
 if(!s.dhcp||!free){if(s.dhcp)hop('S','H','DHCP DISCOVER','Server receives discovery but has no free address.');s.clients[id]={kind:'APIPA',ip:'169.254.70.'+(10+ids.indexOf(id)),mask:'255.255.0.0',gateway:'',dns:'',expires:null};return fail(id,s.dhcp?'Pool exhausted · APIPA assigned':'DHCP timeout · APIPA assigned','Illustrative Windows IPv4 link-local fallback after acquisition failure; actual timing and address selection vary.');}
 hop('S','H','DHCP DISCOVER','Available DHCP server receives broadcast.');reply('H','DHCP OFFER');send('H','DHCP REQUEST');reply('H','DHCP ACK');
 s.clients[id]={kind:'DHCP',ip:free,mask:'255.255.255.0',gateway,dns:s.wrongDNS?'192.168.70.99':dnsIP,expires:s.clock+120};add(id,'Install DHCP options','Address, mask, gateway and DNS installed.',[['IP',free],['DNS',s.clients[id].dns]],{label:'BOUND'});return end('DHCP lease acquired');
 }
 if(!['ping','lookup','browse'].includes(a.type))throw Error('Unknown action');
 const c=s.clients[id];if(!c||c.kind!=='DHCP')return fail(id,'No usable campus IPv4 configuration','Acquire a DHCP lease first. APIPA is link-local and cannot reach these configured campus services.');
 if(a.type==='ping'){send('T','ICMP ECHO');reply('T','ICMP REPLY');return end('Direct IP ping successful');}
 const resolver=s.clientDNS==='auto'?c.dns:s.clientDNS==='correct'?dnsIP:'192.168.70.99';
 add(id,'Inspect resolver configuration','DNS name resolution is separate from IP reachability.',[['Resolver',resolver],['Query',name]],{label:'DNS'});
 if(s.cache[id])add(id,'DNS cache hit','Use existing positive cache until TTL expires.',[['Answer',s.cache[id].ip]],{label:'CACHE'});
 else{
 hop(id,'S','DNS QUERY','UDP destination port 53 in this conceptual lookup.');
 if(resolver!==dnsIP)return fail('S','DNS timeout · wrong resolver','Configured resolver does not exist in the lab.');
 if(!s.dns)return fail('S','DNS timeout · server offline','No response from configured DNS service.');
 hop('S','N','DNS QUERY','Resolver receives modeled A-record query.');
 if(!s.record){reply('N','NXDOMAIN');return fail(id,'NXDOMAIN · name not found','DNS server responded, but the queried name does not exist.');}
 reply('N','DNS ANSWER');s.cache[id]={ip:webIP,expires:s.clock+60};add(id,'Cache A record','Positive answer cached for 60 model seconds.',[['Name',name],['IPv4',webIP]],{label:'RESOLVED'});
 }
 if(a.type==='lookup')return end('Name resolved successfully');
 send('T','HTTP REQUEST');reply('T','HTTP RESPONSE');return end('Website accessible');
}
