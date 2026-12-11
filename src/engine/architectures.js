export const modes={clientServer:{name:'Client–Server',description:'Dedicated server resources aur permissions centrally manage karta hai. Clients request bhejte hain; server response deta hai.'},peerToPeer:{name:'Peer-to-Peer (P2P)',description:'Har peer resource request bhi kar sakta hai aur apne shared resources provide bhi kar sakta hai. Dedicated central file server zaroori nahi.'}};
export const resources=[
 {id:'notes',name:'CCNA-Notes.txt',content:'OSI Model: Application, Presentation, Session, Transport, Network, Data Link, Physical.'},
 {id:'assignment',name:'Networking-Assignment.txt',content:'Task: Configure two computers on the same subnet and test connectivity.'},
 {id:'report',name:'Lab-Report.txt',content:'Prakshal NetworkLab 3D — virtual networking practical report.'}
];
const byteCount=s=>new TextEncoder().encode(s).length;
export function architectureTopology(mode){
 if(!modes[mode])throw Error('Unknown architecture');
 const nodes=[
 {id:'PC1',label:mode==='clientServer'?'Client 1':'Peer 1',kind:'pc',position:[-3.2,0,2.1],ip:'192.168.10.11',files:['notes']},
 {id:'PC2',label:mode==='clientServer'?'Client 2':'Peer 2',kind:'pc',position:[-1.1,0,2.1],ip:'192.168.10.12',files:['assignment']},
 {id:'PC3',label:mode==='clientServer'?'Client 3':'Peer 3',kind:'pc',position:[1.1,0,2.1],ip:'192.168.10.13',files:['report']},
 {id:'PC4',label:mode==='clientServer'?'Client 4':'Peer 4',kind:'pc',position:[3.2,0,2.1],ip:'192.168.10.14',files:['notes','report']},
 {id:'SW1',label:'Access Switch 1',kind:'switch',position:[-2,0,0]},
 {id:'SW2',label:'Access Switch 2',kind:'switch',position:[2,0,0]}
 ];
 const links=[['PC1','SW1'],['PC2','SW1'],['PC3','SW2'],['PC4','SW2'],['SW1','SW2']];
 if(mode==='clientServer'){nodes.push({id:'SERVER',label:'File Server',kind:'server',position:[2,0,-2.25],ip:'192.168.10.100',files:resources.map(r=>r.id)});links.push(['SW2','SERVER']);}
 return {type:'LAN',nodes,links:links.map(([a,b])=>({id:a+'--'+b,a,b})),sites:[{id:1,label:mode==='clientServer'?'CENTRALIZED FILE SERVICE':'DISTRIBUTED FILE SHARING',network:'192.168.10.0/24',position:[0,0,0]}]};
}
function pathBetween(t,a,b){const q=[[a]],seen=new Set([a]);while(q.length){const p=q.shift(),last=p.at(-1);if(last===b)return p;for(const e of t.links){const n=e.a===last?e.b:e.b===last?e.a:null;if(n&&!seen.has(n)){seen.add(n);q.push([...p,n]);}}}return [];}
export function architectureJourney(mode,requester,provider,fileId,{online=true,allowed=true,failedLink=''}={}){
 const t=architectureTopology(mode),get=id=>t.nodes.find(n=>n.id===id),a=get(requester),b=get(provider),file=resources.find(r=>r.id===fileId);
 if(!a||a.kind!=='pc'||!b||a===b||!file||(mode==='clientServer'?b.id!=='SERVER':b.kind!=='pc'))throw Error('Invalid request');
 const path=pathBetween(t,a.id,b.id),events=[],request='GET /files/'+file.name+' HTTP/1.1\r\nHost: '+b.ip+':8080\r\nConnection: close\r\n\r\n';
 const status=!allowed?403:!b.files.includes(fileId)?404:200;
 const body=status===200?file.content:status===403?'Access denied.':'File not found.';
 const reason=status===200?'OK':status===403?'Forbidden':'Not Found';
 const response='HTTP/1.1 '+status+' '+reason+'\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: '+byteCount(body)+'\r\nConnection: close\r\n\r\n'+body;
 const push=(kind,at,title,detail,fields=[],more={})=>events.push({kind,at,title,detail,fields,...more});
 const finish=(outcome)=>({topology:t,path,events,request,response:outcome==='network-error'?null:response,status:outcome==='network-error'?null:status,outcome,body:outcome==='network-error'?null:body,file,requester:a,provider:b});
 push('decision',a.id,'Choose resource & provider',mode==='clientServer'?'Client centralized server ka IP aur requested file identify karta hai.':'Requester peer us peer ko select karta hai jiske paas desired resource ho sakta hai. Roles har request mein change ho sakte hain.',[['Requester',a.label+' · '+a.ip],['Provider',b.label+' · '+b.ip],['File',file.name],['Transport','TCP port 8080 (connection abstracted)']]);
 function travel(route,phase,raw){
  for(let i=0;i<route.length-1;i++){const from=get(route[i]),to=get(route[i+1]),e=t.links.find(l=>(l.a===from.id&&l.b===to.id)||(l.b===from.id&&l.a===to.id));
   if(e.id===failedLink){push('error',from.id,'Link disconnected','Is link par transmission stop ho gayi. No alternate path in this topology.',[['Failed link',from.label+' ↔ '+to.label],['Result','No HTTP response']],{edge:e.id,label:'STOP'});return false;}
   push('link',from.id,phase+' · '+from.label+' → '+to.label,from.kind==='switch'?'Switch destination MAC ke basis par traffic forward karta hai. Application request ka decision switch nahi leta.':phase==='REQUEST'?'Requester HTTP request send karta hai.':'Provider HTTP response requester ko return karta hai.',[['Direction',phase],['Source IP',phase==='REQUEST'?a.ip:b.ip],['Destination IP',phase==='REQUEST'?b.ip:a.ip],['Application bytes',byteCount(raw)],['Device action',from.kind==='switch'?'Layer 2 forwarding':'Application endpoint sends data']],{from:from.id,to:to.id,edge:e.id,phase,raw,label:phase});
  }return true;
 }
 if(!online){
  push('error',b.id,'Provider service unavailable','Provider par TCP service stopped hai. Connection establish nahi hota; HTTP GET send nahi hota. Doosre peers apni services independently provide kar sakte hain.',[['Service','Stopped'],['Result','Connection failed; no HTTP status']],{label:'OFFLINE'});return finish('network-error');
 }
 push('decision',a.id,'Prepare HTTP GET request','Application file path aur Host header ke saath GET request prepare karti hai. Established TCP connection assumed hai.',[['Method','GET'],['Path','/files/'+file.name],['Request bytes',byteCount(request)]],{raw:request,label:'GET'});
 if(!travel(path,'REQUEST',request))return finish('network-error');
 push('decision',b.id,'Provider processes request',!allowed?'File sharing permission denied hai. Provider HTTP 403 return karta hai.':status===404?'Requested file provider par available nahi hai. HTTP 404 return hota hai.':'Provider requested file locate karta hai, permission check karta hai aur file contents read karta hai.',[['File available',b.files.includes(fileId)?'Yes':'No'],['Access allowed',allowed?'Yes':'No'],['HTTP status',status+' '+reason]],{label:'PROCESS'});
 push('decision',b.id,'Prepare HTTP response','Provider status line, headers aur response body create karta hai. Content-Length actual UTF-8 body bytes se calculate hota hai.',[['Status',status+' '+reason],['Content-Length',byteCount(body)],['Response bytes',byteCount(response)]],{raw:response,label:'RESPONSE'});
 if(!travel([...path].reverse(),'RESPONSE',response))return finish('network-error');
 push(status===200?'delivered':'error',a.id,status===200?'File received successfully':'HTTP '+status+' '+reason,status===200?'Requester response body read karta hai. Resource ab application preview mein available hai.':'HTTP response successfully arrive hua, lekin file request reject hui. Network connectivity aur application permissions alag cheezein hain.',[['HTTP status',status+' '+reason],['Body bytes',byteCount(body)],['Result',status===200?'File received':'Application error']],{raw:response,body,status,label:status===200?'RECEIVED':String(status)});
 return finish(status===200?'success':'application-error');
}
