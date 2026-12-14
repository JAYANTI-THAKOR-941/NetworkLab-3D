import React,{useEffect,useState} from 'react';
import {Network,ArrowUpRight,ArrowRight,BookOpen,Box,Layers3,Search,Menu,X,GraduationCap,Activity} from 'lucide-react';
import {practicals,categories} from './data/practicals.js';
import OsiLab from './pages/OsiLab.jsx';
import TcpipLab from './pages/TcpipLab.jsx';
import NetworkTypesLab from './pages/NetworkTypesLab.jsx';
import ArchitectureLab from './pages/ArchitectureLab.jsx';
import DevicesLab from './pages/DevicesLab.jsx';
import TopologiesLab from './pages/TopologiesLab.jsx';
import MediaLab from './pages/MediaLab.jsx';
import CablingLab from './pages/CablingLab.jsx';
import DuplexLab from './pages/DuplexLab.jsx';
import IPv4Lab from './pages/IPv4Lab.jsx';
import BinaryLab from './pages/BinaryLab.jsx';
import SubnetLab from './pages/SubnetLab.jsx';
import VlsmLab from './pages/VlsmLab.jsx';
import IPv6Lab from './pages/IPv6Lab.jsx';
import NdpLab from './pages/NdpLab.jsx';
import ArpLab from './pages/ArpLab.jsx';
import IcmpLab from './pages/IcmpLab.jsx';
import TraceLab from './pages/TraceLab.jsx';
import FragmentLab from './pages/FragmentLab.jsx';
import MacLearningLab from './pages/MacLearningLab.jsx';
import EthernetForwardingLab from './pages/EthernetForwardingLab.jsx';
import VlanAccessLab from './pages/VlanAccessLab.jsx';
import TrunkLab from './pages/TrunkLab.jsx';
import InterVlanLab from './pages/InterVlanLab.jsx';
import StpLab from './pages/StpLab.jsx';
import RstpLab from './pages/RstpLab.jsx';
import EtherChannelLab from './pages/EtherChannelLab.jsx';
import DiscoveryLab from './pages/DiscoveryLab.jsx';
import PortSecurityLab from './pages/PortSecurityLab.jsx';
import RoutingTableLab from './pages/RoutingTableLab.jsx';
import StaticRoutesLab from './pages/StaticRoutesLab.jsx';
import FloatingRoutesLab from './pages/FloatingRoutesLab.jsx';
import OspfLab from './pages/OspfLab.jsx';
import OspfElectionLab from './pages/OspfElectionLab.jsx';
import RipLab from './pages/RipLab.jsx';
import EigrpLab from './pages/EigrpLab.jsx';
import FhrpLab from './pages/FhrpLab.jsx';
import TcpHandshakeLab from './pages/TcpHandshakeLab.jsx';
import TcpReliabilityLab from './pages/TcpReliabilityLab.jsx';
import TcpTerminationLab from './pages/TcpTerminationLab.jsx';
import UdpLab from './pages/UdpLab.jsx';
import DnsLab from './pages/DnsLab.jsx';
import DhcpLab from './pages/DhcpLab.jsx';
import HttpLab from './pages/HttpLab.jsx';
import TlsLab from './pages/TlsLab.jsx';
import NatLab from './pages/NatLab.jsx';
import NtpLab from './pages/NtpLab.jsx';
import SnmpLab from './pages/SnmpLab.jsx';
import SyslogLab from './pages/SyslogLab.jsx';
import SshLab from './pages/SshLab.jsx';
import FtpLab from './pages/FtpLab.jsx';
import WirelessLab from './pages/WirelessLab.jsx';
import WifiChannelsLab from './pages/WifiChannelsLab.jsx';
import WifiSecurityLab from './pages/WifiSecurityLab.jsx';
import WlcLab from './pages/WlcLab.jsx';
import AclLab from './pages/AclLab.jsx';
import FirewallLab from './pages/FirewallLab.jsx';
import DhcpSnoopingLab from './pages/DhcpSnoopingLab.jsx';
import DaiLab from './pages/DaiLab.jsx';
import IpsecLab from './pages/IpsecLab.jsx';
import RadiusLab from './pages/RadiusLab.jsx';
import RestApiLab from './pages/RestApiLab.jsx';
import AutomationLab from './pages/AutomationLab.jsx';
import SdnLab from './pages/SdnLab.jsx';
import QosLab from './pages/QosLab.jsx';
import IpTroubleshootLab from './pages/IpTroubleshootLab.jsx';
import GatewayTroubleshootLab from './pages/GatewayTroubleshootLab.jsx';
import VlanTroubleshootLab from './pages/VlanTroubleshootLab.jsx';
function Brand(){return <a className="brand" href="#/"><span className="brand-icon"><Network size={26}/></span><span><b>Prakshal <em>NetworkLab</em><sup>3D</sup></b><small>IT ACADEMY · GANDHINAGAR</small></span></a>}
function Home(){return <main className="container"><section className="hero"><div><span className="eyebrow"><span className="dot"/> LEARN · VISUALIZE · CONNECT</span><h1>Networking beyond <em>theory.</em></h1><p>Explore the invisible world of networks with interactive 3D visualizations, animated data transmission and practical CCNA learning experiences.</p><div className="hero-actions"><a className="primary" href="#/lab/osi">Start OSI lab <ArrowRight size={18}/></a><a className="secondary" href="#/practicals">Browse practicals</a></div><div className="stats"><div><strong>{practicals.length}</strong><small>Practical topics</small></div><div><strong>{categories.length}</strong><small>Learning tracks</small></div><div><strong>{practicals.filter(p=>p.status==='available').length}</strong><small>Interactive labs</small></div></div></div><div className="hero-visual"><div className="visual-caption"><Activity size={16}/> NETWORK VISUALIZATION <span className="dot"/></div><svg viewBox="0 0 520 350" role="img" aria-label="Isometric illustration of connected computers and Ethernet switch"><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" stroke="#c7d7bf" fill="none" strokeWidth=".6"/></pattern></defs><rect width="520" height="350" fill="url(#grid)"/><path d="M260 150L110 247M260 150L410 247M260 150V70" stroke="#5a9b63" strokeWidth="3" strokeDasharray="6 6" fill="none"/>{[[210,120,'SWITCH'],[60,220,'PC 01'],[360,220,'PC 02'],[210,25,'ROUTER']].map(([x,y,label])=><g key={label} transform={'translate('+x+' '+y+')'}><path d="M0 24L50 0L100 24L50 50Z" fill="#acd769"/><path d="M0 24V53L50 78V50Z" fill="#427c50"/><path d="M50 50L100 24V53L50 78Z" fill="#28543c"/><text x="50" y="98" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#28543c">{label}</text></g>)}<circle className="hero-packet" cx="183" cy="200" r="8" fill="#a2cd32" stroke="white" strokeWidth="3"/></svg><div className="visual-foot">01 / NETWORK FOUNDATIONS <span>3D LAB READY</span></div></div></section>
 <section className="section"><span className="eyebrow">LEARNING EXPERIENCE</span><h2>Built for practical understanding.</h2><div className="feature-grid">{[[Box,'Interactive 3D','Rotate, zoom and explore virtual devices.'],[Layers3,'Layer-by-layer learning','Inspect how messages become network frames.'],[GraduationCap,'Structured curriculum','Explore a roadmap from foundations to advanced topics.']].map(([Icon,title,desc])=><article className="panel" key={title}><span className="feature-icon"><Icon size={24}/></span><h3>{title}</h3><p>{desc}</p></article>)}</div></section><section className="section"><div className="panel-title"><h2>Start your learning journey</h2><a className="text-link" href="#/practicals">All practicals <ArrowUpRight size={17}/></a></div><div className="catalogue-grid">{practicals.filter(p=>p.status==='available').map(p=><LabCard key={p.id} lab={p}/>)}</div></section></main>}
