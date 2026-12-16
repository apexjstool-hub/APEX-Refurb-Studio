'use strict';
(function (root, factory) {
 const node=typeof module==='object'&&module.exports;
 const api=factory(node?require('./repair-work-type'):root.ApexRepairWork);
 if(node)module.exports=api;else root.ApexMicrodreamDispatch=api;
})(globalThis,function ({isCosmetic,isReplacement,bundledKeyboard}) {
 const active=row=>['Dispatched','Returned','Partially returned'].includes(row.status);
 const same=(a,b)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
 const types=['confirmMicrodreamDispatch','returnMicrodreamAssets','inspectMicrodreamAssets','recordMicrodreamCost','renameMicrodreamReference','undoMicrodreamDispatch'];
 const matchesReference=(row,name)=>[row.reference,...(row.referenceAliases||[])].some(value=>same(value,name))||same(row.palletName,'REF:'+name);
 function excluded(state,asset,draftId){
  if(!asset||asset.deletedAt)return 'Asset unavailable';
  const id=asset.id;
  if((state.resprayAssignments||[]).some(r=>r.id!==draftId&&r.assetIds.includes(id))||
     (state.resprayPallets||[]).some(r=>active(r)&&r.manifest.some(m=>m.assetId===id&&!m.inspectedAt)))
   return 'Already assigned to Microdream';
  const job=state.jobs[id],parts=job?.parts;
  if(!parts?.length||parts.some(p=>!p.name?.trim()||!Number.isInteger(p.qty)||p.qty<1||!Number.isInteger(p.fitted)||p.fitted<0||p.fitted>p.qty))
   return 'Refurbishment requirements unknown';
  const cosmetics=parts.filter(p=>isCosmetic(p.name));
  if(!cosmetics.length)return 'No respray required';
  if(!cosmetics.some(p=>p.fitted<p.qty))return 'Respray already complete';
  if(['Completed','On Hold'].includes(job.status))return 'Refurbishment closed or on hold';
  if(parts.some(p=>(isReplacement(p.name)||bundledKeyboard(p.name))&&p.fitted<p.qty))return 'Replacement parts still outstanding';
  if(!asset.model?.trim())return 'Model missing for paperwork';
  return '';
 }
 function draftManifest(state,items,id){
  const draft=state.resprayAssignments.find(r=>r.id===id&&r.palletName.startsWith('REF:'));
  if(!draft?.assetIds.length)throw Error('Refresh the reference and select a draft with devices.');
  const byId=new Map(items.map(a=>[a.id,a]));
  const manifest=draft.assetIds.map(assetId=>{
   const a=byId.get(assetId);
   if(!a||a.deletedAt)throw Error(assetId+': device unavailable. Refresh the reference.');
   const parts=(state.jobs?.[assetId]?.parts||[]).filter(p=>isCosmetic(p.name)&&p.fitted<p.qty).map(p=>({name:p.name}));
   return {assetId,manufacturer:a.manufacturer,model:a.model,serial:a.serial,productType:a.productType||a.category,originalPallet:a.pallet,parts};
  });
  return {id,reference:draft.reference,palletName:draft.palletName,manifest};
 }
 function apply(db,command,by='Administrator'){
  const state=structuredClone(db.operations);
  const {type}=command;
  const reference=String(command.reference??'').trim();
  const now=new Date().toISOString();
  try{
   const manifestRows=state.resprayPallets;
   let record=manifestRows.find(r=>r.dispatchVersion===2&&r.id===command.dispatchId);
   if(type==='renameMicrodreamReference'){
    const draft=state.resprayAssignments.find(r=>r.palletName.startsWith('REF:')&&r.id===command.assignmentId);
    record=record||draft;
    if(!record||record.updatedAt!==command.expectedUpdatedAt)throw Error('Reference changed. Refresh and retry.');
    if(!/^[-A-Za-z0-9/._ ]{1,75}$/.test(reference))throw Error('Enter a valid Microdream reference.');
    if([...manifestRows,...state.resprayAssignments].some(r=>r!==record&&matchesReference(r,reference)))throw Error('This reference already exists.');
    const old=record.reference;
    if(old!==reference)record.referenceAliases=[...new Set([...(record.referenceAliases||[]),old])];
    record.reference=reference;record.palletName='REF:'+reference;record.updatedAt=now;
    if(!draft)record.events.push({type,at:now,by,assetIds:[],destination:'',previousReference:old,reference});
    db.operations=state;
    return {ok:true,workflow:state,dispatch:draft?undefined:record,assignment:draft?record:undefined};
   }
   if(type==='undoMicrodreamDispatch'){
    if(!record||record.updatedAt!==command.expectedUpdatedAt)throw Error('Dispatch changed. Refresh and retry.');
    if(record.status!=='Dispatched'||record.manifest.some(m=>m.returnedAt||m.inspectedAt))throw Error('Undo is only available before any devices are returned.');
    if(state.resprayAssignments.some(r=>matchesReference(r,record.reference)))throw Error('An existing preparing reference conflicts with this dispatch.');
    const assets=record.manifest.map(m=>{
     const asset=db.items.find(a=>a.id===m.assetId&&!a.deletedAt);
     if(!asset||!same(asset.location,'Microdream')||!same(asset.pallet,m.originalPallet))
      throw Error(m.assetId+' moved or changed pallet after dispatch. Refresh and review its inventory record.');
     return asset;
    });
    const assetIds=record.manifest.map(m=>m.assetId);
    const assignment={id:record.id,palletName:record.palletName,reference:record.reference,
     referenceAliases:record.referenceAliases||[],assetIds,sourcePallets:[...new Set(record.manifest.map(m=>m.originalPallet).filter(Boolean))],
     updatedAt:now,updatedBy:by,costPence:record.costPence,
     dispatchEvents:[...record.events,{type,at:now,by,assetIds,destination:''}]};
    assets.forEach((asset,i)=>{
     asset.location=record.manifest[i].previousLocation||'Unassigned';asset.updatedAt=now;
     asset.history=[...(asset.history||[]),{id:require('node:crypto').randomUUID(),type,detail:record.reference,at:now,by}];
    });
    state.resprayPallets=manifestRows.filter(r=>r!==record);
    state.resprayAssignments.unshift(assignment);
    db.operations=state;
    return {ok:true,assignment,workflow:state};
   }
   if(type==='recordMicrodreamCost'){
    if(!record||record.updatedAt!==command.expectedUpdatedAt)throw Error('Dispatch changed. Refresh and retry.');
    if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(String(command.cost)))throw Error('Enter a valid GBP amount.');
    record.costPence=Math.round(Number(command.cost)*100);
   }else{
    const ids=command.assetIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>300||new Set(ids).size!==ids.length)throw Error('Choose 1–300 different assets.');
    const assets=ids.map(id=>db.items.find(a=>a.id===id&&!a.deletedAt));
    if(assets.some(a=>!a))throw Error('An asset is unavailable. Refresh and review the selection.');
    if(type==='confirmMicrodreamDispatch'){
     if(!/^[-A-Za-z0-9/._ ]{1,75}$/.test(reference))throw Error('Enter a valid Microdream reference.');
     if(manifestRows.some(r=>matchesReference(r,reference)))throw Error('This reference already exists.');
     const draft=state.resprayAssignments.find(r=>same(r.palletName,'REF:'+reference));
     if(command.expectedAssignmentId!==undefined&&(!draft||draft.id!==command.expectedAssignmentId||
        draft.updatedAt!==command.expectedUpdatedAt||draft.assetIds.length!==ids.length||draft.assetIds.some((id,i)=>id!==ids[i])))
      throw Error('Reference changed. Refresh before dispatching.');
     for(const asset of assets){
      const reason=excluded(state,asset,draft?.id);
      if(reason)throw Error(asset.id+': '+reason);
     }
     const manifest=assets.map(a=>({
      assetId:a.id,originalPallet:a.pallet,previousLocation:a.location,
      manufacturer:a.manufacturer,model:a.model,serial:a.serial,productType:a.productType||a.category,
      parts:state.jobs[a.id].parts.filter(p=>isCosmetic(p.name)&&p.fitted<p.qty).map(p=>({partId:p.id,name:p.name,qty:p.qty}))
     }));
     record={id:require('node:crypto').randomUUID(),palletName:'REF:'+reference,reference,dispatchVersion:2,
      referenceAliases:draft?.referenceAliases||[],status:'Dispatched',dispatchedAt:now,dispatchedBy:by,manifest,costPence:draft?.costPence,events:draft?.dispatchEvents||[]};
     manifestRows.unshift(record);
     if(draft){
      draft.assetIds=draft.assetIds.filter(id=>!ids.includes(id));
      draft.sourcePallets=[...new Set(db.items.filter(a=>draft.assetIds.includes(a.id)).map(a=>a.pallet).filter(Boolean))];
      if(!draft.assetIds.length)state.resprayAssignments=state.resprayAssignments.filter(r=>r!==draft);
     }
    }else{
     if(!record||record.updatedAt!==command.expectedUpdatedAt)throw Error('Dispatch changed. Refresh and retry.');
     if(type==='inspectMicrodreamAssets'&&command.confirmChecked!==true)throw Error('Confirm the respray inspection first.');
     for(const asset of assets){
      const row=record.manifest.find(m=>m.assetId===asset.id);
      if(!row)throw Error(asset.id+' is outside this dispatch.');
      if(type==='returnMicrodreamAssets'){
       if(row.returnedAt)throw Error(asset.id+' is already returned.');
       if(command.destination&&!db.locations.includes(command.destination))throw Error('Choose a saved destination.');
       row.returnedAt=now;row.destination=command.destination||row.previousLocation||'Unassigned';
      }else if(type==='inspectMicrodreamAssets'){
       if(!row.returnedAt||row.inspectedAt)throw Error(asset.id+' must be returned and awaiting inspection.');
       const job=state.jobs[asset.id];
       for(const task of row.parts){
        const part=job?.parts.find(p=>p.id===task.partId);
        if(!part||!isCosmetic(part.name)||part.qty!==task.qty)throw Error('Respray requirement changed for '+asset.id);
        require('./refurb-workflow').completeDispatchedRespray(state,job,part,asset.id,now,by);
       }
       row.inspectedAt=now;
      }else throw Error('Invalid Microdream action.');
     }
     record.status=record.manifest.every(m=>m.inspectedAt)?'Completed':record.manifest.every(m=>m.returnedAt)?'Returned':'Partially returned';
    }
    for(const asset of assets){
     const row=record.manifest.find(m=>m.assetId===asset.id);
     if(type==='confirmMicrodreamDispatch')asset.location='Microdream';
     if(type==='returnMicrodreamAssets')asset.location=row.destination;
     asset.updatedAt=now;
     asset.history=[...(asset.history||[]),{id:require('node:crypto').randomUUID(),type,detail:reference||record.reference,at:now,by}];
    }
   }
   record.updatedAt=now;
   record.events.push({type,at:now,by,assetIds:command.assetIds||[],destination:command.destination||'',costPence:record.costPence});
   db.operations=state;
   return {ok:true,dispatch:record,workflow:state};
  }catch(e){return {ok:false,error:e.message};}
 }
 return {draftManifest,same,active,matchesReference,excluded,types,apply};
});
