'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ApexBulkRefurbPlan=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const cosmetic=name=>/\b(?:respray|re[ -]?spray|repaint|re[ -]?paint|paint|painting)\b/i.test(String(name||'').replace(/[_–—-]/g,' '));
 function prepare(workflow,assets,rawIds,stage){
  const selected=Array.isArray(rawIds)?rawIds.map(v=>String(v??'').trim().toUpperCase()):[];
  if(!['ordered','received','fitted','resprayComplete'].includes(stage))throw Error('Choose an available parts action.');
  if(!selected.length||selected.length>100||new Set(selected).size!==selected.length)throw Error('Choose 1–100 different laptops.');
  const state=workflow||{},jobs=state.jobs||{},orders=(state.orders||[]).filter(o=>o.status!=='Draft');
  const existing=new Set((assets||[]).filter(a=>!a.deletedAt).map(a=>String(a.id||'').toUpperCase()));
  const eligible=[],invalid=[],lines=[],fingerprint=[];
  for(const id of selected){
   const job=jobs[id],reason=[];
   if(!existing.has(id))reason.push('Asset not in inventory');
   if(!job)reason.push('No refurbishment job');
   if(job&&['Completed','On Hold'].includes(job.status))reason.push('Job is locked');
   const parts=(job?.parts||[]).filter(p=>stage==='resprayComplete'?cosmetic(p.name):!cosmetic(p.name));
   if(job&&!parts.length)reason.push(stage==='resprayComplete'?'No respray tasks required':'No replacement parts required');
   const picked=[];
   for(const part of parts){
    const qty=Number(part.qty)||0,received=Number(part.received)||0,fitted=Number(part.fitted)||0;
    const pending=orders.flatMap(o=>o.lines||[]).filter(l=>l.assetId===id&&l.partId===part.id).reduce((n,l)=>n+Math.max(0,Number(l.qty)-Number(l.received)),0);
    if(!Number.isSafeInteger(qty)||qty<1||received<0||fitted<0||fitted>received||received>qty){reason.push('Invalid part quantities');continue;}
    let amount=0;
    if(stage==='resprayComplete')amount=Math.max(0,qty-fitted);
    if(stage==='ordered')amount=Math.max(0,qty-received-pending);
    if(stage==='received'){amount=Math.max(0,qty-received);if(amount>pending)reason.push('Some replacement parts have not been ordered');}
    if(stage==='fitted'){amount=Math.max(0,qty-fitted);if(received<qty)reason.push('All replacement parts must be received first');}
    fingerprint.push([id,part.id,qty,received,fitted,pending]);
    if(amount>0)picked.push({assetId:id,partId:part.id,name:String(part.name||''),qty:amount});
   }
   if(!picked.length&&!reason.length)reason.push(stage==='resprayComplete'?'Respray already complete':'Nothing outstanding for this action');
   if(reason.length)invalid.push({assetId:id,reason:[...new Set(reason)].join('; ')});
   else{eligible.push(id);lines.push(...picked);}
  }
  if(lines.length>350)throw Error('Choose a smaller batch (maximum 350 part lines).');
  return {stage,eligible,invalid,lines,signature:JSON.stringify([stage,selected,fingerprint])};
 }
 const key=v=>String(v??'').trim().toLowerCase();
 const replacement=name=>!cosmetic(name)&&!/\bsmart[\s_-]*key\b/i.test(String(name||''));
 function palletOrders(workflow,assets,names){
  if(!Array.isArray(names)||!names.length||names.length>100||names.some(n=>typeof n!=='string'||!key(n)))throw Error('Choose 1–100 valid pallets.');
  const wanted=new Set(names.map(key)),members=(assets||[]).filter(a=>!a.deletedAt&&wanted.has(key(a.pallet))).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const state=workflow||{},orders=(state.orders||[]).filter(o=>o.status!=='Draft'),lines=[],skipped=[],fingerprint=[];let alreadyOrdered=0;
  for(const a of members){
   const j=state.jobs?.[a.id],row=[a.id,key(a.pallet),key(a.location),j?.status||'',j?.partsBoard||'',j?.updatedAt||''];
   fingerprint.push(row);
   if(key(a.location)==='completed qa'||!j||['Completed','On Hold'].includes(j.status)){skipped.push(a.id);continue;}
   let picked=0;
   for(const p of (j.parts||[]).filter(p=>replacement(p.name))){
    const qty=Number(p.qty),received=Number(p.received||0),fitted=Number(p.fitted||0);
    const pending=orders.flatMap(o=>o.lines||[]).filter(l=>l.assetId===a.id&&l.partId===p.id).reduce((n,l)=>n+Math.max(0,Number(l.qty)-Number(l.received)),0);
    if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(received)||!Number.isSafeInteger(fitted)||!Number.isSafeInteger(pending)||fitted<0||received<fitted||received>qty||pending<0||pending>qty-received)throw Error('Check invalid part quantities for '+a.id+' before ordering.');
    row.push([p.id,p.name,qty,received,fitted,pending]);alreadyOrdered+=pending;
    const amount=qty-received-pending;
    if(amount>0){lines.push({assetId:a.id,partId:p.id,name:String(p.name||''),qty:amount});picked++;}
   }
   if(!picked)skipped.push(a.id);
  }
  if(lines.length>350)throw Error('Select a smaller batch (maximum 350 outstanding part lines).');
  if(new Set(lines.map(l=>JSON.stringify([l.assetId,l.partId]))).size!==lines.length)throw Error('Duplicate part IDs detected. Review the selected jobs.');
  return {members:members.length,skipped:skipped.length,alreadyOrdered,lines,signature:JSON.stringify([[...wanted].sort(),fingerprint])};
 }
 return {prepare,cosmetic,palletOrders};
});
