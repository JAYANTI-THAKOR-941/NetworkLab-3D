import React,{Component,useEffect,useRef,useMemo} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {Html,Line,OrbitControls,RoundedBox} from '@react-three/drei';
import * as THREE from 'three';
import {tcpipLayers as layers,tcpipSteps as steps} from '../engine/tcpip.js';
const X=3.25,Y=i=>1.9-i*1.15,LAN=-2.18;
const jobs=layers.map(l=>l.job);
const target=i=>i===4?[0,LAN,.85]:[i<4?-X:X,Y(i<4?i:8-i),.9];
function Label({position,children,className=''}){return <Html position={position} center style={{pointerEvents:'none',whiteSpace:'nowrap'}}><div className={'osi3d-label '+className}>{children}</div></Html>}
function Tower({side,step,onSelect}){
 const sender=side==='Sender',x=sender?-X:X;
 return <group position={[x,0,0]}>
 <Label position={[0,2.8,.6]} className="osi3d-heading">{sender?'SENDER ↓':'RECEIVER ↑'}</Label>
 <Line points={[[sender?-2.0:2.0,Y(0),.3],[sender?-2.0:2.0,Y(3),.3]]} color="#719780" lineWidth={2}/>
 <mesh position={[sender?-2:2,sender?Y(3):Y(0),.3]} rotation={[0,0,sender?Math.PI:0]}><coneGeometry args={[.1,.26,12]}/><meshStandardMaterial color="#376e47"/></mesh>
 {layers.map((layer,i)=>{const index=sender?i:8-i,active=step===index;return <group key={layer.n} position={[0,Y(i),0]}><RoundedBox args={[3.6,.78,1.03]} radius={.075} smoothness={4} onClick={e=>{e.stopPropagation();onSelect(index)}}><meshStandardMaterial color={active?'#b5df47':layer.color} emissive={active?'#8db927':'#000000'} emissiveIntensity={active ? 0.45 : 0} roughness={.65}/></RoundedBox><Label position={[0,0,.54]} className={active?'osi3d-active':''}><b>L{layer.n} · {layer.name}</b><small>{jobs[i]}</small></Label>{active&&<Line points={[[-1.73,-.32,.58],[1.73,-.32,.58],[1.73,.32,.58],[-1.73,.32,.58],[-1.73,-.32,.58]]} color="#8bbd22" lineWidth={2.5}/>}</group>})}
 </group>
}
function Switch({step,onSelect}){return <group position={[0,LAN,0]}><RoundedBox args={[2.35,.5,1.05]} radius={.08} onClick={e=>{e.stopPropagation();onSelect(4)}}><meshStandardMaterial color={step===4?'#95c11f':'#244a34'} roughness={.65}/></RoundedBox>{Array.from({length:6},(_,i)=><mesh key={i} position={[-.75+i*.3,0,.54]}><boxGeometry args={[.17,.12,.02]}/><meshStandardMaterial color="#c5ed8c"/></mesh>)}<Label position={[0,-.55,.6]} className="osi3d-switch">Ethernet switch · local link</Label></group>}
function DataMarker({step,speed,complete,protocol}){const group=useRef(),prior=useRef(step),from=useRef(new THREE.Vector3(...target(step))),elapsed=useRef(1);
 const dest=useMemo(()=>new THREE.Vector3(...target(step)),[step]);
 useFrame((_,dt)=>{if(!group.current)return;if(prior.current!==step){from.current.copy(group.current.position);prior.current=step;elapsed.current=0;}elapsed.current=Math.min(1,elapsed.current+dt*speed*1.2);group.current.position.lerpVectors(from.current,dest,elapsed.current);});
 const pdu=step===4?'FRAME':steps[step].layer.n===1?'FRAME / BITS':steps[step].layer.n===2?'PACKET':steps[step].layer.n===3?(protocol==='TCP'?'SEGMENT':'DATAGRAM'):'DATA';
 return <group ref={group} position={target(step)}><RoundedBox args={[.38,.20,.24]} radius={.05}><meshStandardMaterial color="#ffdb65" emissive="#e0a823" emissiveIntensity={.55}/></RoundedBox><Label position={[0,.27,.12]} className="osi3d-marker">{complete?'✓ ':''}{pdu}</Label></group>
}
function Fit({controls}){const {camera,size}=useThree();useEffect(()=>{const aspect=size.width/Math.max(1,size.height);const zoom=Math.min(size.width/12.3,size.height/7.7);camera.zoom=zoom;camera.updateProjectionMatrix();controls.current?.update()},[camera,size.width,size.height,controls]);return null}
class Boundary extends Component{state={failed:false};static getDerivedStateFromError(){return {failed:true}}render(){return this.state.failed?this.props.fallback:this.props.children}}
function Fallback({step,onSelect}){return <div className="osi3d-fallback"><div className="osi3d-flat-grid">{['Sender','Receiver'].map(side=><div key={side}><b>{side} {side==='Sender'?'↓':'↑'}</b>{layers.map((l,i)=>{const n=side==='Sender'?i:8-i;return <button key={l.n} onClick={()=>onSelect(n)} className={step===n?'active':''} style={{borderLeftColor:l.color}}>L{l.n} {l.name}</button>})}</div>)}</div><button className="secondary" onClick={()=>onSelect(4)}>Ethernet switch</button><small>2D fallback · WebGL is unavailable.</small></div>}
export default function TcpipModel3D({step,onSelect,speed=1,complete=false,protocol='TCP'}){const controls=useRef();const [view,setView]=React.useState(0);const fallback=<Fallback step={step} onSelect={onSelect}/>;return <div className="osi3d-wrap"><div className="osi3d-canvas"><Boundary fallback={fallback}><Canvas key={view} orthographic camera={{position:[0,2.2,14],zoom:55,near:.1,far:100}} dpr={[1,1.5]} fallback={fallback}><Fit controls={controls}/><color attach="background" args={['#eef4e9']}/><ambientLight intensity={1.7}/><directionalLight position={[4,8,6]} intensity={2.2}/><gridHelper args={[14,28,'#b7cbb2','#d5e2d1']} position={[0,-3.12,0]}/><Tower side="Sender" step={step} onSelect={onSelect}/><Tower side="Receiver" step={step} onSelect={onSelect}/><Line points={[[-X,Y(3),0],[-X,LAN,0],[0,LAN,0],[X,LAN,0],[X,Y(3),0]]} color="#498357" lineWidth={3}/><Switch step={step} onSelect={onSelect}/><DataMarker step={step} speed={speed} complete={complete} protocol={protocol}/><OrbitControls ref={controls} target={[0,0,0]} enableDamping minZoom={20} maxZoom={160} minPolarAngle={Math.PI/5} maxPolarAngle={Math.PI*.65}/></Canvas></Boundary></div><div className="osi3d-footer"><span>Click a layer to study · Drag to rotate · Scroll to zoom</span><button className="secondary" onClick={()=>setView(v=>v+1)}>Reset camera</button></div></div>}
