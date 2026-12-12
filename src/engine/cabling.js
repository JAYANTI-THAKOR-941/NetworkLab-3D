export const wires={
 WG:{name:'White / Green',color:'#f5f5ef',stripe:'#398746',pair:'green'},
 G:{name:'Green',color:'#398746',pair:'green'},
 WO:{name:'White / Orange',color:'#f5f5ef',stripe:'#e88a29',pair:'orange'},
 O:{name:'Orange',color:'#e88a29',pair:'orange'},
 B:{name:'Blue',color:'#3279c2',pair:'blue'},
 WB:{name:'White / Blue',color:'#f5f5ef',stripe:'#3279c2',pair:'blue'},
 WBr:{name:'White / Brown',color:'#f5f5ef',stripe:'#805334',pair:'brown'},
 Br:{name:'Brown',color:'#805334',pair:'brown'}
};
export const standards={A:['WG','G','WO','B','WB','O','WBr','Br'],B:['WO','O','WG','B','WB','G','WBr','Br']};
export const tasks={AA:{name:'Straight-through A–A',a:'A',b:'A'},BB:{name:'Straight-through B–B',a:'B',b:'B'},AB:{name:'Crossover A–B (10/100 Mbps)',a:'A',b:'B'}};
export const workSteps=[
 {title:'Strip outer jacket',detail:'Cable jacket ko carefully strip karo. Individual conductor insulation ko damage mat karo.'},
 {title:'Separate four twisted pairs',detail:'Orange, green, blue aur brown pairs identify karo. Untwist only as much as needed; follow connector instructions.'},
 {title:'Arrange eight conductors',detail:'Selected T568 standard ke pin order ke according wires arrange karo. White-striped aur solid wires alag identify karo.'},
 {title:'Trim evenly',detail:'Conductors ko straight aur equal length trim karo. Connector ke instructions ke according jacket position maintain karo.'},
 {title:'Insert into 8P8C plug',detail:'Contacts up, cable entry toward you; pin 1 left. Har wire apne channel ke end tak reach kare aur jacket strain relief ke andar ho.'},
 {title:'Crimp connector',detail:'Compatible crimping tool se contacts aur jacket retention secure karo. Cable disconnected honi chahiye.'}
];
export const initialOrder=['B','WG','Br','WO','G','WB','O','WBr'];
export function identify(order){return Object.entries(standards).find(([,s])=>s.every((w,i)=>w===order[i]))?.[0]||'Custom';}
export function wireMap(a,b,{open=0,short=0}={}){
 if([a,b].some(x=>x.length!==8||new Set(x).size!==8||x.some(w=>!wires[w])))throw Error('Each end must have eight distinct valid wires');
 const map=a.map(w=>b.indexOf(w)+1),rows=map.map((pin,i)=>({pin:i+1,remote:open===i+1?[]:[pin],status:open===i+1?'OPEN':'OK'}));
 if(short>=1&&short<8){const x=rows[short-1],y=rows[short],connected=[...new Set([...x.remote,...y.remote])].sort((a,b)=>a-b);x.remote=connected;y.remote=connected;x.status=y.status='SHORT';}
 return rows;
}
export function cableReport(a,b,task='BB',faults={}){
 const t=tasks[task];if(!t)throw Error('Unknown task');
 const rows=wireMap(a,b,faults),expected=standards[t.a].map(w=>standards[t.b].indexOf(w)+1);
 const continuity=rows.every(r=>r.status==='OK'&&r.remote.length===1);
 const mapping=rows.every((r,i)=>r.remote.length===1&&r.remote[0]===expected[i]);
 const pairPins=[[0,1],[2,5],[3,4],[6,7]];
 const paired=order=>pairPins.every(([x,y])=>wires[order[x]].pair===wires[order[y]].pair);
 const splitPair=!paired(a)||!paired(b),correctEnds=identify(a)===t.a&&identify(b)===t.b;
 const actual=continuity&&rows.every((r,i)=>r.remote[0]===i+1)?'Straight pin map':continuity&&rows.every((r,i)=>r.remote[0]===[3,6,1,4,5,2,7,8][i])?'10/100 crossover pin map':'Other / faulted map';
 return {rows,expected,continuity,mapping,splitPair,correctEnds,actual,pass:continuity&&mapping&&correctEnds&&!splitPair};
}
