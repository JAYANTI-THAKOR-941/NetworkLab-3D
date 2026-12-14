# Prakshal NetworkLab 3D

Interactive networking education for Prakshal IT Academy, Gandhinagar.

## Start locally

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm test` for packet engine tests and `npm run build` for a production build. Deploy the `dist` directory as a static site (Vercel: Vite preset). Hash routing avoids server rewrite requirements.

## Initial release

- Responsive Prakshal-inspired lime, green and white design, with a custom text/icon brand (official logo asset not supplied).
- Home, practical catalogue, about page and interactive OSI lab.
- Search and filter a catalogue of 72 planned/available practical topics (see src/data/practicals.js for the source of truth).
- Real WebGL 3D geometry using Three.js, React Three Fiber and Drei; orbit, pan and zoom.
- 15-stage sender / wire / receiver animation with play, pause, reset, step controls and speed.
- UTF-8 encoding, illustrative established TCP segment, IPv4 packet, Ethernet frame, padding, TCP/IPv4 checksums and Ethernet CRC32/FCS calculated in JavaScript.
- HEX/binary packet inspector and layer-by-layer learning notes.

## Scope and limitations

Only Practical 01 is implemented. Other catalogue entries are planned, not working labs. This is an educational browser simulation, not a network emulator or real packet capture. It assumes an established TCP connection, resolved ARP and learned MAC addresses on a same-subnet Ethernet LAN. OSI layers 5–7 do not get fictional protocol headers. Physical signaling, Ethernet preamble and inter-frame gap are omitted. No backend, privileged access or real packet transmission is required. WebGL is required for the 3D viewport; the timeline and inspector remain available without it.

## Architecture

- src/data/practicals.js — curriculum catalogue
- src/engine/osi.js — pure packet-building and inspection functions
- src/components/NetworkScene.jsx — reusable Three.js scene
- src/pages/OsiLab.jsx — interactive practical
- src/App.jsx — site shell and hash routing
- tests/osi.test.js — Node test suite

Future labs: TCP/IP, addressing, ARP, switching, routing, network services, wireless, security, and troubleshooting.

## Guided OSI walkthrough

Send Message starts at Application. Next Layer advances exactly one of 15 steps; Auto play allows 5.5 seconds per step at 1x. The layer processing panel shows before/after data, operations, highlighted header changes, parsed field values, and conceptual physical bit levels. The receiver extracts its text from the generated Ethernet frame after validating FCS, IPv4 and TCP checksums, addresses and port. Still an educational same-subnet simulation, not actual socket transmission. The physical waveform is an illustrative binary representation, not Ethernet line coding.

## Immersive classroom (default OSI lab)

A 3D computer classroom with three PCs, switch, cable paths, sender and receiver chat panels. A cold-cache simulation adds ARP broadcast/reply, TCP three-way handshake, OSI data transmission, and TCP acknowledgment. Control frames are built with computed FCS and TCP/IP checksums. Interactive simulated capture, MAC table, ARP cache, cable-disconnect and closed-service scenarios are included. Classic 15-layer walkthrough remains available. The network is entirely virtual and models a single payload without a full TCP state machine or real NIC signals.

## Layer-first teaching studio (default)

The default OSI lab is now focused on the seven layers rather than the classroom. Select any sender or receiver layer, read its role, PDU, addressing, protocols, devices and examples, and run three teaching operations to reveal the output. The default guided sequence contains 15 stages (seven sender layers, switch forwarding, seven receiver layers). Byte calculations are reused from the packet engine, not invented headers. The 3D view and detailed inspector are optional; the separate ARP/TCP classroom remains available. Operations represent conceptual teaching stages, not a live protocol execution engine.

## Visual-first arrangement

The OSI studio opens with the message composer and an always-visible interactive dual-stack 3D model. Sender and receiver both have L7 at the top and L1 at the bottom. Clicking a 3D layer selects its guided lesson; the LAN is a separate forwarding stage. Controls sit directly below the scene, and the lesson below shows input, operations and output. Reference protocols and advanced packet fields are collapsible. The model is conceptual, uses existing byte calculations, and has a 2D fallback for unavailable WebGL.

## Practical 02 — TCP/IP Model

Available at `/#/lab/tcpip`. Interactive four-layer 3D stacks, nine guided stages, TCP/UDP transport selection, computed UDP/TCP/IPv4/Ethernet headers and checksums, receiver decoding, OSI mapping and protocol comparison. The catalogue and homepage expose both available labs. Simulation assumes an established TCP connection (TCP mode only), resolved MACs and same-subnet Ethernet; no live traffic.

