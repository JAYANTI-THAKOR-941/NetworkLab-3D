export const classes=['voice','video','data'];
export const marks={voice:46,video:34,data:0};
export const defaults=()=>({mode:'priority',capacity:3,buffer:9,voice:1,video:2,data:3,ticks:8,marking:true});
export const topology={type:'MAN',mode:'qos',nodes:[{id:'V',kind:'phone',label:'Voice call',position:[-7,0,-3]},{id:'M',kind:'laptop',label:'Video stream',position:[-7,0,0]},{id:'D',kind:'pc',label:'Data transfer',position:[-7,0,3]},{id:'S',kind:'switch',label:'Access switch',position:[-3.5,0,0]},{id:'R',kind:'router',label:'QoS edge router',position:[0,0,0]},{id:'I',kind:'router',label:'Bottleneck link',position:[4,0,0]},{id:'T',kind:'server',label:'Remote destination',position:[8,0,0]}],links:[['V','S'],['M','S'],['D','S'],['S','R'],['R','I'],['I','T']].map(([a,b])=>({id:a+'-'+b,a,b})),sites:[]};
const nodes={voice:'V',video:'M',data:'D'};
export function journey(c){
 if(!['fifo','priority','weighted'].includes(c.mode)||![1,2,3,4,6].includes(c.capacity)||![3,6,9,12,18].includes(c.buffer)||![4,8,12].includes(c.ticks)||classes.some(k=>!Number.isInteger(c[k])||c[k]<0||c[k]>5))throw Error('Invalid QoS settings');
 const events=[],queue=[],packets=[],history=[],stats=Object.fromEntries(classes.map(k=>[k,{offered:0,sent:0,dropped:0,delay:0,maxDelay:0}]));
 let tick=0,next=1,cursor=0;
 const schedule=['voice','voice','voice','video','video','data'];
 const copy=x=>JSON.parse(JSON.stringify(x));
 const add=(at,title,detail,fields=[],extra={})=>events.push({kind:'decision',at,title,detail,fields,tick,queue:copy(queue),stats:copy(stats),...extra});
 function select(){if(c.mode==='fifo'||!c.marking)return 0;if(c.mode==='priority'){for(const k of classes){const i=queue.findIndex(p=>p.class===k);if(i>=0)return i;}}for(let n=0;n<schedule.length;n++){const k=schedule[cursor];cursor=(cursor+1)%schedule.length;const i=queue.findIndex(p=>p.class===k);if(i>=0)return i;}return 0;}
 add('R','Configure QoS policy','Equal-size packet model; DSCP classifies traffic for the selected local scheduling policy.',[['Mode',c.mode],['Capacity',c.capacity+' packets/tick'],['Buffer',c.buffer+' packets']],{label:'POLICY'});
 for(tick=0;tick<c.ticks||queue.length;tick++){
  if(tick<c.ticks){
   for(const k of ['data','video','voice']){
    if(!c[k])continue;
    add(nodes[k],'Traffic arrival · '+k,'Source produces a deterministic burst of equal-size packets.',[['Offered packets',c[k]],['DSCP',c.marking?marks[k]:0]],{kind:'link',to:'S',edge:nodes[k]+'-S',label:k.toUpperCase()});
    add('S','Forward '+k+' burst','Switch forwards offered traffic to edge router.',[],{kind:'link',to:'R',edge:'S-R',label:k.toUpperCase()});
    for(let n=0;n<c[k];n++){const p={id:next++,class:k,dscp:c.marking?marks[k]:0,arrival:tick};stats[k].offered++;packets.push(p);
     if(queue.length>=c.buffer){stats[k].dropped++;p.result='dropped';add('R','Tail drop · '+k,'Shared buffer full; even marked traffic can be dropped before scheduling.',[['Packet',p.id]],{kind:'error',label:'DROP'});}
     else{queue.push(p);add('R','Classify and enqueue · '+k,'Packet waits for available output capacity.',[['Packet',p.id],['DSCP',p.dscp]],{label:'QUEUE'});}
    }
   }
  }
  for(let n=0;n<c.capacity&&queue.length;n++){const p=queue.splice(select(),1)[0],d=tick-p.arrival;stats[p.class].sent++;stats[p.class].delay+=d;stats[p.class].maxDelay=Math.max(stats[p.class].maxDelay,d);p.result='sent';p.delay=d;
   add('R','Schedule packet '+p.id,'Output scheduler selects queued packet.',[['Class',p.class],['Queue delay',d+' ticks']],{kind:'link',to:'I',edge:'R-I',label:p.class.toUpperCase()});
   add('I','Deliver packet '+p.id,'Packet traverses bottleneck toward destination.',[],{kind:'link',to:'T',edge:'I-T',label:p.class.toUpperCase()});
  }
  history.push({tick,queued:queue.length,...Object.fromEntries(classes.map(k=>[k,queue.filter(p=>p.class===k).length]))});
 }
 add('T','Simulation complete','All admitted packets drained. Compare offered, sent, dropped and queue delays.',[],{kind:'delivered',label:'RESULT'});
 return {events,stats,packets,history};
}
