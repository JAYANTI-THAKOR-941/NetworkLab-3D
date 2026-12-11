import React,{Component,useRef,useMemo} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {OrbitControls,Html,Line,RoundedBox} from '@react-three/drei';
import * as THREE from 'three';
const pos={A:[-4,0,1.7],B:[4,0,1.7],C:[0,0,-3.2],S:[0,0,0]};
const jack={A:[-3.65,.95,1.15],B:[3.65,.95,1.15],C:[.35,.95,-2.65]};
const ports={A:[-.4,.53,.47],B:[.4,.53,.47],C:[0,.53,-.47]};
const cablePath=k=>[jack[k],[jack[k][0],.06,jack[k][2]],[ports[k][0],.06,ports[k][2]],ports[k]];
function Tag({p,children}){return <Html position={p} center style={{pointerEvents:'none',whiteSpace:'nowrap'}}><span className="room-tag">{children}</span></Html>}
function Block({p,size,color,r=.04}){return <RoundedBox position={p} args={size} radius={r} smoothness={3}><meshStandardMaterial color={color} roughness={.72}/></RoundedBox>}
function Desk({id,name,ip,active,screen,online}){return <group position={pos[id]}>
 <Block p={[0,.79,0]} size={[2.65,.12,1.5]} color="#ad9777"/>
 {[-1.12,1.12].flatMap(x=>[-.58,.58].map(z=><Block key={x+','+z} p={[x,.38,z]} size={[.085,.76,.085]} color="#52605a"/>))}
 <Block p={[-.3,1.43,-.25]} size={[1.45,.88,.12]} color="#202b29"/>
 <mesh position={[-.3,1.43,-.184]}><planeGeometry args={[1.29,.72]}/><meshStandardMaterial color={active?'#d9edaf':'#bed1c4'} emissive={active?'#6a9335':'#273f35'} emissiveIntensity={.28}/></mesh>
 <Html position={[-.3,1.43,-.16]} transform distanceFactor={1.5} style={{pointerEvents:'none'}}><div className="mini-monitor"><b>{name}</b><span>{screen}</span></div></Html>
 <Block p={[-.3,1,-.25]} size={[.13,.25,.13]} color="#263b32"/><Block p={[-.3,.88,-.25]} size={[.65,.06,.42]} color="#263b32"/>
 <Block p={[.92,1.21,-.18]} size={[.45,.76,.63]} color="#34463e"/><Block p={[.92,1.43,.14]} size={[.05,.05,.025]} color={online?'#a6dd38':'#be615b'}/>
 <Block p={[-.27,.89,.48]} size={[1.12,.055,.34]} color="#d7dfd6"/><Block p={[.5,.88,.48]} size={[.22,.06,.29]} color="#d7dfd6"/>
 <Block p={[0,.46,1.1]} size={[.68,.09,.68]} color="#406c50"/><Block p={[0,.82,1.43]} size={[.68,.73,.1]} color="#406c50"/><Block p={[0,.22,1.1]} size={[.09,.42,.09]} color="#47544e"/>
 <Tag p={[0,2.05,0]}>{name} · {ip}</Tag>
 {active&&<mesh rotation={[-Math.PI/2,0,0]} position={[0,.025,0]}><ringGeometry args={[1.5,1.58,48]}/><meshBasicMaterial color="#91c525" side={THREE.DoubleSide}/></mesh>}
 </group>}