## Practical 03 — LAN, MAN and WAN

Available at `/#/lab/network-types`. Select three conceptual network topologies, send a message and inspect per-device forwarding, MAC address changes, IP subnet decisions and router TTL decrements. Link-down and missing gateway faults demonstrate failed delivery. The 3D scene is illustrative; this lab models packet metadata rather than actual serialized frames or live traffic. All three available labs appear in the catalogue.

## Practical 03 upgrade — multi-device topology

LAN now includes six endpoints and two interconnected switches. MAN has two office LANs and two metro switches. WAN has three branch LANs and two provider routers. Select any distinct endpoints, inspect device interfaces and neighbors, and disconnect any link. A fixed tree graph determines the demonstration path; routing and ARP/MAC tables are assumed configured. Actual UDP, IPv4 and Ethernet bytes and checksums are constructed at each link, with TTL decremented only at routers. The receiver validates the generated bytes. This remains a browser simulation; server/printer devices are generic demo UDP endpoints, not actual services.

## Practical 04 — Client–Server and Peer-to-Peer

Available at `/#/lab/architectures`. Four virtual PCs, two switches and an optional dedicated file server. Choose requester, provider and sample resource; follow request, provider processing and response through the 3D LAN. Peer roles can be swapped. HTTP-style 200, 403 and 404 responses, unavailable service and link failure are simulated. Content-Length is calculated from the sample text body. No actual HTTP connections, external file transfers, packet segmentation or peer discovery.

## Practical 05 — Hub, Switch & Router

Available at `/#/lab/devices`. Four PCs, hub or switch star, or two routed LANs. Animated multiple outgoing paths show repeater behavior, unknown unicast flooding, MAC learning and known unicast. Compare local and remote routing, TTL and MAC changes, default gateway failure and ARP broadcast boundaries. Packet metadata is conceptual; no real signals, packets or collision timing.

## Practical 06 — Star, Bus, Ring & Mesh

Available at `/#/lab/topologies`. Six-station star, shared coax bus with taps/terminators, single-direction legacy ring, and four-router full mesh with attached hosts. Select endpoints, inspect links, disconnect any link and follow topology-specific events. Mesh demonstrates graph-based alternate path selection; bus and ring are conceptual legacy examples, not physical signal timing or actual token/routing protocol implementations.

## Practical 07 — Ethernet & Fiber Media

Available at `/#/lab/media`. Copper 1000BASE-T, OM2 1000BASE-SX and single-mode 1000BASE-LX examples, enlarged 3D cable cutaways, transmitter/receiver PHY, frame-only serialization and propagation estimates, supported-reach checks, incompatible transceiver/unplugged link scenarios, injected residual bit error and computed FCS validation. Physical signaling is illustrative, not a real waveform or optical budget calculation.

## Practical 07 — campus upgrade

Default scene shows six PCs in two virtual rooms, two access-switch racks with port LEDs, copper access patch cables, and a selectable copper/SX/LX uplink. Fixed PC A1 → SW-A → SW-B → PC B1 transmission with store-and-forward checks and unchanged TTL. Access cable failure demonstrates isolation; unrelated PCs do not affect the selected path. Toggle the original enlarged uplink cutaway, inspect ports, and compare link faults. Actual frame bytes and FCS are reused; no real PHY simulation, physical cable measurements or dynamic traffic.

## Practical 08 — RJ45 crimping and wire-map testing

Available at `/#/lab/cabling`. Interactive 3D connector workbench, six guided termination steps per end, manual wire swapping and optional demonstration auto-arrange, T568A/B reference, A-A/B-B straight-through and classic 10/100 A-B crossover tasks. Both ends must be crimped before sequential virtual tester scan. Wire-map logic detects opens, shorts and miswiring; extra colour-based pair checks illustrate split pairs that simple continuity testing cannot detect. No actual electrical measurements or cable certification.

## Practical 09 — Speed, Duplex & Auto-Negotiation

