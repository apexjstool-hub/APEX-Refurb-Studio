'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ApexPalletOptimise=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const key=v=>String(v??'').trim().toLowerCase();
 const capacity=v=>Number.isInteger(Number(v))&&Number(v)>0&&Number(v)<=10000?Number(v):null;
 function analyse(pallets=[],assets=[],summaries=new Map(),limits={},now=Date.now()){
  const active=assets.filter(a=>a&&!a.deletedAt&&key(a.location)!=='completed qa'),members=new Map();
  for(const a of active){const k=key(a.pallet);if(!members.has(k))members.set(k,[]);members.get(k).push(a);}
  const rows=pallets.filter(p=>p.name&&key(p.storageLocation)!=='completed qa').map(p=>{const devices=members.get(key(p.name))||[],limit=capacity(Object.hasOwn(limits,p.name)?limits[p.name]:null),stages=[...new Set(devices.map(a=>summaries.get(a.id)?.key||'unknown'))];return {name:p.name,location:p.storageLocation||'',devices,limit,stages};});
  const suggestions=[],used=new Set(),sorted=rows.slice().sort((a,b)=>a.devices.length-b.devices.length);
  for(const a of sorted){if(used.has(a.name)||!a.devices.length||!a.limit||!a.location||key(a.location).replace(/\s/g,'')==='microdream'||a.stages.length!==1||['unknown','hold','completed','respray-sent','respray-returned'].includes(a.stages[0]))continue;
   const b=sorted.slice().reverse().find(b=>b!==a&&!used.has(b.name)&&b.devices.length>=a.devices.length&&b.limit&&key(b.location)===key(a.location)&&b.stages.length===1&&b.stages[0]===a.stages[0]&&a.devices.every(d=>key(d.location)===key(b.devices[0]?.location))&&b.devices.every(d=>key(d.location)===key(b.devices[0]?.location))&&a.devices.length+b.devices.length<=b.limit);
   if(b){used.add(a.name);used.add(b.name);suggestions.push({from:a.name,to:b.name,ids:a.devices.map(d=>d.id),total:a.devices.length+b.devices.length,capacity:b.limit});}
  }
  const review=active.filter(a=>{const s=summaries.get(a.id);return s?.sprayOutstanding&&s.resprayStatus==='Awaiting Respray';});
  const qa=active.filter(a=>summaries.get(a.id)?.key==='qc');
  const stale=active.filter(a=>{const t=Date.parse(a.updatedAt);return Number.isFinite(t)&&now-t>=14*86400000;});
  const known=new Set(rows.map(p=>key(p.name))),unassigned=active.filter(a=>!key(a.location)||key(a.location)==='unassigned'||(key(a.pallet)&&!known.has(key(a.pallet))));
  return {rows,suggestions,review,qa,stale,unassigned};
 }
 return Object.freeze({analyse,capacity});
});
