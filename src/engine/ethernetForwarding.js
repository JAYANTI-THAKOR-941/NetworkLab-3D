import {crc32} from './osi.js';
import {hosts,network,initialState,broadcast} from './macLearning.js';
export const topology={...network(initialState()),mode:'ethernet-forwarding'};
export const modes={store:{name:'Store-and-Forward',description:'Receive entire frame, validate length and FCS, then forward.'},cut:{name:'Cut-Through',description:'Begin forwarding after destination/header lookup, before entire frame arrives.'},fragment:{name:'Fragment-Free',description:'Wait for first 64 bytes, then begin forwarding; later corruption can still propagate.'}};
export const faults={none:'Healthy frame',crc:'Payload bit error after FCS generation',runt:'Undersized frame (40 bytes)'};
const macBytes=s=>s.split(':').map(x=>parseInt(x,16));
export function buildFrame(source,destination,length=1518,fault='none'){
 if(!Number.isInteger(length)||length<64||length>1518||!Object.hasOwn(faults,fault))throw Error('Invalid frame parameters');
 const actual=fault==='runt'?40:length,body=new Uint8Array(actual-4);body.set(macBytes(destination));body.set(macBytes(source),6);body.set([0x88,0xb5],12);
 for(let i=14;i<body.length;i++)body[i]=(65+i-14)%256;
 const raw=new Uint8Array(actual);raw.set(body);new DataView(raw.buffer).setUint32(actual-4,crc32(body),true);
 if(fault==='crc')raw[20]^=1;
 const expected=crc32(raw.slice(0,-4)),actualFcs=new DataView(raw.buffer).getUint32(actual-4,true);
 return {raw,source,destination,length:actual,payload:actual-18,expected,actualFcs,valid:expected===actualFcs,legal:actual>=64&&actual<=1518};
}
export function forwardingDecision(mode,frame,rate=1000){
 if(!Object.hasOwn(modes,mode)||![10,100,1000].includes(rate))throw Error('Invalid forwarding settings');
 const threshold=mode==='store'?frame.length:mode==='cut'?14:64;
 const forwarded=mode==='store'?frame.valid&&frame.legal:frame.length>=threshold;
 return {threshold,forwarded,waitUs:Math.min(threshold,frame.length)*8/rate,serializationUs:frame.length*8/rate,reason:forwarded?'forward':!frame.legal?'runt':'fcs'};
}
const edge=(a,b)=>topology.links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a);
export function forwardingJourney({source='A1',destination='B1',mode1='store',mode2='store',length=1518,rate=1000,fault='none',traffic='known'}={}){
 const a=hosts.find(h=>h.id===source),b=hosts.find(h=>h.id===destination);if(!a||!b||a===b||!['known','unknown','broadcast'].includes(traffic))throw Error('Choose distinct endpoints and traffic type');
 const frame=buildFrame(a.mac,traffic==='broadcast'?broadcast:b.mac,length,fault),events=[],decisions=[],arrivals=[],accepted=[],errors=[];let copies=0;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,accepted:[...accepted],errors:[...errors],copies,...extra});
 const linksAt=id=>topology.links.filter(l=>l.a===id||l.b===id),other=(l,id)=>l.a===id?l.b:l.a;
 const startSwitch=a.id.startsWith('A')?'S1':'S2',destSwitch=b.id.startsWith('A')?'S1':'S2';
 const frameFields=[['Destination MAC',frame.destination],['Source MAC',frame.source],['EtherType','0x88B5'],['Frame bytes',frame.length],['FCS',frame.valid?'PASS':'FAIL']];
 function send(from,links,time,label){const targets=links.map(l=>other(l,from));add('link',from,label+' · '+from+' → '+targets.join(', '),'Animated link transfer is slowed for learning. Timing values use ideal equal-rate links and exclude propagation, preamble, IFG and queueing.',[['First bit departure',time.toFixed(3)+' µs'],...frameFields],{to:targets[0],targets,edge:links[0].id,edges:links.map(l=>l.id),label,frame});}
 add('decision',a.id,'Construct Ethernet frame','Destination MAC, source MAC, EtherType, payload and CRC32 FCS. Error mode flips one payload bit without changing the original FCS; runt mode constructs a 40-byte teaching frame.',frameFields,{label:'FRAME',frame});
 const first=linksAt(a.id)[0];send(a.id,[first],0,'INGRESS');
 function ingress(sw,link,firstBit){
  const mode=sw==='S1'?mode1:mode2,d=forwardingDecision(mode,frame,rate),begin=firstBit+d.waitUs,ingressPort=link.ports[sw];
  let output=traffic==='known'?linksAt(sw).filter(l=>other(l,sw)===(sw===destSwitch?b.id:destSwitch)&&l.id!==link.id):linksAt(sw).filter(l=>l.id!==link.id);
  if(!d.forwarded)output=[];
  decisions.push({sw,mode,...d,begin,ingressPort,egress:output.map(l=>l.ports[sw])});
  add('decision',sw,modes[mode].name+' · receive '+d.threshold+' bytes',mode==='store'?'Complete frame buffer hota hai. Length aur FCS verify karke hi forwarding allowed hai.':mode==='cut'?'This teaching switch waits for the 14-byte Ethernet header, then starts forwarding without waiting for FCS.':'First 64 bytes receive hone ke baad forwarding starts. This simplified model rejects runts but does not guarantee full-frame CRC checking.',[['Ingress',ingressPort],['Required received bytes',d.threshold],['Wait before decision',d.waitUs.toFixed(3)+' µs'],['Frame receive time',d.serializationUs.toFixed(3)+' µs']],{label:'BUFFER',frame});
  if(!d.forwarded){errors.push(sw);add('error',sw,'Frame discarded · '+(d.reason==='runt'?'undersized frame':'FCS mismatch'),'No egress transmission from this switch.',[['Reason',d.reason],['Forwarded copies',0]],{label:'DROP',frame});return;}
  add('decision',sw,traffic==='known'?'Known destination lookup':'Flood within VLAN','MAC table is preconfigured for known unicast, empty destination entry for unknown unicast. Broadcast always floods. Ingress port excluded.',[['Ingress',ingressPort],['Egress',output.map(l=>l.ports[sw]).join(', ')||'None']],{label:'LOOKUP',frame});
  if(!output.length)return;
  copies+=output.length;send(sw,output,begin,mode==='store'?'BUFFERED FRAME':'STREAM FRAME');
  for(const l of output){const target=other(l,sw);if(target==='S1'||target==='S2'){ingress(target,l,begin);continue;}
   const end=begin+d.serializationUs,host=hosts.find(h=>h.id===target),addressed=traffic==='broadcast'||host.mac===frame.destination;
   arrivals.push({id:target,end,valid:frame.valid&&frame.legal,addressed});
   if(!frame.valid||!frame.legal){errors.push(target);add('error',target,'NIC discards invalid frame','Even if cut-through propagated it, receiving NIC rejects bad FCS or undersized frame.',[['FCS',frame.valid?'PASS':'FAIL'],['Legal length',frame.legal?'Yes':'No']],{label:'DROP',frame});}
   else if(addressed){accepted.push(target);add('delivered',target,'NIC accepts frame','Destination MAC matches this NIC or broadcast.',[['Last bit arrival',end.toFixed(3)+' µs']],{label:'ACCEPT',frame});}
   else add('decision',target,'NIC filters unrelated unicast','Unknown unicast can reach other ports but is not accepted by unrelated NICs.',[['Destination',frame.destination]],{label:'IGNORE',frame});
  }
 }
 ingress(startSwitch,first,0);
 const arrival=arrivals.find(r=>r.id===b.id),success=traffic==='broadcast'?accepted.length===hosts.length-1:accepted.includes(b.id);
 add(success?'delivered':'error',a.id,'Transmission summary',success?'Valid frame reached intended recipient(s).':'Frame was rejected before delivery or at receiving NIC.',[['Accepted',accepted.join(', ')||'None'],['Switch egress copies',copies],['Destination last bit arrival',arrival?arrival.end.toFixed(3)+' µs':'Not reached']],{label:'RESULT'});
 return {frame,events,decisions,arrivals,accepted,errors,success,copies,arrival:arrival?.end??null};
}
export function compareModes(length,rate,fault){const frame=buildFrame(hosts[0].mac,hosts[3].mac,length,fault);return Object.entries(modes).map(([mode,v])=>{const d=forwardingDecision(mode,frame,rate);return {mode,name:v.name,...d,twoSwitchUs:d.forwarded?d.waitUs*2+d.serializationUs:null};});}