Available at `/#/lab/duplex`. Configure two legacy 10/100 Ethernet ports, compare auto negotiation and parallel detection, matched full/half duplex, speed and duplex mismatch. Animated bidirectional attempts, deterministic collision/backoff examples, cable failure and port inspection. Counters are illustrative rather than hardware measurements; no real PHY or traffic.

## Practical 10 — IPv4 Addressing and Default Gateway

Available at `/#/lab/ipv4`. Six editable hosts, two LANs and fixed connected router interfaces. Simulates both ICMP echo request and reply, per-host subnet decisions, next-hop ARP broadcasts/replies, routing, TTL and MAC changes. Includes subnet inspector, gateway/mask/duplicate IP faults and virtual ping console. Conceptual packets and lab-specific validation, no live network traffic.

## Practical 11 — Binary & Decimal Conversion

Available at `/#/lab/binary`. Interactive 3D 32-bit switch board with accessible 2D controls, IPv4 input, selected octet conversion using place weights or repeated division, prefix-mask AND preview and 12 scored practice questions. The bit board is a conceptual representation; calculations are exact.

## Practical 12 — Subnet Masks & CIDR

Available at `/#/lab/subnet`. IPv4 prefix calculator /0–/32, network/host bit highlighting, AND walkthrough, same-prefix comparison, equal-sized subnet splitting with paginated interactive 3D blocks and eight practice questions. /31 is interpreted as a point-to-point link and /32 as a single address. Address counts are mathematical; no live packets or host assignment.

## Practical 13 — VLSM Subnetting

Available at `/#/lab/vlsm`. Five editable department endpoint counts, largest-first aligned allocation with one reserved gateway per LAN, address-space visualization, step walkthrough, insufficient-capacity scenarios and representative 3D routed department LANs. No live traffic or device configuration; IPv4 arithmetic is exact.

## Practical 14 — IPv6 Addressing

Available at `/#/lab/ipv6`. IPv6 parser (including mixed dotted suffix), expanded/compressed address, prefix and address type visualization, six-PC routed 3D demo, link-local scope and missing default route faults, computed IPv6/ICMPv6 echo bytes/checksum and Hop Limit. Documentation addresses only; fixed routes and assumed neighbor entries. No live traffic or NDP/SLAAC yet.

## Practical 15 — IPv6 Neighbor Discovery & SLAAC

Available at `/#/lab/ndp`. Four PCs, a switch and router, link-local and SLAAC DAD, RS/RA, solicited-node multicast, NS/NA, neighbor cache and local ping. Six scenarios with computed ICMPv6 checksums, simulated capture and step-by-step 3D links. Fixed IID and simplified timers; no live configuration or full NUD.

## Practical 16 — ARP Request & Reply

Available at `/#/lab/arp`. Six PCs across two LANs, independent router-interface caches, broadcast/unicast animations, cold/warm cache tests, gateway and offline destination faults, computed 28-byte ARP payload and 64-byte Ethernet frame including CRC32 FCS. IPv4 data forwarding is conceptual. No live traffic, retry timers, cache aging or switch learning.

## Practical 17 — ICMP Ping

Available at `/#/lab/icmp`. Virtual ping parser restricted to lab addresses, four PCs, two switches, three routers, actual IPv4 and ICMP bytes/checksums, TTL expiration and quoted ICMP error messages, modeled RTT, loss and timeout. No real commands or network traffic. Fixed routes and neighbor entries.

## Practical 18 — Traceroute & TTL

Available at `/#/lab/traceroute`. Virtual Windows-style ICMP tracert with three probes per TTL, bidirectional 3D router path, generated IPv4/ICMP checksums, hop table, silent-router, delay, partial-loss, no-route and destination-silence cases. Fixed topology and simulated RTT; no real network commands or DNS.

## Practical 19 — MTU & Fragmentation

Available at `/#/lab/fragmentation`. Configurable IPv4 total size and bottleneck IP MTU, DF/MF and eight-byte offsets, actual fragment header checksums and payload reassembly, ICMP Type 3 Code 4 with next-hop MTU, loss and reordered delivery. Fixed 3D route and simulated link/timer behavior; no live traffic.

## Practical 20 — MAC Address Learning

