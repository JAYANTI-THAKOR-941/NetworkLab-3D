export const defaults=()=>({A:{ip:'192.168.66.10',prefix:24},B:{ip:'192.168.67.20',prefix:24},C:{ip:'192.168.66.130',prefix:24}});
export const hosts=['A','B','C'];
export const presets={wrong:defaults(),healthy:{...defaults(),B:{ip:'192.168.66.20',prefix:24}},mask:{...defaults(),B:{ip:'192.168.66.20',prefix:25}},duplicate:{...defaults(),B:{ip:'192.168.66.10',prefix:24}},invalid:{...defaults(),B:{ip:'192.168.66.0',prefix:24}}};
export function number(ip){const a=String(ip).split('.');if(a.length!==4||a.some(x=>!/^\d{1,3}$/.test(x)||+x>255))throw Error('Invalid IPv4 address');return a.reduce((n,x)=>n*256+Number(x),0)>>>0;}
export const dotted=n=>[24,16,8,0].map(b=>(n>>>b)&255).join('.');
export function info(h){if(!Number.isInteger(h.prefix)||h.prefix<1||h.prefix>30)throw Error('Prefix must be /1–/30 in this LAN lab');const ip=number(h.ip),mask=(0xffffffff<<(32-h.prefix))>>>0,net=(ip&mask)>>>0,broadcast=(net|~mask)>>>0;return {ip,mask,net,broadcast,valid:ip!==net&&ip!==broadcast,network:dotted(net),maskText:dotted(mask),broadcastText:dotted(broadcast)};}
export function topology(c){return {type:'MAN',mode:'ip-troubleshooting',nodes:[...hosts.map((id,i)=>({id,kind:'pc',label:'PC '+id+' · '+c[id].ip+'/'+c[id].prefix,position:[(i-1)*6,0,3]})),{id:'S',kind:'switch',label:'LAN switch',position:[0,0,-2]}],links:hosts.map(id=>({id:id+'-S',a:id,b:'S'})),sites:[]};}
export function diagnose(c){return Object.fromEntries(hosts.map(id=>{try{const x=info(c[id]);return [id,{...x,error:!x.valid?'Network or broadcast address':hosts.some(k=>k!==id&&(()=>{try{return number(c[k].ip)===x.ip}catch{return false}})())?'Duplicate IP':null}]}catch(e){return [id,{error:e.message}]}}));}
export function journey(c,source='A',dest='B'){
 if(!hosts.includes(source)||!hosts.includes(dest)||source===dest)throw Error('Select distinct PCs');
 const d=diagnose(c),events=[];let success=false;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,...extra});
 const end=result=>{add(source,result,'Ping test complete in the isolated LAN model.',[],{label:'RESULT'});return {events,success,result,diagnostics:d};};
 const fail=(at,title,detail)=>{add(at,title,detail,[],{kind:'error',label:'FAIL'});return end(title);};
 const hop=(from,to,label,detail)=>add(from,label,detail,[],{kind:'link',to,edge:(from==='S'?to:from)+'-S',label});
 add(source,'Inspect IPv4 configuration','Compare IP address, subnet mask and connected network.',[['Source',c[source].ip+'/'+c[source].prefix],['Destination',c[dest].ip+'/'+c[dest].prefix]],{label:'CHECK'});
 if(d[source].error)return fail(source,'Source configuration invalid',d[source].error);
 if(d[dest].error)return fail(dest,'Destination configuration invalid',d[dest].error);
 const x=d[source],y=d[dest],local=((y.ip&x.mask)>>>0)===x.net,back=((x.ip&y.mask)>>>0)===y.net;
 add(source,'Source subnet calculation','Destination IP AND source mask determines whether destination is directly connected.',[['Source network',x.network],['Destination AND source mask',dotted(y.ip&x.mask)],['On-link',local?'Yes':'No']],{label:'SUBNET'});
 if(!local)return fail(source,'Destination is off-link','Source requires a router for this destination. This isolated switch-only topology has no gateway.');
 hop(source,'S','ARP REQUEST','Broadcast to resolve destination MAC on the local LAN.');
 add('S','Flood ARP request','Switch forwards broadcast within this LAN.',[],{kind:'link',targets:hosts.filter(id=>id!==source),edges:hosts.filter(id=>id!==source).map(id=>id+'-S'),label:'ARP'});
 hop(dest,'S','ARP REPLY','Model destination replies to ARP for its own valid IP. Host-specific ARP policies may vary.');
 hop('S',source,'ARP REPLY','Learn modeled destination MAC.');
 hop(source,'S','ICMP ECHO','Send echo request toward destination.');
 hop('S',dest,'ICMP ECHO','Destination receives echo request.');
 add(dest,'Return subnet calculation','Receiver independently applies its own subnet mask for echo reply.',[['Destination network',y.network],['Source AND destination mask',dotted(x.ip&y.mask)],['Return on-link',back?'Yes':'No']],{label:'RETURN'});
 if(!back)return fail(dest,'Return path is off-link','Echo request arrived, but destination needs a gateway to return the reply.');
 hop(dest,'S','ICMP REPLY','Return echo reply. Link-layer resolution is abstracted for this hop.');
 hop('S',source,'ICMP REPLY','Source receives reply.');success=true;return end('Ping successful');
}
