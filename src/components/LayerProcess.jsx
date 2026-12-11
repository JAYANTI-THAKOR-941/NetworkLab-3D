import React,{useState} from 'react';
import {ArrowDown,ArrowRight,CheckCircle2,Code2,Mail,Radio} from 'lucide-react';
import {describeFlow} from '../engine/layerFlow.js';
import {toHex,toBits} from '../engine/osi.js';
function DataViewCard({data,changed,mode}){
 const bytes=data.parts?.reduce((n,p)=>n+p.bytes.length,0);
 return <div className="flow-data"><div className="flow-data-head"><strong>{data.label}</strong>{bytes!==undefined&&<small>{data.kind==='bits'?bytes*8+' bits':bytes+' bytes'}</small>}</div>
 {data.kind==='text'?<div className="message-bubble"><Mail size={17}/><span>{data.value||'(empty)'}</span></div>:<><div className="segments flow-segments">{data.parts.map(p=><div key={p.name} className={'segment seg-'+p.name.toLowerCase()+(changed.includes(p.name)?' flow-changed':'')}><strong>{p.name}</strong><small>{p.bytes.length} B</small></div>)}</div><pre className="byte-dump flow-bytes">{data.parts.map(p=>(data.kind==='bits'||mode==='bits'?toBits(p.bytes):toHex(p.bytes))).join(' ')}</pre></>}
 </div>
}
function Signal({packet}){const bits=toBits(packet.frame.slice(0,4)).replaceAll(' ','').split('');const w=20;const path=bits.map((b,i)=>(i?'V':'M0,')+(b==='1'?15:65)+' H'+(i+1)*w).join(' ');return <div className="signal-box"><span className="eyebrow">ILLUSTRATIVE BINARY LEVELS · FIRST 32 FRAME BITS</span><svg viewBox="0 0 640 90" role="img" aria-label="Illustrative binary high and low levels, not actual Ethernet line encoding"><path d={path} stroke="#95c11f" strokeWidth="3" fill="none"/>{bits.map((b,i)=><text key={i} x={i*w+10} y="85" textAnchor="middle" fontSize="11" fill="#c8ddc4">{b}</text>)}</svg><small>Conceptual high/low levels only; real Ethernet uses PHY-specific signaling and coding.</small></div>}
export default function LayerProcess({packet,step,message}){
 const [mode,setMode]=useState('hex');const flow=describeFlow(packet,step,message);
 return <section className="panel process-panel" aria-label="Current layer processing">
 <div className="panel-title"><div><span className="eyebrow">LIVE LAYER PROCESSING · {step<0?'READY':'STEP '+(step+1)+' / 15'}</span><h2>{flow.title}</h2></div><div className="switcher"><button onClick={()=>setMode('hex')} className={mode==='hex'?'selected':''}>HEX</button><button onClick={()=>setMode('bits')} className={mode==='bits'?'selected':''}>Binary</button></div></div>
 <p>{flow.explanation}</p>
 <div className="process-grid" key={step}><div><span className="flow-label">01 · INPUT / BEFORE</span><DataViewCard data={flow.input} changed={step>=9&&step<=11?flow.changed:[]} mode={mode}/></div><div className="process-middle"><span className="flow-label">02 · PROCESS</span><ol>{flow.actions.map((a,i)=><li key={a} style={{animationDelay:(i*100)+'ms'}}><CheckCircle2 size={16}/>{a}</li>)}</ol><ArrowRight className="process-arrow" size={22}/></div><div><span className="flow-label">03 · OUTPUT / AFTER</span><DataViewCard data={flow.output} changed={step>=1&&step<=5?flow.changed:[]} mode={mode}/></div></div>
 {flow.fields.length>0&&<div className="flow-fields"><h3><Code2 size={18}/> Current layer fields</h3><dl>{flow.fields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>}
 {step>=6&&step<=8&&<Signal packet={packet}/>}
 <p className="muted flow-note">Layer processing is a browser simulation; packet bytes and checksum validations are calculated, not captured from a real network.</p>
 </section>
}