Available at `/#/lab/mac-learning`. Persistent per-switch dynamic CAM tables, two switches and six PCs, source learning, refresh, known/unknown unicast, broadcast, same-port filtering, simulated 300 s aging and PC-A3 movement with old access-port flush. Generated experimental Ethernet frames and CRC32 FCS. Fixed loop-free one-VLAN topology; no live traffic or device CLI.

## Practical 21 — Ethernet Frame Forwarding

Available at `/#/lab/ethernet-forwarding`. Independently configured switch modes, six-PC loop-free topology, Ethernet frame/FCS generation, corrupted and runt frame cases, known/unknown/broadcast lookup and ideal equal-rate timing comparisons. Cut-through waits for 14-byte header in the model. Actual devices can mark/truncate corrupted traffic; no real packets or benchmarks.

## Practical 22 — VLAN Access Ports

Available at `/#/lab/vlan-access`. Six PCs, one access switch, editable VLAN database and port membership/state, per-VLAN broadcast/known/unknown unicast isolation, untagged frame bytes and limited transactional Cisco-inspired command parser. No real device CLI, IP traffic, trunking or inter-VLAN routing.

## Practical 23 — 802.1Q Trunking

Available at `/#/lab/trunking`. Two static trunk endpoints, six editable access ports, native and allowed VLANs, tagged/untagged wire frames with computed CRC32, native mismatch and shutdown scenarios, and limited virtual trunk CLI. Fixed VLANs 1,10,20,30 and simplified data plane; no real CLI, STP, DTP or live traffic.

## Practical 24 — Inter-VLAN Routing

Available at `/#/lab/inter-vlan`. Router-on-a-Stick and Layer 3 SVI modes, six PCs, configurable gateway/interface/trunk conditions, ARP and bidirectional ICMP simulation, computed tagged/untagged Ethernet frames, routing and TTL inspection, and generated read-only Cisco configuration reference. Fixed connected routes, no real CLI or live traffic.

## Practical 25 — Spanning Tree Protocol

Available at `/#/lab/stp`. Four redundant switches, configurable priorities and path costs, calculated classic STP steady-state roles, illustrative configuration BPDU bytes and Ethernet FCS, bounded broadcast-loop demonstration and before/after link-failure comparison. Single VLAN, no full convergence timer or live device simulation.

## Practical 26 — Rapid STP and Port Roles

Available at `/#/lab/rstp`. Four-switch staged failover, alternate-root promotion, independent proposal/agreement illustration with generated RSTP BPDU frames, classic STP timing comparison and separate shared-segment backup-port example. Illustrative timers, not a full RSTP state machine or live network.

## Practical 27 — EtherChannel & LACP

Available at `/#/lab/etherchannel`. Three physical members with separate 3D paths, active/passive/static modes, simplified member selection and min-links, generated LACPDU bytes and CRC32, deterministic per-flow hash, capacity and failure comparison. Illustrative protocol snapshots, no real traffic or live CLI.

## Practical 28 — CDP & LLDP

Available at `/#/lab/discovery`. Mixed-vendor discovery, independent protocol controls, link-local advertisements with generated TLVs and checksums, persistent neighbor tables and simulated periodic refresh/holdtime aging. Fixed topology and simplified timers; no real CLI or network traffic.

## Practical 29 — Switch Port Security

Available at `/#/lab/port-security`. Two secure access ports, interchangeable PCs, dynamic/sticky/static source MAC authorization, max-address limits, cross-port violations, protect/restrict/shutdown, counters and simulated manual recovery. Generated teaching frames and CRC32; no real traffic or live IOS CLI.

## Practical 30 — Routing Table & Longest Prefix Match

Available at `/#/lab/routing-table`. Editable static routes, automatic connected/local routes, same-prefix AD selection, longest-prefix lookup, default routes, direct next-hop resolution, 3D one-way forwarding and TTL/route-failure scenarios. Generated IPv4 and ICMP headers, no live traffic or dynamic routing protocol.

## Practical 31 — Static and Default Routes

Available at `/#/lab/static-routes`. Editable IOS-inspired transactional route CLI, three routers and four endpoint LANs, bidirectional ICMP echo simulation, missing return route and gateway faults, interface failure and TTL loops. Fixed direct next hops and pre-resolved ARP; no live traffic or device CLI.

## Practical 32 — Floating Static Routes

