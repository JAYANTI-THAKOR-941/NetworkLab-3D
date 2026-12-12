export const portModes=[
 {id:'auto',label:'Auto negotiation'},
 {id:'100-full',label:'100 Mbps · Full duplex'},
 {id:'100-half',label:'100 Mbps · Half duplex'},
 {id:'10-full',label:'10 Mbps · Full duplex'},
 {id:'10-half',label:'10 Mbps · Half duplex'}
];
const valid=id=>portModes.some(p=>p.id===id);
function forced(id){const [speed,duplex]=id.split('-');return {speed:Number(speed),duplex};}
export function negotiate(a,b){
 if(!valid(a)||!valid(b))throw Error('Unknown port configuration');
 if(a==='auto'&&b==='auto')return {up:true,speed:100,a:'full',b:'full',method:'Auto-negotiation · highest common ability',mismatch:false};
 if(a==='auto'||b==='auto'){const f=forced(a==='auto'?b:a),left=a==='auto'?'half':f.duplex,right=b==='auto'?'half':f.duplex;return {up:true,speed:f.speed,a:left,b:right,method:'Parallel detection · speed only; auto side defaults to half',mismatch:left!==right};}
 const l=forced(a),r=forced(b);
 if(l.speed!==r.speed)return {up:false,speed:null,a:l.duplex,b:r.duplex,method:'Forced speeds differ · no link',mismatch:false};
 return {up:true,speed:l.speed,a:l.duplex,b:r.duplex,method:'Both ends manually configured',mismatch:l.duplex!==r.duplex};
}
export const duplexTopology={type:'LAN',mode:'duplex',nodes:[
 {id:'PC1',label:'PC-01 · NIC',kind:'pc',position:[-3.4,0,1]},
 {id:'SW',label:'Access switch',kind:'switch',position:[0,0,-1]},
 {id:'PC2',label:'PC-02',kind:'pc',position:[3.4,0,1]}
],links:[{id:'test',a:'PC1',b:'SW'},{id:'peer',a:'SW',b:'PC2'}],sites:[]};
export function duplexJourney(left,right,{traffic='both',bytes=1518,cable=true}={}){
 if(!['both','one'].includes(traffic)||!Number.isInteger(bytes)||bytes<64||bytes>1518)throw Error('Invalid traffic settings');
 const n=negotiate(left,right),link={...n,up:cable&&n.up},events=[];
 const add=(title,detail,fields=[],extra={})=>events.push({title,detail,fields,kind:'decision',at:'PC1',...extra});
 const finish=(outcome,counters={sent:0,received:0,collisions:0,errors:0})=>({link,events,outcome,counters,serializationUs:link.up?bytes*8/link.speed:null,bytes,traffic});
 const send=(from,to,label)=>({at:from,to,edge:'test',kind:'link',label});
 add('Inspect port settings','PC-01 NIC aur switch port ko configure karo. Is example mein dono devices 10/100BASE-T support karte hain.',[['PC configuration',left],['Switch configuration',right],['Cable',cable?'Connected':'Disconnected']]);
 add('Establish Ethernet link',!cable?'Cable disconnected hai.':link.method,[['Link status',link.up?'UP':'DOWN'],['Operational speed',link.up?link.speed+' Mbps':'None'],['PC duplex',link.a],['Switch duplex',link.b]],{at:'SW',label:'LINK'});
 if(!link.up){add('Link unavailable','Compatible speed aur connected cable ke bina frame transmission start nahi hoti.',[['Frames delivered',0]],{kind:'error',label:'DOWN'});return finish('link-down');}
 add('Prepare traffic','Test selected PC-to-switch link par hai. '+(traffic==='both'?'Both ends have one frame ready simultaneously.':'Only PC sends one frame.'),[['Frame length',bytes+' bytes'],['Direction',traffic==='both'?'Bidirectional':'PC → switch'],['Frame serialization',(bytes*8/link.speed).toFixed(2)+' µs (excludes overhead)']]);
 if(traffic==='one'){
  add('Transmit single frame','Only one transmitter active hai. Duplex mismatch ho tab bhi isolated frame transfer succeed kar sakta hai; this does not prove link health.',[['Direction','PC → switch']],send('PC1','SW','FRAME'));
  add('Frame received',link.mismatch?'Single frame received, but duplex mismatch remains.':'Frame successfully delivered.',[['Frames delivered',1],['Duplex mismatch',link.mismatch?'Yes':'No']],{kind:'delivered',at:'SW',label:'RX'});
  return finish('success',{sent:1,received:1,collisions:0,errors:0});
 }
 if(link.mismatch){
  add('Opposite transmissions overlap','Full-duplex end medium idle check nahi karta; half-duplex end competing traffic sense karta hai. This example injects overlapping transmissions to demonstrate mismatch.',[['PC duplex',link.a],['Switch duplex',link.b]],{...send('PC1','SW','TX'),moves:[send('PC1','SW','TX'),send('SW','PC1','TX')]});
  add('Duplex mismatch error','Half-duplex end collision detect kar sakta hai; full-duplex receiver damaged/invalid frame observe kar sakta hai. This illustrative overlap drops both attempts; exact counters vary by hardware and timing.',[['Half-duplex end',link.a==='half'?'PC-01':'Switch'],['Full-duplex end',link.a==='full'?'PC-01':'Switch'],['Example collisions',1],['Example receive errors',1]],{kind:'error',at:'SW',label:'MISMATCH'});
  return finish('duplex-mismatch',{sent:2,received:0,collisions:1,errors:1});
 }
 if(link.a==='full'){
  add('Simultaneous transmit and receive','Full duplex mein dono ends ek hi time par transmit aur receive kar sakte hain. Point-to-point link par CSMA/CD collision handling required nahi.',[['Active directions',2],['Per direction',link.speed+' Mbps'],['Aggregate theoretical line rate',link.speed*2+' Mbps']],{...send('PC1','SW','TX'),moves:[send('PC1','SW','TX'),send('SW','PC1','TX')]});
  add('Both frames received','Each direction independently completes.',[['Frames delivered',2],['Collisions',0]],{kind:'delivered',at:'SW',label:'RX'});
  return finish('success',{sent:2,received:2,collisions:0,errors:0});
 }
 add('Both ends attempt to transmit','Half duplex shared medium par simultaneous attempts overlap kar sakte hain. CSMA/CD applies; this example deliberately starts both at once.',[['Active attempts',2]],{...send('PC1','SW','TX'),moves:[send('PC1','SW','TX'),send('SW','PC1','TX')]});
 add('Collision and backoff','Collision detect hone par transmitters abort, jam/backoff concept apply hota hai. Lab deterministic retry order dikhata hai; real Ethernet uses randomized binary exponential backoff.',[['Example collisions',1],['Retry order','PC first, switch second']],{at:'SW',label:'BACKOFF'});
 add('PC retries frame','Medium free hone par PC retransmit karta hai.',[['Direction','PC → switch']],send('PC1','SW','RETRY'));
 add('Switch retries frame','PC completes; switch waits for free medium and then transmits.',[['Direction','Switch → PC']],send('SW','PC1','RETRY'));
 add('Both frames received after retry','Half duplex mein one direction at a time. Collision recovery ke baad both frames delivered.',[['Frames delivered',2],['Example collisions',1]],{kind:'delivered',at:'PC1',label:'RX'});
 return finish('success',{sent:2,received:2,collisions:1,errors:0});
}
