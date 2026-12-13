import {checksum} from './osi.js';
export const hosts=[{id:'A1',label:'PC-A1',kind:'pc',site:'A',ip:'192.168.1.10',position:[-7,0,2.4]},{id:'A2',label:'PC-A2',kind:'pc',site:'A',ip:'192.168.1.11',position:[-4.7,0,2.4]},{id:'B1',label:'PC-B1',kind:'pc',site:'B',ip:'192.168.2.10',position:[4.7,0,2.4]},{id:'B2',label:'PC-B2',kind:'pc',site:'B',ip:'192.168.2.11',position:[7,0,2.4]}];
export const routers=[{id:'R1',label:'Router R1',kind:'router',ip:'192.168.1.1',position:[-5.8,0,-2]},{id:'R2',label:'Router R2',kind:'router',ip:'10.0.12.2',position:[0,0,-2]},{id:'R3',label:'Router R3',kind:'router',ip:'192.168.2.1',position:[5.8,0,-2]}];
const switches=[{id:'SA',label:'Switch A',kind:'switch',position:[-5.8,0,.1]},{id:'SB',label:'Switch B',kind:'switch',position:[5.8,0,.1]}];
const pairs=[...hosts.map(h=>[h.id,'S'+h.site]),['SA','R1'],['R1','R2'],['R2','R3'],['R3','SB']];
export const topology={type:'MAN',mode:'icmp',nodes:[...hosts,...routers,...switches],links:pairs.map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
export const scenarios={normal:'Healthy network',loss:'Alternate packets lost',firewall:'Destination drops echo requests',unreachable:'R2 route unavailable',slow:'High WAN latency'};
const bytes=ip=>ip.split('.').map(Number);
const join=(...x)=>Uint8Array.from(x.flatMap(a=>Array.from(a)));
const edge=(a,b)=>topology.links.find(l=>l.a===a&&l.b===b||l.a===b&&l.b===a).id;
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
export function packet(source,destination,ttl,seq,size,{reply=false,error=null,quoted=null}={}){
 const body=error?quoted.slice(0,28):Uint8Array.from({length:size},(_,i)=>97+i%26),icmp=new Uint8Array(8+body.length),v=view(icmp);icmp[0]=error?error.type:reply?0:8;icmp[1]=error?error.code:0;if(!error){v.setUint16(4,0x1234);v.setUint16(6,seq);}icmp.set(body,8);v.setUint16(2,checksum(icmp));
 const header=new Uint8Array(20),h=view(header);header[0]=0x45;h.setUint16(2,20+icmp.length);h.setUint16(4,seq);header[8]=ttl;header[9]=1;header.set(bytes(source),12);header.set(bytes(destination),16);h.setUint16(10,checksum(header));
 return {header,icmp,raw:join(header,icmp),valid:checksum(header)===0&&checksum(icmp)===0,source,destination,ttl,type:icmp[0],code:icmp[1]};
}
export function parseCommand(command){
 const tokens=command.trim().split(/\s+/);if(tokens.shift()?.toLowerCase()!=='ping')throw Error('Use ping <lab IPv4> [-n count] [-l bytes] [-i TTL] [-w timeout-ms]');
 let target='',options={count:4,size:32,ttl:64,timeout:1000};const keys={'-n':['count',1,10],'-l':['size',0,1472],'-i':['ttl',1,255],'-w':['timeout',1,10000]};
 while(tokens.length){const token=tokens.shift();if(keys[token]){const [k,min,max]=keys[token],s=tokens.shift();if(!s||!/^\d+$/.test(s)||+s<min||+s>max)throw Error(token+' range: '+min+'–'+max);options[k]=+s;}else if(!target&&hosts.some(h=>h.ip===token))target=token;else throw Error('Only listed lab IP addresses and -n -l -i -w are supported.');}
 if(!target)throw Error('Choose a lab destination IPv4 address.');return {target,...options};
}
export function pingTest(source,command,scenario='normal'){
 const a=hosts.find(h=>h.id===source),opts=parseCommand(command),b=hosts.find(h=>h.ip===opts.target);if(!a||!b||a===b)throw Error('Select a different destination PC.');if(!scenarios[scenario])throw Error('Invalid scenario');
 const local=a.site===b.site,rs=a.site==='A'?['R1','R2','R3']:['R3','R2','R1'],path=local?[a.id,'S'+a.site,b.id]:[a.id,'S'+a.site,...rs,'S'+b.site,b.id],events=[],results=[];
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,results:[...results],...extra});
 const latency=local?2:scenario==='slow'?1600:24;
 function traverse(route,src,dst,seq,ttl,reply=false,err=null,quote=null){
  let current=ttl;
  for(let i=0;i<route.length-1;i++){
   const from=route[i],to=route[i+1],router=from.startsWith('R');
   if(router&&i>0&&current<=1&&!err)return {stop:from,reason:'ttl',quote:packet(src,dst,current,seq,opts.size,{reply}).raw};
   if(router&&i>0)current--;
   if(!err&&!reply&&!local&&scenario==='unreachable'&&from==='R2')return {stop:from,reason:'route',quote:packet(src,dst,current,seq,opts.size,{reply}).raw};
   const p=packet(src,dst,current,seq,opts.size,{reply,error:err,quoted:quote});
   add('link',from,(err?'ICMP error':reply?'Echo Reply':'Echo Request')+' · '+from+' → '+to,router&&i>0?'Router decrements TTL and recalculates IPv4 header checksum. ICMP checksum unchanged.':'Packet travels to next link device. Switch does not decrement TTL.',[['Sequence',seq],['Source IP',src],['Destination IP',dst],['TTL',current],['ICMP type/code',p.type+'/'+p.code]],{to,edge:edge(from,to),label:err?'ICMP ERROR':reply?'REPLY':'PING',packet:p});
  }return {ttl:current};
 }
 add('decision',a.id,'Run virtual ping command','Fixed routes and resolved next-hop MAC addresses assumed. Each probe uses an ICMP Echo Request; RTT is modeled, not measured.',[['Command',command],['Payload bytes',opts.size],['Initial TTL',opts.ttl],['Timeout',opts.timeout+' ms']],{label:'START'});
 for(let seq=1;seq<=opts.count;seq++){
  const req=traverse(path,a.ip,b.ip,seq,opts.ttl);
  if(req.reason){
   const router=routers.find(r=>r.id===req.stop),route=path.slice(0,path.indexOf(req.stop)+1).reverse(),err=req.reason==='ttl'?{type:11,code:0}:{type:3,code:0};
   add('error',req.stop,req.reason==='ttl'?'TTL expired':'Destination network unreachable',req.reason==='ttl'?'Router discards expired packet and generates ICMP Time Exceeded.':'Router has no usable route and returns ICMP Destination Unreachable.',[['Type',err.type],['Code',err.code]],{label:'ICMP ERROR'});
   traverse(route,router.ip,a.ip,seq,64,false,err,req.quote);
   results.push({seq,status:req.reason==='ttl'?'ttl':'unreachable',line:'Reply from '+router.ip+': '+(req.reason==='ttl'?'TTL expired in transit.':'Destination net unreachable.')});
  }else if(scenario==='firewall'||scenario==='loss'&&seq%2===0){
   add('error',b.id,'Echo request dropped','Destination or modeled loss suppresses reply. No ICMP error returned; sender waits until timeout.',[['Sequence',seq]],{label:'DROP'});
   results.push({seq,status:'timeout',line:'Request timed out.'});
  }else{
   const rep=traverse([...path].reverse(),b.ip,a.ip,seq,64,true);
   if(latency>opts.timeout)results.push({seq,status:'timeout',line:'Request timed out. (Modeled reply arrived after deadline.)'});
   else results.push({seq,status:'reply',rtt:latency,ttl:rep.ttl,line:'Reply from '+b.ip+': bytes='+opts.size+' time='+latency+'ms TTL='+rep.ttl});
  }
  add('decision',a.id,'Probe '+seq+' result',results.at(-1).line,[['Probe',seq],['Status',results.at(-1).status]],{label:'RESULT'});
 }
 const received=results.filter(r=>r.status==='reply').length,rtts=results.filter(r=>r.status==='reply').map(r=>r.rtt);
 const summary={sent:opts.count,received,lost:opts.count-received,loss:(opts.count-received)/opts.count*100,avg:rtts.length?rtts.reduce((s,r)=>s+r,0)/rtts.length:null};
 add(received?'delivered':'error',a.id,'Ping statistics','Only valid Echo Replies within timeout count as received in this lab; ICMP errors are reported separately.',[['Sent',summary.sent],['Echo replies',received],['Loss',summary.loss+'%']],{label:'SUMMARY'});
 return {events,results,summary,opts,destination:b.id,failedLink:scenario==='unreachable'&&!local?'R2-R3':''};
}
