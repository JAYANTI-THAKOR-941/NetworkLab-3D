import {checksum,crc32,endpoints,inspect,toHex,toBits} from './osi.js';
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const hex16=n=>'0x'+n.toString(16).padStart(4,'0').toUpperCase();
const ip=b=>Array.from(b).join('.');
const mac=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join(':').toUpperCase();
const concat=(...a)=>Uint8Array.from(a.flatMap(b=>Array.from(b)));
export function receiveFrame(frame){
 if(frame.length<64)throw new Error('Frame too short');
 const fcs=view(frame).getUint32(frame.length-4,true);
 if(crc32(frame.slice(0,-4))!==fcs)throw new Error('Ethernet FCS mismatch');
 if(mac(frame.slice(0,6))!==endpoints.destinationMAC.toUpperCase())throw new Error('Wrong destination MAC');
 if(view(frame).getUint16(12)!==0x0800)throw new Error('Not IPv4');
 const raw=frame.slice(14,-4),ihl=(raw[0]&15)*4,total=view(raw).getUint16(2);
 if(raw[0]>>4!==4||ihl<20||total<ihl+20||total>raw.length)throw new Error('Invalid IPv4 length');
 const packet=raw.slice(0,total),header=packet.slice(0,ihl);
 if(checksum(header)!==0)throw new Error('IPv4 checksum mismatch');
 if(ip(header.slice(16,20))!==endpoints.destinationIP||header[9]!==6)throw new Error('Wrong IP or protocol');
 const segment=packet.slice(ihl),t=view(segment),offset=(segment[12]>>4)*4;
 if(offset<20||offset>segment.length||t.getUint16(2)!==endpoints.destinationPort)throw new Error('Invalid TCP header or destination port');
 const pseudo=concat(header.slice(12,20),[0,6,segment.length>>8,segment.length&255]);
 if(checksum(concat(pseudo,segment))!==0)throw new Error('TCP checksum mismatch');
 const payload=segment.slice(offset);
 return {packet,segment,payload,text:new TextDecoder('utf-8',{fatal:true}).decode(payload),fcs};
}
const part=(name,bytes)=>({name,bytes});
const payload=p=>[part('Payload',p.payload)];
const segment=p=>[part('TCP',p.tcp),...payload(p)];
const packet=p=>[part('IPv4',p.ipv4),...segment(p)];
const frame=p=>[part('Ethernet',p.ethernet),...packet(p),...(p.padding.length?[part('Padding',p.padding)]:[]),part('FCS',p.fcs)];
export function describeFlow(p,step,message){
 const recv=receiveFrame(p.frame), t=view(p.tcp),v=view(p.ipv4);
 const text={kind:'text',label:'Readable message',value:message};
 const decoded={kind:'text',label:'Decoded message',value:recv.text};
 const data={kind:'bytes',label:'UTF-8 data',parts:payload(p)};
 const seg={kind:'bytes',label:'TCP segment',parts:segment(p)};
 const pkt={kind:'bytes',label:'IPv4 packet',parts:packet(p)};
 const frm={kind:'bytes',label:'Ethernet frame',parts:frame(p)};
 const bits={kind:'bits',label:'Frame bit stream',parts:frame(p)};
 const session=[['Conversation','Established TCP connection (assumed)'],['Endpoint pair',endpoints.sourcePort+' → '+endpoints.destinationPort],['Extra header','None']];
 const tcp=[['Source port',t.getUint16(0)],['Destination port',t.getUint16(2)],['Sequence number',t.getUint32(4)],['Acknowledgment',t.getUint32(8)],['Flags','PSH + ACK (0x18)'],['Window',t.getUint16(14)],['Checksum',hex16(t.getUint16(16))],['Header length','20 bytes']];
 const network=[['Source IP',ip(p.ipv4.slice(12,16))],['Destination IP',ip(p.ipv4.slice(16,20))],['TTL',p.ipv4[8]],['Protocol','6 (TCP)'],['Total length',v.getUint16(2)+' bytes'],['Header checksum',hex16(v.getUint16(10))],['Subnet','192.168.1.0/24'],['Next hop','Destination PC directly']];
 const ethernet=[['Destination MAC',mac(p.ethernet.slice(0,6))],['Source MAC',mac(p.ethernet.slice(6,12))],['EtherType','0x0800 (IPv4)'],['Padding',p.padding.length+' bytes'],['FCS (wire bytes)',toHex(p.fcs)],['Frame size',p.frame.length+' bytes']];
 const physical=[['Frame length',p.frame.length+' bytes'],['Illustrated bits',p.frame.length*8],['Medium','Copper Ethernet (conceptual)'],['Line coding','Not simulated; waveform is illustrative']];
 const make=(title,explanation,input,output,actions,fields=[],changed=[])=>({title,explanation,input,output,actions,fields,changed});
 switch(step){
 case 0:return make('Application creates the message','User Send button dabata hai. Text application data ko lower layer tak hand over karti hai.',{kind:'text',label:'User input',value:message},text,['Read message from sender application','Prepare application data','Hand over to presentation layer'],[['Application','Custom text message (not HTTP)']]);
 case 1:return make('Encode text into UTF-8','Readable characters bytes mein convert hote hain. Gujarati aur Hindi characters multiple bytes le sakte hain.',text,data,['Encode characters with TextEncoder','Produce UTF-8 bytes','No compression or encryption in this demo'],[['Encoding','UTF-8'],['Unicode code points',Array.from(message).length],['Encoded length',p.payload.length+' bytes']],['Payload']);
 case 2:return make('Associate data with conversation','Session layer conversation manage karne ka concept dikhati hai; yahan existing TCP connection assume kiya gaya hai.',data,data,['Associate bytes with logical conversation','Reuse established connection','Pass unchanged bytes to transport'],session);
 case 3:return make('Build TCP segment','TCP source/destination ports aur reliability metadata add karta hai. Is segment ka checksum actual bytes se calculate hota hai.',data,seg,['Allocate 20-byte TCP header','Write ports, sequence and ACK fields','Compute checksum with IP pseudo-header','Attach header before payload'],tcp,['TCP']);
 case 4:return make('Build IPv4 packet','Source aur destination IP add hote hain. Same /24 network hone se router ki zarurat nahi hai.',seg,pkt,['Create 20-byte IPv4 header','Set addresses, TTL and protocol','Calculate IPv4 header checksum','Attach IP header before TCP segment'],network,['IPv4']);
 case 5:return make('Build Ethernet frame','Resolved MAC addresses se Ethernet header banta hai; short packet ko pad karke CRC32 FCS add hota hai.',pkt,frm,['Add destination MAC, source MAC and EtherType','Pad Ethernet payload to at least 46 bytes','Calculate CRC32 over header, payload and padding','Append FCS trailer'],ethernet,['Ethernet','Padding','FCS']);
 case 6:return make('Serialize frame into bits','Frame ke har byte ko eight bits ke roop mein represent karte hain. Actual physical signaling PHY hardware karta hai.',frm,bits,['Serialize frame bytes','Illustrate binary symbols on link','Pass frame to switch link'],physical);
 case 7:return make('Switch forwards the frame','Switch destination MAC table lookup se correct receiver port choose karta hai. IP TTL unchanged rehta hai.',bits,bits,['Receive frame on ingress port','Check Ethernet FCS (store-and-forward example)','Look up destination MAC in assumed learned table','Forward to receiver on egress port'],[['Ingress','Port 1 — Sender'],['Destination MAC',endpoints.destinationMAC],['Egress','Port 2 — Receiver'],['IP TTL','64 → 64'],['Forwarding','Layer 2, not IP routing']]);
 case 8:return make('Recover Ethernet frame bytes','Receiver PHY incoming signal se bits recover karta hai. Yahan simulated bit stream bytes mein interpret hota hai.',bits,frm,['Recover bit values','Group eight bits into bytes','Deliver frame to data link layer'],physical);
 case 9:return make('Validate and remove Ethernet overhead','Receiver FCS, destination MAC aur EtherType verify karta hai; frame header, padding aur trailer remove karta hai.',frm,pkt,['Compute CRC32 and compare received FCS','Check destination MAC and EtherType','Use IPv4 total length to exclude Ethernet padding','Pass IPv4 packet upward'],[...ethernet,['FCS check','PASS — computed from received frame']],['Ethernet','Padding','FCS']);
 case 10:return make('Validate IPv4 and remove header','Destination IP aur header checksum check karne ke baad protocol field TCP ko identify karti hai.',pkt,seg,['Validate IPv4 header checksum','Match destination IP','Identify protocol 6 (TCP)','Remove IPv4 header'],[...network,['Checksum check','PASS — computed from received header']],['IPv4']);
 case 11:return make('Validate TCP and deliver payload','TCP checksum aur destination port check hote hain, phir header remove hota hai. Full retransmission state machine is lab mein nahi hai.',seg,data,['Recalculate TCP checksum with pseudo-header','Match destination application port','Read TCP header length','Extract actual payload from received segment'],[...tcp,['Checksum check','PASS — computed from received segment']],['TCP']);
 case 12:return make('Recover logical conversation','Application conversation ke context mein payload associate hota hai; koi additional session header remove nahi hota.',data,data,['Associate data with established conversation','Pass bytes unchanged'],session);
 case 13:return make('Decode UTF-8 bytes','Actual received payload TextDecoder se readable text mein convert hota hai.',data,decoded,['Read extracted payload bytes','Decode UTF-8','Pass readable text upward'],[['Encoding','UTF-8'],['Decoded bytes',recv.payload.length]],['Payload']);
 case 14:return make('Display message on receiver','Receiver app decoded message display karti hai. Message original sender input se compare hota hai.',decoded,decoded,['Deliver decoded text to app','Compare sender and receiver text','Complete demonstration'],[['Delivery',recv.text===message?'MATCH — message received':'Text differs after Unicode decoding'],['Destination',endpoints.destinationIP+':'+endpoints.destinationPort]]);
 default:return make('Ready to send','Sender mein message type karo. Send Message se first layer open hogi.',text,text,['Enter a message','Send Message','Use Next Layer to inspect every operation']);
 }
}
