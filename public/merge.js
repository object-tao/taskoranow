import { normalize } from './model.js';
const collections=['tasks','projects','folders','tags','perspectives'];
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const same=(a,b)=>canonical(a)===canonical(b);
export function mergeState(base,local,remote,prefer=''){
 const conflicts=[],out={schemaVersion:3};
 function conflict(path,b,l,r){conflicts.push({path,base:b,local:l,remote:r});return prefer==='remote'?r:l}
 for(const name of collections){const b=new Map((base?.[name]||[]).map(x=>[x.id,x])),l=new Map((local[name]||[]).map(x=>[x.id,x])),r=new Map((remote[name]||[]).map(x=>[x.id,x])),merged=new Map();
  for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){const before=b.get(id),left=l.get(id),right=r.get(id);let value;
   if(same(left,right))value=left;else if(same(before,left))value=right;else if(same(before,right))value=left;
   else if(!left||!right)value=conflict(`${name}/${id}`,before,left,right);
   else{value={id};for(const key of new Set([...Object.keys(before||{}),...Object.keys(left),...Object.keys(right)])){if(key==='id')continue;const bv=before?.[key],lv=left[key],rv=right[key];value[key]=same(lv,rv)?lv:same(bv,lv)?rv:same(bv,rv)?lv:conflict(`${name}/${id}/${key}`,bv,lv,rv);}}
   if(value)merged.set(id,value);
  }
  const baseOrder=[...b.keys()].filter(id=>merged.has(id)),localOrder=[...l.keys()].filter(id=>merged.has(id)),remoteOrder=[...r.keys()].filter(id=>merged.has(id));
  const shared=baseOrder.filter(id=>l.has(id)&&r.has(id));const orderChanged=order=>!same(order.filter(id=>shared.includes(id)),shared);let order=localOrder;
  if(!orderChanged(localOrder)&&orderChanged(remoteOrder))order=remoteOrder;else if(orderChanged(localOrder)&&orderChanged(remoteOrder)&&!same(localOrder.filter(id=>shared.includes(id)),remoteOrder.filter(id=>shared.includes(id))))order=conflict(name+'/order',baseOrder,localOrder,remoteOrder);
  out[name]=[...new Set([...order,...localOrder,...remoteOrder])].map(id=>merged.get(id)).filter(Boolean);
 }
 return {data:normalize(out),conflicts};
}
