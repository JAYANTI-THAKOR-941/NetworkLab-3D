import {parseIPv4,toBinary} from './binary.js';
export const numberToIP=n=>[24,16,8,0].map(s=>(n>>>s)&255).join('.');
export function ipToNumber(ip){const a=parseIPv4(ip);return a?a.reduce((n,x)=>n*256+x,0):null;}
export function cidrInfo(ip,prefix){
 const n=ipToNumber(ip);if(n===null||!Number.isInteger(prefix)||prefix<0||prefix>32)throw Error('Invalid IPv4 address or prefix');
 const size=2**(32-prefix),start=Math.floor(n/size)*size,end=start+size-1,mask=2**32-size;
 const special=prefix===31?'Point-to-point (RFC 3021)':prefix===32?'Single address / host route':'Conventional subnet';
 const first=prefix>=31?start:start+1,last=prefix>=31?end:end-1;
 return {ip:numberToIP(n),prefix,network:numberToIP(start),mask:numberToIP(mask),wildcard:numberToIP(size-1),broadcast:prefix>=31?null:numberToIP(end),first:numberToIP(first),last:numberToIP(last),total:size,usable:prefix>=31?size:size-2,start,end,hostBits:32-prefix,networkBits:prefix,special,offset:n-start};
}
export function compareHosts(a,b,prefix){const x=cidrInfo(a,prefix),y=cidrInfo(b,prefix);return {a:x,b:y,same:x.start===y.start};}
export function splitInfo(ip,parent,child){const p=cidrInfo(ip,parent);if(!Number.isInteger(child)||child<parent||child>32)throw Error('Child prefix must be at least parent prefix');return {parent:p,child,count:2**(child-parent),block:2**(32-child)};}
export function childAt(split,index){if(!Number.isInteger(index)||index<0||index>=split.count)throw Error('Invalid subnet index');return cidrInfo(numberToIP(split.parent.start+index*split.block),split.child);}
export function binaryRows(info){return [['IP address',info.ip],['Subnet mask',info.mask],['Network address',info.network]].map(([label,ip])=>({label,ip,bits:parseIPv4(ip).map(toBinary).join('')}));}
export const exercises=[{ip:'192.168.1.129',prefix:26,field:'network'},{ip:'10.0.0.42',prefix:27,field:'broadcast'},{ip:'172.16.5.10',prefix:24,field:'usable'},{ip:'192.168.10.66',prefix:28,field:'first'},{ip:'192.168.10.66',prefix:28,field:'last'},{ip:'10.0.0.1',prefix:30,field:'mask'},{ip:'10.0.0.0',prefix:31,field:'usable'},{ip:'192.168.5.8',prefix:32,field:'total'}];
export function checkSubnetAnswer(q,value){const expected=cidrInfo(q.ip,q.prefix)[q.field],s=String(value).trim();return typeof expected==='number'?/^\d+$/.test(s)&&Number(s)===expected:ipToNumber(s)!==null&&numberToIP(ipToNumber(s))===expected;}
