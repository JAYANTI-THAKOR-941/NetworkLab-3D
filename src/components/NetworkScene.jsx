import React,{useRef,Component} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import {OrbitControls,Html,Line,RoundedBox} from '@react-three/drei';
import * as THREE from 'three';
import {layers,steps} from '../engine/osi.js';
const left=-3.7,right=3.7;
const y=i=>4.35-i*.49;
const points=[[-3.7,.65,0],[0,.65,0],[3.7,.65,0]];
function Label({position,children}){return <Html position={position} center style={{pointerEvents:'none',whiteSpace:'nowrap'}}><span className="scene-label">{children}</span></Html>}
function PC({x,label,ip}){return <group position={[x,0,0]}>
 <RoundedBox args={[1.3,.76,.13]} radius={.04} position={[0,.83,.38]}><meshStandardMaterial color="#263b32"/></RoundedBox>
 <mesh position={[0,.83,.455]}><planeGeometry args={[1.13,.61]}/><meshStandardMaterial color="#d4e9b0" emissive="#54793f" emissiveIntensity={.2}/></mesh>
 <mesh position={[0,.37,.38]}><boxGeometry args={[.13,.25,.13]}/><meshStandardMaterial color="#425b4b"/></mesh>
 <RoundedBox args={[.58,.08,.43]} radius={.03} position={[0,.22,.42]}><meshStandardMaterial color="#425b4b"/></RoundedBox>
 <RoundedBox args={[1.1,.08,.36]} radius={.025} position={[0,.09,.93]}><meshStandardMaterial color="#799383"/></RoundedBox>
 <Label position={[0,.15,1.42]}>{label} · {ip}</Label>
 </group>}
function Switch(){return <group position={[0,.35,0]}><RoundedBox args={[1.65,.35,.85]} radius={.06}><meshStandardMaterial color="#294b38"/></RoundedBox>{Array.from({length:8},(_,i)=><group key={i} position={[-.67+i*.19,0,.43]}><mesh><boxGeometry args={[.12,.105,.035]}/><meshStandardMaterial color="#14291c"/></mesh><mesh position={[0,.09,0]}><boxGeometry args={[.045,.025,.025]}/><meshStandardMaterial color="#a5df31" emissive="#91cf21" emissiveIntensity={1}/></mesh></group>)}<Label position={[0,-.04,.95]}>Ethernet switch</Label></group>}
function Stack({x,side,step}){return <group position={[x,0,0]}>{layers.map((l,i)=>{const active=steps[step]?.side===side&&steps[step]?.index===i;return <group key={l.n} position={[0,y(i),0]}>
 <RoundedBox args={[2.65,.39,.72]} radius={.05}><meshStandardMaterial color={active?'#a5d52e':l.color} emissive={active?'#b6e83f':'#000000'} emissiveIntensity={active ? 0.35 : 0} roughness={.65}/></RoundedBox>
 <Label position={[0,0,.39]}>L{l.n} · {l.name}</Label>
 </group>})}</group>}
function target(step){if(step<0)return [left,y(0)+.3,.63];if(step===7)return [right,.65,0];const s=steps[step];return [s.side==='Sender'?left:right,y(s.index),.64];}
function Packet({step,playing,speed}){const ref=useRef(),previous=useRef(-99),from=useRef(new THREE.Vector3(...target(-1))),elapsed=useRef(0);useFrame((_,dt)=>{if(!ref.current)return;if(previous.current!==step){const prior=previous.current;previous.current=step;from.current.set(...target(prior===-99?-1:step===7?6:prior));ref.current.position.copy(from.current);elapsed.current=0;}if(playing||elapsed.current===0||elapsed.current<1){elapsed.current=Math.min(1,elapsed.current+dt*speed*(step===7 ? 0.38 : 1.1));const p=elapsed.current;const dest=new THREE.Vector3(...target(step));if(step===7){const path=new THREE.CurvePath();const coords=[from.current.clone(),new THREE.Vector3(left,.65,0),new THREE.Vector3(0,.65,0),dest];for(let i=0;i<coords.length-1;i++)path.add(new THREE.LineCurve3(coords[i],coords[i+1]));ref.current.position.copy(path.getPoint(p));}else ref.current.position.lerpVectors(from.current,dest,p);}});return <group ref={ref} position={target(-1)} visible={step>=0}><RoundedBox args={[.58,.24,.17]} radius={.04}><meshStandardMaterial color="#d2f35a" emissive="#a6e32c" emissiveIntensity={.6}/></RoundedBox><Label position={[0,.28,.15]}>{step===7?'FRAME ON LAN':step<0?'DATA':steps[step].layer.pdu.toUpperCase()}</Label></group>}
class SceneBoundary extends Component{state={error:false};static getDerivedStateFromError(){return {error:true}}render(){return this.state.error?<div className="fallback">3D requires WebGL. Use the layer timeline and packet inspector below to continue.</div>:this.props.children}}
export default function NetworkScene({step,playing,speed}){return <SceneBoundary><div className="scene"><Canvas camera={{position:[0,6.4,13.5],fov:44}} dpr={[1,1.6]} fallback={<div className="fallback">WebGL unavailable. Continue with the timeline.</div>}>
 <color attach="background" args={['#edf3e8']}/><ambientLight intensity={1.4}/><directionalLight position={[4,8,5]} intensity={2}/><gridHelper args={[15,30,'#b7c9a9','#d7e2d0']}/>
 <PC x={left} label="Sender" ip="192.168.1.10"/><PC x={right} label="Receiver" ip="192.168.1.20"/><Switch/><Stack x={left} side="Sender" step={step}/><Stack x={right} side="Receiver" step={step}/>
 <Line points={points} color="#51935f" lineWidth={3}/><Packet step={step} playing={playing} speed={speed}/><OrbitControls target={[0,2,0]} minDistance={7} maxDistance={25} maxPolarAngle={Math.PI/2.05} enableDamping/>
 </Canvas><div className="scene-hint">Drag to rotate · Scroll to zoom · Right drag to pan</div></div></SceneBoundary>}
