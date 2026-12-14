import {segment,increment,defaults as tcpDefaults,topology as baseTopology} from './tcpHandshake.js';
export const topology={...baseTopology,mode:'ssh',nodes:baseTopology.nodes.map(n=>n.id==='T'?{...n,kind:'router',label:'Managed router'}:n.id==='C'?{...n,label:'Admin PC'}:n)};
export const scenarios={normal:'Trusted host',unknown:'Unknown host key',changed:'Changed host key',denied:'Authentication rejected',closed:'Port closed'};
export const defaults=()=>({protocol:'ssh',auth:'password',scenario:'normal',approve:false});
export const commands=['show version','show ip interface brief','show ip route','show clock','show users','help','exit'];
const outputs={'show version':'NetworkLab simulated IOS router\nSoftware: teaching model\nSSH version 2 enabled','show ip interface brief':'Interface   IP-Address       Status  Protocol\nGi0/0       192.168.50.1      up      up\nGi0/1       10.50.0.1         up      up','show ip route':'C 192.168.50.0/24 is directly connected, Gi0/0\nC 10.50.0.0/30 is directly connected, Gi0/1','show clock':'12:00:00 UTC Jan 1 2026 (fixed lab clock)','show users':'* vty 0   lab-admin   simulated session'};
export function terminal(command){const cmd=command.trim().toLowerCase();return cmd==='help'?commands.join('\n'):cmd==='exit'?'Session closed':outputs[cmd]||'% Unsupported command in read-only lab';}
export function allowed(c){return c.scenario!=='closed'&&c.scenario!=='denied'&&(c.protocol==='telnet'||c.scenario==='normal'||c.scenario==='unknown'&&c.approve);}
export function journey(c,cmd='show ip interface brief'){
 if(!['ssh','telnet'].includes(c.protocol)||!['password','publickey'].includes(c.auth)||!Object.hasOwn(scenarios,c.scenario))throw Error('Invalid settings');
 const events=[],captures=[],cfg={...tcpDefaults(),serverPort:c.protocol==='ssh'?22:23};let sc=1000,st=5000,id=0,authenticated=false;
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,authenticated,captureCount:captures.length,...extra});
 function hop(reverse,label,detail,extra={}){const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);add('link',a,label+' · '+a+' → '+b,detail,[],{to:b,edge:l.id,label,...extra});}}
 function wire(reverse,flags,text='',label='TCP'){const b=Uint8Array.from(text,x=>x.charCodeAt(0)),p=segment(cfg,reverse,reverse?st:sc,flags&16?(reverse?sc:st):0,flags,++id,b);captures.push({label,packet:p});hop(reverse,label,'Generated TCP / IPv4 / Ethernet packet.',{packet:p});const n=b.length+(flags&2?1:0);if(reverse)st=increment(st,n);else sc=increment(sc,n);}
 const finish=result=>{add(authenticated?'delivered':'error','C',result,'End of simulated connection walkthrough.',[],{label:'RESULT'});return {events,captures,result,authenticated};};
 add('decision','C','Open remote administration session','TCP port '+cfg.serverPort+'. Only synthetic device and credentials.',[],{label:'START'});wire(false,2,'','SYN');
 if(c.scenario==='closed'){st=0;wire(true,20,'','RST ACK');return finish('Connection refused');}
 wire(true,18,'','SYN ACK');wire(false,16,'','ACK');
 if(c.protocol==='ssh'){
 wire(false,24,'SSH-2.0-NetworkLab_Client\r\n','VERSION');wire(true,16,'','ACK');wire(true,24,'SSH-2.0-NetworkLab_Server\r\n','VERSION');wire(false,16,'','ACK');
 hop(false,'KEXINIT','Conceptual SSH algorithm negotiation. No SSH binary key-exchange packets generated.');hop(true,'KEY EXCHANGE','Conceptual shared secret and signed exchange hash.');
 add('decision','C','Verify server host key','Compare host key with trusted known_hosts entry. Changed keys are rejected; unknown keys require independent verification before approval.',[['Host key',c.scenario==='changed'?'Mismatch':c.scenario==='unknown'?'Unknown':'Trusted']],{label:'HOST KEY'});
 if(c.scenario==='changed'||c.scenario==='unknown'&&!c.approve)return finish('Host key verification stopped connection');
 hop(false,'NEWKEYS','Conceptual negotiated encryption and integrity protection becomes active.');hop(true,'NEWKEYS','Server activates negotiated keys.');
 hop(false,'USERAUTH',c.auth==='publickey'?'Public-key authentication proves possession through a signature; private key stays with client.':'Password authentication occurs inside encrypted SSH transport.');
 }else{
 add('decision','C','Telnet cleartext warning','Telnet does not provide transport confidentiality. Use dummy credentials only.',[],{label:'WARNING'});wire(false,24,'lab-admin\r\ndemo-only\r\n','CLEAR LOGIN');wire(true,16,'','ACK');
 }
 if(c.scenario==='denied')return finish('Authentication rejected');
 authenticated=true;hop(true,'AUTH SUCCESS','Server grants the modeled session.');if(c.protocol==='ssh'){hop(false,'CHANNEL OPEN','Conceptual SSH session channel and shell request.');hop(false,'ENCRYPTED COMMAND','Command protected inside SSH transport; no fake ciphertext generated.');hop(true,'ENCRYPTED OUTPUT','Remote output returned within encrypted channel.');}else{wire(false,24,cmd+'\r\n','CLEAR COMMAND');wire(true,16,'','ACK');wire(true,24,terminal(cmd)+'\r\n','CLEAR OUTPUT');wire(false,16,'','ACK');}
 add('decision','T','Read-only command executed','Allowlisted local simulator; no shell, real credentials, sockets or device access.',[['Command',cmd],['Output',terminal(cmd)]],{label:'TERMINAL'});return finish('Session authenticated');
}
