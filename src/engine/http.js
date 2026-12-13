import {segment,increment,topology as baseTopology,defaults as tcpDefaults} from './tcpHandshake.js';
export const topology={...baseTopology,mode:'http',nodes:baseTopology.nodes.map(n=>n.id==='C'?{...n,label:'Browser PC'}:n.id==='T'?{...n,label:'HTTP web server'}:n)};
export const paths=['/','/api/courses','/api/enroll','/old','/missing','/error'];
export const methods=['GET','HEAD','POST'];
export const defaults=()=>({method:'GET',path:'/',student:'Student',mss:128,scenario:'normal'});
export const scenarios={normal:'Normal HTTP exchange',closed:'TCP port 80 closed',timeout:'No server response'};
const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
const statusText={200:'OK',201:'Created',301:'Moved Permanently',404:'Not Found',405:'Method Not Allowed',500:'Internal Server Error'};
export function exchange(c){
 if(!methods.includes(c.method)||!paths.includes(c.path)||!Object.hasOwn(scenarios,c.scenario)||![64,128,256,512].includes(c.mss)||typeof c.student!=='string'||c.student.length>80)throw Error('Invalid HTTP settings');
 const body=c.method==='POST'?JSON.stringify({student:c.student,course:'Networking'}):'';
 const requestHeaders=[c.method+' '+c.path+' HTTP/1.1','Host: networklab.example.test','Accept: */*','Connection: close',...(c.method==='POST'?['Content-Type: application/json','Content-Length: '+encode(body).length]:[])];
 const request=requestHeaders.join('\r\n')+'\r\n\r\n'+body;
 let status=200,type='text/html; charset=utf-8',content='<!doctype html><html><body><h1>NetworkLab</h1><p>Welcome to HTTP practical.</p></body></html>',extra=[];
 if(c.path==='/missing'){status=404;content='Resource not found.';type='text/plain; charset=utf-8';}
 else if(c.path==='/error'){status=500;content='Simulated server error.';type='text/plain; charset=utf-8';}
 else if(c.path==='/old'){status=301;content='Moved to /';extra.push('Location: /');type='text/plain; charset=utf-8';}
 else if(c.path==='/api/enroll'&&c.method==='POST'){status=201;content=JSON.stringify({id:1,student:c.student,course:'Networking'});type='application/json';extra.push('Location: /api/enroll');}
 else if(c.path==='/api/enroll'||c.method==='POST'){status=405;content='Method not allowed.';extra.push('Allow: '+(c.path==='/api/enroll'?'POST':'GET, HEAD'));type='text/plain; charset=utf-8';}
 else if(c.path==='/api/courses'){content=JSON.stringify([{id:1,name:'Networking'},{id:2,name:'Cyber Security'}]);type='application/json';}
 const responseHeaders=['HTTP/1.1 '+status+' '+statusText[status],'Content-Type: '+type,'Content-Length: '+encode(content).length,'Connection: close',...extra];
 const response=responseHeaders.join('\r\n')+'\r\n\r\n'+(c.method==='HEAD'?'':content);
 return {request,response,requestHeaders,responseHeaders,status,reason:statusText[status],content,type,body,wireBody:c.method==='HEAD'?'':content};
}
export function journey(c){
 const h=exchange(c),config={...tcpDefaults(),serverPort:80},events=[],captures=[];let phase='connect',seqC=1000,seqT=5000,id=0,requestBytes=0,responseBytes=0,result='pending';
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,phase,requestBytes,responseBytes,captureCount:captures.length,...extra});
 function wire(reverse,flags,payload=new Uint8Array(0),label='TCP'){
  const p=segment(config,reverse,reverse?seqT:seqC,flags&16?(reverse?seqC:seqT):0,flags,++id,payload);
  captures.push({id,from:reverse?'T':'C',to:reverse?'C':'T',phase,label,packet:p});
  const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];
  for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
   add('link',a,label+' · '+a+' → '+b,'HTTP bytes travel in TCP segments. Switches preserve TCP header and IPv4 TTL.',[['Flags',p.label],['SEQ',p.seq],['ACK',flags&16?p.ack:'—'],['Payload bytes',payload.length]],{to:b,edge:l.id,label,packet:p});}
  const consumed=payload.length+(flags&2?1:0)+(flags&1?1:0);
  if(reverse)seqT=increment(seqT,consumed);else seqC=increment(seqC,consumed);
 }
 function transfer(text,reverse){const raw=encode(text);for(let i=0;i<raw.length;i+=c.mss){const chunk=raw.slice(i,i+c.mss);wire(reverse,16|(i+chunk.length===raw.length?8:0),chunk,reverse?'HTTP RESPONSE':'HTTP REQUEST');if(reverse)responseBytes+=chunk.length;else requestBytes+=chunk.length;wire(!reverse,16,new Uint8Array(0),'TCP ACK');}return raw.length;}
 add('decision','C','Browser opens HTTP connection','DNS and ARP are pre-resolved. Cleartext HTTP/1.1 uses TCP port 80.',[['Host','networklab.example.test'],['Method',c.method],['Path',c.path]],{label:'START'});
 wire(false,2,new Uint8Array(0),'SYN');
 if(c.scenario==='closed'){
  const saved=seqT;seqT=0;wire(true,20,new Uint8Array(0),'RST ACK');seqT=saved;result='Connection refused';add('error','C',result,'No TCP listener; no HTTP request or status code is received.',[],{label:'REFUSED'});return {events,captures,exchange:h,result,status:null,requestBytes,responseBytes};
 }
 wire(true,18,new Uint8Array(0),'SYN ACK');wire(false,16,new Uint8Array(0),'TCP ACK');
 phase='request';add('decision','C','Build HTTP request','Request line, headers, blank line and optional UTF-8 body.',[['Request bytes',encode(h.request).length]],{label:'HTTP'});
 transfer(h.request,false);add('decision','T','Server parses request','Server reads complete HTTP message after TCP reassembly.',[['Method',c.method],['Path',c.path]],{label:'PARSE'});
 if(c.scenario==='timeout'){result='HTTP response timeout';add('error','C',result,'TCP request was acknowledged, but no HTTP response arrives within the illustrative application timeout. No HTTP status code was received.',[],{label:'TIMEOUT'});return {events,captures,exchange:h,result,status:null,requestBytes,responseBytes};}
 phase='response';add('decision','T','Generate '+h.status+' '+h.reason,'Response contains status line, headers, and body (except HEAD). Content-Length counts UTF-8 bytes of the representation.',[['Status',h.status],['Content-Type',h.type],['Body bytes on wire',encode(h.wireBody).length]],{label:'HTTP'});
 transfer(h.response,true);add('delivered','C','Browser receives HTTP response','Complete HTTP response is reassembled. HTTP error status still means the transport delivered a response.',[['Status',h.status],['Response bytes',responseBytes]],{label:'RECEIVED'});
 phase='close';wire(true,17,new Uint8Array(0),'FIN ACK');wire(false,16,new Uint8Array(0),'TCP ACK');wire(false,17,new Uint8Array(0),'FIN ACK');wire(true,16,new Uint8Array(0),'TCP ACK');
 result='HTTP '+h.status+' '+h.reason;add('decision','C','Connection closed','Connection: close; graceful FIN exchange shown. TIME_WAIT duration omitted.',[['Result',result]],{label:'RESULT'});
 return {events,captures,exchange:h,result,status:h.status,requestBytes,responseBytes};
}