function Switch({state,event}){return <group><Block p={[0,.25,0]} size={[1.75,.46,1.02]} color="#254b35"/>{Array.from({length:8},(_,i)=><group key={i} position={[-.67+i*.19,.28,.52]}><Block p={[0,0,0]} size={[.13,.11,.025]} color="#101c16"/><mesh position={[0,.105,.01]}><sphereGeometry args={[.025,10,10]}/><meshStandardMaterial color={i<3?'#a6db42':'#48594e'} emissive={i<3?'#8ecb2e':'#000'} emissiveIntensity={i<3?1.1:0}/></mesh></group>)}<Tag p={[0,.85,0]}>SW-01 · {state.macTable.length} learned MACs</Tag></group>}
function Motion({event,run,speed,auto}){const ref=useRef(),extra=useRef(),elapsed=useRef(0);
 const routes=useMemo(()=>{if(event?.kind!=='wire')return [];const from=cablePath(event.from);const destinations=event.to==='ALL'?['B','C']:[event.to];return destinations.map(k=>new THREE.CurvePath()).map((curve,i)=>{const route=[...from,...cablePath(destinations[i]).slice().reverse()];for(let j=0;j<route.length-1;j++){const a=new THREE.Vector3(...route[j]),b=new THREE.Vector3(...route[j+1]);if(a.distanceTo(b)>.001)curve.add(new THREE.LineCurve3(a,b));}return curve;});},[event]);
 useFrame((_,dt)=>{if(!routes.length)return;elapsed.current=Math.min(1,elapsed.current+dt*speed*.32);const t=elapsed.current;ref.current?.position.copy(routes[0].getPoint(t));if(extra.current&&routes[1])extra.current.position.copy(routes[1].getPoint(t));});
 if(!routes.length)return null;const color=event.protocol==='ARP'?'#e4ac3a':event.protocol==='TCP'?'#54a7e9':'#a2d62c';
 const marker=(r,key)=><group ref={r} key={key} position={routes[key].getPoint(0)}><RoundedBox args={[.35,.17,.15]} radius={.035}><meshStandardMaterial color={color} emissive={color} emissiveIntensity={.6}/></RoundedBox><Tag p={[0,.25,0]}>{event.protocol}</Tag></group>;
 return <>{marker(ref,0)}{routes[1]&&marker(extra,1)}</>}
class Boundary extends Component{state={error:false};static getDerivedStateFromError(){return {error:true}}render(){return this.state.error?<div className="fallback">WebGL unavailable. Use the network diagram, protocol trace and OSI processing panel.</div>:this.props.children}}
function FitCamera(){const {camera,size}=useThree();React.useEffect(()=>{const aspect=size.width/Math.max(1,size.height);camera.position.set(0,8,Math.max(12,15/aspect));camera.updateProjectionMatrix()},[camera,size.width,size.height]);return null}
export default function ClassroomScene({event,state,cable,speed,index,message}){const a=event?.from==='A'||event?.at==='A',b=event?.from==='B'||event?.to==='B'||event?.to==='ALL'||event?.at==='B';
 return <Boundary><div className="classroom-scene"><Canvas camera={{position:[0,8,14],fov:48}} dpr={[1,1.5]} fallback={<div className="fallback">3D needs WebGL.</div>}><FitCamera/><color attach="background" args={['#e9efe5']}/><ambientLight intensity={1.5}/><directionalLight position={[3,9,5]} intensity={2.3}/><Block p={[0,-.09,0]} size={[12,.16,9]} color="#d8e0d4"/><gridHelper args={[12,24,'#a4b6a0','#c6d2c3']}/><Block p={[0,1.4,-4.3]} size={[11,2.8,.15]} color="#edf0e7"/><Block p={[0,1.7,-4.18]} size={[4.5,1.1,.09]} color="#376e47"/><Tag p={[0,1.8,-4.08]}>PRAKSHAL · NETWORK TRAINING LAB</Tag>
 <Desk id="A" name="PC A / Sender" ip="192.168.1.10" active={a} screen={state.acked?'TCP ACK received':index<0?'Ready to send':'Sending…'} online={cable}/><Desk id="B" name="PC B / Receiver" ip="192.168.1.20" active={b} screen={state.delivered?message.slice(0,32):state.tcp==='ESTABLISHED'?'Connected':'Listening / lab'} online/><Desk id="C" name="PC C / Observer" ip="192.168.1.30" active={event?.to==='ALL'} screen={event?.to==='ALL'?'ARP broadcast':'Idle'} online/><Switch state={state} event={event}/>
 {['A','B','C'].map(k=><Line key={k} points={k==='A'&&!cable?cablePath(k).slice(0,2):cablePath(k)} color={k==='A'&&!cable?'#c96b58':'#3a8152'} lineWidth={3}/>)}
 <Motion key={index} event={event} speed={speed}/><OrbitControls target={[0,.8,0]} minDistance={7} maxDistance={32} maxPolarAngle={Math.PI/2.1} enableDamping/></Canvas><div className="scene-hint">3D classroom · drag to rotate · scroll to zoom</div></div></Boundary>}