function LabCard({lab}){return <article className="lab-card"><div className="lab-number">{String(lab.id).padStart(2,'0')}</div><div className="lab-card-body"><span className="mini">{lab.category} · {lab.level}</span><h3>{lab.title}</h3><span className={'status '+lab.status}>{lab.status==='available'?'Interactive lab available':'Planned'}</span></div>{lab.status==='available'?<a className="primary" href={"#"+lab.path}>Launch <ArrowUpRight size={16}/></a>:<span className="coming">Coming soon</span>}</article>}
function Catalogue(){const [search,setSearch]=useState(''),[category,setCategory]=useState('All'),[available,setAvailable]=useState(false);const results=practicals.filter(l=>(category==='All'||l.category===category)&&(!available||l.status==='available')&&(l.title+' '+l.category).toLowerCase().includes(search.toLowerCase()));return <main className="container catalogue"><div className="page-heading"><div><span className="eyebrow">PRACTICAL LIBRARY</span><h1>Explore networking labs.</h1><p>{practicals.length} topics across {categories.length} learning tracks. {practicals.filter(p=>p.status==='available').length} interactive labs are available; remaining topics are planned.</p></div></div><div className="filters"><label className="search"><Search size={18}/><input aria-label="Search practicals" placeholder="Search networking practicals..." value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}>{['All',...categories].map(c=><option key={c}>{c}</option>)}</select><label className="check"><input type="checkbox" checked={available} onChange={e=>setAvailable(e.target.checked)}/> Available only</label></div><p className="muted">{results.length} practicals</p>{categories.filter(c=>results.some(l=>l.category===c)).map(c=><section className="category" key={c}><h2>{c}</h2><div className="catalogue-grid">{results.filter(l=>l.category===c).map(l=><LabCard key={l.id} lab={l}/>)}</div></section>)}{!results.length&&<div className="panel">No matching practicals.</div>}</main>}
function About(){return <main className="container catalogue"><span className="eyebrow">PRAKSHAL IT ACADEMY</span><h1>Learn. Visualize. Connect.</h1><div className="panel"><h2>About NetworkLab 3D</h2><p>An educational networking simulation platform for classroom demonstrations and independent practice. The platform includes interactive OSI, TCP/IP, network types, network architecture, network device, topology, physical media, cabling, duplex, IPv4, binary conversion, subnetting, VLSM, IPv6, NDP/SLAAC, ARP, ICMP, traceroute, fragmentation, MAC learning, Ethernet forwarding, VLAN access, trunking, inter-VLAN routing, STP, RSTP, EtherChannel, discovery, port security, routing table, static route, floating static route, OSPF, OSPF election, RIP, EIGRP, first hop redundancy, TCP handshake, TCP reliability, TCP termination, UDP, DNS, DHCP, HTTP, TLS, NAT, NTP, SNMP and Syslog labs and a structured catalogue for future labs.</p><p>All current packet transmissions are simulated inside the browser. Real network capture, device CLI and topology editing are not yet implemented.</p><a className="primary" href="#/practicals">Explore the curriculum <ArrowRight size={17}/></a></div></main>}
export default function App(){const [route,setRoute]=useState(location.hash.slice(1)||'/'),[menu,setMenu]=useState(false);useEffect(()=>{const change=()=>{setRoute(location.hash.slice(1)||'/');setMenu(false);window.scrollTo(0,0)};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[]);const nav=[['/','Home'],['/practicals','Practicals'],['/lab/osi','OSI Lab'],['/lab/tcpip','TCP/IP Lab'],['/about','About']];return <><header><div className="topbar"><div className="container"><span>PRAKSHAL IT ACADEMY · GANDHINAGAR</span><span>Networking education platform</span></div></div><div className="nav container"><Brand/><button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button><nav className={menu?'open':''}>{nav.map(([path,label])=><a key={path} className={route===path?'current':''} href={'#'+path}>{label}</a>)}</nav><a className="primary nav-cta" href="#/lab/osi"><BookOpen size={16}/> Start learning</a></div></header>{route==='/lab/osi'?<OsiLab/>:route==='/lab/tcpip'?<TcpipLab/>:route==='/lab/network-types'?<NetworkTypesLab/>:route==='/lab/architectures'?<ArchitectureLab/>:route==='/lab/devices'?<DevicesLab/>:route==='/lab/topologies'?<TopologiesLab/>:route==='/lab/media'?<MediaLab/>:route==='/lab/cabling'?<CablingLab/>:route==='/lab/duplex'?<DuplexLab/>:route==='/lab/ipv4'?<IPv4Lab/>:route==='/lab/binary'?<BinaryLab/>:route==='/lab/subnet'?<SubnetLab/>:route==='/lab/vlsm'?<VlsmLab/>:route==='/lab/ipv6'?<IPv6Lab/>:route==='/lab/ndp'?<NdpLab/>:route==='/lab/arp'?<ArpLab/>:route==='/lab/icmp'?<IcmpLab/>:route==='/lab/traceroute'?<TraceLab/>:route==='/lab/fragmentation'?<FragmentLab/>:route==='/lab/mac-learning'?<MacLearningLab/>:route==='/lab/ethernet-forwarding'?<EthernetForwardingLab/>:route==='/lab/vlan-access'?<VlanAccessLab/>:route==='/lab/trunking'?<TrunkLab/>:route==='/lab/inter-vlan'?<InterVlanLab/>:route==='/lab/stp'?<StpLab/>:route==='/lab/rstp'?<RstpLab/>:route==='/lab/etherchannel'?<EtherChannelLab/>:route==='/lab/discovery'?<DiscoveryLab/>:route==='/lab/port-security'?<PortSecurityLab/>:route==='/lab/routing-table'?<RoutingTableLab/>:route==='/lab/static-routes'?<StaticRoutesLab/>:route==='/lab/floating-routes'?<FloatingRoutesLab/>:route==='/lab/ospf'?<OspfLab/>:route==='/lab/ospf-election'?<OspfElectionLab/>:route==='/lab/rip'?<RipLab/>:route==='/lab/eigrp'?<EigrpLab/>:route==='/lab/fhrp'?<FhrpLab/>:route==='/lab/tcp-handshake'?<TcpHandshakeLab/>:route==='/lab/tcp-reliability'?<TcpReliabilityLab/>:route==='/lab/tcp-termination'?<TcpTerminationLab/>:route==='/lab/udp'?<UdpLab/>:route==='/lab/dns'?<DnsLab/>:route==='/lab/dhcp'?<DhcpLab/>:route==='/lab/http'?<HttpLab/>:route==='/lab/tls'?<TlsLab/>:route==='/lab/nat'?<NatLab/>:route==='/lab/ntp'?<NtpLab/>:route==='/lab/snmp'?<SnmpLab/>:route==='/lab/syslog'?<SyslogLab/>:route==='/lab/ssh'?<SshLab/>:route==='/lab/ftp'?<FtpLab/>:route==='/lab/wireless'?<WirelessLab/>:route==='/lab/wifi-channels'?<WifiChannelsLab/>:route==='/lab/wifi-security'?<WifiSecurityLab/>:route==='/lab/wlc'?<WlcLab/>:route==='/lab/acl'?<AclLab/>:route==='/lab/firewall'?<FirewallLab/>:route==='/lab/dhcp-snooping'?<DhcpSnoopingLab/>:route==='/lab/dai'?<DaiLab/>:route==='/lab/ipsec'?<IpsecLab/>:route==='/lab/radius'?<RadiusLab/>:route==='/lab/rest-api'?<RestApiLab/>:route==='/lab/automation'?<AutomationLab/>:route==='/lab/sdn'?<SdnLab/>:route==='/lab/qos'?<QosLab/>:route==='/lab/ip-troubleshooting'?<IpTroubleshootLab/>:route==='/lab/gateway-troubleshooting'?<GatewayTroubleshootLab/>:route==='/lab/vlan-troubleshooting'?<VlanTroubleshootLab/>:route==='/practicals'?<Catalogue/>:route==='/about'?<About/>:<Home/>}<footer><div className="container"><Brand/><p>Interactive networking education · Prakshal IT Academy Gandhinagar</p><a href="#/practicals">Practical library</a></div></footer></>}