Available at `/#/lab/floating-routes`. Same-prefix AD selection, primary and backup paths in both directions, staged link failure and restoration, missing return backup, remote failure limitation, generated Cisco configuration and ICMP frames. Immediate modeled route recomputation; no real failover timing or IP SLA.

## Practical 33 — Single-Area OSPFv2

Available at `/#/lab/ospf`. Area 0 point-to-point topology, configurable symmetric costs and Hello/dead intervals, passive/disabled adjacency conditions, generated IPv4/OSPF Hello checksums, conceptual router-LSA flooding, component LSDB, Dijkstra SPF, remote LAN route installation and bidirectional ICMP. Converged educational model, no real protocol timers or complete wire-format LSA implementation.

## Practical 34 — OSPF Neighbor and DR/BDR

Available at `/#/lab/ospf-election`. Five-router broadcast Ethernet segment, persistent DR/BDR roles, interface priority and router ID tie-break, late join non-preemption, BDR promotion, neighbor matrix, illustrative neighbor state walkthrough and generated OSPF Hello checksums. Simplified converged election model, not full distributed RFC implementation or real traffic.

## Practical 35 — RIP Fundamentals

Available at `/#/lab/rip`. Synchronous distance-vector rounds, hop count and metric 16, split horizon/poisoned reverse comparison, failure and count-to-infinity, generated RIPv2 UDP/IPv4 packets, dynamic route tables and bidirectional ping. Simplified teaching model rather than full asynchronous RIP timer/state implementation.

## Practical 36 — EIGRP Fundamentals

Available at `/#/lab/eigrp`. Classic composite metric with common bandwidth and configurable WAN delays, matching-AS neighbors, generated Hello packets, successor and feasibility condition, staged link failure with local repair versus conceptual Query/Reply, and bidirectional ICMP. Converged model, not full distributed DUAL or real traffic.

## Practical 37 — First Hop Redundancy

Available at `/#/lab/fhrp`. Two gateways and four clients, HSRP v1/VRRP v2 stable-state election, GLBP conceptual AVG/AVF sharing, virtual IP/MAC and ARP cache, priority/preemption, uplink tracking and staged failure/restoration. Generated ARP/Ethernet/ICMP bytes; FHRP control messages, timers and GLBP state transitions are conceptual, not live protocol implementations.

## Practical 38 — TCP Three-Way Handshake

Available at `/#/lab/tcp-handshake`. Configurable ports and 32-bit initial sequences, SYN/SYN-ACK/ACK states, generated TCP/IP/Ethernet bytes, retransmission and failure scenarios, packet capture and header inspector. Fixed LAN and simplified timers, no live sockets or application data.

## Practical 39 — TCP Reliability and Retransmission

Available at `/#/lab/tcp-reliability`. Byte segmentation, fixed sliding window, cumulative ACK, out-of-order buffering, exact reassembly, duplicate suppression, three-duplicate-ACK fast retransmit and illustrative RTO, generated TCP/IPv4/Ethernet frames. No full congestion control or live sockets.

## Practical 40 — TCP Connection Termination

Available at `/#/lab/tcp-termination`. Client/server active close, FIN/ACK, half-close remaining data, simultaneous close, lost FIN and final ACK, TIME_WAIT and RST abort. Generated TCP/IPv4/Ethernet frames and state snapshots; illustrative timers and no live sockets.

## Practical 41 — UDP Communication

Available at `/#/lab/udp`. Connectionless datagrams, configurable ports and payload, generated UDP/IPv4/Ethernet headers, checksum validation and optional IPv4 zero checksum, loss/reorder/duplicate/corruption, ICMP port unreachable and TCP comparison. Synthetic LAN only; no live sockets.

## Practical 42 — DNS Resolution

Available at `/#/lab/dns`. Synthetic DNS hierarchy, recursive/iterative exchanges, A/AAAA/CNAME, referrals, positive and negative cache TTL, NXDOMAIN/NODATA/SERVFAIL, actual uncompressed DNS and UDP/IPv4 message bytes. No live DNS queries or DNSSEC.

## Practical 43 — DHCP DORA Process

Available at `/#/lab/dhcp`. Five clients, sequential DORA, configurable pool and lease time, address exhaustion, renewal/rebinding, release, expiry, server outage and NAK. Generated DHCP/UDP/IPv4/Ethernet messages; simulated single LAN and manual lease timers.

