import {buildPacket,checksum,crc32,endpoints,toHex} from './osi.js';
import {receiveFrame} from './layerFlow.js';
const join=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const ip=s=>s.split('.').map(Number),mac=s=>s.split(':').map(x=>parseInt(x,16));
export const tcpipLayers=[
 {n:4,name:'Application',color:'#3d8659',job:'Application services & data format',osi:'OSI L7, L6, L5',protocols:'HTTP, DNS, SMTP, SSH',device:'Application and libraries',pdu:'Data'},
 {n:3,name:'Transport',color:'#378e87',job:'Ports & process delivery',osi:'OSI L4',protocols:'TCP, UDP',device:'Host transport stack',pdu:'Segment / Datagram'},
 {n:2,name:'Internet',color:'#3a76b0',job:'IP addressing & routing',osi:'OSI L3',protocols:'IPv4, IPv6, ICMP',device:'Host IP stack, router',pdu:'Packet'},
 {n:1,name:'Network Access',color:'#7761a8',job:'Local frames & physical signals',osi:'OSI L2, L1',protocols:'Ethernet, Wi-Fi',device:'NIC, switch, physical medium',pdu:'Frame / Bits'}
];
export const tcpipSteps=[...tcpipLayers.map((layer,i)=>({side:'Sender',layer,index:i})),{side:'Wire',layer:null,index:4},...[...tcpipLayers].reverse().map((layer,i)=>({side:'Receiver',layer,index:3-i}))];
export function buildTcpip(message,protocol='TCP'){
 if(protocol==='TCP'){const p=buildPacket(message);return {...p,protocol,transport:p.tcp,transportUnit:p.segment};}
 if(protocol!=='UDP')throw new Error('Unsupported transport protocol');
 const payload=new TextEncoder().encode(message),udp=new Uint8Array(8),u=view(udp),length=8+payload.length;
 u.setUint16(0,endpoints.sourcePort);u.setUint16(2,endpoints.destinationPort);u.setUint16(4,length);
 const pseudo=join(ip(endpoints.sourceIP),ip(endpoints.destinationIP),[0,17,length>>8,length&255]);
 u.setUint16(6,checksum(join(pseudo,udp,payload))||65535);
 const transportUnit=join(udp,payload),ipv4=new Uint8Array(20),v=view(ipv4);
 ipv4[0]=0x45;v.setUint16(2,20+length);v.setUint16(4,1);v.setUint16(6,0x4000);ipv4[8]=64;ipv4[9]=17;ipv4.set(ip(endpoints.sourceIP),12);ipv4.set(ip(endpoints.destinationIP),16);v.setUint16(10,checksum(ipv4));
 const packet=join(ipv4,transportUnit),ethernet=join(mac(endpoints.destinationMAC),mac(endpoints.sourceMAC),[8,0]),padding=new Uint8Array(Math.max(0,46-packet.length));
 const body=join(ethernet,packet,padding),fcs=new Uint8Array(4);view(fcs).setUint32(0,crc32(body),true);
 return {protocol,payload,transport:udp,transportUnit,ipv4,packet,ethernet,padding,fcs,frame:join(body,fcs),pseudo};
}
export function decodeTcpip(frame,protocol){
 if(protocol==='TCP')return receiveFrame(frame).text;
 if(protocol!=='UDP')throw Error('Unsupported protocol');
 if(frame.length<64||crc32(frame.slice(0,-4))!==view(frame).getUint32(frame.length-4,true))throw Error('Invalid FCS');
 if(!mac(endpoints.destinationMAC).every((b,i)=>frame[i]===b)||view(frame).getUint16(12)!==0x0800)throw Error('Invalid Ethernet destination or type');
 const h=frame.slice(14,34),total=view(h).getUint16(2);
 if(h[0]!==0x45||h[9]!==17||checksum(h)!==0||total<28||total>frame.length-18||!ip(endpoints.destinationIP).every((b,i)=>h[16+i]===b))throw Error('Invalid IPv4');
 const udp=frame.slice(34,14+total),u=view(udp);
 if(u.getUint16(2)!==endpoints.destinationPort||u.getUint16(4)!==udp.length||!u.getUint16(6))throw Error('Invalid UDP header');
 if(checksum(join(h.slice(12,20),[0,17,udp.length>>8,udp.length&255],udp))!==0)throw Error('Invalid UDP checksum');
 return new TextDecoder('utf-8',{fatal:true}).decode(udp.slice(8));
}
export function tcpipFlow(p,step,message){
 const tcp=p.protocol==='TCP',unit=tcp?'TCP segment':'UDP datagram',t=view(p.transport),v=view(p.ipv4);
 const text={label:'Readable message',text:message},decoded={label:'Decoded message',text:decodeTcpip(p.frame,p.protocol)};
 const data={label:'Application bytes',parts:[['Payload',p.payload]]};
 const seg={label:unit,parts:[[p.protocol,p.transport],...data.parts]};
 const pkt={label:'IPv4 packet',parts:[['IPv4',p.ipv4],...seg.parts]};
 const frame={label:'Ethernet frame',parts:[['Ethernet',p.ethernet],...pkt.parts,...(p.padding.length?[['Padding',p.padding]]:[]),['FCS',p.fcs]]};
 const bits={...frame,label:'Illustrated frame bits',bits:true};
 const transportFields=[['Source port',t.getUint16(0)],['Destination port',t.getUint16(2)],['Header size',p.transport.length+' bytes'],...(tcp?[['Sequence',t.getUint32(4)],['ACK',t.getUint32(8)],['Flags','PSH + ACK']]:[['UDP length',t.getUint16(4)+' bytes'],['Connection','None'],['ACK / sequence fields','Not present']]),['Checksum',toHex(p.transport.slice(tcp?16:6,tcp?18:8))]];
 const internetFields=[['Source IP',endpoints.sourceIP],['Destination IP',endpoints.destinationIP],['IPv4 protocol',tcp?'6 (TCP)':'17 (UDP)'],['TTL',p.ipv4[8]],['Total length',v.getUint16(2)+' bytes'],['Header checksum',toHex(p.ipv4.slice(10,12))]];
 const linkFields=[['Source MAC',endpoints.sourceMAC],['Destination MAC',endpoints.destinationMAC],['EtherType','0x0800'],['Padding',p.padding.length+' bytes'],['FCS',toHex(p.fcs)],['Frame bits',p.frame.length*8]];
 const make=(title,role,input,output,actions,fields=[],changed=[])=>({title,role,input,output,actions,fields,changed});
 switch(step){
 case 0:return make('Application · Prepare data','TCP/IP Application layer OSI ke Application, Presentation aur Session functions ko roughly combine karti hai.',text,data,['Chat application message prepare karti hai.','Unicode text UTF-8 bytes mein encode hota hai.','Application bytes transport ko hand over hote hain.'],[['Encoding','UTF-8'],['Payload',p.payload.length+' bytes'],['Application','Custom text demo, not HTTP or DNS']],['Payload']);
 case 1:return make('Transport · '+unit+' create karo','Correct application tak delivery ke liye ports use hote hain. '+(tcp?'TCP reliable byte stream provide karta hai; established connection assume kiya gaya hai.':'UDP connectionless datagram service hai; handshake ya delivery acknowledgment nahi hota.'),data,seg,['Source port 49152 aur destination port 8080 set karo.',tcp?'Sequence, ACK, flags aur window fields set karo.':'UDP length set karo; sequence aur ACK fields nahi hain.','Checksum calculate karke '+p.transport.length+'-byte header attach karo.'],transportFields,[p.protocol]);
 case 2:return make('Internet · IPv4 addressing','Internet layer logical IP addresses aur network-to-network routing handle karti hai.',seg,pkt,['Destination IP aur /24 subnet check karo.','Same subnet hai, isliye direct delivery; router nahi chahiye.','IPv4 protocol, TTL aur checksum set karke 20-byte header attach karo.'],internetFields,['IPv4']);
 case 3:return make('Network Access · Frame & bits','Network Access layer local link framing aur physical transmission cover karti hai.',pkt,bits,['Resolved MAC addresses aur EtherType ke saath Ethernet header add karo.','Minimum Ethernet payload ke liye padding aur CRC32 FCS append karo.','Frame bytes ko bit representation mein serialize karo.'],linkFields,['Ethernet','Padding','FCS']);
 case 4:return make('LAN · Switch forwarding','Switch local Ethernet frame forward karta hai; ye extra TCP/IP layer nahi hai.',bits,bits,['Switch ingress port par frame receive karta hai.','Store-and-forward example mein FCS check aur destination MAC lookup hota hai.','Known unicast frame receiver port ko forward hota hai; TTL unchanged.'],[['Ingress','Port 1'],['Egress','Port 2'],['TTL','64 → 64'],['MAC table','Assumed learned']]);
 case 5:return make('Network Access · Recover packet','Receiver local link se bits recover karke Ethernet frame validate karta hai.',bits,pkt,['Frame bytes reconstruct karo.','FCS, destination MAC aur EtherType validate karo.','Ethernet header, padding aur FCS remove karke IPv4 packet nikalo.'],[...linkFields,['Validation','Generated frame passes FCS check']],['Ethernet','Padding','FCS']);
 case 6:return make('Internet · Recover transport unit','IPv4 destination aur protocol field decide karte hain ki data kisko hand over karna hai.',pkt,seg,['IPv4 destination aur checksum validate karo.','Protocol '+(tcp?'6 TCP':'17 UDP')+' identify karo.','IP header remove karo.'],[...internetFields,['Validation','IPv4 header checksum passes']],['IPv4']);
 case 7:return make('Transport · Deliver payload','Transport destination port se receiving application identify karta hai.',seg,data,['Transport checksum aur header length validate karo.','Destination port 8080 match karo.',tcp?'TCP header remove karo; full ACK/retransmission state machine is demo mein nahi hai.':'UDP header remove karo; delivery ka acknowledgment UDP provide nahi karta.'],[...transportFields,['Validation','Transport checksum passes']],[p.protocol]);
 case 8:return make('Application · Message received','Application bytes ko readable message mein decode karke display karti hai.',data,decoded,['Received payload bytes ko UTF-8 decode karo.','Application message interpret karti hai.','Receiver ki screen par message show karo.'],[['Decoded text',decoded.text],['Delivery','Simulated successful delivery']]);
 default:throw Error('Invalid step');
 }
}
