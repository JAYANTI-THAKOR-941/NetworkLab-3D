export const defaults=()=>({mode:'wpa3',client:'wpa3',password:true,pmf:true,scenario:'normal'});
export const scenarios={normal:'Normal exchange',loss:'Message 3 lost once',integrity:'Message 2 integrity failure',tamper:'Protected data integrity failure'};
export const topology={type:'MAN',mode:'wifi-security',nodes:[{id:'L',kind:'laptop',label:'Wireless client',position:[-6,0,2]},{id:'A',kind:'ap',label:'Secure access point',position:[-1,0,0],coverage:4},{id:'S',kind:'switch',label:'Wired switch',position:[3,0,-1]},{id:'T',kind:'server',label:'Application server',position:[7,0,-1]}],links:[{id:'L-A',a:'L',b:'A',wireless:true},{id:'A-S',a:'A',b:'S'},{id:'S-T',a:'S',b:'T'}],sites:[]};
export function journey(c){
 if(!['open','wpa2','wpa3'].includes(c.mode)||!['wpa2','wpa3'].includes(c.client)||!Object.hasOwn(scenarios,c.scenario))throw Error('Invalid security settings');
 const events=[];let state='Disconnected',keys=false,authorized=false,retries=0,delivered=false;
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,state,keys,authorized,retries,delivered,...extra});
 const air=(reverse,title,detail,fields=[],extra={})=>add(reverse?'A':'L',title,detail,fields,{kind:'link',to:reverse?'L':'A',edge:'L-A',label:title,...extra});
 const end=result=>{add('L',result,'End of teaching scenario.',[],{kind:delivered?'delivered':'decision',label:'RESULT'});return {events,result,authorized,keys,retries,delivered};};
 air(true,'Beacon / RSN','Advertises network identity and modeled security capabilities.',[['Security',c.mode],['PMF',c.mode==='wpa3'?'Required':'Optional in WPA2']]);
 if(c.mode==='wpa3'&&(c.client!=='wpa3'||!c.pmf))return end('Rejected: WPA3 or PMF capability missing');
 if(c.mode==='wpa3'){
  state='SAE authentication';air(false,'SAE Commit','Client initiates password-authenticated key agreement. Conceptual exchange, no actual scalar or element calculation.');
  air(true,'SAE Commit','AP contributes its own commit.');air(false,'SAE Confirm','Client proves shared secret knowledge.');air(true,'SAE Confirm','AP confirms authentication.');
  if(!c.password)return end('Rejected: SAE confirmation failed');
  add('L','SAE establishes PMK','Successful SAE produces a pairwise master key. Association follows; the four-way handshake is still required.',[],{label:'PMK'});
 }else{air(false,'Open authentication','Open System authentication is not password verification.');air(true,'Authentication response','AP accepts Open System authentication.');}
 air(false,'Association request','Client selects the security capabilities.');air(true,'Association response','AP accepts association; protected data is not yet authorized for WPA.');
 state='Associated';
 if(c.mode!=='open'){
  if(c.mode==='wpa2')add('L','PMK available','WPA2-Personal uses a pre-shared key derived from passphrase and SSID. The password itself is not transmitted in the four-way handshake.',[],{label:'PMK'});
  state='Four-way handshake';
  air(true,'M1 · ANonce','AP sends authenticator nonce and replay counter.',[['Nonce','ANonce'],['MIC','Absent']]);
  air(false,'M2 · SNonce + MIC','Client derives pairwise transient key from PMK, nonces and MAC addresses, then proves key possession with MIC.',[['Nonce','SNonce'],['MIC','Present']]);
  if(!c.password||c.scenario==='integrity')return end('Rejected: message 2 MIC verification failed');
  air(true,'M3 · GTK + MIC','AP confirms key installation information and transports protected group key material.',[['GTK','Encrypted key data'],['MIC','Present']],c.scenario==='loss'?{kind:'error',label:'M3 LOST'}:{});
  if(c.scenario==='loss'){retries++;add('A','Handshake timeout','Retransmit message 3; client must not reinstall an already installed key or reset packet counters.',[],{label:'RETRY'});air(true,'M3 retransmission','Same logical message retransmitted in the model.');}
  air(false,'M4 · MIC','Client acknowledges key installation; AP can authorize protected data.');
  keys=true;
 }
 authorized=true;state='Authorized';add('A','Controlled port authorized','Client may now exchange application data.',[['Protected WLAN',keys?'Yes':'No']],{label:'READY'});
 air(false,keys?'Protected data':'Cleartext data',keys?'Conceptual CCMP-protected wireless data. Packet number and authentication tag are explained, not generated.':'Open WLAN has no link-layer encryption.');
 if(keys&&c.scenario==='tamper'){add('A','Integrity verification failed','Modified protected frame is discarded before bridging.',[],{kind:'error',label:'DROP'});return end('Protected data rejected');}
 add('A','Bridge to Ethernet','Wi-Fi link protection terminates at AP; wired segment requires separate protection if needed.',[],{kind:'link',to:'S',edge:'A-S',label:'ETHERNET'});
 add('S','Deliver to server','Forward application payload to wired destination.',[],{kind:'link',to:'T',edge:'S-T',label:'DATA'});delivered=true;return end('Application data delivered');
}
