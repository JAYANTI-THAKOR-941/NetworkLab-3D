import {checksum} from './osi.js';
export const names=['www.example.test','example.test','api.example.test','missing.example.test'];
export const types={A:1,AAAA:28,CNAME:5,NS:2,SOA:6};
export const hosts={C:'192.168.42.10',R:'192.168.42.53',ROOT:'192.0.2.53',TLD:'198.51.100.53',AUTH:'203.0.113.53'};
export const topology={type:'MAN',mode:'dns',nodes:[{id:'C',label:'Client PC',kind:'pc',position:[-7,0,1.5]},{id:'R',label:'Recursive resolver',kind:'server',position:[-3,0,1.5]},{id:'ROOT',label:'Root DNS',kind:'server',position:[2,0,-3]},{id:'TLD',label:'TLD .test',kind:'server',position:[5,0,0]},{id:'AUTH',label:'Authoritative DNS',kind:'server',position:[2,0,3]}],links:['C','ROOT','TLD','AUTH'].map(x=>({id:'R-'+x,a:'R',b:x})),sites:[]};
const rr=(name,type,value,ttl=120)=>({name,type,value,ttl});
const soa=rr('example.test','SOA','ns.example.test hostmaster.example.test 1 3600 600 86400 60',60);
const zone=[rr('www.example.test','CNAME','example.test'),rr('example.test','A','203.0.113.10'),rr('example.test','AAAA','2001:db8:42:0:0:0:0:10'),rr('api.example.test','A','203.0.113.20')];
export const defaults=()=>({clock:0,cache:{},nextId:100});
const join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x))),u16=n=>[n>>8&255,n&255],u32=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255],ipv4=s=>s.split('.').map(Number);
export function encodeName(n){return n==='.'?Uint8Array.of(0):join(...n.replace(/\.$/,'').split('.').map(s=>[s.length,...Array.from(s,c=>c.charCodeAt(0))]),[0]);}
function encodeRR(r){
 let data;
 if(r.type==='A')data=ipv4(r.value);
 else if(r.type==='AAAA')data=r.value.split(':').flatMap(x=>u16(parseInt(x,16)));
 else if(r.type==='SOA'){const [m,rn,...nums]=r.value.split(' ');data=join(encodeName(m),encodeName(rn),...nums.map(n=>u32(+n)));}
 else data=encodeName(r.value);
 return join(encodeName(r.name),u16(types[r.type]),[0,1],u32(r.ttl),u16(data.length),data);
}
export function message({id,name,type,response=false,rd=false,ra=false,aa=false,rcode=0,answers=[],authority=[],additional=[]}){
 const flags=(response?32768:0)|(aa?1024:0)|(rd?256:0)|(ra?128:0)|rcode;
 return join(u16(id),u16(flags),[0,1],u16(answers.length),u16(authority.length),u16(additional.length),encodeName(name),u16(types[type]),[0,1],...answers.map(encodeRR),...authority.map(encodeRR),...additional.map(encodeRR));
}
export function datagram(from,to,dns,response=false,port=53000){
 const udp=new Uint8Array(8+dns.length),u=new DataView(udp.buffer);u.setUint16(0,response?53:port);u.setUint16(2,response?port:53);u.setUint16(4,udp.length);udp.set(dns,8);
 const ip=new Uint8Array(20),h=new DataView(ip.buffer);ip[0]=69;h.setUint16(2,20+udp.length);ip[8]=64;ip[9]=17;ip.set(ipv4(hosts[from]),12);ip.set(ipv4(hosts[to]),16);
 const pseudo=join(ip.slice(12,20),[0,17],u16(udp.length));u.setUint16(6,checksum(join(pseudo,udp))||65535);h.setUint16(10,checksum(ip));
 return {dns,udp,ip,raw:join(ip,udp),valid:checksum(ip)===0&&checksum(join(pseudo,udp))===0};
}
export function operate(previous,action){
 const s=JSON.parse(JSON.stringify(previous)),events=[],captures=[];let result=null;
 const clean=()=>{for(const k of Object.keys(s.cache))if(s.cache[k].expires<=s.clock)delete s.cache[k];};
 const snapshot=()=>Object.entries(s.cache).map(([key,x])=>({key,status:x.status,remaining:x.expires-s.clock,records:x.records.map(r=>({...r,ttl:Math.max(0,Math.min(r.ttl,x.expires-s.clock))}))}));
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,clock:s.clock,cache:snapshot(),captureCount:captures.length,...extra});
 if(action.type==='advance'){if(!Number.isInteger(action.seconds)||action.seconds<1||action.seconds>3600)throw Error('Advance 1–3600 seconds');s.clock+=action.seconds;clean();add('decision','R','Advance simulated clock','Expired positive and negative cache entries removed.',[['Clock',s.clock+' s']],{label:'TTL'});return {state:s,events,captures,result};}
 if(action.type==='clear'){s.cache={};add('decision','R','Resolver cache cleared','Next query starts without a cached answer.',[],{label:'CLEAR'});return {state:s,events,captures,result};}
 if(action.type!=='query'||!names.includes(action.name)||!['A','AAAA','CNAME'].includes(action.record)||!['normal','timeout','servfail'].includes(action.fault))throw Error('Choose a supported lab domain, record and fault.');
 clean();const name=action.name,type=action.record,key=name+'|'+type;
 function wire(from,to,id,extra,detail){const m={id,name,type,...extra},dns=message(m),p=datagram(from,to,dns,!!m.response);captures.push({id,from,to,...m,packet:p});add('link',from,(m.response?'DNS response':'DNS query')+' · '+from+' → '+to,detail,[['Question',name+' '+type],['Transaction ID',id],['RCODE',m.rcode||0],['Answers',(m.answers||[]).length],['Authority',(m.authority||[]).length]],{to,edge:'R-'+(from==='R'?to:from),label:m.response?'DNS RESP':'DNS QUERY',packet:p});}
 const id=s.nextId++;wire('C','R',id,{rd:true},'Client requests recursive resolution over UDP port 53.');
 function reply(x){const code=x.status==='NXDOMAIN'?3:x.status==='SERVFAIL'?2:0;wire('R','C',id,{response:true,rd:true,ra:true,rcode:code,answers:x.records,authority:x.negative?[{...soa,ttl:x.negativeTTL}]:[]},'Resolver returns final answer, negative answer or failure to the client.');result=x;add(code===0&&x.records.length?'delivered':'decision','C',x.status,'Resolution complete.',[['Result',x.status],['Answer',x.records.map(r=>r.type+' '+r.value).join(', ')||'None'],['Cache hit',x.hit?'Yes':'No']],{label:'RESULT'});}
 const cached=s.cache[key]||s.cache[name+'|NXDOMAIN'];
 if(cached){const left=cached.expires-s.clock;add('decision','R','Cache hit','Cached response is still within its TTL. No upstream lookup required.',[['TTL remaining',left+' s']],{label:'CACHE'});reply({...cached,records:cached.records.map(r=>({...r,ttl:Math.min(r.ttl,left)})),negativeTTL:left,hit:true});return {state:s,events,captures,result};}
 add('decision','R','Cache miss','Resolver starts iterative lookup. Delegation caching is intentionally omitted to show the complete hierarchy.',[],{label:'MISS'});
 let q=s.nextId++;wire('R','ROOT',q,{rd:false},'Iterative query to root.');
 wire('ROOT','R',q,{response:true,authority:[rr('test','NS','ns.test',300)],additional:[rr('ns.test','A',hosts.TLD,300)]},'Root returns a referral to the synthetic .test TLD.');
 q=s.nextId++;wire('R','TLD',q,{},'Ask the TLD server.');
 wire('TLD','R',q,{response:true,authority:[rr('example.test','NS','ns.example.test',300)],additional:[rr('ns.example.test','A',hosts.AUTH,300)]},'TLD returns authoritative server referral and glue.');
 q=s.nextId++;wire('R','AUTH',q,{},'Ask the authoritative server for the requested record.');
 if(action.fault==='timeout'){add('error','AUTH','Authoritative server timeout','No response arrives. Lab exhausts a simplified single-attempt budget.',[],{label:'TIMEOUT'});reply({status:'SERVFAIL',records:[],hit:false});return {state:s,events,captures,result};}
 if(action.fault==='servfail'){wire('AUTH','R',q,{response:true,rcode:2},'Authoritative server reports SERVFAIL.');reply({status:'SERVFAIL',records:[],hit:false});return {state:s,events,captures,result};}
 const exists=zone.some(r=>r.name===name),alias=zone.find(r=>r.name===name&&r.type==='CNAME');let records=zone.filter(r=>r.name===name&&r.type===type);
 if(alias&&type!=='CNAME')records=[alias,...zone.filter(r=>r.name===alias.value&&r.type===type)];
 const status=!exists?'NXDOMAIN':records.length?'ANSWER':'NODATA',negative=status!=='ANSWER',ttl=negative?60:Math.min(...records.map(r=>r.ttl));
 wire('AUTH','R',q,{response:true,aa:true,rcode:status==='NXDOMAIN'?3:0,answers:records,authority:negative?[soa]:[]},negative?'Authoritative negative answer includes SOA. NXDOMAIN means name absent; NODATA means name exists but requested type absent.':'Authoritative record set; CNAME chain stays within the same synthetic zone.');
 const x={status,records,negative,negativeTTL:negative?ttl:0,expires:s.clock+ttl,hit:false};s.cache[status==='NXDOMAIN'?name+'|NXDOMAIN':key]=x;
 add('decision','R','Store answer in resolver cache','Positive records retain their TTL. Negative answers use the modeled SOA-derived TTL of 60 seconds.',[['TTL',ttl+' s']],{label:'CACHE'});
 reply(x);return {state:s,events,captures,result};
}
