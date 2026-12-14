export const hosts={C:{ip:'192.168.57.10',zone:'LAN',label:'Staff PC'},G:{ip:'192.168.57.20',zone:'LAN',label:'Guest PC'},D:{ip:'172.16.57.10',zone:'DMZ',label:'DMZ Web'},I:{ip:'203.0.113.57',zone:'WAN',label:'Internet host'}};
export const topology={type:'MAN',mode:'firewall',nodes:[{id:'C',kind:'pc',label:'Staff PC · LAN',position:[-7,0,-2]},{id:'G',kind:'pc',label:'Guest PC · LAN',position:[-7,0,2]},{id:'S',kind:'switch',label:'LAN switch',position:[-3.5,0,0]},{id:'F',kind:'router',label:'Stateful firewall',position:[0,0,0]},{id:'D',kind:'server',label:'DMZ web server',position:[3,0,-3]},{id:'I',kind:'server',label:'WAN host',position:[7,0,1]}],links:[['C','S'],['G','S'],['S','F'],['F','D'],['F','I']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
export const defaults=()=>({mode:'stateful',clock:0,timeout:60,dmz:true,lan:true,sessions:[],allowed:0,blocked:0});
export const flags=['SYN','SYN-ACK','ACK','DATA','FIN','RST','UDP'];
export function operate(previous,a){
 const s=JSON.parse(JSON.stringify(previous)),events=[];s.sessions=s.sessions.filter(x=>x.expires>s.clock);
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state:JSON.parse(JSON.stringify(s)),...extra});
 const end=result=>{add('F',result,'Action complete in simulated firewall.',[],{label:'RESULT'});return {state:s,events,result};};
 if(a.type==='settings'){if(a.key==='mode'&&['stateful','stateless'].includes(a.value))s.mode=a.value;else if(a.key==='timeout'&&[30,60,120].includes(a.value))s.timeout=a.value;else if(['dmz','lan'].includes(a.key)&&typeof a.value==='boolean')s[a.key]=a.value;else throw Error('Invalid setting');s.sessions=[];return end('Policy updated; sessions cleared');}
 if(a.type==='advance'){s.clock+=30;s.sessions=s.sessions.filter(x=>x.expires>s.clock);return end('Advanced 30 seconds; expired sessions removed');}
 if(a.type==='clear'){s.sessions=[];return end('Connection table cleared');}
 if(a.type!=='packet'||!hosts[a.from]||!hosts[a.to]||hosts[a.from].zone===hosts[a.to].zone||!flags.includes(a.flag)||![53,80,443,50000,50001].includes(a.sport)||![53,80,443,50000,50001].includes(a.dport))throw Error('Choose different zones and valid ports');
 const {from,to,sport,dport,flag}=a,protocol=flag==='UDP'?'UDP':'TCP',src=hosts[from],dst=hosts[to];
 const path=[from,...(src.zone==='LAN'?['S']:[]),'F',...(dst.zone==='LAN'?['S']:[]),to];
 function hop(i){const x=path[i],y=path[i+1],l=topology.links.find(l=>l.a===x&&l.b===y||l.a===y&&l.b===x);add(x,flag+' → '+y,'Forward modeled packet toward destination.',[['Source',src.ip+':'+sport],['Destination',dst.ip+':'+dport]],{kind:'link',to:y,edge:l.id,label:flag});}
 const boundary=path.indexOf('F');for(let i=0;i<boundary;i++)hop(i);
 const direct=x=>x.from===from&&x.to===to&&x.sport===sport&&x.dport===dport&&x.protocol===protocol;
 const reverse=x=>x.from===to&&x.to===from&&x.sport===dport&&x.dport===sport&&x.protocol===protocol;
 let entry=s.sessions.find(x=>direct(x)||reverse(x)),permit=false,reason='',remove=false;
 const policy=(src.zone==='LAN'&&s.lan)||(src.zone==='WAN'&&dst.zone==='DMZ'&&s.dmz&&protocol==='TCP'&&[80,443].includes(dport));
 add('F','Inspect packet and zones','Evaluate ordered policy and connection state. Default policy denies new traffic not explicitly allowed.',[['From',src.zone],['To',dst.zone],['Protocol',protocol],['Flags',flag],['Existing session',entry?.status||'None']],{label:'INSPECT'});
 if(s.mode==='stateless'){permit=policy;reason=permit?'Stateless policy permits packet':'Stateless policy denies packet';}
 else if(entry){
  const rev=reverse(entry);
  if(protocol==='UDP'){permit=true;reason='UDP flow matched';}
  else if(flag==='RST'){permit=true;remove=true;reason='Matched session reset';}
  else if(entry.status==='SYN_SENT'&&rev&&flag==='SYN-ACK'){permit=true;entry.status='SYN_RECEIVED';reason='Expected reverse SYN-ACK';}
  else if(entry.status==='SYN_SENT'&&!rev&&flag==='SYN'){permit=true;reason='SYN retransmission';}
  else if(entry.status==='SYN_RECEIVED'&&!rev&&flag==='ACK'){permit=true;entry.status='ESTABLISHED';reason='Handshake complete';}
  else if(entry.status==='SYN_RECEIVED'&&rev&&flag==='SYN-ACK'){permit=true;reason='SYN-ACK retransmission';}
  else if(entry.status==='ESTABLISHED'&&['ACK','DATA','FIN'].includes(flag)){permit=true;reason='Established connection matched';if(flag==='FIN'){entry.status='CLOSING';entry.finFrom=from;}}
  else if(entry.status==='CLOSING'&&['ACK','FIN','DATA'].includes(flag)){permit=true;reason='Closing connection matched';if(flag==='FIN'&&entry.finFrom!==from){entry.status='CLOSED_WAIT';}}
  else if(entry.status==='CLOSED_WAIT'&&flag==='ACK'){permit=true;remove=true;reason='Final acknowledgment removes session';}
  else reason='Unexpected TCP state transition';
  if(permit){if(remove)s.sessions=s.sessions.filter(x=>x!==entry);else entry.expires=s.clock+s.timeout;}
 }else if(policy&&(flag==='SYN'||protocol==='UDP')){permit=true;reason='New flow permitted; create connection entry';s.sessions.push({from,to,sport,dport,protocol,status:protocol==='UDP'?'UDP_ACTIVE':'SYN_SENT',expires:s.clock+s.timeout});}
 else reason=policy?'No session: new TCP flow requires SYN':'Default deny: unsolicited or prohibited flow';
 if(!permit){s.blocked++;add('F','DROP · '+reason,'Packet discarded at firewall.',[],{kind:'error',label:'DROP'});return end(reason);}
 s.allowed++;add('F','ALLOW · '+reason,'Forward packet; matched state is updated where applicable.',[],{label:'ALLOW'});for(let i=boundary;i<path.length-1;i++)hop(i);add(to,'Packet delivered','Destination receives modeled packet.',[],{kind:'delivered',label:'RX'});return end('Packet delivered');
}
