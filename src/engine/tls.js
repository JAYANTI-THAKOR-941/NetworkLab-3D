import {segment,increment,topology as baseTopology,defaults as tcpDefaults} from './tcpHandshake.js';
export const topology={...baseTopology,mode:'tls',nodes:baseTopology.nodes.map(n=>n.id==='C'?{...n,label:'Browser PC'}:n.id==='T'?{...n,label:'Web server'}:n)};
export const scenarios={normal:'Trusted certificate',expired:'Expired certificate',hostname:'Hostname mismatch',untrusted:'Untrusted CA',signature:'Invalid CertificateVerify',finished:'Invalid Finished',tamper:'Alter encrypted application data'};
export const defaults=()=>({mode:'https',scenario:'normal',message:'Networking student',host:'networklab.example.test'});
const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b),join=(...a)=>Uint8Array.from(a.flatMap(x=>Array.from(x)));
export const hex=b=>Array.from(b||[],n=>n.toString(16).padStart(2,'0')).join(' ');
export function certificate(c){
 const checks=[{name:'Trusted certificate chain',ok:c.scenario!=='untrusted'},{name:'Validity period',ok:c.scenario!=='expired'},{name:'Subject Alternative Name matches hostname',ok:c.scenario!=='hostname'},{name:'CertificateVerify signature',ok:c.scenario!=='signature'}];
 return {subject:c.scenario==='hostname'?'other.example.test':c.host,issuer:c.scenario==='untrusted'?'Unknown demonstration CA':'Lab trusted CA',validity:c.scenario==='expired'?'Expired':'Within validity period',checks,ok:checks.every(x=>x.ok)};
}
export function messages(c){
 if(!['http','https'].includes(c.mode)||!Object.hasOwn(scenarios,c.scenario)||typeof c.message!=='string'||c.message.length>100||c.host!=='networklab.example.test')throw Error('Invalid lab settings');
 const body=JSON.stringify({student:c.message}),response=JSON.stringify({received:true});
 return {request:'POST /api/demo HTTP/1.1\r\nHost: '+c.host+'\r\nContent-Type: application/json\r\nContent-Length: '+encode(body).length+'\r\nConnection: close\r\n\r\n'+body,response:'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: '+encode(response).length+'\r\nConnection: close\r\n\r\n'+response};
}
// Independent cryptography demonstration, not TLS wire format or TLS key schedule.
export async function cryptoDemo(c,crypto=globalThis.crypto){
 const m=messages(c);if(!crypto?.subtle)throw Error('Web Crypto needs a secure browser context (HTTPS or localhost).');
 const subtle=crypto.subtle,alg={name:'ECDH',namedCurve:'P-256'};
 const client=await subtle.generateKey(alg,false,['deriveBits']),server=await subtle.generateKey(alg,false,['deriveBits']);
 const [clientPublic,serverPublic,cs,ss]=await Promise.all([subtle.exportKey('raw',client.publicKey),subtle.exportKey('raw',server.publicKey),subtle.deriveBits({name:'ECDH',public:server.publicKey},client.privateKey,256),subtle.deriveBits({name:'ECDH',public:client.publicKey},server.privateKey,256)]);
 const equal=new Uint8Array(cs).every((v,i)=>v===new Uint8Array(ss)[i]);if(!equal)throw Error('Key agreement failed');
 const salt=crypto.getRandomValues(new Uint8Array(32));
 async function derive(secret,direction){const key=await subtle.importKey('raw',secret,'HKDF',false,['deriveKey']);return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:encode('NetworkLab demo '+direction)},key,{name:'AES-GCM',length:128},false,['encrypt','decrypt']);}
 async function protect(text,direction,tamper=false){const forward=direction==='client to server';const [sender,receiver]=await Promise.all([derive(forward?cs:ss,direction),derive(forward?ss:cs,direction)]);const iv=crypto.getRandomValues(new Uint8Array(12)),aad=encode('NetworkLab AEAD demo '+direction),plain=encode(text),encrypted=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},sender,plain)),received=encrypted.slice();if(tamper)received[0]^=1;
  let recovered=null;try{recovered=decode(new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},receiver,received)));}catch(e){if(!tamper)throw e;}
  return {iv,aad,encrypted,received,plain,recovered,valid:recovered===text,wire:join(iv,received)};
 }
 const request=await protect(m.request,'client to server',c.scenario==='tamper');
 const response=request.valid?await protect(m.response,'server to client'):null;
 return {clientPublic:new Uint8Array(clientPublic),serverPublic:new Uint8Array(serverPublic),equal,request,response};
}
export function journey(c,demo=null){
 const m=messages(c),cert=certificate(c),events=[],captures=[];let phase='connect',id=0,sc=1000,st=5000,result='',secure=false;
 const cfg={...tcpDefaults(),serverPort:c.mode==='https'?443:80};
 const add=(kind,at,title,detail,fields=[],extra={})=>events.push({kind,at,title,detail,fields,phase,secure,captureCount:captures.length,...extra});
 function hop(reverse,label,detail,extra={}){const path=reverse?['T','S2','S1','C']:['C','S1','S2','T'];for(let i=0;i<3;i++){const a=path[i],b=path[i+1],l=topology.links.find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);add('link',a,label+' · '+a+' → '+b,detail,[],{to:b,edge:l.id,label,...extra});}}
 function wire(reverse,flags,payload=new Uint8Array(0),label='TCP'){const p=segment(cfg,reverse,reverse?st:sc,flags&16?(reverse?sc:st):0,flags,++id,payload);captures.push({id,from:reverse?'T':'C',to:reverse?'C':'T',label,packet:p});hop(reverse,label,'Generated TCP/IP/Ethernet bytes; TCP sequence numbers advance with application bytes.',{packet:p});const n=payload.length+(flags&2?1:0)+(flags&1?1:0);if(reverse)st=increment(st,n);else sc=increment(sc,n);}
 function finish(r){result=r;add(r==='Secure transfer complete'||r==='Plain HTTP transfer complete'?'delivered':'error','C',r,'End of teaching experiment.',[['Result',r]],{label:'RESULT'});return {events,captures,result,cert,messages:m,demo,secure};}
 add('decision','C','Open '+c.mode.toUpperCase()+' connection','Pre-resolved DNS and ARP; server listens on TCP '+cfg.serverPort+'.',[],{label:'START'});
 wire(false,2,new Uint8Array(0),'SYN');wire(true,18,new Uint8Array(0),'SYN ACK');wire(false,16,new Uint8Array(0),'ACK');
 if(c.mode==='https'){
  phase='handshake';hop(false,'ClientHello','Offers TLS 1.3, cipher suites, key share, SNI and ALPN. Handshake messages are conceptual, not generated TLS records.');
  hop(true,'ServerHello','Server selects TLS version, cipher suite and key share.');
  add('decision','C','Handshake traffic keys','Both peers derive handshake keys from key exchange and transcript. TLS 1.3 encrypts subsequent handshake messages.',[['Example suite','TLS_AES_128_GCM_SHA256']],{label:'KEYS'});
  hop(true,'EncryptedExtensions','Encrypted handshake: server confirms negotiated extensions.');
  hop(true,'Certificate','Encrypted handshake: server sends certificate chain.');
  hop(true,'CertificateVerify','Encrypted handshake: signature proves possession of certificate private key and authenticates the transcript.');
  add('decision','C','Validate certificate and signature','Modeled checks only: no actual X.509 certificates, CA store or signature validation.',cert.checks.map(x=>[x.name,x.ok?'PASS':'FAIL']),{label:'CERT'});
  if(!cert.ok)return finish('Certificate validation failed');
  hop(true,'Server Finished','Encrypted handshake: verifies transcript integrity and key confirmation.');
  if(c.scenario==='finished')return finish('Finished verification failed');
  hop(false,'Client Finished','Client confirms handshake integrity.');
  secure=true;add('decision','C','TLS handshake complete','Conceptual TLS 1.3 authentication and traffic-key derivation complete. Independent Web Crypto demo illustrates ECDH, HKDF and AES-GCM; it is not a real TLS connection.',[['Key agreement',demo?.equal?'Matched demo secrets':'Not generated']],{label:'SECURE'});
  if(!demo)throw Error('Generate the encryption demonstration first');
 }
 phase='application';
 const tls=c.mode==='https';
 const transfer=(reverse,data,label)=>{for(let i=0;i<data.length;i+=256){const chunk=data.slice(i,i+256);wire(reverse,16|(i+chunk.length===data.length?8:0),chunk,label);wire(!reverse,16,new Uint8Array(0),'TCP ACK');}};
 // In HTTPS mode these are a separate demonstrator stream after the conceptual handshake.
 // Restart TCP counters for that stream; no synthetic handshake bytes are added to the capture.
 if(tls){sc=1001;st=5001;add('decision','C','Independent encrypted-data demo stream','The following TCP capture starts from the post-SYN sequence baseline; conceptual TLS handshake bytes are not included. AEAD envelope = demo IV + ciphertext + tag.',[],{label:'DEMO'});}
 transfer(false,tls?demo.request.wire:encode(m.request),tls?'DEMO CIPHERTEXT':'HTTP REQUEST');
 add(tls&&!demo.request.valid?'error':'delivered','T',tls?'Authenticate and decrypt':'Read cleartext request',tls?'AES-GCM authenticates the received demo bytes before releasing plaintext.':'A network observer can read the HTTP headers and body.',[['Result',tls?(demo.request.valid?'Authenticated':'Rejected'):'Readable']],{label:'VERIFY'});
 if(tls&&!demo.request.valid)return finish('Altered ciphertext rejected');
 transfer(true,tls?demo.response.wire:encode(m.response),tls?'DEMO CIPHERTEXT':'HTTP RESPONSE');
 add('delivered','C','Application receives response',tls?'Decrypted demo HTTP response matches original.':'HTTP response is readable on the wire.',[],{label:'RX'});
 return finish(tls?'Secure transfer complete':'Plain HTTP transfer complete');
}
export async function prepare(c,crypto=globalThis.crypto){
 messages(c);const usable=c.mode==='https'&&certificate(c).ok&&c.scenario!=='finished';return journey(c,usable?await cryptoDemo(c,crypto):null);
}
