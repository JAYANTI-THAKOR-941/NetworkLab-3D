export function parseIPv6(value){
 if(typeof value!=='string')return null;let s=value.trim().toLowerCase();
 if(s.includes('.')){const i=s.lastIndexOf(':'),p=s.slice(i+1).split('.');if(i<0||p.length!==4||p.some(x=>!/^\d{1,3}$/.test(x)||+x>255))return null;const a=p.map(Number);s=s.slice(0,i+1)+(a[0]*256+a[1]).toString(16)+':'+(a[2]*256+a[3]).toString(16);}
 const halves=s.split('::');if(halves.length>2)return null;const left=halves[0]?halves[0].split(':'):[],right=halves.length===2&&halves[1]?halves[1].split(':'):[];const all=[...left,...right];if(all.some(x=>! /^[0-9a-f]{1,4}$/.test(x)))return null;
 if(halves.length===1){if(left.length!==8)return null;return left.map(x=>parseInt(x,16));}
 if(all.length>=8)return null;return [...left,...Array(8-all.length).fill('0'),...right].map(x=>parseInt(x,16));
}
export const expanded=a=>a.map(n=>n.toString(16).padStart(4,'0')).join(':');
export function compressed(a){let start=-1,len=1;for(let i=0;i<8;){if(a[i]!==0){i++;continue;}let j=i;while(j<8&&a[j]===0)j++;if(j-i>len){start=i;len=j-i;}i=j;}const h=a.map(n=>n.toString(16));return start<0?h.join(':'):h.slice(0,start).join(':')+'::'+h.slice(start+len).join(':');}
export const asBig=a=>a.reduce((n,x)=>(n<<16n)|BigInt(x),0n);
export const asWords=n=>Array.from({length:8},(_,i)=>Number((n>>BigInt((7-i)*16))&65535n));
export function addressInfo(value,prefix=64){const a=parseIPv6(value);if(!a||!Number.isInteger(prefix)||prefix<0||prefix>128)throw Error('Invalid IPv6 address or prefix');const n=asBig(a),shift=BigInt(128-prefix),network=(n>>shift)<<shift;
 let type='Other / special-use unicast range';
 if(n===0n)type='Unspecified';else if(n===1n)type='Loopback';else if((n>>32n)===65535n)type='IPv4-mapped';else if((a[0]&0xff00)===0xff00)type='Multicast';else if((a[0]&0xffc0)===0xfe80)type='Link-local unicast';else if((a[0]&0xfe00)===0xfc00)type='Unique local unicast';else if(a[0]===0x2001&&a[1]===0xdb8)type='Documentation unicast (2001:db8::/32)';else if((a[0]&0xe000)===0x2000)type='Global unicast range (2000::/3)';
 return {words:a,expanded:expanded(a),compressed:compressed(a),type,prefix,network:compressed(asWords(network)),bits:a.map(x=>x.toString(2).padStart(16,'0')).join(''),total:(1n<<shift).toString(),interfaceBits:128-prefix};}