## Practical 44 — HTTP Request and Response

Available at `/#/lab/http`. GET, HEAD and POST, synthetic HTML/JSON resources, HTTP status and headers, UTF-8 Content-Length, TCP segmentation and acknowledgment, connection refused and application timeout, actual generated HTTP/TCP/IPv4/Ethernet bytes. No real requests or persistent enrollment.

## Practical 45 — HTTPS and TLS

Available at `/#/lab/tls`. TLS 1.3 conceptual handshake and certificate failure scenarios, independent browser Web Crypto ECDH/HKDF/AES-GCM demonstration with real authentication rejection, HTTP cleartext comparison and TCP capture. No actual TLS session, X.509 chain validation or TLS record encoding.

## Practical 46 — NAT and PAT

Available at `/#/lab/nat`. Static, dynamic and PAT mappings, multiple clients, address/port exhaustion, timeout and reverse translation, generated IPv4/UDP/Ethernet frames, Cisco reference. Simplified endpoint-independent UDP model, not a firewall or live router.

## Practical 47 — NTP Synchronization

Available at `/#/lab/ntp`. Four timestamps, offset and delay calculation, asymmetric path bias, stratum, failure scenarios, generated NTP/UDP/IPv4/Ethernet headers. Single-sample simulation, no real clock changes.

## Practical 48 — SNMP Monitoring

Available at `/#/lab/snmp`. Manager and three agents, modeled MIB, GET/GETNEXT/SET/RESPONSE, WALK and linkUp/linkDown SNMPv2-Trap, access/timeout scenarios, generated ASN.1 BER/UDP/IPv4/Ethernet bytes. Synthetic read/write permissions and separate management LAN. No live SNMP or device changes; SNMPv3 recommended for production.

## Practical 49 — Syslog Messages

Available at `/#/lab/syslog`. Three devices, centralized log collector, RFC 5424 subset over UDP 514, facility/severity/PRI, device and arrival timestamps, source threshold, collector filters, local retention and packet loss. Generated UDP/IPv4/Ethernet bytes. Synthetic events and memory-only storage.

## Practical 50 — SSH Remote Administration

Available at `/#/lab/ssh`. Conceptual SSHv2 host key validation, authentication and channel setup; generated TCP setup and identification banners, simplified Telnet comparison and read-only router terminal. No actual SSH cryptography or remote access.

## Practical 51 — FTP and TFTP

Available at `/#/lab/ftp`. Active/passive FTP control and data channels, upload/download, TFTP RRQ/WRQ/DATA/ACK, 512-byte blocks, zero-length EOF, simulated loss and errors, generated packet bytes and file integrity. No live sockets or real credentials.

## Practical 52 — Wireless Access Point and Clients

Available at `/#/lab/wireless`. Three wireless clients, open-system discovery and association, illustrative RSSI and capacity, 802.11 management/data frame generation, Ethernet bridging and packet capture. No real radio or WPA implementation.

## Practical 53 — Wi-Fi Channels and Interference

Available at `/#/lab/wifi-channels`. Three APs, 2.4/5 GHz channel selection, schematic 20 MHz spectrum, contention/overlap load, illustrative service units and channel recommendations. No actual RF measurement.

## Practical 54 — WPA2/WPA3 Authentication

Available at `/#/lab/wifi-security`. Conceptual open/WPA2-Personal/WPA3-Personal state machine, SAE and four-way handshake, PMF capability, failure and retransmission, protected data forwarding. No real cryptography or radio traffic.

## Practical 55 — Wireless LAN Controller

Available at `/#/lab/wlc`. Three lightweight APs, CAPWAP discovery/join and centralized profile updates, two clients, modeled roaming and central switching, outage and trust failure. Conceptual protocol simulation only.

## Practical 56 — Standard and Extended ACLs

Available at `/#/lab/acl`. Editable ordered IPv4 rules, wildcard masks, protocol and destination port filters, inbound/outbound attachment, implicit deny, simulated forwarding and IOS-style reference. No live router or packet encoding.

## Practical 57 — Stateful Firewall

Available at `/#/lab/firewall`. LAN/WAN/DMZ policies, simplified TCP and UDP connection tracking, timeout, stateful/stateless comparison and 3D packet decisions. Educational model; no actual firewall changes.

