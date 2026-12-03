'use strict';
const docs=require('./microdream-documents'),{randomUUID,createHash}=require('node:crypto');
const key=v=>String(v||'').trim().toLowerCase();
function reference(v){const value=String(v??'').trim();if(value.length>100||/[\x00-\x1f\x7f]/.test(value))throw Error('Job Ref must be one line of 100 characters or fewer.');return value;}
function prepare(data,input){
 if(input.referenceName){
  const state=data.workflow, name='REF:'+input.referenceName;
  const draft=state?.resprayAssignments?.find(r=>key(r.palletName)===key(name));
  const sent=state?.resprayPallets?.find(r=>r.dispatchVersion===2&&key(r.palletName)===key(name));
  if(!draft&&!sent)throw Error('Open an existing Microdream reference.');
  const source=sent||{...draft,manifest:draft.assetIds.map(id=>{
   const asset=data.items.find(a=>a.id===id);
   const reason=require('./microdream-dispatch').excluded(state,asset,draft.id);
   if(reason)throw Error(id+': '+reason+'. Remove it from the reference before generating paperwork.');
   return {...asset,assetId:id,originalPallet:asset.pallet};
  })};
  const normalized={...source,manifest:[...source.manifest].sort((a,b)=>a.assetId.localeCompare(b.assetId,'en-GB',{numeric:true}))};
  const document=docs.forDispatch(normalized),at=new Date().toISOString();
  const requestKey='reference:'+createHash('sha256').update(document.fingerprint+'|'+document.jobRef).digest('hex');
  return [{id:randomUUID(),requestKey,palletName:source.palletName,palletCreatedAt:'',createdAt:at,updatedAt:at,
   revision:1,document,assetIds:source.manifest.map(m=>m.assetId)}];
 }
 if(!/^[a-f0-9-]{36}$/i.test(input.requestId||''))throw Error('Reopen Create purchase order before trying again.');
 docs.select(data,input); // Validate the entire selection before preparing any reports.
 const names=[...new Set(input.palletNames.map(key))];
 return names.map(name=>{const pallet=data.pallets.find(p=>key(p.name)===name),document=docs.select(data,{palletNames:[pallet.name],jobRef:reference(input.jobRef||(data.resprayAssignments||[]).find(x=>key(x.palletName)===name)?.reference||'')}),at=new Date().toISOString();
 return {id:randomUUID(),requestKey:input.requestId+':'+name,palletName:pallet.name,palletCreatedAt:pallet.createdAt||'',createdAt:at,updatedAt:at,revision:1,document,assetIds:(data.resprayAssignments||[]).find(x=>key(x.palletName)===name)?.assetIds||data.items.filter(a=>!a.deletedAt&&key(a.pallet)===name).map(a=>a.id)};});
}
function matches(report,pallet){return report.palletCreatedAt&&pallet.createdAt?report.palletCreatedAt===pallet.createdAt:key(report.palletName)===key(pallet.name);}
function apply(db,input){
 try{
 const reports=Array.isArray(db.microdreamReports)?db.microdreamReports:[];
 if(input.action==='create'){
  const next=prepare({items:db.items,workflow:db.operations,pallets:require('./pallet-management').listPallets(db),resprayAssignments:db.operations?.resprayAssignments||[]},input),saved=next.map(r=>reports.find(x=>x.requestKey===r.requestKey)||r);
  db.microdreamReports=[...reports,...saved.filter(r=>!reports.some(x=>x.id===r.id))];return {ok:true,reports:saved};
 }
 if(input.action==='list')return {ok:true,reports:reports.filter(r=>matches(r,input.pallet||{})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
 const report=reports.find(r=>r.id===input.id);if(!report)throw Error('Saved report not found.');
 if(input.action==='get')return {ok:true,report};
 if(input.action!=='update')throw Error('Invalid report action.');
 if(report.revision!==input.expectedRevision)throw Error('This report was updated elsewhere. Reopen View report before saving.');
 const document=input.edits!==undefined?docs.applyEdits(report.document,input.edits):{...report.document,jobRef:reference(input.jobRef)},updated={...report,document,revision:report.revision+1,updatedAt:new Date().toISOString()};
 db.microdreamReports=reports.map(r=>r.id===updated.id?updated:r);return {ok:true,report:updated};
 }catch(e){return {ok:false,error:e.message};}
}
module.exports={prepare,apply,matches,reference};

