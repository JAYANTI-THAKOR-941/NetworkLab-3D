import {defaults as staticDefaults,ping,commands,topology as baseTopology} from './staticRoutes.js';
import {lookup,table} from './routingTable.js';
export const wan=['R1-R3','R1-R2','R2-R3'];
export function defaults(){return {primaryAD:1,backupAD:200,returnPrimaryAD:1,returnBackupAD:200,backup:true,returnBackup:true,down:[],ttl:8};}
const route=(id,network,via,ad)=>({id,network,prefix:24,via,ad,kind:'S'});
export function config(s){
 const c=staticDefaults(true);c.down=[...s.down];
 c.static.R1=[route('primary','172.16.10.0','10.0.13.2',s.primaryAD),...(s.backup?[route('backup','172.16.10.0','10.0.12.2',s.backupAD)]:[])];
 c.static.R3=[route('primary','192.168.1.0','10.0.13.1',s.returnPrimaryAD),...(s.returnBackup?[route('backup','192.168.1.0','10.0.23.1',s.returnBackupAD)]:[])];
 c.static.R2=[route('transit-a','192.168.1.0','10.0.12.1',1),route('transit-c','172.16.10.0','10.0.23.2',1)];
 return c;
}
export function topology(s){return {...baseTopology(config(s)),mode:'floating-routes'};}
export function inspect(s){const c=config(s);return ['R1','R3'].map((r,i)=>{const destination=i?'192.168.1.10':'172.16.10.20',q=lookup(c,r,destination);return {router:r,destination,selected:q.selected,rows:table(c,r).filter(x=>x.kind==='S')};});}
export function attempt(s){const c=config(s),j=ping(c,'A','C',s.ttl);return {...j,choices:inspect(s)};}
export function sequence(s,failed='R1-R3'){
 const healthy={...s,down:s.down.filter(x=>x!==failed)},outage={...healthy,down:[...healthy.down,failed]},restored={...healthy};
 const phases=[{name:'Before failure',state:healthy},{name:'Link failure',state:outage},{name:'Link restored',state:restored}],events=[];
 const results=phases.map((p,i)=>{
  const j=attempt(p.state);
  events.push({kind:'decision',at:'R1',title:p.name,detail:i===1?'Physical interface goes down. Direct next-hop route becomes ineligible; a floating route for the same prefix can enter the RIB.':i===2?'Restored adjacency makes the lower-AD route eligible again. Route selection is recalculated.':'Both primary and backup routes are configured. Compare same-prefix candidates by administrative distance.',fields:[['Failed links',p.state.down.join(', ')||'None'],...j.choices.map(q=>[q.router+' selection',q.selected?q.selected.via+' · AD '+q.selected.ad:'No route'])],label:i===1?'FAILOVER':i===2?'RESTORE':'BASELINE',state:p.state,stage:i});
  events.push(...j.events.map(e=>({...e,state:p.state,stage:i})));return {...p,...j};
 });return {events,results};
}
export function reference(s,r){return commands(config(s),r);}
