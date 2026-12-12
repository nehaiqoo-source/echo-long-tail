import {createHash, randomBytes} from 'node:crypto';
export function normalize(p) {
  if (!/^[a-z0-9-]{1,100}$/.test(p.asset) || !['gte','lte'].includes(p.operator) || !Number.isSafeInteger(p.targetMicros) || p.targetMicros<=0 || !Number.isSafeInteger(p.deadlineMs) || p.deadlineMs<=0) throw new Error('Invalid prediction');
  return {version:1,asset:p.asset,operator:p.operator,targetMicros:p.targetMicros,deadlineMs:p.deadlineMs,rule:'first-sample-at-or-after-deadline-within-1h',currency:'usd'};
}
export const newSalt=()=>randomBytes(32).toString('hex');
export function commitment(p,salt,owner){if(!/^[a-f0-9]{64}$/.test(salt)||typeof owner!=='string'||!owner)throw new Error('Invalid commitment input');return createHash('sha256').update(JSON.stringify(['echo-v1',owner,normalize(p),salt])).digest('hex');}
export function resolve(p,samples,now=Date.now()){
 const n=normalize(p); if(now<n.deadlineMs)return {status:'pending'};
 const eligible=samples.filter(s=>Array.isArray(s)&&Number.isSafeInteger(s[0])&&s[0]>=n.deadlineMs&&s[0]<=Math.min(now,n.deadlineMs+3600000)&&Number.isFinite(s[1])&&s[1]>0).sort((a,b)=>a[0]-b[0]);
 if(!eligible.length)return {status:now<n.deadlineMs+3600000?'pending':'insufficient_data'};
 const [timestamp,price]=eligible[0]; if(eligible.some(s=>s[0]===timestamp&&s[1]!==price))return {status:'conflicting_data'};
 const micros=Math.round(price*1e6); if(!Number.isSafeInteger(micros)||micros<=0)return {status:'insufficient_data'};
 return {status:(n.operator==='gte'?micros>=n.targetMicros:micros<=n.targetMicros)?'correct':'incorrect',timestamp,priceMicros:micros};
}
