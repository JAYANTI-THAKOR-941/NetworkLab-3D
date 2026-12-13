import {checksum} from './osi.js';
export const routers=['R1','R2','R3','R4','R5'];
export const rid=r=>Array(4).fill(r.slice(1)).join('.');
export const ip=r=>r?'10.34.0.'+r.slice(1):'0.0.0.0';
export const links=routers.map(r=>({id:r+'-S',a:r,b:'S'}));
export function defaults(){return {priority:{R1:100,R2:50,R3:1,R4:0,R5:255},up:{R1:true,R2:true,R3:true,R4:true,R5:false},dr:null,bdr:null};}
const eligible=(s,r)=>!!r&&s.up[r]&&s.priority[r]>0;
export function elect(s,fresh=false){
 const ranked=routers.filter(r=>eligible(s,r)).sort((a,b)=>s.priority[b]-s.priority[a]||Number(b.slice(1))-Number(a.slice(1)));
 let dr=fresh?null:eligible(s,s.dr)?s.dr:eligible(s,s.bdr)?s.bdr:null;
 let bdr=fresh?null:eligible(s,s.bdr)&&s.bdr!==dr?s.bdr:null;
 if(!dr){dr=bdr||ranked[0]||null;bdr=null;}
 if(!bdr)bdr=ranked.find(r=>r!==dr)||null;
 return {...s,dr,bdr};
}
export function role(s,r){return !s.up[r]?'Down':r===s.dr?'DR':r===s.bdr?'BDR':'DROTHER';}
export function neighbor(s,a,b){if(a===b||!s.up[a]||!s.up[b])return 'Down';return [s.dr,s.bdr].includes(a)||[s.dr,s.bdr].includes(b)?'Full':'2-Way';}
export function topology(s){return {type:'MAN',mode:'ospf-election',nodes:[{id:'S',label:'Area 0 · Ethernet switch',kind:'switch',position:[0,0,0]},...routers.map((r,i)=>({id:r,label:r+' · '+role(s,r),kind:'router',position:[[-6,-3,0,3,6][i],0,i%2?-3:3]}))],links:links.map(l=>({...l,down:!s.up[l.a]})),sites:[]};}
const bytes=s=>s.split('.').map(Number);
export function hello(s,r,seen=[],elected=true){
 const body=new Uint8Array(20+4*seen.length),b=new DataView(body.buffer);
 body.set([255,255,255,0]);b.setUint16(4,10);body[6]=2;body[7]=s.priority[r];b.setUint32(8,40);body.set(bytes(elected?ip(s.dr):'0.0.0.0'),12);body.set(bytes(elected?ip(s.bdr):'0.0.0.0'),16);seen.forEach((n,i)=>body.set(bytes(rid(n)),20+i*4));
 const ospf=new Uint8Array(24+body.length),v=new DataView(ospf.buffer);ospf[0]=2;ospf[1]=1;v.setUint16(2,ospf.length);ospf.set(bytes(rid(r)),4);ospf.set(body,24);v.setUint16(12,checksum(ospf));
 const header=new Uint8Array(20),h=new DataView(header.buffer);header[0]=0x45;h.setUint16(2,20+ospf.length);header[8]=1;header[9]=89;header.set(bytes(ip(r)),12);header.set([224,0,0,5],16);h.setUint16(10,checksum(header));
 return {ospf,header,raw:Uint8Array.from([...header,...ospf]),valid:checksum(ospf)===0&&checksum(header)===0};
}
export function operate(previous,action){
 const s=JSON.parse(JSON.stringify(previous)),events=[];
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),...extra});
 if(action.type==='link'){if(!routers.includes(action.router))throw Error('Unknown router');s.up[action.router]=!!action.up;add('decision',action.router,action.up?'Router joins Ethernet segment':'Router leaves segment','Physical/interface-down or modeled neighbor expiry triggers reevaluation. Dead timer is not run in real time.',[],{label:action.up?'JOIN':'DOWN'});}
 else if(action.type==='priority'){if(!routers.includes(action.router)||!Number.isInteger(action.value)||action.value<0||action.value>255)throw Error('Priority must be 0–255');s.priority[action.router]=action.value;add('decision',action.router,'Interface priority updated','Higher priority does not displace an existing eligible DR or BDR. Priority zero is ineligible in this model.',[['Priority',action.value]],{label:'PRIORITY'});}
 else if(action.type==='restart'){s.dr=null;s.bdr=null;add('decision','S','Fresh simultaneous election','All modeled interfaces restart election together; previously declared DR/BDR cleared.',[],{label:'RESET'});}
 else if(action.type!=='discover')throw Error('Unsupported action');
 const active=routers.filter(r=>s.up[r]),oldDr=s.dr,oldBdr=s.bdr;
 for(const r of active){const packet=hello(s,r,[],true);add('link',r,'Hello · '+r+' → shared LAN','OSPF Hello to AllSPFRouters (224.0.0.5). Neighbor list is empty in this illustrative discovery round.',[['Router ID',rid(r)],['Priority',s.priority[r]],['Hello / Dead','10 / 40 s']],{to:'S',edge:r+'-S',label:'HELLO',packet});const targets=active.filter(x=>x!==r);if(targets.length)add('link','S','Multicast Hello to neighbors','Switch forwards the link-local multicast on this shared Ethernet segment. Receiving neighbors see Init in a fresh discovery.',[['Receivers',targets.join(', ')]],{to:targets[0],targets,edges:targets.map(x=>x+'-S'),label:'INIT',packet});}
 for(const r of active){const targets=active.filter(x=>x!==r),packet=hello(s,r,targets,true);add('link',r,'Two-way Hello · '+r,'Neighbor router IDs appear in the Hello list; bidirectional communication confirmed.',[['Neighbors',targets.map(rid).join(', ')||'None']],{to:'S',edge:r+'-S',label:'2-WAY',packet});if(targets.length)add('link','S','Distribute two-way Hello','All connected OSPF routers receive the advertisement.',[],{to:targets[0],targets,edges:targets.map(x=>x+'-S'),label:'2-WAY',packet});}
 Object.assign(s,elect(s));
 add('decision',s.dr||'S',oldDr&&oldDr!==s.dr&&oldBdr===s.dr?'BDR promoted to DR':oldDr===s.dr&&s.dr?'Existing DR retained':'DR/BDR election','Highest eligible interface priority, then highest router ID, selects vacant roles. Existing eligible roles are retained; on DR failure its eligible BDR is promoted.',[['DR',s.dr||'None'],['BDR',s.bdr||'None'],['Eligible',active.filter(r=>s.priority[r]>0).join(', ')||'None']],{label:'ELECT'});
 for(let i=0;i<active.length;i++)for(let k=i+1;k<active.length;k++){const a=active[i],b=active[k],full=neighbor(s,a,b)==='Full';if(full)for(const [state,desc] of [['ExStart','Negotiate DBD master/slave and sequence numbers.'],['Exchange','Exchange database description summaries.'],['Loading','Request missing LSAs and acknowledge updates.'],['Full','Link-state databases synchronized.']])add('decision',a,a+' ↔ '+b+' · '+state,desc,[['Neighbor pair',a+' / '+b],['State',state]],{label:state.toUpperCase()});else add('decision',a,a+' ↔ '+b+' · 2-Way','Two DROTHER routers do not form a full adjacency with each other on broadcast networks. This is expected.',[['State','2-Way']],{label:'2-WAY'});}
 for(const r of active){const packet=hello(s,r,active.filter(n=>n!==r));add('link',r,'Converged Hello · '+r,'DR and BDR fields contain interface IPv4 addresses, not router IDs.',[['DR address',ip(s.dr)],['BDR address',ip(s.bdr)],['Role',role(s,r)]],{to:'S',edge:r+'-S',label:'HELLO',packet});}
 add('decision',s.dr||'S','Converged neighbor table','Inspect Full vs 2-Way relationships. DR/BDR optimize adjacency and LSA exchange, not the actual data forwarding path.',[['DR',s.dr||'None'],['BDR',s.bdr||'None']],{label:'DONE'});return {state:s,events};
}
export function show(s,r){return r+'# show ip ospf neighbor\nNeighbor ID     Pri   State           Address       Interface\n'+routers.filter(n=>n!==r&&s.up[n]&&s.up[r]).map(n=>rid(n).padEnd(16)+String(s.priority[n]).padEnd(6)+(neighbor(s,r,n).toUpperCase()+'/'+role(s,n)).padEnd(16)+ip(n).padEnd(14)+'Gi0/0').join('\n');}
