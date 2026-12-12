import {buildPacket,crc32,toBits} from './osi.js';
import {receiveFrame} from './layerFlow.js';
export const mediaProfiles={
 copper:{name:'Copper twisted pair',standard:'1000BASE-T',cable:'Cat 5e / Cat 6 UTP',connector:'8P8C (RJ45)',rate:1000,reach:100,velocity:2e8,description:'Four twisted copper pairs carry differential electrical signals in both directions. PHY uses 4D-PAM5 signaling; binary display is only a teaching abstraction.',use:'PC to switch, short building links',defaultDistance:50},
 multimode:{name:'Multimode fiber',standard:'1000BASE-SX',cable:'OM2 · 50/125 µm',connector:'Duplex LC SFP (example)',rate:1000,reach:550,velocity:2e8,wavelength:850,description:'850 nm optical transmitter launches light into a multimode core. Different guided modes can have different transit times; modal dispersion limits reach.',use:'Building and campus uplinks',defaultDistance:300},
 singlemode:{name:'Single-mode fiber',standard:'1000BASE-LX',cable:'SMF · nominal 9/125 µm',connector:'Duplex LC SFP (example)',rate:1000,reach:5000,velocity:2e8,wavelength:1310,description:'Nominal 1310 nm optical transmitter launches light into a small single-mode core. Lower modal dispersion enables longer links.',use:'Longer campus / metro links',defaultDistance:2000}
};
export function mediaJourney(mode,message,{distance=mediaProfiles[mode]?.defaultDistance,unplugged=false,mismatch=false,corrupt=false}={}){
 const p=mediaProfiles[mode];if(!p||!Number.isFinite(distance)||distance<=0||distance>10000)throw Error('Invalid link configuration');
 const packet=buildPacket(message),bits=packet.frame.length*8,events=[],optical=mode!=='copper';
 const add=(title,detail,fields=[],phase='prepare')=>events.push({title,detail,fields,phase});
 const finish=(success,received=null,rx=null)=>({profile:p,packet,events,success,received,rx,bits,distance,serializationUs:bits/(p.rate*1e6)*1e6,propagationUs:distance/p.velocity*1e6,previewBits:toBits(packet.frame.slice(0,4)).replaceAll(' ','')});
 add('Prepare Ethernet frame','Sender message ko TCP/IPv4/Ethernet frame mein encapsulate karta hai. MAC addresses aur established TCP connection assumed hain.',[['Payload bytes',packet.payload.length],['Ethernet frame bytes',packet.frame.length],['FCS','Calculated CRC32']]);
 add('Check physical link','Dono ends par same Ethernet PHY standard, compatible cable aur supported distance check karo.',[['Standard',p.standard],['Cable',p.cable],['Configured length',distance+' m'],['Example reach',p.reach+' m'],['Connector',p.connector]],'check');
 if(unplugged||mismatch||distance>p.reach){
  add(unplugged?'Cable unplugged':mismatch?'Incompatible PHY / transceiver':'Outside selected reach',unplugged?'Physical connection open hai. Link establish nahi hota.':mismatch?'Copper/optical or optical standard mismatch se compatible physical link establish nahi hota.': 'Selected example specification ki supported distance exceed ho gayi. Lab transmission block karta hai; actual links can be unstable or fail depending on channel conditions.',[['Result','No supported link'],['Frame sent','No']],'error');return finish(false);
 }
 add('PHY converts data into signals',optical?'Optical transceiver electrical data ko modulated light mein convert karta hai. Actual 1000BASE-X uses 8b/10b coding; preview only represents frame bits.':'Copper PHY four twisted pairs par encoded differential symbols drive karta hai. Actual PAM5 waveform preview se different hai.',[['Medium',optical?'Light in glass fiber':'Electrical differential signaling'],['Nominal bit rate','1 Gbit/s'],['Wavelength',optical?p.wavelength+' nm':'Not applicable'],['Frame bits',bits]],'encode');
 add('Signals travel through medium',optical?'Light guided optical core mein propagate hoti hai. Animation conceptual hai, actual ray paths / optical modes nahi calculate karti.':'Twisted pairs electromagnetic coupling aur external interference reduce karne mein help karte hain. Four pairs are active in 1000BASE-T.',[['Length',distance+' m'],['Assumed propagation velocity','2 × 10^8 m/s'],['One-way propagation',(distance/p.velocity*1e6).toFixed(3)+' µs'],['Frame-only serialization',(bits/(p.rate*1e6)*1e6).toFixed(3)+' µs']],'travel');
 const rx=packet.frame.slice();if(corrupt)rx[14]^=1;
 add('Receiver PHY recovers frame',optical?'Photodetector optical modulation ko electrical data mein convert karta hai. PHY timing aur symbols recover karta hai.':'Receiving PHY differential signal decode karke frame bytes recover karta hai.',[['Frame bytes',rx.length],['Injected residual bit error',corrupt?'Yes — one bit flipped':'None']],'decode');
 const valid=crc32(rx.slice(0,-4))===new DataView(rx.buffer).getUint32(rx.length-4,true);
 add('MAC checks Ethernet FCS',valid?'Receiver calculated CRC32 ko received FCS se compare karta hai. Frame passes integrity check.':'Injected residual bit error se FCS mismatch hua. MAC corrupted frame discard karta hai; Ethernet FCS correction nahi karta.',[['CRC check',valid?'PASS':'FAIL'],['Result',valid?'Accept frame':'Discard frame'] ],valid?'verify':'error');
 if(!valid)return finish(false,null,rx);
 const received=receiveFrame(rx).text;
 add('Application receives message','Upper layers headers validate/remove karte hain aur UTF-8 payload decode hota hai.',[['Recovered message',received],['Delivery','Successful in simulation']],'delivered');
 return finish(true,received,rx);
}
