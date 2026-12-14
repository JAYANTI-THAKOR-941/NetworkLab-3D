export const ids=['R1','R2','S1','S2'];
export const defaults=()=>({devices:Object.fromEntries(ids.map((id,i)=>[id,{hostname:id,ip:'192.0.2.'+(i+11),ntp:'192.0.2.100',logging:'192.0.2.101',online:true,authorized:true}])),backup:null,history:[]});
export const template=()=>({hostnamePrefix:'Campus',ntp:'192.0.2.120',logging:'192.0.2.121'});
const clone=x=>JSON.parse(JSON.stringify(x));
const config=d=>({hostname:d.hostname,ntp:d.ntp,logging:d.logging});
const ipv4=s=>typeof s==='string'&&s.split('.').length===4&&s.split('.').every(v=>/^\d{1,3}$/.test(v)&&+v<=255);
export function validate(t){if(!t||typeof t.hostnamePrefix!=='string'||!/^[A-Za-z][A-Za-z0-9-]{0,19}$/.test(t.hostnamePrefix)||!ipv4(t.ntp)||!ipv4(t.logging))throw Error('Use a valid hostname prefix and IPv4 addresses for NTP and logging.');}
export function render(t,id){validate(t);if(!ids.includes(id))throw Error('Unknown device');return {hostname:t.hostnamePrefix+'-'+id,ntp:t.ntp,logging:t.logging};}
export function commands(d){return ['hostname '+d.hostname,'ntp server '+d.ntp,'logging host '+d.logging].join('\n');}
export function topology(s){return {type:'MAN',mode:'automation',nodes:[{id:'C',kind:'laptop',label:'Automation workstation',position:[-7,0,0]},{id:'M',kind:'switch',label:'Management network',position:[-2,0,0]},...ids.map((id,i)=>({id,kind:id.startsWith('R')?'router':'switch',label:s.devices[id].hostname,position:[4+(i%2)*4,0,i<2?-2.7:2.7]}))],links:[{id:'C-M',a:'C',b:'M'},...ids.map(id=>({id:'M-'+id,a:'M',b:id,down:!s.devices[id].online}))],sites:[]};}
export function operate(previous,a){
 const s=clone(previous),events=[];const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:clone(s),...extra});const end=result=>{add('C',result,'Operation complete in isolated automation simulator.',[],{label:'RESULT'});return {state:s,events,result};};
 function hop(from,to,label){const l=topology(s).links.find(x=>x.a===from&&x.b===to||x.b===from&&x.a===to);add(from,label,'Modeled management connection; no actual SSH traffic.',[],{kind:'link',to,edge:l.id,label});}
 function send(id,label){hop('C','M',label);if(!s.devices[id].online){add('M','Connection timeout · '+id,'Management link unavailable.',[],{kind:'error',label:'TIMEOUT'});return false;}hop('M',id,label);if(!s.devices[id].authorized){add(id,'Authentication rejected','Synthetic device access check failed.',[],{kind:'error',label:'DENY'});return false;}return true;}
 function reply(id,label){hop(id,'M',label);hop('M','C',label);}
 if(a.type==='settings'){if(!ids.includes(a.id)||!['online','authorized'].includes(a.key)||typeof a.value!=='boolean')throw Error('Invalid setting');s.devices[a.id][a.key]=a.value;return end('Device setting updated');}
 if(a.type==='clear'){s.history=[];return end('History cleared');}
 const selected=[...new Set(a.selected||[])];if(!selected.length||selected.some(id=>!ids.includes(id)))throw Error('Select at least one known device');
 if(!['preview','deploy','rollback'].includes(a.type))throw Error('Unknown action');
 if(a.type!=='rollback')validate(a.template);
 if(a.type==='preview'){for(const id of selected){const desired=render(a.template,id);add(id,'Render configuration · '+id,'No configuration changes are made in preview.',[['Current',commands(s.devices[id])],['Desired',commands(desired)]],{label:'DRY RUN'});}return end('Dry run complete');}
 if(a.type==='rollback'&&!s.backup)return end('No deployment backup available');
 const targets=a.type==='rollback'?selected.filter(id=>Object.hasOwn(s.backup,id)):selected;
 if(!targets.length)return end('No selected devices in backup');
 const ready=[];for(const id of targets){if(send(id,'PRE-CHECK')){ready.push(id);reply(id,'CHECK OK');}}
 if(a.atomic&&ready.length!==targets.length){s.history.push({action:a.type,result:'Aborted pre-check',devices:targets.join(', ')});return end('Batch aborted before changes');}
 if(a.type==='deploy'){if(!ready.length)return end('No reachable authorized devices');s.backup=Object.fromEntries(ready.map(id=>[id,config(s.devices[id])]));add('C','Capture pre-change backup','Save current modeled settings before applying desired configuration.',[['Devices',ready.join(', ')]],{label:'BACKUP'});}
 let changed=0;for(const id of ready){const desired=a.type==='rollback'?s.backup[id]:render(a.template,id);const before=config(s.devices[id]);if(JSON.stringify(before)===JSON.stringify(desired)){add(id,'Already compliant','Idempotent comparison: no changes necessary.',[],{label:'NO CHANGE'});continue;}
 send(id,a.type==='rollback'?'RESTORE':'APPLY');Object.assign(s.devices[id],desired);changed++;add(id,'Configuration applied',commands(desired),[],{label:'CONFIG'});reply(id,'ACK');send(id,'VERIFY');const ok=JSON.stringify(config(s.devices[id]))===JSON.stringify(desired);reply(id,ok?'VERIFIED':'FAILED');}
 const result=(a.type==='rollback'?'Rollback':'Deployment')+': '+changed+' changed, '+(ready.length-changed)+' unchanged, '+(targets.length-ready.length)+' unavailable';s.history.push({action:a.type,result,devices:targets.join(', ')});return end(result);
}