export const hosts=['A','B'].flatMap((site,s)=>[1,2,3].map((n,i)=>({id:site+n,label:'PC-'+site+n,kind:'pc',site,position:[(s?-4.4:4.4)*-1+(i-1)*2,0,2.1],address:'2001:db8:'+ (s+1)+'::'+(10+n),local:'fe80::'+(s+1)+(10+n)})));
export const topology={type:'MAN',mode:'ipv6',nodes:[...hosts,{id:'SA',label:'Switch A',kind:'switch',position:[-4.4,0,-.4]},{id:'SB',label:'Switch B',kind:'switch',position:[4.4,0,-.4]},{id:'R',label:'IPv6 Router',kind:'router',position:[0,0,-2]}],links:[...hosts.map(h=>({id:h.id+'-S'+h.site,a:h.id,b:'S'+h.site})),{id:'SA-R',a:'SA',b:'R'},{id:'SB-R',a:'SB',b:'R'}],sites:[{id:'A',label:'LAN A',network:'2001:db8:1::/64',position:[-4.4,0,.8]},{id:'B',label:'LAN B',network:'2001:db8:2::/64',position:[4.4,0,.8]}]};
const bytesOf=ip=>Uint8Array.from(parseIPv6(ip).flatMap(n=>[n>>8,n&255]));
function sum16(bytes){let sum=0;for(let i=0;i<bytes.length;i+=2)sum+=(bytes[i]<<8)|(bytes[i+1]||0);while(sum>65535)sum=(sum&65535)+(sum>>>16);return (~sum)&65535;}
export function echoPacket(source,dest,reply=false,hop=64){const s=bytesOf(source),d=bytesOf(dest),icmp=Uint8Array.from([reply?129:128,0,0,0,0,1,0,1,80,73,78,71]);const pseudo=Uint8Array.from([...s,...d,0,0,0,icmp.length,0,0,0,58,...icmp]);const cs=sum16(pseudo);icmp[2]=cs>>8;icmp[3]=cs&255;const header=Uint8Array.from([0x60,0,0,0,0,icmp.length,58,hop,...s,...d]);return {header,icmp,checksum:cs,valid:sum16(Uint8Array.from([...s,...d,0,0,0,icmp.length,0,0,0,58,...icmp]))===0};}
export function ipv6Journey(source,destination,{scope='global',gateway=true}={}){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b)throw Error('Choose distinct hosts');const same=a.site===b.site,local=scope==='local',events=[];
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,...extra});
 const address=h=>local?h.local:h.address;
 add('decision',a.id,'IPv6 destination selection','IPv6 host destination address aur on-link prefix check karta hai. IPv6 uses multicast instead of broadcast.',[['Source',address(a)],['Destination',address(b)],['Same physical LAN',same?'Yes':'No'],['Address scope',local?'Link-local':'Documentation unicast (lab)']],{label:'CHECK'});
 if(local&&!same){add('error',a.id,'Link-local scope boundary','Link-local address sirf apne link par meaningful hai. Router link-local packet ko doosre LAN mein forward nahi karta.',[['Result','No remote delivery']],{label:'STOP'});return {events,success:false};}
 if(!same&&!gateway){add('error',a.id,'No default route','Remote prefix ke liye default route required hai. Is lab mein gateway manually assumed hai.',[['Default route','Missing']],{label:'STOP'});return {events,success:false};}
 for(const [src,dst,reply] of [[a,b,false],[b,a,true]]){const s=address(src),d=address(dst),phase=reply?'ECHO REPLY':'ECHO REQUEST',path=same?[src.id,'S'+src.site,dst.id]:[src.id,'S'+src.site,'R','S'+dst.site,dst.id];
 add('decision',src.id,phase+' · select next hop','On-link prefix ke liye destination direct next hop hai; remote prefix ke liye link-local router next hop. Neighbor cache entries assumed resolved; NDP next practical mein.',[['Next hop',same?d:'fe80::1 (local router interface)'],['Next Header',58],['ICMPv6 type',reply?129:128]],{label:'NEXT HOP'});
 let hop=64;for(let i=0;i<path.length-1;i++){const from=path[i],to=path[i+1],r=from==='R';if(r)hop--;const packet=echoPacket(s,d,reply,hop),edge=topology.links.find(l=>l.a===from&&l.b===to||l.b===from&&l.a===to).id;
 add('link',from,phase+' · '+from+' → '+to,r?'Router connected prefix match karta hai, Hop Limit decrement karta hai aur outgoing link frame recreate karta hai. IPv6 base header has no header checksum.':from.startsWith('S')?'Switch Layer 2 forwarding karta hai; Hop Limit unchanged.':'Host ICMPv6 echo message IPv6 packet mein encapsulate karta hai.',[['Source IPv6',s],['Destination IPv6',d],['Hop Limit',hop],['IPv6 base header','40 bytes'],['ICMPv6 checksum','0x'+packet.checksum.toString(16).padStart(4,'0')]],{to,edge,label:reply?'REPLY':'REQUEST',packet});}
 add('decision',dst.id,phase+' received','Destination ICMPv6 checksum validate karta hai.',[['Hop Limit',hop],['Checksum','PASS']],{label:'RX'});}
 add('delivered',a.id,'IPv6 ping complete','Echo reply source par wapas aaya.',[['Result','1 sent, 1 received']],{label:'SUCCESS'});return {events,success:true};
}
