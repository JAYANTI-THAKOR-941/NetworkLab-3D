export const weights=[128,64,32,16,8,4,2,1];
export function parseOctet(value){const s=String(value);return /^\d{1,3}$/.test(s)&&Number(s)<=255?Number(s):null;}
export function toBinary(value){const n=parseOctet(value);if(n===null)throw Error('Octet must be 0–255');return n.toString(2).padStart(8,'0');}
export function toDecimal(bits){if(typeof bits!=='string'||! /^[01]{8}$/.test(bits))throw Error('Enter exactly eight binary digits');return [...bits].reduce((sum,b,i)=>sum+Number(b)*weights[i],0);}
export function parseIPv4(value){if(typeof value!=='string')return null;const parts=value.split('.');if(parts.length!==4)return null;const octets=parts.map(parseOctet);return octets.some(n=>n===null)?null:octets;}
export function toggleBit(octets,octet,bit){if(!Array.isArray(octets)||octets.length!==4||octets.some(n=>parseOctet(n)===null)||!Number.isInteger(octet)||octet<0||octet>3||!Number.isInteger(bit)||bit<0||bit>7)throw Error('Invalid bit index or address');return octets.map((n,i)=>i===octet?n^weights[bit]:Number(n));}
export function divisionSteps(value){let n=parseOctet(value);if(n===null)throw Error('Invalid octet');const steps=[];do{const quotient=Math.floor(n/2),remainder=n%2;steps.push({dividend:n,quotient,remainder});n=quotient;}while(n>0);return steps;}
export function weightedSteps(value){return [...toBinary(value)].map((b,i)=>({bit:Number(b),weight:weights[i],term:Number(b)*weights[i]}));}
export function maskDemo(octets,prefix){if(!Array.isArray(octets)||octets.length!==4||octets.some(n=>parseOctet(n)===null)||!Number.isInteger(prefix)||prefix<0||prefix>32)throw Error('Invalid address or prefix');const mask=Array.from({length:4},(_,i)=>weights.reduce((s,w,j)=>s+(i*8+j<prefix?w:0),0));return {mask,network:octets.map((n,i)=>n&mask[i])};}
export const questions=[
 {type:'decimal',value:192},{type:'binary',value:168},{type:'decimal',value:10},{type:'binary',value:255},{type:'decimal',value:0},{type:'binary',value:128},{type:'decimal',value:73},{type:'binary',value:42},{type:'decimal',value:224},{type:'binary',value:1},{type:'decimal',value:254},{type:'binary',value:85}
];
export function checkAnswer(question,answer){if(!question||!['decimal','binary'].includes(question.type))throw Error('Invalid question');const s=String(answer).trim();return question.type==='decimal'?/^[01]{8}$/.test(s)&&s===toBinary(question.value):parseOctet(s)===question.value;}
