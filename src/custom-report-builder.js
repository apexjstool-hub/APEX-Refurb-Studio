'use strict';
(function(root,factory){const v=factory();if(typeof module==='object'&&module.exports)module.exports=v;else root.ApexCustomReports=v;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const str=v=>v==null?'':String(v),key=v=>str(v).trim().toLowerCase();
 const text=v=>typeof v==='object'?'':str(v);
 const full=a=>[a.manufacturer,a.model].filter(Boolean).join(' ');
 const parts=j=>Array.isArray(j?.parts)?j.parts.filter(p=>p?.name&&key(p.name)!=='smart key'):[];
 const amount=p=>{const v=p.cost??p.unitCost;return v==null||v===''||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);};
 const qty=p=>{const n=Number(p.qty??p.quantity??1);return Number.isFinite(n)&&n>0?n:1;};
 const money=p=>amount(p)===null?'Not recorded':'£'+amount(p).toFixed(2);
 const total=j=>{const ps=parts(j);if(!j||ps.some(p=>amount(p)===null))return '';return '£'+ps.reduce((sum,p)=>sum+amount(p)*qty(p),0).toFixed(2);};
 const columns=[
 ['id','Asset ID',a=>a.id],['device','Make / Model',full],['serial','Serial Number',a=>a.serial],['cpu','Processor',a=>a.processor],['ram','RAM',a=>a.ram],['storage','Storage',a=>a.storage],['condition','Condition',a=>a.condition],['grade','Grade',a=>a.grade],['status','Inventory Status',a=>a.status],['location','Location',a=>a.location],['pallet','Pallet',a=>a.pallet],['stage','Repair Stage',(a,s)=>s?.stage],['partsStatus','Parts Status',(a,s)=>s?.partsStatus],['respray','Respray Status',(a,s)=>s?.resprayStatus],['engineer','Technician',(a,s)=>s?.technician],['parts','Recorded Parts',(a,s,j)=>parts(j).map(p=>p.name+' × '+qty(p)).join('\n')],['cost','Recorded Unit Costs',(a,s,j)=>parts(j).map(p=>p.name+': '+money(p)).join('\n')],['total','Recorded Parts Total',(a,s,j)=>total(j)],['refurb','Refurb Notes',a=>a.refurbNotes],['notes','Engineer Notes',a=>a.engineerNotes],['created','Created',a=>a.createdAt],['updated','Last Updated',a=>a.updatedAt],['scope','Inventory Scope',(a,s,j,archive)=>archive?'Completed QA':'Active']];
 const byId=new Map(columns.map(c=>[c[0],c]));
 const defaults=['id','device','serial','location','pallet','stage','partsStatus','respray','parts','cost','refurb'];
 function config(v={}){const ids=Array.isArray(v.columns)?[...new Set(v.columns.filter(c=>byId.has(c)))]:defaults.slice();return {columns:ids,scope:['active','archive','all'].includes(v.scope)?v.scope:'active',search:str(v.search).slice(0,200),location:str(v.location),pallet:str(v.pallet),stage:str(v.stage),from:str(v.from),to:str(v.to)};}
 function build(active,archived,wf,index,options){
  const c=config(options),seen=new Set(),rows=[],cols=c.columns.map(id=>byId.get(id));let count=0;
  const start=c.from?Date.parse(c.from+'T00:00:00Z'):null,end=c.to?Date.parse(c.to+'T23:59:59.999Z'):null;
  const all=[...(c.scope==='archive'?[]:(active||[]).map(a=>[a,false])),...(c.scope==='active'?[]:(archived||[]).map(a=>[a,true]))];
  for(const [a,archive] of all){if(!a||a.deletedAt||seen.has(a.id))continue;seen.add(a.id);const s=index.get(a.id),j=wf?.jobs?.[a.id],date=Date.parse(a.updatedAt);
   if(c.search&&!key([a.id,full(a),a.serial,a.location,a.pallet].join(' ')).includes(key(c.search)))continue;
   if(c.location&&key(a.location)!==key(c.location)||c.pallet&&key(a.pallet)!==key(c.pallet)||c.stage&&key(s?.stage)!==key(c.stage))continue;
   if(start!==null&&(!Number.isFinite(date)||date<start)||end!==null&&(!Number.isFinite(date)||date>end))continue;
   count++;if(rows.length<30000)rows.push(cols.map(col=>text(col[2](a,s,j,archive))));
  }
  return {headers:cols.map(c=>c[1]),rows,count,truncated:count>30000};
 }
 return Object.freeze({columns:columns.map(([id,label])=>({id,label})),defaults,config,build});
});
