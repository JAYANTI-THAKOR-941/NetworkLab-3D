import {bridges,hosts,links,defaults,compute,topology as stpTopology,bpdu} from './stp.js';
import {crc32} from './osi.js';
export {bridges,hosts,links};
export function settings(){return {...defaults(),failed:'S2-S4',rapid:true};}
const role=(p,l,s)=>p.roles[l.id][s]==='Blocking'?'Alternate':p.roles[l.id][s]==='Down'?'Disabled':p.roles[l.id][s];
export function portRows(p){return links.flatMap(l=>[l.a,l.b].map(s=>({link:l.id,s,port:l.ports[s],role:role(p,l,s),state:['Alternate','Disabled'].includes(role(p,l,s))?'Discarding':'Forwarding'})));}
export function scene(c,active,failed){const t=stpTopology({...c,failed},compute({...c,failed}));return {...t,mode:'rstp',links:t.links.map(l=>({...l,blocked:links.some(x=>x.id===l.id)&&l.id!==failed&&!active.includes(l.id)}))};}
export function rapidBpdu(c,p,s,l,kind){
 const classic=bpdu(c,p,s,l),body=new Uint8Array(36);body.set(classic.body);body[2]=2;body[3]=2;
 const r=role(p,l,s),bits=r==='Designated'?0x0c:r==='Root'?8:4;body[4]=bits|(kind==='proposal'?2:kind==='agreement'?0x40:0);body[35]=0;
 const frame=new Uint8Array(64);frame.set(classic.frame.slice(0,14));frame[13]=39;frame.set([0x42,0x42,0x03],14);frame.set(body,17);const v=new DataView(frame.buffer);v.setUint32(60,crc32(frame.slice(0,60)),true);return {body,frame,flags:body[4],valid:crc32(frame.slice(0,60))===v.getUint32(60,true)};
}
export function backupExample(first=128,second=128,failed=false){const ports=[{port:1,priority:first},{port:2,priority:second}].filter(p=>!failed||p.port!==1).sort((a,b)=>a.priority-b.priority||a.port-b.port);return [1,2].map(port=>({port,role:failed&&port===1?'Disabled':ports[0].port===port?'Designated':'Backup',state:ports[0].port===port?'Forwarding':'Discarding'}));}
export function recovery(c){
 const before=compute({...c,failed:'',enabled:true}),after=compute({...c,enabled:true}),events=[];
 let active=[...before.forwarding],failed='',time=0;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,active:[...active],failed,time,...extra});
 const changed=after.forwarding.filter(id=>!before.forwarding.includes(id));
 add(before.roots.S1,'Stable network before failure','Root and designated ports forward; alternate ports discard user frames but still process BPDUs.',[['Forwarding',active.join(', ')],['Alternate links',before.blocked.join(', ')]],{label:'STABLE'});
 failed=c.failed;active=active.filter(id=>after.forwarding.includes(id));
 add(links.find(l=>l.id===failed)?.a||'S1',failed?'Link failure detected':'Re-evaluate forwarding tree','Remove failed link and conservatively discard old paths that are not part of the final tree. This is a safe staged teaching model, not a distributed RSTP implementation.',[['Failed link',failed||'None'],['Remaining forwarding links',active.join(', ')]],{label:'SYNC'});
 for(const id of changed){
  const l=links.find(x=>x.id===id),d=[l.a,l.b].find(s=>role(after,l,s)==='Designated'),r=d===l.a?l.b:l.a;
  const promoted=role(before,l,r)==='Alternate'&&role(after,l,r)==='Root';
  if(c.rapid&&promoted){
   add(r,'Alternate port becomes root port','A previously known alternate root path can rapidly replace the failed root port once the old path is discarded. No mandatory listening/learning timer wait.',[['Port',id],['Old role','Alternate'],['New role','Root']],{label:'PROMOTE'});
  }else if(c.rapid){
   const proposal=rapidBpdu(c,after,d,l,'proposal');
   add(d,'Proposal · '+d+' → '+r,'Illustrative point-to-point designated port proposes rapid forwarding.',[['Proposal bit',1],['Link',id]],{kind:'link',to:r,edge:id,label:'PROPOSAL',bpdu:proposal});
   add(r,'Synchronize ports','Receiver selects the root port and synchronizes other non-edge ports before agreeing. The lab uses a conservative tree intersection to represent this.',[['Root port',id]],{label:'SYNC'});
   const agreement=rapidBpdu(c,after,r,l,'agreement');
   add(r,'Agreement · '+r+' → '+d,'Root port acknowledges synchronized topology. This isolated exchange represents the mechanism, not exact real-world BPDU scheduling.',[['Agreement bit',1]],{kind:'link',to:d,edge:id,label:'AGREEMENT',bpdu:agreement});
  }else{
   add(d,'Classic STP · listening','Illustrative forward-delay phase; no data forwarding or MAC learning.',[['Time',time+' s'],['Forward delay','15 s']],{label:'LISTEN'});
   add(r,'Classic STP · learning','MAC learning starts, data forwarding remains disabled.',[['Time','15 s (example)']],{label:'LEARN',time:15});
  }
  time=c.rapid?Math.max(time,1):30;
  active.push(id);add(r,'Forwarding activated · '+id,'New data path is enabled after safe role transition.',[['Path',id],['Illustrative elapsed',time+' s']],{label:'FORWARD'});
 }
 add(after.roots.S1,'Converged loop-free topology','All four switches use the final spanning tree. Actual recovery depends on failure detection, topology and hardware.',[['Forwarding',active.join(', ')],['Modeled recovery',time+' s']],{label:'DONE'});
 // Independent handshake demonstration on an existing root link, not part of failure recovery.
 const l=links.find(x=>x.id===after.forwarding[0]),d=[l.a,l.b].find(s=>role(after,l,s)==='Designated'),r=d===l.a?l.b:l.a;
 const handshake=[{kind:'link',at:d,to:r,edge:l.id,label:'PROPOSAL',title:'Proposal on new point-to-point link',detail:'Designated port proposes rapid transition. Example isolated from the completed recovery.',bpdu:rapidBpdu(c,after,d,l,'proposal')},{kind:'decision',at:r,label:'SYNC',title:'Receiver synchronizes',detail:'Root port is selected; other non-edge designated ports must synchronize before agreement.'},{kind:'link',at:r,to:d,edge:l.id,label:'AGREEMENT',title:'Agreement returned',detail:'Receiver agrees after synchronization; designated port can transition rapidly.',bpdu:rapidBpdu(c,after,r,l,'agreement')}];
 return {before,after,events,changed,time,handshake};
}