## Practical 58 — DHCP Snooping

Available at `/#/lab/dhcp-snooping`. Defensive DHCP offer filtering, trusted/untrusted ports, VLAN-specific protection, client leases and snooping bindings, expiration, generated DHCP/UDP/IPv4/Ethernet messages. No live network.

## Practical 59 — Dynamic ARP Inspection

Available at `/#/lab/dai`. Defensive synthetic ARP validation, trusted ports, IP/MAC/VLAN/port binding checks, expiration and refresh, generated ARP frames and inspection timeline. No real network traffic.

## Practical 60 — VPN and IPsec Tunneling

Available at `/#/lab/ipsec`. Conceptual site-to-site IKEv2, ESP tunnel mode, traffic selectors, directional SAs, NAT traversal, authentication and proposal failures, integrity and anti-replay decisions. No real cryptography or connections.

## Practical 61 — AAA and RADIUS

Available at `/#/lab/radius`. Conceptual 802.1X/EAP, RADIUS access messages, role/VLAN authorization, two clients, accounting Start/Interim/Stop and server/secret failures. No real credentials or protocol traffic.

## Practical 62 — REST APIs and JSON

Available at `/#/lab/rest-api`. Local REST-style mock inventory with GET, POST, PUT, PATCH, DELETE, JSON validation, role checks, status codes, request history and 3D request/response animation. No live API or device access.

## Practical 63 — Network Configuration Automation

Available at `/#/lab/automation`. Offline template rendering, four-device inventory, dry-run, access pre-checks, modeled deployment, backup, rollback, verification and partial batch behavior. No real device access or Python execution.

## Practical 64 — Controller-Based Networking (SDN)

Available at `/#/lab/sdn`. Conceptual northbound/southbound control, reactive flow installation, flow hits, alternate paths, link and controller outages, idle expiry and policy updates. No real OpenFlow or network traffic.

## Practical 65 — QoS and Traffic Queuing

Available at `/#/lab/qos`. Deterministic equal-size packet simulation, DSCP classes, shared tail-drop buffer, FIFO/strict priority/weighted round robin, queue occupancy, delay and loss comparison. No real traffic or measured network performance.

## Practical 66 — Wrong IP or Subnet Troubleshooting

Available at `/#/lab/ip-troubleshooting`. Editable IPv4 addresses/prefixes, duplicate and invalid host checks, directional subnet decisions, simulated ARP/ICMP, Windows diagnostic reference and fault correction. No live network.

## Practical 67 — Missing Default Gateway Troubleshooting

Available at `/#/lab/gateway-troubleshooting`. Two LANs, local versus routed ping, editable gateways, router interface faults, directional ARP and ICMP forwarding, return-path diagnostics. No live network.

## Practical 68 — VLAN and Trunk Mismatch Troubleshooting

Available at `/#/lab/vlan-troubleshooting`. Editable access VLANs, trunk modes, allowed lists, native VLANs, link failures, directional frame classification and simulated connectivity tests. No live switch access.

## Practical 69 — Routing and OSPF Troubleshooting

Available at `/#/lab/ospf-troubleshooting`. Three-router single-area model, editable OSPF interface settings, adjacency diagnostics, shortest paths, LAN routing tables, missing advertisements and bidirectional ping. No live OSPF or CLI execution.

## Practical 70 — DNS and DHCP Troubleshooting

Available at `/#/lab/dns-dhcp-troubleshooting`. Synthetic DHCP acquisition and renewal, APIPA, pool exhaustion, DNS configuration, positive cache, NXDOMAIN, timeout, direct IP and name-based connectivity diagnostics. No live network.

## Practical 71 — Packet Capture and Analysis

Available at `/#/lab/packet-capture`. Generated ARP, IPv4, ICMP, UDP/DNS and TCP/HTTP frames, protocol display filters, decoded header fields, HEX/ASCII highlighting, checksum and FCS validation, 3D forwarding and a synthetic corrupted-frame scenario. No live capture.

## Practical 72 — Complete Campus Network Challenge

Available at `/#/lab/campus-challenge`. Final capstone with ten editable configuration objectives, eight verification tests, campus topology, guided packet paths and score. All 72 catalogue practicals now have implemented routes. Simulated educational network only.
