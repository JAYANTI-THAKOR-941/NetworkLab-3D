export const endpoints={sourceIP:'192.168.1.10',destinationIP:'192.168.1.20',sourceMAC:'02:00:00:00:00:10',destinationMAC:'02:00:00:00:00:20',sourcePort:49152,destinationPort:8080};
export const layers=[
 {n:7,name:'Application',pdu:'Data',color:'#3d8659',send:'The sender application creates a message. This lab uses a simple custom text application, not HTTP.',receive:'The receiver application displays the decoded message.'},
 {n:6,name:'Presentation',pdu:'Data',color:'#538c47',send:'Text is encoded as UTF-8 bytes. Encryption and compression are optional and not used in this lab.',receive:'UTF-8 bytes are decoded back into readable text.'},
 {n:5,name:'Session',pdu:'Data',color:'#72973e',send:'The logical conversation is associated with an assumed established TCP connection. No extra session header is invented.',receive:'The data is associated with the same logical conversation.'},
 {n:4,name:'Transport',pdu:'TCP segment',color:'#378e87',send:'A 20-byte TCP header is added with source and destination ports, sequence and acknowledgment numbers and a computed checksum.',receive:'TCP verifies its checksum and removes its header. Delivery is to the destination application port.'},
 {n:3,name:'Network',pdu:'IPv4 packet',color:'#3a76b0',send:'A 20-byte IPv4 header identifies both endpoints. They share a subnet, so no router hop is required.',receive:'IPv4 checks the header and destination, then passes the TCP segment upward.'},
 {n:2,name:'Data Link',pdu:'Ethernet frame',color:'#7761a8',send:'Ethernet adds destination and source MAC addresses, EtherType, padding if needed, and a computed FCS trailer.',receive:'Ethernet checks the FCS and destination MAC, then removes frame overhead and padding.'},
 {n:1,name:'Physical',pdu:'Bits',color:'#b37b39',send:'Frame bytes become bits. Actual Ethernet line coding, preamble and electrical signals are abstracted here.',receive:'The receiver reconstructs frame bytes from the illustrated bit stream.'}
];
const join=(...arrays)=>Uint8Array.from(arrays.flatMap(a=>Array.from(a)));
const ip=s=>s.split('.').map(Number);
const mac=s=>s.split(':').map(x=>parseInt(x,16));
export function checksum(bytes){let sum=0;for(let i=0;i<bytes.length;i+=2){sum+=(bytes[i]<<8)|(bytes[i+1]||0);while(sum>65535)sum=(sum&65535)+(sum>>>16);}return (~sum)&65535;}
export function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
export const toHex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0').toUpperCase()).join(' ');
export const toBits=b=>Array.from(b,x=>x.toString(2).padStart(8,'0')).join(' ');
export function buildPacket(message){
 const payload=new TextEncoder().encode(message);
 const src=ip(endpoints.sourceIP),dst=ip(endpoints.destinationIP);
 const tcp=new Uint8Array(20),t=view(tcp);
 t.setUint16(0,endpoints.sourcePort);t.setUint16(2,endpoints.destinationPort);t.setUint32(4,1000);t.setUint32(8,2000);tcp[12]=0x50;tcp[13]=0x18;t.setUint16(14,64240);
 const pseudo=join(src,dst,[0,6,(20+payload.length)>>8,(20+payload.length)&255]);
 t.setUint16(16,checksum(join(pseudo,tcp,payload)));
 const segment=join(tcp,payload);
 const ipv4=new Uint8Array(20),v=view(ipv4);ipv4[0]=0x45;v.setUint16(2,20+segment.length);v.setUint16(4,1);v.setUint16(6,0x4000);ipv4[8]=64;ipv4[9]=6;ipv4.set(src,12);ipv4.set(dst,16);v.setUint16(10,checksum(ipv4));
 const packet=join(ipv4,segment);
 const ethernet=join(mac(endpoints.destinationMAC),mac(endpoints.sourceMAC),[0x08,0x00]);
 const padding=new Uint8Array(Math.max(0,46-packet.length));
 const body=join(ethernet,packet,padding);const fcs=new Uint8Array(4);view(fcs).setUint32(0,crc32(body),true);
 return {payload,tcp,ipv4,ethernet,padding,fcs,segment,packet,frame:join(body,fcs),pseudo};
}
export const steps=[...layers.map((layer,i)=>({side:'Sender',layer,index:i,description:layer.send})),{side:'Wire',layer:layers[6],index:6,description:'The switch forwards the frame using its destination MAC address (assumed learned). The IPv4 addresses and TTL remain unchanged.'},...[...layers].reverse().map((layer,i)=>({side:'Receiver',layer,index:6-i,description:layer.receive}))];
export function inspect(packet,step){
 const s=steps[step];if(!s)return {bytes:packet.payload,parts:[['Payload',packet.payload]]};
 const i=s.index;
 // On receiver show the layer input before that layer removes its overhead.
 if(i>=5)return {bytes:packet.frame,parts:[['Ethernet',packet.ethernet],['IPv4',packet.ipv4],['TCP',packet.tcp],['Payload',packet.payload],...(packet.padding.length?[['Padding',packet.padding]]:[]),['FCS',packet.fcs]]};
 if(i===4)return {bytes:packet.packet,parts:[['IPv4',packet.ipv4],['TCP',packet.tcp],['Payload',packet.payload]]};
 if(i===3)return {bytes:packet.segment,parts:[['TCP',packet.tcp],['Payload',packet.payload]]};
 return {bytes:packet.payload,parts:[['Payload',packet.payload]]};
}
