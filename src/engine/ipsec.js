export const defaults=()=>({mode:'vpn',auth:true,proposal:true,selector:true,reachable:true,nat:false,scenario:'normal',direction:'out'});
export const scenarios={normal:'Healthy tunnel',integrity:'ESP integrity failure',replay:'Duplicate ESP sequence',expired:'Child SA expired'};
export const topology={type:'MAN',mode:'ipsec',nodes:[{id:'A',kind:'pc',label:'HQ PC · 10.60.1.10',position:[-8,0,2]},{id:'R1',kind:'router',label:'HQ VPN gateway',position:[-4.5,0,0]},{id:'I',kind:'router',label:'Public network',position:[0,0,-2]},{id:'R2',kind:'router',label:'Branch VPN gateway',position:[4.5,0,0]},{id:'B',kind:'server',label:'Branch server · 10.60.2.10',position:[8,0,2]}],links:[['A','R1'],['R1','I'],['I','R2'],['R2','B']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
export const networks={A:'10.60.1.10',B:'10.60.2.10',R1:'198.51.100.60',R2:'203.0.113.60'};
export function journey(c){
 if(!['vpn','plain'].includes(c.mode)||!['out','return'].includes(c.direction)||!Object.hasOwn(scenarios,c.scenario))throw Error('Invalid scenario');
 const events=[];let ike=false,child=false,delivered=false,drops=0,seq=0;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,ike,child,delivered,drops,seq,...extra});
 const end=result=>{add('R1',result,'End of isolated teaching scenario.',[],{label:'RESULT'});return {events,result,ike,child,delivered,drops,seq};};
 const hop=(from,to,label,detail,fields=[])=>{const l=topology.links.find(x=>x.a===from&&x.b===to||x.a===to&&x.b===from);if(!l)throw Error('Invalid link');add(from,label,detail,fields,{kind:'link',to,edge:l.id,label});};
 const fail=(at,title,detail)=>{drops++;add(at,title,detail,[],{kind:'error',label:'DROP'});return end(title);};
 const exchange=(label,detail,reverse=false)=>{const path=reverse?['R2','I','R1']:['R1','I','R2'];for(let i=0;i<2;i++)hop(path[i],path[i+1],label,detail,[['Transport','UDP '+(c.nat&&ike?'4500':'500')]]);};
 const rev=c.direction==='return',src=rev?'B':'A',dst=rev?'A':'B',local=rev?'R2':'R1',remote=rev?'R1':'R2';
 const inner={src:networks[src],dst:networks[dst],protocol:'IPv4 / application data'};
 add(src,'Generate private LAN traffic','Traffic uses a fixed synthetic private IP pair.',[['Inner source',inner.src],['Inner destination',inner.dst]],{label:'START'});
 hop(src,local,'LAN packet','Gateway receives original IP packet.');
 if(!c.reachable)return fail(local,'Peer unreachable','Public network path is unavailable.');
 if(c.mode==='plain'){
  hop(local,'I','Cleartext IP','Illustrative unencrypted comparison on a routed lab path; not public internet routing of private addresses.',[['Payload visibility','Readable']]);
  hop('I',remote,'Cleartext IP','No IPsec confidentiality or integrity.');
  hop(remote,dst,'LAN packet','Deliver unprotected traffic.');delivered=true;return end('Unprotected lab traffic delivered');
 }
 add(local,'Security policy lookup','Traffic selectors determine whether this packet belongs to protected subnets.',[['Selector','10.60.1.0/24 ↔ 10.60.2.0/24']],{label:'POLICY'});
 if(!c.selector)return fail(local,'Selector mismatch','Fail closed in this lab; protected traffic is not sent in cleartext.');
 exchange('IKE_SA_INIT','Negotiate algorithms, exchange nonces and ephemeral Diffie-Hellman public values.');
 exchange('IKE_SA_INIT response','Responder selects compatible proposal.',true);
 if(!c.proposal)return fail('R1','Proposal mismatch','No compatible IKE proposal in this model.');
 ike=true;add('R1','IKE key material available','IKE_SA_INIT establishes key material; peer identity is authenticated during IKE_AUTH.',[],{label:'IKE KEYS'});
 exchange('IKE_AUTH','Encrypted authentication exchange and initial Child SA negotiation.');
 exchange('IKE_AUTH response','Verify peer identity and authentication.',true);
 if(!c.auth){ike=false;return fail('R1','Peer authentication failed','No authenticated IKE or Child SA remains.');}
 child=true;add('R1','Authenticated IKE SA and Child SAs','Two unidirectional ESP SAs are modeled for bidirectional traffic.',[['HQ → Branch SPI','0x00006001'],['Branch → HQ SPI','0x00006002'],['NAT traversal',c.nat?'UDP 4500':'Native ESP protocol 50']],{label:'SA READY'});
 if(c.scenario==='expired'){child=false;return fail(local,'Child SA expired','Protected traffic is held or dropped pending rekey; this model drops it.');}
 seq=1;const spi=rev?'0x00006002':'0x00006001';
 add(local,'ESP tunnel encapsulation','Entire original IP packet becomes protected ESP payload. New outer IP header identifies VPN gateways.',[['Outer source',networks[local]],['Outer destination',networks[remote]],['SPI',spi],['Sequence',seq],['Encapsulation',c.nat?'UDP 4500 / ESP':'IP protocol 50'],['Inner payload','Conceptually encrypted']],{label:'ENCAP'});
 hop(local,'I','ESP tunnel','Public network sees outer gateway addresses and ESP metadata, not original payload in a correctly encrypted tunnel.');
 hop('I',remote,'ESP tunnel','Forward protected packet to peer gateway.');
 add(remote,'Inbound SA lookup','Use SPI, verify integrity and anti-replay state before accepting protected traffic.',[['SPI',spi],['Sequence',seq]],{label:'VERIFY'});
 if(c.scenario==='integrity')return fail(remote,'ESP integrity check failed','Modified protected packet is rejected.');
 if(c.scenario==='replay'){add(remote,'First sequence accepted','The original sequence is accepted in this teaching scenario. A duplicate is now presented.',[],{label:'FIRST'});return fail(remote,'Duplicate ESP sequence rejected','Anti-replay window rejects already received sequence. Duplicate test packet is not delivered.');}
 add(remote,'Decrypt and decapsulate','Remove outer header and ESP protection; recover original private IP packet.',[['Recovered source',inner.src],['Recovered destination',inner.dst]],{label:'DECAP'});
 hop(remote,dst,'LAN packet','Forward recovered inner packet on destination LAN.');delivered=true;return end('Protected traffic delivered');
}
