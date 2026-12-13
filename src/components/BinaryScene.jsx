import React,{Component,useEffect,useState} from 'react';
import {Canvas,useThree} from '@react-three/fiber';
import {Html,OrbitControls,RoundedBox,Line} from '@react-three/drei';
import {toBinary,weights} from '../engine/binary.js';
function Block({p,s,c,glow=false}){return <RoundedBox position={p} args={s} radius={.045} smoothness={2}><meshStandardMaterial color={c} emissive={glow?c:'#000000'} emissiveIntensity={glow ? .3 : 0} roughness={.65}/></RoundedBox>}
function Fit(){const {camera,size}=useThree();useEffect(()=>{camera.zoom=Math.min(size.width/11.6,size.height/8.3);camera.updateProjectionMatrix()},[camera,size.width,size.height]);return null}
function Label({p,children}){return <Html center position={p} style={{pointerEvents:'none',whiteSpace:'nowrap'}}><span className="nt-tag">{children}</span></Html>}
function Board({octets,selected,onToggle,onSelect}){return <group>
 <Block p={[0,-.2,0]} s={[10.4,.25,6.4]} c="#294d39"/>
 {weights.map((w,i)=><Label key={w} p={[-3.4+i*.97,.55,-3.05]}>{w}</Label>)}
 {octets.map((n,i)=><group key={i} position={[0,0,-2.1+i*1.35]}>
 <Block p={[0,-.025,0]} s={[9.9,.16,1.16]} c={selected===i?'#749653':'#476b50'}/>
 <Label p={[-4.55,.52,0]}>O{i+1}</Label>
 {[...toBinary(n)].map((bit,j)=><group key={j} position={[-3.4+j*.97,0,0]} onClick={e=>{e.stopPropagation();onSelect(i);onToggle(i,j)}}><Block p={[0,.15,0]} s={[.76,.23,.76]} c="#263b32"/><Block p={[0,bit==='1' ? .39 : .28,0]} s={[.55,.24,.55]} c={bit==='1'?'#a5d52e':'#52675a'} glow={bit==='1'}/><Label p={[0,.72,0]}>{bit}</Label></group>)}
 <Label p={[4.32,.52,0]}>= {n}</Label></group>)}
 <Label p={[0,.52,3.15]}>32 bits · 4 octets · click to toggle</Label>
 </group>}
class Boundary extends Component{state={error:false};static getDerivedStateFromError(){return {error:true}}render(){return this.state.error?this.props.fallback:this.props.children}}
export default function BinaryScene({octets,selected,onToggle,onSelect}){const [view,setView]=useState(0);const fallback=<div className="media-fallback"><b>3D unavailable · use the 32-bit switches below</b><span>{octets.map(toBinary).join(' . ')}</span></div>;return <div className="osi3d-wrap"><div className="binary-canvas"><Boundary key={view} fallback={fallback}><Canvas key={view} orthographic camera={{position:[0,12,8],zoom:45,near:.1,far:100}} dpr={[1,1.5]} fallback={fallback}><Fit/><color attach="background" args={['#edf3e9']}/><ambientLight intensity={1.6}/><directionalLight position={[3,10,6]} intensity={2}/><Board {...{octets,selected,onToggle,onSelect}}/><OrbitControls target={[0,0,0]} enableDamping minZoom={12} maxZoom={170} maxPolarAngle={Math.PI/2.05}/></Canvas></Boundary></div><div className="osi3d-footer"><span>Green = bit 1 · dark = bit 0 · rotate / zoom</span><button className="secondary" onClick={()=>setView(v=>v+1)}>Reset camera</button></div></div>}
