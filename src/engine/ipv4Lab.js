export const routerPorts=[{site:'A',ip:'192.168.1.1',prefix:24,mac:'02:00:00:00:01:01',port:'G0/0'},{site:'B',ip:'192.168.2.1',prefix:24,mac:'02:00:00:00:02:01',port:'G0/1'}];
export const hosts=['A','B'].flatMap((site,s)=>[1,2,3].map((n,i)=>({id:site+n,label:'PC-'+site+n,kind:'pc',site,position:[(s===0?-4.4:4.4)+(i-1)*2,0,2.1],mac:'02:00:00:00:0'+(s+1)+':'+(16+i).toString(16).padStart(2,'0')})));
export const topology={type:'MAN',mode:'ipv4',nodes:[...hosts,{id:'SA',label:'Switch A',kind:'switch',position:[-4.4,0,-.4]},{id:'SB',label:'Switch B',kind:'switch',position:[4.4,0,-.4]},{id:'R',label:'Router R1',kind:'router',position:[0,0,-2]}],links:[...hosts.map(h=>({id:h.id+'-S'+h.site,a:h.id,b:'S'+h.site})),{id:'SA-R',a:'SA',b:'R'},{id:'SB-R',a:'SB',b:'R'}],sites:[{id:'A',label:'LAN A',network:'192.168.1.0/24',position:[-4.4,0,.8]},{id:'B',label:'LAN B',network:'192.168.2.0/24',position:[4.4,0,.8]}]};
export function defaults(){return Object.fromEntries(hosts.map(h=>[h.id,{ip:'192.168.'+(h.site==='A'?1:2)+'.'+(9+Number(h.id[1])),prefix:24,gateway:routerPorts.find(p=>p.site===h.site).ip}]));}
export function ipNumber(ip){if(typeof ip!=='string'||!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))return null;const a=ip.split('.').map(Number);if(a.some(x=>x>255))return null;return a.reduce((n,x)=>n*256+x,0)>>>0;}
const dotted=n=>[24,16,8,0].map(x=>(n>>>x)&255).join('.');
export function subnet(ip,prefix){const n=ipNumber(ip),p=Number(prefix);if(n===null||!Number.isInteger(p)||p<1||p>30)return null;const mask=(0xffffffff<<(32-p))>>>0,network=(n&mask)>>>0,broadcast=(network|(~mask))>>>0;return {network:dotted(network),mask:dotted(mask),broadcast:dotted(broadcast),first:dotted(network+1),last:dotted(broadcast-1),host:n!==network&&n!==broadcast&&n>0&&n<0xe0000000&&(n>>>24)!==127&&(n>>>24)!==0,networkNumber:network};}
const same=(a,b,p)=>{const x=subnet(a,p),y=subnet(b,p);return !!x&&!!y&&x.networkNumber===y.networkNumber;};
export function pingJourney(config,source,destination){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b)throw Error('Select different hosts');
 const events=[],arp={};let requestReached=false;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,arp:Object.entries(arp).map(([key,mac])=>({key,mac})),...extra});
 const fail=(at,title,detail)=>{add('error',at,title,detail,[['Result','Ping failed']],{label:'STOP'});return false;};
 const send=(from,to,title,detail,fields=[],label='ICMP')=>{const link=topology.links.find(l=>l.a===from&&l.b===to||l.b===from&&l.a===to);add('link',from,title,detail,fields,{to,edge:link.id,label});};
 const cfg=h=>config[h.id],port=site=>routerPorts.find(p=>p.site===site),sw=site=>'S'+site;
 const conflict=h=>hosts.some(k=>k.id!==h.id&&k.site===h.site&&ipNumber(cfg(k).ip)===ipNumber(cfg(h).ip))||ipNumber(cfg(h).ip)===ipNumber(port(h.site).ip);
 const validate=h=>{const c=cfg(h),s=subnet(c.ip,c.prefix);if(!s?.host)return fail(h.id,'Invalid host configuration','IP ya prefix invalid hai, ya address network/broadcast/reserved address hai. Is lab mein ordinary unicast /1–/30 host addresses use karo.');if(conflict(h))return fail(h.id,'Duplicate IPv4 address','Same physical LAN mein duplicate IP detected. Lab ambiguous ARP ownership ko block karta hai; actual hosts may exhibit intermittent connectivity.');return true;};
 function resolve(owner,site,target,expected,mac){
  const switchId=sw(site),neighbors=hosts.filter(h=>h.site===site&&h.id!==owner).map(h=>h.id);if(owner!=='R')neighbors.push('R');
  send(owner,switchId,'ARP request · '+target,'Next-hop IPv4 ka MAC resolve karne ke liye broadcast ARP request send hoti hai.',[['Target IPv4',target],['Destination MAC','FF:FF:FF:FF:FF:FF']],'ARP');
  add('link',switchId,'Switch floods ARP request','Broadcast same physical LAN tak limited hai; router doosre LAN par ARP broadcast forward nahi karta.',[['Recipients',neighbors.join(', ')]],{targets:neighbors,to:neighbors[0],edges:neighbors.map(n=>topology.links.find(l=>l.a===n&&l.b===switchId||l.b===n&&l.a===switchId).id),label:'ARP'});
  if(!expected)return fail(owner,'ARP resolution failed','Requested next-hop IP ka correct owner is physical LAN par available nahi hai.');
  send(expected,switchId,'ARP reply · '+target,'Target owner apna MAC unicast reply mein return karta hai.',[['Resolved MAC',mac]],'ARP');
  send(switchId,owner,'ARP reply delivered','Switch requester ke port par reply forward karta hai.',[['Resolved MAC',mac]],'ARP');
  arp[owner+' · '+target]=mac;add('decision',owner,'ARP cache updated','Resolved IPv4-to-MAC mapping cache mein store hoti hai.',[['Next hop',target],['MAC',mac]],{label:'CACHE'});return true;
 }
 function direction(src,dst,phase){
  const c=cfg(src),d=cfg(dst),local=same(c.ip,d.ip,c.prefix),sp=port(src.site),dp=port(dst.site);
  add('decision',src.id,phase+' · subnet decision','Host apne subnet mask se destination compare karta hai. On-link target ke liye direct ARP; off-link target ke liye default gateway.',[['Source IP',c.ip],['Destination IP',d.ip],['Subnet mask',subnet(c.ip,c.prefix).mask],['Local network',subnet(c.ip,c.prefix).network],['On-link?',local?'Yes':'No'],['Next hop',local?d.ip:c.gateway||'Missing']],{label:'SUBNET'});
  if(!local&&(!c.gateway||ipNumber(c.gateway)===null||!same(c.ip,c.gateway,c.prefix)))return fail(src.id,'Missing or off-link default gateway','Remote destination ke liye valid on-link default gateway required hai.');
  const target=local?d.ip:c.gateway;
  const targetOK=local?src.site===dst.site:ipNumber(target)===ipNumber(sp.ip);
  if(!resolve(src.id,src.site,target,targetOK?(local?dst.id:'R'):null,local?dst.mac:sp.mac))return false;
  const fields=(srcMAC,dstMAC,ttl)=>[['ICMP',phase],['Source IP',c.ip],['Destination IP',d.ip],['Source MAC',srcMAC],['Destination MAC',dstMAC],['TTL',ttl]];
  send(src.id,sw(src.site),phase+' · host sends','Ethernet frame next-hop MAC use karta hai; IP destination final host ka hai.',fields(src.mac,local?dst.mac:sp.mac,64),phase);
  send(sw(src.site),local?dst.id:'R',phase+' · switch forwards','Known destination MAC ke port par frame forward hota hai. TTL unchanged.',fields(src.mac,local?dst.mac:sp.mac,64),phase);
  if(!local){
   const route=routerPorts.find(p=>same(p.ip,d.ip,p.prefix));
   add('decision','R','Router connected route lookup','Destination IPv4 ko fixed connected /24 routes se match karta hai.',[['Destination',d.ip],['Matched route',route?subnet(route.ip,24).network+'/24':'None'],['Outgoing interface',route?.port||'None']],{label:'ROUTE'});
   if(!route)return fail('R','No connected route','Destination IP router ke configured LAN networks mein nahi hai.');
   if(!resolve('R',route.site,d.ip,route.site===dst.site?dst.id:null,dst.mac))return false;
   send('R',sw(route.site),phase+' · route and re-encapsulate','Router TTL 64 → 63 karta hai aur outgoing interface MAC se new Ethernet frame banata hai.',fields(route.mac,dst.mac,63),phase);
   send(sw(route.site),dst.id,phase+' · destination LAN','Destination switch frame correct PC ko forward karta hai.',fields(route.mac,dst.mac,63),phase);
  }
  add('decision',dst.id,phase+' received','Destination host ICMP message accept karta hai.',[['TTL',local?64:63],['ICMP type',phase==='ECHO REQUEST'?8:0]],{label:'RX'});return true;
 }
 add('decision',source,'Inspect IP configuration','Ping request aur reply dono directions mein independently route honge.',[['Source',a.label],['Destination',b.label]],{label:'CHECK'});
 if(validate(a)&&validate(b)&&direction(a,b,'ECHO REQUEST')){requestReached=true;if(direction(b,a,'ECHO REPLY'))add('delivered',source,'Ping successful','Echo reply source tak return ho gaya. Request aur return path dono working hain.',[['Result','1 sent, 1 received'],['Loss','0%']],{label:'SUCCESS'});}
 return {events,requestReached,success:events.at(-1).kind==='delivered'};
}
