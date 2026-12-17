'use strict';
/* APEX Refurb Management — renderer, sharing the authenticated IPC bridge from the inventory desktop app. */
(function(){
const stages=['Received','Inspected','Awaiting Parts','Awaiting Respray','Ready for Repair','Repair In Progress','Awaiting QC','Quality Control','Completed','On Hold'];
const checks=['Visual inspection','Required parts fitted','Hardware retest','Final clean & sign-off'];
const pages={refurbJobs:'Refurb Jobs',parts:'Parts Required',partsOrdered:'Parts Ordered',orders:'Purchase Orders',deliveries:'Deliveries',qc:'Quality Control',completed:'Completed',activity:'Activity History'};
Object.assign(PAGE_NAMES,pages);for(const [key,name] of Object.entries(pages))PAGE_SUBS[key]=name;
let ops={jobs:{},orders:[],audit:[]},busy=false;
// Expanded Asset IDs stay expanded when refreshed from RefurbFlow.
const expandedPartAssets = new Set();
// Selected laptops share bulk board moves and Excel export, and survive workflow refresh.
const selectedPartAssets = new Set();
const item=id=>items.find(a=>a.id===id);
const sortJobs=()=>Object.values(ops.jobs).filter(x=>item(x.assetId)).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
const esc=html;
const fmtDate=s=>s?new Date(s).toLocaleDateString('en-GB'):'—';
const pill=s=>`<span class="ops-stage">${esc(s)}</span>`;
const partList=()=>Object.values(ops.jobs).flatMap(j=>(j.parts||[]).map(p=>{const onOrder=ops.orders.filter(o=>o.status!=='Draft').flatMap(o=>o.lines||[]).filter(l=>l.assetId===j.assetId&&l.partId===p.id).reduce((n,l)=>n+(l.qty-l.received),0);return {...p,assetId:j.assetId,onOrder,toOrder:Math.max(0,p.qty-p.received-onOrder)};}));
// Manual board moves override the automatic status derived from existing purchase orders.
function orderedBoard(assetId, list){
 const replacement=list.filter(p=>(window.ApexRepairWork?.isReplacement?.(p.name)??!window.ApexRepairWork?.isCosmetic(p.name))&&p.fitted<p.qty);
 if(!replacement.length)return false;
 const override=ops.jobs[assetId]?.partsBoard;
 if(override==='ordered')return true;
 if(override==='needed')return false;
 const activeIds=new Set(replacement.map(p=>p.id));
 return ops.orders.some(o=>o.status!=='Draft'&&(o.lines||[]).some(l=>l.assetId===assetId&&activeIds.has(l.partId)));
}
function partProgress(p){
 const cosmetic=window.ApexRepairWork?.isCosmetic(p.name)||/respray|re[ -]?spray|repaint|paint/i.test(String(p.name||''));
 const text=cosmetic?(p.fitted>=p.qty?'Respray checked':p.received>=p.qty?'Respray returned':p.received>0?'Partially returned':p.onOrder>0?'Sent for respray':'Awaiting respray')
  :(p.fitted>=p.qty?'Fitted':p.received>=p.qty?'Received':p.toOrder===0&&p.onOrder>0?'Ordered':p.onOrder>0?'Partially ordered':p.received>0?'Partially received':'Needs ordering');
 return '<span class="ops-part-progress-badge '+(p.onOrder>0?'is-ordered':'')+'">'+text+'</span>';
}
function partOrderControl(assetId,part){
 const p=partList().find(x=>x.assetId===assetId&&x.id===part.id);
 if(!p)return '';
 const cosmetic=window.ApexRepairWork?.isCosmetic(p.name)||/respray|re[ -]?spray|repaint|paint/i.test(String(p.name||''));
 if(cosmetic){
  if(p.onOrder>0&&p.toOrder===0)return '<span class="ops-part-progress-badge is-ordered">Sent for respray · '+p.onOrder+' awaiting return</span>';
  return p.toOrder>0&&!['Completed','On Hold'].includes(ops.jobs[assetId]?.status)?btn('Record sent','sendCosmetic',assetId+'|'+part.id):'';
 }
 if(p.onOrder>0&&p.toOrder===0)return '<span class="ops-part-progress-badge is-ordered">Ordered · '+p.onOrder+' awaiting delivery</span>';
 return p.toOrder>0&&!['Completed','On Hold'].includes(ops.jobs[assetId]?.status)?btn('Mark as ordered','markPartOrdered',assetId+'|'+part.id):'';
}
async function markPartOrdered(ref,button){
 const [assetId,partId]=ref.split('|'),p=partList().find(p=>p.assetId===assetId&&p.id===partId);
 if(!p||button?.disabled)return;
 if(button)button.disabled=true;
 try{await action({type:'markPartOrdered',assetId,partId,expectedQty:p.qty,expectedReceived:p.received,expectedOnOrder:p.onOrder});}
 catch{notify('Unable to save the order. Refresh before retrying.');}
 finally{if(button?.isConnected)button.disabled=false;}
}
const orderState=o=>{if(o.status==='Draft')return 'Draft';const total=o.lines.reduce((s,l)=>s+l.qty,0),received=o.lines.reduce((s,l)=>s+l.received,0);return received===0?'Ordered':received===total?'Received':'Partially received';};
const btn=(name,act,id,cls='secondary')=>`<button type="button" class="${cls}" data-op="${esc(act)}" data-id="${esc(id)}">${name}</button>`;
const empty=msg=>`<div class="ops-empty">${esc(msg)}</div>`;
async function load(silent=false){if(busy||!api.workflow)return;busy=true;try{const r=await api.workflow();if(r.ok){ops=r.workflow||ops;draw();}else if(!silent)notify(r.error||'Could not load refurbishment workflow');}catch(e){if(!silent)notify('Unable to read refurbishment records.');}finally{busy=false;}}
async function action(command){const r=await api.workflowAction(command);if(!r.ok){notify(r.error||'Unable to save');return false;}ops=r.workflow||ops;draw();notify('Refurbishment record saved');return true;}
const totals=()=>{const js=sortJobs();return `<div class="ops-metrics"><div><small>Refurb jobs</small><strong>${js.length}</strong></div><div><small>Awaiting parts</small><strong>${js.filter(x=>x.status==='Awaiting Parts').length}</strong></div><div><small>Repair in progress</small><strong>${js.filter(x=>x.status==='Repair In Progress').length}</strong></div><div><small>Completed</small><strong>${js.filter(x=>x.status==='Completed').length}</strong></div></div>`;};
function jobsTable(list){if(!list.length)return empty('No refurbishment jobs in this stage. Open an asset and create its refurbishment job.');
return `<div class="section-panel ops-table-wrap"><table class="asset-table"><thead><tr><th><input type="checkbox" class="ops-check-all" title="Select all visible jobs"></th><th>Asset</th><th>Device / technician</th><th>Stage</th><th>Parts</th><th>Priority</th><th>Action</th></tr></thead><tbody>${list.map(j=>{const a=item(j.assetId);return `<tr><td><input type="checkbox" class="ops-job-check" value="${esc(j.assetId)}" aria-label="Select ${esc(j.assetId)}"></td><td><button class="asset-link" data-op="open" data-id="${esc(j.assetId)}">${esc(j.assetId)}</button></td><td><b>${esc(deviceName(a))}</b><div class="section-note">${esc(j.technician||'Unassigned')}</div></td><td>${pill(j.status)}</td><td>${j.parts.filter(p=>(window.ApexRepairWork?.isReplacement?.(p.name)??!window.ApexRepairWork?.isCosmetic(p.name))&&p.fitted>=p.qty).length}/${j.parts.filter(p=>window.ApexRepairWork?.isReplacement?.(p.name)??!window.ApexRepairWork?.isCosmetic(p.name)).length} fitted</td><td>${esc(j.priority)}</td><td>${btn('Manage →','job',j.assetId)}</td></tr>`;}).join('')}</tbody></table></div>`;}
function repairViewControl(combined){return '<div class="device-repair-view"><span>'+ (combined?'Original combined repair list':'Replacement parts and cosmetic work') +'</span><button type="button" class="secondary" data-op="repairView" data-id="'+(combined?'separated':'combined')+'">'+(combined?'Use separate sections':'Combined view')+'</button></div>';}
function renderAsset(){
 // One clear device repair view: replacement parts and cosmetic/respray work.
 // Legacy combined view code remains available internally for safe rollback.
 if(!window.ApexRepairWork){renderCombinedAsset();return;}
 renderSeparatedAsset();
}
function assetRepairStatusMarkup(job){
 const summary=window.ApexInventoryWorkflow?.index(ops)?.get(job.assetId);
 if(!summary)return '';
 return `<div class="apex-dual-repair-status" role="status"><span><b>Replacement parts</b> ${esc(summary.partsStatus||'Not Required')}</span><span><b>Respray</b> ${esc(summary.resprayStatus||'Not Required')}</span></div>`;
}
function renderCombinedAsset(){
 const div=$('assetJobProgress');if(!div)return;
 const j=ops.jobs[activeAssetId];
 if(!activeAssetId){div.innerHTML=empty('Save this asset before creating a refurbishment job.');return;}
 if(!j){div.innerHTML=`<div class="ops-inline-row"><span>No refurbishment job has been opened for this asset yet.</span>${btn('＋ Create refurb job','job',activeAssetId,'primary')}</div>`;return;}
 const list=partList().filter(p=>p.assetId===j.assetId&&!window.ApexRepairWork?.isSmartKey?.(p.name)),qcDone=checks.filter(c=>j.qc?.[c]).length;
 const legacyParts=j.parts.filter(p=>!window.ApexRepairWork?.isSmartKey?.(p.name));
 const required=legacyParts.reduce((n,p)=>n+p.qty,0),received=legacyParts.reduce((n,p)=>n+p.received,0),fitted=legacyParts.reduce((n,p)=>n+p.fitted,0);
 const rows=j.parts.filter(p=>!window.ApexRepairWork?.isSmartKey?.(p.name)).map(p=>{
  const progress=list.find(x=>x.id===p.id)||{onOrder:0,toOrder:0};
  const done=p.fitted>=p.qty,ready=p.received>p.fitted;
  const status=done?'Fitted':p.received>=p.qty?'Ready to fit':p.received>0?'Part received':progress.onOrder>0?(progress.toOrder>0?'Part ordered':'Ordered'):'Needs ordering';
  const tone=done?'complete':ready?'ready':progress.onOrder>0?'ordered':'waiting';
  const order=progress.toOrder>0?partOrderControl(j.assetId,p):'';
  const remove=true;
  return `<li class="device-repair-row"><div class="device-repair-name"><strong>${esc(p.name)}</strong>${p.notes?`<small>${esc(p.notes)}</small>`:''}</div><div class="device-repair-quantities"><span><small>Required</small><b>${p.qty}</b></span><span><small>Received</small><b>${p.received}</b></span><span><small>Fitted</small><b>${p.fitted}</b></span></div><div class="device-repair-state"><span class="device-repair-badge is-${tone}">${status}</span>${progress.onOrder>0&&!done&&p.received<p.qty?`<small>${progress.onOrder} awaiting delivery</small>`:''}</div><div class="device-repair-actions">${order}${!done&&!window.ApexRepairWork?.isCosmetic(p.name)?btn('Mark fitted','fit',j.assetId+'|'+p.id):ready?btn('Mark checked','fit',j.assetId+'|'+p.id):''}${p.fitted>0&&!['Completed','On Hold'].includes(j.status)&&!window.ApexRepairWork?.isCosmetic(p.name)?btn('Undo Fitted','undoFit',j.assetId+'|'+p.id):''}${remove?`<button type="button" class="secondary apex-delete-button inventory-bin-delete" data-apex-delete="1" data-op="removePart" data-id="${esc(j.assetId+'|'+p.id)}" aria-label="Remove ${esc(p.name)} requirement" title="Remove ${esc(p.name)} requirement">Remove</button>`:''}</div></li>`;
 }).join('');
 div.innerHTML=assetRepairStatusMarkup(j)+`<div class="device-repair-job"><div class="device-repair-assignment"><small>Job stage</small><div>${pill(j.status)}</div><span>${esc(j.technician||'Technician unassigned')}</span></div><div class="device-repair-totals" aria-label="Repair quantities"><span><b>${required}</b><small>Required</small></span><span><b>${received}</b><small>Received</small></span><span><b>${fitted}</b><small>Fitted</small></span></div><div class="device-repair-job-actions">${!['Completed','On Hold'].includes(j.status)&&j.parts.some(p=>p.received<p.qty)?btn('Receive all parts','receiveAll',j.assetId):''}${btn('Edit job','job',j.assetId)}${btn('Add part','part',j.assetId,'primary')}</div></div><div class="device-repair-list"><div class="device-repair-list-title"><h4>Required parts <span>${j.parts.length}</span></h4><span>Ordering &amp; fitting progress</span></div>${rows?`<div class="device-repair-columns" aria-hidden="true"><span>Part / repair</span><span>Quantities</span><span>Status</span><span>Actions</span></div><ul>${rows}</ul>`:'<div class="device-repair-empty">No parts recorded. Add a part or repair to build the work list.</div>'}</div><div class="device-repair-qc"><div><strong>Final quality checks</strong><span>${qcDone} of ${checks.length} checks complete</span></div><progress value="${qcDone}" max="${checks.length}" aria-label="Final quality checks"></progress>${btn('QC checklist','quality',j.assetId)}</div>`;
 window.ApexDeleteControls?.decorate(div);
}
function renderSeparatedAsset(){
 const div=$('assetJobProgress'),j=ops.jobs[activeAssetId];if(!div)return;if(!activeAssetId||!j){renderCombinedAsset();return;}
 const kinds=window.ApexRepairWork,groups=kinds.split(j.parts),progress=partList().filter(p=>p.assetId===j.assetId),locked=['Completed','On Hold'].includes(j.status),qcDone=checks.filter(c=>j.qc?.[c]).length;
 const rows=(parts,cosmetic)=>parts.map(p=>{
  const flow=progress.find(x=>x.id===p.id)||{onOrder:0,toOrder:0},done=p.fitted>=p.qty,ready=p.received>p.fitted;
  const status=cosmetic?(done?'Checked':p.received>=p.qty?'Returned':p.received>0?'Part returned':flow.onOrder>0?(flow.toOrder>0?'Part sent':'Booked / sent'):'Required'):(done?'Fitted':p.received>=p.qty?'Ready to fit':p.received>0?'Part received':flow.onOrder>0?(flow.toOrder>0?'Part ordered':'Ordered'):'Needs ordering');
  const tone=done?'complete':ready?'ready':flow.onOrder>0?'ordered':'waiting';
  const controls=locked?'':(cosmetic?(flow.toOrder>0?btn('Record sent','sendCosmetic',j.assetId+'|'+p.id):'')+(flow.onOrder>0?btn('Record returned','receivePart',j.assetId+'|'+p.id):'')+(ready?btn('Mark checked','fit',j.assetId+'|'+p.id):''):(flow.toOrder>0?partOrderControl(j.assetId,p):'')+(!done?btn('Mark fitted','fit',j.assetId+'|'+p.id):'')+(p.fitted>0?btn('Undo Fitted','undoFit',j.assetId+'|'+p.id):''));
  const remove=true;
  return `<li class="device-repair-row" data-repair-kind="${cosmetic?'cosmetic':'replacement'}"><div class="device-repair-name"><strong>${esc(p.name)}</strong>${p.notes?`<small>${esc(p.notes)}</small>`:''}${cosmetic&&kinds.bundledKeyboard(p.name)?'<small class="device-repair-bundle-note">Combined respray + UK keyboard. Check both tasks before marking this item complete.</small>':''}</div><div class="device-repair-quantities"><span><small>${cosmetic?'Sent':'Required'}</small><b>${cosmetic?Math.min(p.qty,p.received+flow.onOrder):p.qty}</b></span><span><small>${cosmetic?'Returned':'Received'}</small><b>${p.received}</b></span><span><small>${cosmetic?'Checked':'Fitted'}</small><b>${p.fitted}</b></span></div><div class="device-repair-state"><span class="device-repair-badge is-${tone}">${status}</span>${cosmetic?`<small>${p.qty} required</small>`:flow.onOrder>0&&!done&&p.received<p.qty?`<small>${flow.onOrder} awaiting delivery</small>`:''}</div><div class="device-repair-actions">${controls}${remove?`<button type="button" class="secondary apex-delete-button inventory-bin-delete" data-apex-delete="1" data-op="removePart" data-id="${esc(j.assetId+'|'+p.id)}" aria-label="Remove ${esc(p.name)} requirement" title="Remove ${esc(p.name)} requirement">Remove</button>`:''}</div></li>`;
 }).join('');
 const section=(parts,cosmetic)=>`<section class="device-repair-list device-repair-group" data-repair-group="${cosmetic?'cosmetic':'replacement'}"><div class="device-repair-list-title"><h4>${cosmetic?'Respray &amp; cosmetic work':'Replacement parts'} <span>${parts.length}</span></h4>${!locked?btn(cosmetic?'Add respray':'Add part',cosmetic?'cosmeticPart':'part',j.assetId):''}</div><p class="device-repair-group-note">${cosmetic?'Required → Sent → Returned → Checked. Sent quantities also include existing booked / ordered work.':'Needed → Ordered → Received → Fitted'}</p>${parts.length?`<div class="device-repair-columns" aria-hidden="true"><span>${cosmetic?'Cosmetic task':'Part'}</span><span>Quantities</span><span>Status</span><span>Actions</span></div><ul>${rows(parts,cosmetic)}</ul>`:`<div class="device-repair-empty">${cosmetic?'No respray work required.':'No replacement parts required.'}</div>`}${!cosmetic&&groups.bundled.length?`<div class="device-repair-bundle"><strong>Keyboard work included in a combined task</strong>${groups.bundled.map(p=>`<p>${esc(p.name)} · ${p.qty} required</p>`).join('')}<small>Tracked once in Respray &amp; cosmetic work below. For independent keyboard fitting, add future keyboards as separate replacement parts.</small></div>`:''}</section>`;
 const total=[...groups.replacement,...groups.cosmetic].reduce((n,p)=>n+p.qty,0),done=[...groups.replacement,...groups.cosmetic].reduce((n,p)=>n+p.fitted,0);
 const other=groups.other.length?`<section class="device-repair-list device-repair-group" data-repair-group="non-part"><div class="device-repair-list-title"><h4>Other requirements <span>${groups.other.length}</span></h4></div><p class="device-repair-group-note">Smart Key is recorded for reference only. It does not require ordering or fitting and does not block Parts Fitted.</p><ul>${groups.other.map(p=>`<li class="device-repair-row"><div class="device-repair-name"><strong>${esc(p.name)}</strong>${p.notes?`<small>${esc(p.notes)}</small>`:''}</div><div class="device-repair-state"><span class="device-repair-badge">Not a replacement part</span></div><div class="device-repair-actions">${locked?'':`<button type="button" class="secondary apex-delete-button inventory-bin-delete" data-apex-delete="1" data-op="removePart" data-id="${esc(j.assetId+'|'+p.id)}" aria-label="Remove ${esc(p.name)} requirement">Remove</button>`}</div></li>`).join('')}</ul></section>`:'';
 div.innerHTML=assetRepairStatusMarkup(j)+`<div class="device-repair-job"><div class="device-repair-assignment"><small>Job stage</small><div>${pill(j.status)}</div><span>${esc(j.technician||'Technician unassigned')}</span></div><div class="device-repair-totals"><span><b>${total}</b><small>Work required</small></span><span><b>${done}</b><small>Fitted / checked</small></span></div><div class="device-repair-job-actions">${!locked&&groups.replacement.some(p=>p.received<p.qty)?btn('Receive all parts','receiveAll',j.assetId).replace('data-op=', 'data-replacements-only="1" data-op='):''}${btn('Edit job','job',j.assetId)}</div></div>`+section(groups.replacement,false)+section(groups.cosmetic,true)+other+`<div class="device-repair-qc"><div><strong>Final quality checks</strong><span>${qcDone} of ${checks.length} checks complete</span></div><progress value="${qcDone}" max="${checks.length}" aria-label="Final quality checks"></progress>${btn('QC checklist','quality',j.assetId)}</div>`;
 window.ApexDeleteControls?.decorate(div);
}
function cosmeticSendModal(ref){
 const [assetId,partId]=ref.split('|'),p=partList().find(p=>p.assetId===assetId&&p.id===partId);if(!p||p.toOrder<=0)return;
 showModal('Record respray sent','RESPRAY / DISPATCH',`<form id="opsCosmeticSend" class="modal-body"><p><b>${esc(p.name)}</b> · ${esc(assetId)}</p><p>Confirm ${p.toOrder} unit${p.toOrder===1?'':'s'} have been sent for this work. This records dispatch only; it does not book a service or contact a provider.</p><div class="modal-actions"><button type="button" class="secondary" id="opsCancel">Cancel</button><button type="submit" class="primary">Confirm sent</button></div></form>`);
 $('opsCancel').onclick=closeModal;$('opsCosmeticSend').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('[type="submit"]');b.disabled=true;try{if(await action({type:'markPartOrdered',assetId,partId,expectedQty:p.qty,expectedReceived:p.received,expectedOnOrder:p.onOrder}))closeModal();}catch{notify('Could not record dispatch. Refresh before retrying.');}finally{b.disabled=false;}};
}
function duplicateButton(id){const rows=window.ApexPartRequirements?.duplicates(ops.jobs[id],ops.orders)||[];return rows.length?btn('Review duplicates ('+rows.length+')','duplicates',id):'';}
function draw(){
 const js=sortJobs(),parts=partList().filter(p=>window.ApexRepairWork?.isReplacement?.(p.name)??!window.ApexRepairWork?.isCosmetic(p.name)),toOrder=parts.filter(p=>p.toOrder>0),openOrders=ops.orders.filter(o=>orderState(o)!=='Received');
 const dashboard=$('dashboardPage');let small=$('opsDashboardStrip');if(!small&&dashboard){small=document.createElement('div');small.id='opsDashboardStrip';dashboard.querySelector('.hero-banner')?.after(small);}if(small)small.innerHTML=totals()+`<div class="ops-inline-row ops-dashboard-cta"><b>${parts.length} refurbishment part requirements recorded</b>${btn('View parts needed →','goto','parts','primary')}</div>`;
 $('refurbJobsContent').innerHTML=totals()+`<div class="ops-toolbar"><label>Stage <select id="opsJobFilter"><option value="">All stages</option>${stages.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><button type="button" class="secondary" id="opsBulkStage">Bulk update selected jobs</button></div><div id="opsFilteredJobs">${jobsTable(js)}</div>`;
 const all=$('refurbJobsContent').querySelector('.ops-check-all');if(all)all.onchange=()=>document.querySelectorAll('#opsFilteredJobs .ops-job-check').forEach(c=>c.checked=all.checked);
 const filter=$('opsJobFilter');filter.onchange=()=>{$('opsFilteredJobs').innerHTML=jobsTable(js.filter(j=>!filter.value||j.status===filter.value));bindActions($('opsFilteredJobs'));};
 // Inventory view shows each laptop only once; its individual requirements remain in the Excel export.
 const byAsset = new Map();
 for (const part of parts) {
   if (!item(part.assetId)) continue;
   if (!byAsset.has(part.assetId)) byAsset.set(part.assetId, []);
   byAsset.get(part.assetId).push(part);
 }
 const allPartGroups = [...byAsset.entries()].filter(([,list])=>list.some(p=>p.fitted<p.qty)).sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true}));
 const partGroups=allPartGroups.map(([id,list])=>[id,ops.jobs[id]?.partsBoard==='ordered'?[]:ops.jobs[id]?.partsBoard==='needed'||list.some(p=>p.toOrder>0)||!list.some(p=>p.onOrder>0||p.received>0)?list:[]]).filter(([,list])=>list.length);
 const orderedGroups=allPartGroups.map(([id,list])=>[id,ops.jobs[id]?.partsBoard==='needed'?[]:ops.jobs[id]?.partsBoard==='ordered'?list:list.filter(p=>p.fitted<p.qty&&(p.onOrder>0||p.received>p.fitted))]).filter(([,list])=>list.length);
 const visibleAssets=new Set(partGroups.map(([id])=>id));
 const expandedVisible=new Set(allPartGroups.map(([id])=>id));
 for(const id of expandedPartAssets)if(!expandedVisible.has(id))expandedPartAssets.delete(id);
 for(const id of selectedPartAssets)if(!visibleAssets.has(id))selectedPartAssets.delete(id);
 $('partsContent').innerHTML=`<div class="ops-toolbar ops-parts-select-toolbar"><div class="ops-parts-heading"><div class="ops-parts-summary"><b>${partGroups.length} laptop${partGroups.length===1?'':'s'} requiring parts</b><div class="section-note">Mark individual parts as ordered below, or select laptops to move all their parts. Excel includes only parts still needing an order.</div></div><div class="ops-parts-tools">${toOrder.some(p=>!['Completed','On Hold'].includes(ops.jobs[p.assetId]?.status))?btn('Mark all as ordered','orderAll','','secondary'):''}<button type="button" class="secondary" id="opsExportRefurbPartsAll">Export all</button></div></div><div class="ops-part-export-actions"><span id="opsSelectedPartCount" aria-live="polite"></span><div class="ops-parts-selection-actions"><button type="button" class="primary" id="opsMoveSelectedParts" disabled>Move selected to Parts Ordered</button><button type="button" class="secondary" id="opsExportRefurbPartsSelected" disabled>↓ Export selected</button></div></div></div><div class="section-panel ops-table-wrap"><table class="asset-table ops-grouped-parts"><thead><tr><th class="ops-select-col"><input type="checkbox" id="opsSelectAllParts" aria-label="Select all laptops with required parts" title="Select all laptops"></th><th>Asset ID</th><th>Full device name</th><th>Serial</th><th>Parts needed</th><th>Actions</th></tr></thead><tbody>${partGroups.map(([assetId,list])=>{const a=item(assetId),expanded=expandedPartAssets.has(assetId),total=list.reduce((n,p)=>n+p.toOrder,0);return `<tr class="ops-part-asset-row ${selectedPartAssets.has(assetId)?'ops-part-selected':''}"><td class="ops-select-col"><input type="checkbox" class="ops-part-check" value="${esc(assetId)}" aria-label="Select asset ${esc(assetId)} for bulk move or Excel export" ${selectedPartAssets.has(assetId)?'checked':''}></td><td><button type="button" class="asset-link" data-op="open" data-id="${esc(assetId)}">${esc(assetId)}</button></td><td><b>${esc(deviceName(a))}</b></td><td>${esc(a.serial||'—')}</td><td><span class="ops-part-count">${list.length} part${list.length===1?'':'s'} · ${total} to order</span></td><td class="ops-part-buttons"><button type="button" class="secondary ops-expand-parts" data-part-toggle="${esc(assetId)}" aria-expanded="${expanded}" aria-controls="parts-detail-${esc(assetId)}">${expanded?'Hide parts':'View parts'} ${expanded?'▴':'▾'}</button>${duplicateButton(assetId)}</td></tr><tr class="ops-part-details-row" id="parts-detail-${esc(assetId)}" ${expanded?'':'hidden'}><td colspan="6"><div class="ops-expanded-parts"><h4>Parts required for ${esc(deviceName(a))}</h4><div class="ops-part-progress-scroll"><table class="ops-part-progress-table"><thead><tr><th>Part</th><th class="part-number">Qty</th><th class="part-number">To order</th><th>Progress</th><th>Action</th></tr></thead><tbody>${list.map(p=>`<tr><td>${esc(p.name)}</td><td class="part-number">${p.qty}</td><td class="part-number">${p.toOrder}</td><td>${partProgress(p)}</td><td>${p.toOrder>0?partOrderControl(assetId,p):'<span class="section-note">—</span>'}</td></tr>`).join('')}</tbody></table></div></div></td></tr>`;}).join('')||'<tr><td colspan="6">No refurbishment parts required yet.</td></tr>'}</tbody></table></div>`;
 $('partsOrderedContent').innerHTML=`<div class="ops-toolbar"><div><b>${orderedGroups.length} laptop${orderedGroups.length===1?'':'s'} with ordered parts</b> <button id="opsBulkBackToParts" type="button" class="secondary">Bulk move to Parts Needed</button><div class="section-note">Mark received after the part arrives. Moving a laptop to this board does not record receipt. Refresh Repair Station after saving.</div></div>${orderedGroups.some(([id,list])=>!['Completed','On Hold'].includes(ops.jobs[id]?.status)&&list.some(p=>p.received<p.qty))?btn('Receive all outstanding parts','receiveAll','','primary'):''}</div><div class="section-panel ops-table-wrap"><table class="asset-table ops-grouped-parts"><thead><tr><th>Asset ID</th><th>Full device name</th><th>Serial</th><th>Parts ordered / required</th><th>Actions</th></tr></thead><tbody>${orderedGroups.map(([assetId,list])=>{const a=item(assetId),expanded=expandedPartAssets.has(assetId);return `<tr class="ops-part-asset-row"><td><button type="button" class="asset-link" data-op="open" data-id="${esc(assetId)}">${esc(assetId)}</button></td><td><b>${esc(deviceName(a))}</b></td><td>${esc(a.serial||'—')}</td><td>${list.length} part${list.length===1?'':'s'}</td><td class="ops-part-buttons"><button type="button" class="secondary ops-expand-parts" data-part-toggle="${esc(assetId)}" aria-expanded="${expanded}" aria-controls="ordered-detail-${esc(assetId)}">${expanded?'Hide parts ▴':'View parts ▾'}</button>${!['Completed','On Hold'].includes(ops.jobs[assetId]?.status)&&list.some(p=>p.received<p.qty)?btn('Receive all parts','receiveAll',assetId,'primary'):''} ${btn('Move to Parts Needed','boardNeeded',assetId)} ${duplicateButton(assetId)}</td></tr><tr id="ordered-detail-${esc(assetId)}" class="ops-part-details-row" ${expanded?'':'hidden'}><td colspan="5"><div class="ops-expanded-parts"><h4>Parts for ${esc(deviceName(a))}</h4><div class="ops-part-progress-scroll"><table class="ops-part-progress-table"><thead><tr><th>Part</th><th class="part-number">Qty</th><th class="part-number">Received</th><th class="part-number">Fitted</th><th>Progress</th><th>Action</th></tr></thead><tbody>${list.map(p=>{const qty=Number(p.qty)||1,received=Number(p.received)||0,fitted=Number(p.fitted)||0,locked=['Completed','On Hold'].includes(ops.jobs[assetId]?.status),done=fitted>=qty,ready=received>fitted;return `<tr><td>${esc(p.name)}</td><td class="part-number">${qty}</td><td class="part-number">${received}</td><td class="part-number">${fitted}</td><td><span class="ops-part-progress-badge ${done?'is-fitted':ready?'is-ready':'is-waiting'}">${done?'✓ Fitted':locked?'Job is locked':ready?'Ready to fit':'Awaiting delivery'}</span></td><td>${received<qty&&!locked?btn('Mark received','receivePart',assetId+'|'+p.id,'primary'):'<span class="section-note">—</span>'}</td></tr>`;}).join('')}</tbody></table></div></div></td></tr>`;}).join('')||'<tr><td colspan="5">No laptops have parts ordered yet.</td></tr>'}</tbody></table></div>`;
 $('opsBulkBackToParts').onclick=()=>window.ApexBulkRefurb.open([], 'needed');
 $('partsOrderedContent').querySelectorAll('[data-part-toggle]').forEach(button=>{button.onclick=()=>{const id=button.dataset.partToggle;const expanded=!expandedPartAssets.has(id);if(expanded)expandedPartAssets.add(id);else expandedPartAssets.delete(id);button.setAttribute('aria-expanded',String(expanded));button.textContent=expanded?'Hide parts ▴':'View parts ▾';const row=document.getElementById('ordered-detail-'+id);if(row)row.hidden=!expanded;};});
 $('partsContent').querySelectorAll('[data-part-toggle]').forEach(button=>{
   button.onclick=()=>{const id=button.dataset.partToggle;if(expandedPartAssets.has(id))expandedPartAssets.delete(id);else expandedPartAssets.add(id);
     const expanded=expandedPartAssets.has(id);button.setAttribute('aria-expanded',String(expanded));button.textContent=expanded?'Hide parts ▴':'View parts ▾';
     const detail=document.getElementById('parts-detail-'+id);if(detail)detail.hidden=!expanded;
   };
 });
 const selectedCount=$('opsSelectedPartCount'),exportSelected=$('opsExportRefurbPartsSelected'),selectAll=$('opsSelectAllParts'),moveSelected=$('opsMoveSelectedParts');
 const syncPartSelection=()=>{
   const count=selectedPartAssets.size;
   selectedCount.textContent=`${count} of ${partGroups.length} selected`;
   exportSelected.disabled=count===0;
   moveSelected.disabled=count===0;
   moveSelected.textContent=`Move selected to Parts Ordered${count?' ('+count+')':''}`;
   exportSelected.textContent=`↓ Export selected${count?' ('+count+')':''}`;
   selectAll.checked=partGroups.length>0&&count===partGroups.length;
   selectAll.indeterminate=count>0&&count<partGroups.length;
   $('partsContent').querySelectorAll('.ops-part-check').forEach(checkbox=>{
     checkbox.checked=selectedPartAssets.has(checkbox.value);
     checkbox.closest('tr').classList.toggle('ops-part-selected',checkbox.checked);
   });
 };
 $('partsContent').querySelectorAll('.ops-part-check').forEach(checkbox=>checkbox.onchange=()=>{
   if(checkbox.checked)selectedPartAssets.add(checkbox.value);else selectedPartAssets.delete(checkbox.value);
   syncPartSelection();
 });
 selectAll.onchange=()=>{
   for(const [id] of partGroups)if(selectAll.checked)selectedPartAssets.add(id);else selectedPartAssets.delete(id);
   syncPartSelection();
 };
 moveSelected.onclick=async()=>{
   const assetIds=[...selectedPartAssets].filter(id=>visibleAssets.has(id));
   if(!assetIds.length)return;
   moveSelected.disabled=true;
   try{
     if(await action({type:'bulkSetPartsBoard',assetIds,board:'ordered'})){
       notify(`${assetIds.length} laptop(s) moved to Parts Ordered`);
     }else syncPartSelection();
   }catch(e){notify('Unable to move selected laptops. Try again.');syncPartSelection();}
 };
 async function exportPartRows(onlySelected){
   if(!window.ApexRefurbExport||!api.exportXlsx){notify('Export is available in the desktop Studio.');return;}
   if(onlySelected&&!selectedPartAssets.size){notify('Tick at least one laptop to export.');return;}
   const ids=onlySelected?[...selectedPartAssets]:undefined;
   const rows=window.ApexRefurbExport.templatePartsRows(items,ops,ids);
   if(rows.length===1){notify('No refurb parts to export.');return;}
   const button=onlySelected?exportSelected:$('opsExportRefurbPartsAll');button.disabled=true;
   try{
     const result=await api.exportXlsx(rows,'refurb-parts');
     if(result.ok)notify(`${onlySelected?selectedPartAssets.size+' selected laptop(s)':'All laptop parts'} exported to Excel`);
     else if(!result.cancelled)notify(result.error||'Export failed');
   }catch(e){notify('Excel export failed');}
   finally{button.disabled=false;syncPartSelection();}
 }
 exportSelected.onclick=()=>exportPartRows(true);
 $('opsExportRefurbPartsAll').onclick=()=>exportPartRows(false);
 syncPartSelection();
 $('ordersContent').innerHTML=`<div class="ops-toolbar">${ops.orders.some(o=>o.status==='Draft')?btn('Review automatic draft →','order',ops.orders.find(o=>o.status==='Draft').id,'primary'):''} ${btn('Manual purchase order','newOrder','','secondary')} ${parts.some(p=>p.onOrder>0&&p.received<p.qty&&!['Completed','On Hold'].includes(ops.jobs[p.assetId]?.status))?btn('Receive all orders','receiveOrders','','primary'):''} <span class="section-note">Costs are entered manually in GBP. This does not purchase anything from suppliers automatically.</span></div><div class="section-panel ops-table-wrap"><table class="asset-table"><thead><tr><th>Order</th><th>Supplier</th><th>Lines</th><th>Expected</th><th>Cost</th><th>Status</th><th></th></tr></thead><tbody>${ops.orders.map(o=>`<tr><td><b>${esc(o.id)}</b><div class="section-note">${esc(o.reference||'No reference')}</div></td><td>${esc(o.supplier||'Choose supplier')}</td><td>${o.lines.length}</td><td>${esc(o.expectedAt||'Not set')}</td><td>£${Number(o.cost||0).toFixed(2)}</td><td>${pill(orderState(o))}</td><td>${btn(o.status==='Draft'?'Review draft →':'Details →','order',o.id)} ${btn('Delete','deleteOrder',o.id)}</td></tr>`).join('')||'<tr><td colspan="7">No purchase orders yet.</td></tr>'}</tbody></table></div>`;
 $('deliveriesContent').innerHTML=`<div class="ops-toolbar"><span class="section-note">Use Receive to book partial or complete deliveries. Received stock updates the linked laptop immediately.</span>${parts.some(p=>p.onOrder>0&&p.received<p.qty&&!['Completed','On Hold'].includes(ops.jobs[p.assetId]?.status))?btn('Receive all orders','receiveOrders','','primary'):''}</div><div class="section-panel ops-table-wrap"><table class="asset-table"><thead><tr><th>Order / Supplier</th><th>Part</th><th>Asset</th><th>Expected date</th><th>Received</th><th>Action</th></tr></thead><tbody>${ops.orders.filter(o=>o.status!=='Draft').flatMap(o=>o.lines.filter(l=>l.received<l.qty).map(l=>`<tr><td><b>${esc(o.id)}</b><div class="section-note">${esc(o.supplier)}</div></td><td>${esc(l.name)}</td><td><button type="button" class="asset-link" data-op="open" data-id="${esc(l.assetId)}">${esc(l.assetId)}</button></td><td>${esc(o.expectedAt||'—')}</td><td>${l.received} / ${l.qty}</td><td>${btn('Receive →','receive',o.id+'|'+l.assetId+'|'+l.partId,'primary')}</td></tr>`)).join('')||'<tr><td colspan="6">No deliveries outstanding.</td></tr>'}</tbody></table></div>`;
 $('qcContent').innerHTML=jobsTable(js.filter(j=>['Awaiting QC','Quality Control','Ready for Repair','Repair In Progress','On Hold'].includes(j.status)))+'<p class="section-note">Complete the four QC checks on each job. The app blocks completion while repairs or QC remain unfinished.</p>';
 $('completedContent').innerHTML=jobsTable(js.filter(j=>j.status==='Completed'));
 $('activityContent').innerHTML=`<div class="section-panel"><div class="ops-log">${ops.audit.slice(0,200).map(x=>`<div><time>${esc(shortDate(x.at))}</time><b>${esc(x.type)}</b><span>${esc(x.assetId||'System')}</span><p>${esc(x.detail)}</p></div>`).join('')||empty('No refurbishment actions recorded yet.')}</div></div>`;
 renderAsset();
 // Derived from the original work records: fitting parts never completes a respray.
 const job=ops.jobs[activeAssetId],out=job&&window.ApexDispatchStatus?.status(job,ops),container=$('assetJobProgress');
 if(out&&container){
  const chip=(label,value,done)=>'<span class="apex-independent-stage '+(done?'is-done':'')+'"><small>'+label+'</small><b>'+esc(value)+'</b></span>';
  container.insertAdjacentHTML('afterbegin','<div class="apex-independent-overview" aria-label="Independent repair completion"><div class="apex-independent-head"><strong>Refurbishment completion</strong><span>'+esc(out.overall)+'</span></div><div class="apex-independent-stages">'+chip('Replacement parts',out.parts,out.partsDone)+chip('Respray',out.respray,out.resprayDone)+chip('Quality control',out.qcDone?'Passed':'Not completed',out.qcDone)+'</div><p>Mark replacement parts fitted independently of respray. The overall laptop is completed only after all required work and QC are finished.</p></div>');
 }
 bindActions(document);window.ApexWorkflowSnapshot=structuredClone(ops);window.dispatchEvent(new Event('apex:workflow-updated'));
 const bulk=$('opsBulkStage');if(bulk)bulk.onclick=()=>{
  const ids=[...document.querySelectorAll('#opsFilteredJobs .ops-job-check:checked')].map(n=>n.value);
  if(!ids.length){notify('Select some refurbishment jobs first.');return;}
  showModal('Bulk update jobs','APEX / BULK PROCESSING',`<form class="modal-body" id="opsBulkForm"><p>${ids.length} refurbishment job(s) selected.</p><label class="field">New stage<select name="status">${stages.map(v=>`<option>${esc(v)}</option>`).join('')}</select></label><div class="modal-actions"><button id="opsCancel" class="secondary" type="button">Cancel</button><button class="primary" type="submit">Update selected jobs</button></div></form>`);
  $('opsCancel').onclick=closeModal;$('opsBulkForm').onsubmit=async e=>{e.preventDefault();const status=new FormData(e.target).get('status');if(await action({type:'bulkJob',assetIds:ids,status}))closeModal();};
 };
}
function bindActions(where){where.querySelectorAll('[data-op]').forEach(b=>{b.onclick=async()=>{const op=b.dataset.op,id=b.dataset.id;
 if(op==='repairView'){try{localStorage.setItem('apexRepairView',id);}catch{}renderAsset();bindActions($('assetJobProgress'));return;}
 if(op==='sendCosmetic'){cosmeticSendModal(id);return;}
 if(op==='cosmeticPart'){partModal(id,'cosmetic');return;}
 if(op==='markPartOrdered'){markPartOrdered(id,b);return;}
 if(op==='open'){if(window.ApexRefurbWorkspace)window.ApexRefurbWorkspace.openAsset(id);else openAsset(id);}if(op==='goto')setPage(id);
 if(op==='boardOrdered'||op==='boardNeeded'){action({type:'setPartsBoard',assetId:id,board:op==='boardOrdered'?'ordered':'needed'});return;}
 if(op==='orderAll'){newOrderModal();return;}if(op==='receiveAll'){bulkReceiveModal(id,false,b.dataset.replacementsOnly==='1');return;}if(op==='receiveOrders'){bulkReceiveModal('',true);return;}
 if(op==='job')jobModal(id);if(op==='part')partModal(id);
 if(op==='receivePart')receivePartModal(id);if(op==='duplicates')duplicateModal(id);
 if(op==='quality')qcModal(id);if(op==='fit')fitModal(id);if(op==='undoFit')undoFitModal(id);
 if(op==='deleteOrder'){if(await apexConfirm('Delete purchase order '+id+' and its lines? This cannot be undone.')){api.manageDelete({type:'deleteOrder',orderId:id}).then(r=>{if(!r.ok)notify(r.error||'Unable to delete order');else {notify('Purchase order deleted');refresh();}});}}
 if(op==='newOrder')newOrderModal();if(op==='order')orderModal(id);if(op==='receive')receiveModal(id);if(op==='removePart'){const [assetId,partId]=id.split('|');
  const part=ops.jobs[assetId]?.parts.find(p=>p.id===partId);
  const linked=ops.orders.filter(o=>(o.lines||[]).some(l=>l.assetId===assetId&&l.partId===partId));
  if(!await apexConfirm('Delete '+(part?.name||'this part')+' from '+assetId+'?'+(linked.length?' This will remove its lines from '+linked.length+' linked purchase order(s).':'')+' The asset will remain in inventory. This cannot be undone.'))return;
  api.manageDelete({type:'deletePart',assetId,partId}).then(result=>{
   if(!result.ok)notify(result.error||'Unable to delete part');else{notify('Part deleted');refresh();}
  }).catch(()=>notify('Unable to delete part. Refresh and retry.'));
 }
 };});}
function jobModal(id){const j=ops.jobs[id];if(!j&&!item(id)){notify('Register asset in Inventory first.');return;}
 showModal('Refurbishment job','APEX / JOB MANAGEMENT',`<form class="modal-body" id="opsJobForm"><div class="ops-form-grid"><label class="field">Asset ID<input readonly value="${esc(id)}"></label><label class="field">Stage<select name="status">${stages.map(v=>`<option ${v===(j?.status||'Received')?'selected':''}>${esc(v)}</option>`).join('')}</select></label><label class="field">Technician<input name="technician" maxlength="90" value="${esc(j?.technician||'')}"></label><label class="field">Priority<select name="priority">${['Low','Normal','High','Urgent'].map(v=>`<option ${v===(j?.priority||'Normal')?'selected':''}>${v}</option>`).join('')}</select></label></div><label class="field">Refurb / repair notes<textarea name="notes" rows="3" maxlength="2500">${esc(j?.notes||'')}</textarea></label><div id="opsFormError" class="form-error"></div><div class="modal-actions"><button class="secondary" type="button" id="opsCancel">Cancel</button><button class="primary" type="submit">Save job</button></div></form>`);
 $('opsCancel').onclick=closeModal;$('opsJobForm').onsubmit=async e=>{e.preventDefault();const r=Object.fromEntries(new FormData(e.target));if(await action({type:'job',assetId:id,...r})){closeModal();}};}
function partModal(id,kind='replacement'){if(kind!=='cosmetic'){partsCatalogueModal(id);return;}const cosmetic=kind==='cosmetic';showModal(cosmetic?'Add respray work':'Add part / repair',cosmetic?'REFURB / COSMETIC WORK':'REFURB / PARTS',`<form class="modal-body" id="opsPartForm"><label class="field">${cosmetic?'Respray description':'Part description'}<input name="name" required maxlength="160" placeholder="${cosmetic?'e.g. Full respray or Keyboard respray':'e.g. Dell Latitude 5420 keyboard'}"></label><label class="field">Quantity needed<input type="number" name="qty" min="1" max="999" value="1" required></label><label class="field">Notes<input name="notes" maxlength="200" placeholder="Colour, keyboard layout or compatibility"></label><div class="modal-actions"><button type="button" class="secondary" id="opsCancel">Cancel</button><button type="submit" class="primary">${cosmetic?'Add respray':'Add required part'}</button></div></form>`);$('opsCancel').onclick=closeModal;$('opsPartForm').onsubmit=async e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.target));if(cosmetic&&window.ApexRepairWork&&!window.ApexRepairWork.isCosmetic(fields.name)){notify('Include respray or repaint in the cosmetic work description.');return;}if(await action({type:'addPart',assetId:id,...fields}))closeModal();};}
const partsCatalogue = {
 'Display': [
  ['LCD panel', 'lcd|display|screen'], ['Display cable', 'edp|lvds|(?:display|lcd|screen) cable'],
  ['Screen bezel', 'bezel'], ['Webcam', 'webcam|camera']
 ],
 'Input': [
  ['Keyboard', 'keyboard|missing keys?|broken keys?'], ['Touchpad', 'touchpad|trackpad'],
  ['Power button', 'power button']
 ],
 'Power': [
  ['Battery', 'battery'], ['Charger', 'charger|ac adapter|power adapter'], ['DC-in jack', 'dc[- ]?in|charging port|power jack']
 ],
 'Storage & memory': [
  ['SSD', 'ssd|nvme|solid state drive'], ['Hard drive', 'hdd|hard drive'], ['RAM', 'ram|memory module'],
  ['Drive caddy', 'drive caddy|drive bracket']
 ],
 'Case & hinges': [
  ['Hinge set', 'hinges?'], ['Palmrest', 'palm ?rest|top case'], ['Bottom cover', 'bottom cover|base cover'],
  ['Display lid', 'display lid|screen lid|lid cover'], ['Rubber feet', 'rubber feet|rubber foot']
 ],
 'Internal components': [
  ['Cooling fan', 'fan'], ['Heatsink', 'heat ?sink'], ['Motherboard', 'motherboard|mainboard|system board'],
  ['Wi-Fi card', 'wi[- ]?fi card|wireless card|wlan'], ['Speaker set', 'speakers?'],
  ['USB daughterboard', 'usb (?:port|board)|daughterboard']
 ]
};
let catalogueStyles;
function installCatalogueStyles(){
 if(catalogueStyles)return;
 catalogueStyles=new CSSStyleSheet();
 catalogueStyles.replaceSync(`
 #modalLayer:has(#opsCatalogueForm) .modal-card{
  width:min(920px,calc(100vw - 28px));max-width:none;max-height:calc(100dvh - 24px);
  --parts-paper:var(--ev-paper,var(--panel));--parts-ink:var(--ev-ink,var(--text));
  --parts-line:var(--ev-line,var(--line));--parts-soft:var(--ev-soft,var(--panel2));
  --parts-accent:var(--ev-accent,var(--violet));background:var(--ev-paper,var(--panel))!important;
  color:var(--ev-ink,var(--text))!important;border-color:var(--ev-line,var(--line))!important
 }
 html[data-theme] #modalLayer#modalLayer:has(#opsCatalogueForm) .modal-card{
  background-color:var(--parts-paper)!important;color:var(--parts-ink)!important
 }
 #modalLayer:has(#opsCatalogueForm) .modal-header{padding:12px 20px;min-height:0}
 #modalLayer:has(#opsCatalogueForm) .modal-header :is(h2,.eyebrow){margin:0}
 #modalLayer:has(#opsCatalogueForm) #modalClose{background:var(--parts-soft)!important;color:var(--parts-ink)!important;border-radius:8px}
 #opsCatalogueForm{display:grid;gap:10px;padding:14px 20px 16px}
 #opsCatalogueForm :is(h3,h4,p){margin:0;overflow-wrap:anywhere}
 #opsCatalogueForm .catalogue-asset{display:flex;align-items:center;gap:9px;font-size:13px;min-width:0}
 #opsCatalogueForm .catalogue-asset strong,#opsCatalogueForm .catalogue-count{background:var(--parts-soft);padding:3px 8px;border-radius:6px}
 #opsCatalogueFields{border:0;padding:0;margin:0;min-width:0}
 #opsCatalogueForm .catalogue-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:14px}
 #opsCatalogueForm .catalogue-column{display:flex;flex-direction:column;gap:8px;min-width:0}
 #opsCatalogueForm .catalogue-tools{display:flex;gap:8px;align-items:center}
 #opsCatalogueForm .catalogue-tabs{display:flex;gap:4px;padding:3px;background:var(--parts-soft);border-radius:9px;align-self:flex-start}
 #opsCatalogueForm .catalogue-tabs button,#opsCatalogueForm .catalogue-categories button{font:inherit;font-weight:650;font-size:12px;color:var(--parts-ink);background:transparent;border:1px solid transparent;border-radius:6px;padding:5px 9px;cursor:pointer}
 #opsCatalogueForm .catalogue-tabs button[aria-pressed=true]{background:var(--parts-paper);border-color:var(--parts-line)}
 #opsCatalogueForm .catalogue-categories{display:flex;flex-wrap:wrap;gap:4px}
 #opsCatalogueForm .catalogue-categories[hidden]{display:none}
 #opsCatalogueForm .catalogue-categories button{border-color:var(--parts-line)}
 #opsCatalogueForm .catalogue-categories button[aria-pressed=true]{border-color:var(--parts-accent);background:color-mix(in srgb,var(--parts-accent) 13%,var(--parts-paper))}
 #opsCatalogueForm input{min-width:0;width:100%}
 #opsCatalogueForm input[type=checkbox]{width:auto;margin:0;accent-color:var(--parts-accent)}
 #opsCatalogueForm input:not([type=checkbox]){
  min-height:32px;padding:4px 8px;border:1px solid var(--parts-line);border-radius:7px;
  background:var(--parts-paper)!important;color:var(--parts-ink)!important
 }
 #opsCatalogueForm #opsCatalogueResults{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;gap:5px;height:clamp(118px,30vh,248px);overflow:auto;scrollbar-width:thin;padding:1px 4px 1px 1px}
 #opsCatalogueForm .catalogue-result{display:flex;align-items:center;gap:8px;padding:6px 8px;min-height:39px;border:1px solid var(--parts-line);border-radius:7px;font-size:12px;cursor:pointer;overflow-wrap:anywhere}
 #opsCatalogueForm .catalogue-result:has(:checked){border-color:var(--parts-accent);background:color-mix(in srgb,var(--parts-accent) 10%,var(--parts-paper))}
 #opsCatalogueForm .catalogue-result:has(:disabled){opacity:.65;cursor:default}
 #opsCatalogueForm .catalogue-result small{display:block;font-size:11px}
 #opsCatalogueForm #opsCatalogueResults[data-suggestions=true]{grid-template-columns:minmax(0,1fr)}
 #opsCatalogueForm .catalogue-review{border:1px solid var(--parts-line);border-radius:10px;background:var(--parts-soft);padding:10px}
 #opsCatalogueForm .catalogue-review-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px}
 #opsCatalogueForm #opsPartSelection{display:grid;flex:1;align-content:start;gap:6px;max-height:clamp(185px,45vh,365px);overflow:auto;scrollbar-width:thin}
 #opsCatalogueForm #opsPartSelection:has(.catalogue-empty){align-content:center}
 #opsCatalogueForm .catalogue-selection{display:grid;gap:5px;background:var(--parts-paper);border:1px solid var(--parts-line);border-radius:8px;padding:8px}
 #opsCatalogueForm .catalogue-selection header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px}
 #opsCatalogueForm .catalogue-selection header button{border:0;background:transparent;color:inherit;cursor:pointer;font-size:18px;padding:0 5px}
 #opsCatalogueForm .catalogue-details{display:grid;grid-template-columns:62px minmax(0,1fr);gap:8px;align-items:end;font-size:11px}
 #opsCatalogueForm .catalogue-details label{display:grid;gap:2px}
 #opsCatalogueForm .catalogue-empty{grid-column:1/-1;text-align:center;padding:14px 8px;font-size:13px}
 #opsCatalogueForm .catalogue-custom button{white-space:nowrap}
 #opsCatalogueForm .modal-actions{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0;padding-top:8px;border-top:1px solid var(--parts-line)}
 #opsCatalogueForm .modal-actions .catalogue-tools{margin-left:auto}
 #opsCatalogueForm #opsPartMessage{font-size:12px}
 @media(max-width:640px){
  #opsCatalogueForm{padding-inline:12px}
  #opsCatalogueForm .catalogue-grid{grid-template-columns:1fr;gap:8px}
  #opsCatalogueForm #opsCatalogueResults{height:clamp(80px,18vh,145px)}
  #opsCatalogueForm #opsPartSelection{max-height:22vh}
 }
`);
 document.adoptedStyleSheets=[...document.adoptedStyleSheets,catalogueStyles];
}
function partsCatalogueModal(id){
 const asset=item(id);
 if(!asset){notify('Register asset in Inventory first.');return;}
 const nameKey=window.ApexPartRequirements.nameKey;
 const selected=new Map();
 const added=new Set();
 const existing=key=>added.has(key)||(ops.jobs[id]?.parts||[]).some(part=>nameKey(part.name)===key);
 const noteSources=[['Refurbishment notes',asset.refurbNotes],['Engineer notes',asset.engineerNotes],['Job notes',ops.jobs[id]?.notes]];
 const noteLines=noteSources.flatMap(([source,notes])=>String(notes||'').split(/[\n;.!?]+/).map(line=>({source,line:line.trim()})));
 const issue=/\b(damag\w*|crack\w*|brok\w*|fault\w*|fail\w*|replac\w*|missing|dead|defect\w*|swollen|flicker\w*|not working|needs?|required|worn|loose)\b/i;
 const resolved=/\b(no (?:signs? of |visible )?(?:damage|cracks?|faults?)|no replacement|not (?:damaged|broken|required|needed)|replaced|fitted|passed|tested ok|working fine)\b/i;
 const catalogue=Object.entries(partsCatalogue).flatMap(([category,parts])=>parts.map(([name,aliases])=>({name,category,aliases})));
 const suggestions=catalogue.flatMap(part=>{
  const match=new RegExp('\\b(?:'+part.aliases+')\\b','i');
  const evidence=noteLines.find(({line})=>match.test(line)&&issue.test(line)&&!resolved.test(line));
  if(!evidence)return [];
  if(part.name==='LCD panel'&&/\b(?:cable|bezel|lid|hinge)\b/i.test(evidence.line)&&!/\bpanel\b/i.test(evidence.line))return [];
  return [{...part,...evidence}];
 });
 installCatalogueStyles();
 showModal('Add Parts','REFURB / PARTS',`

 <form class="modal-body" id="opsCatalogueForm">
  <p class="catalogue-asset"><strong>Asset ${esc(asset.id)}</strong><span>${esc(deviceName(asset))}</span></p>
  <fieldset id="opsCatalogueFields">
   <div class="catalogue-grid">
    <section class="catalogue-column" aria-label="Parts catalogue">
     <div class="catalogue-tabs">
      <button type="button" id="opsCatalogueTab" aria-pressed="true">Catalogue</button>
      <button type="button" id="opsSuggestionsTab" aria-pressed="false">Smart Suggestions (${suggestions.length})</button>
     </div>
     <input id="opsPartSearch" type="search" aria-label="Search parts" placeholder="Search by part name">
     <div class="catalogue-categories" id="opsPartCategory" role="group" aria-label="Filter by category">
      ${['',...Object.keys(partsCatalogue)].map(category=>`<button type="button" data-category="${esc(category)}" aria-pressed="${!category}">${esc(category||'All parts')}</button>`).join('')}
     </div>
     <div id="opsCatalogueResults" aria-label="Available parts"></div>
     <div class="catalogue-tools catalogue-custom">
      <input id="opsCustomPart" maxlength="160" aria-label="Custom part name" placeholder="Custom part name">
      <button class="secondary" type="button" id="opsQueueCustom">Add custom</button>
     </div>
    </section>
    <section class="catalogue-column catalogue-review" aria-labelledby="opsSelectedHeading">
     <div class="catalogue-review-heading"><h3 id="opsSelectedHeading">Selected parts</h3><strong class="catalogue-count" id="opsSelectedCount" aria-label="Parts selected">0</strong></div>
     <div id="opsPartSelection"></div>
    </section>
   </div>
  </fieldset>
  <div class="modal-actions">
   <p id="opsPartMessage" role="status" aria-live="polite"></p>
   <div class="catalogue-tools"><button type="button" class="secondary" id="opsCancel">Cancel</button><button type="submit" class="primary" id="opsSaveParts">Add parts</button></div>
  </div>
 </form>`);
 const form=$('opsCatalogueForm'),fields=$('opsCatalogueFields'),search=$('opsPartSearch'),category=$('opsPartCategory');
 // Scope the palette to this modal for its lifetime, including live theme changes.
 const card=form.closest('.modal-card');
 if(card){
  const keys=['background','color','transition','animation'];
  const previous=keys.map(key=>[key,card.style.getPropertyValue(key),card.style.getPropertyPriority(key)]);
  const root=document.documentElement;
  const applyPalette=()=>{
   const palette=getComputedStyle(root),dark=root.dataset.theme==='dark';
   card.style.setProperty('transition','none','important');
   card.style.setProperty('animation','none','important');
   card.style.setProperty('background',palette.getPropertyValue('--ev-paper').trim()||(dark?'#1b2736':'#ffffff'),'important');
   card.style.setProperty('color',palette.getPropertyValue('--ev-ink').trim()||(dark?'#edf3fb':'#25374f'),'important');
  };
  applyPalette();
  const themeObserver=new MutationObserver(()=>{if(form.isConnected)applyPalette();});
  themeObserver.observe(root,{attributes:true,attributeFilter:['data-theme','data-apex-design','class','style']});
  const observer=new MutationObserver(()=>{if(form.isConnected)return;observer.disconnect();themeObserver.disconnect();for(const [key,value,priority] of previous){if(value)card.style.setProperty(key,value,priority);else card.style.removeProperty(key);}});
  observer.observe(card,{childList:true,subtree:true});
 }
 const results=$('opsCatalogueResults'),selection=$('opsPartSelection'),message=$('opsPartMessage');
 const custom=$('opsCustomPart'),cancel=$('opsCancel'),save=$('opsSaveParts'),close=$('modalClose');
 const catalogueTab=$('opsCatalogueTab'),suggestionsTab=$('opsSuggestionsTab'),count=$('opsSelectedCount');
 let activeCategory='',showingSuggestions=false,saving=false;

 function renderResults(){
  const terms=nameKey(search.value).split(' ');
  const matches=(showingSuggestions?suggestions:catalogue).filter(part=>
   (showingSuggestions||!activeCategory||part.category===activeCategory)&&
   terms.every(term=>nameKey(part.name+' '+part.category+' '+part.aliases).includes(term)));
  results.dataset.suggestions=String(showingSuggestions);
  results.innerHTML=matches.map(part=>{
   const key=nameKey(part.name),recorded=existing(key);
   const detail=recorded?'Already on this asset':showingSuggestions?part.source+' · '+part.line.slice(0,180):part.category;
   return `<label class="catalogue-result"><input type="checkbox" value="${esc(part.name)}" ${recorded?'disabled':selected.has(key)?'checked':''}><span><strong>${esc(part.name)}</strong><small>${esc(detail)}</small></span></label>`;
  }).join('')||`<p class="catalogue-empty">${showingSuggestions&&!suggestions.length?'No replacement parts suggested by the notes.':'No matching parts.'}</p>`;
 }
 function renderSelection(){
  selection.innerHTML=[...selected].map(([key,part])=>`<article class="catalogue-selection" data-key="${esc(key)}">
   <header><h4>${esc(part.name)}</h4><button type="button" aria-label="Remove ${esc(part.name)}" title="Remove part">×</button></header>
   <div class="catalogue-details">
    <label>Qty<input type="number" data-field="qty" aria-label="Quantity for ${esc(part.name)}" min="1" max="999" required value="${esc(part.qty)}"></label>
    <label>Notes<input data-field="notes" aria-label="Notes for ${esc(part.name)}" maxlength="200" value="${esc(part.notes)}"></label>
   </div>
  </article>`).join('')||'<p class="catalogue-empty">Select parts or add a custom part.</p>';
  count.textContent=String(selected.size);
  save.textContent=selected.size?'Add '+selected.size+(selected.size===1?' part':' parts'):'Add parts';
  save.disabled=saving||!selected.size;
 }
 function queuePart(name){
  const key=nameKey(name);
  if(!key){message.textContent='Enter a part name.';return false;}
  if(existing(key)||selected.has(key)){message.textContent=name+' is already on this asset or selected.';return false;}
  selected.set(key,{name,qty:'1',notes:''});
  message.textContent='';
  renderSelection();
  return true;
 }
 function showSuggestions(value){
  showingSuggestions=value;
  catalogueTab.setAttribute('aria-pressed',String(!value));
  suggestionsTab.setAttribute('aria-pressed',String(value));
  category.hidden=value;
  search.value='';
  renderResults();
 }
 catalogueTab.onclick=()=>showSuggestions(false);
 suggestionsTab.onclick=()=>showSuggestions(true);
 search.oninput=renderResults;
 category.onclick=e=>{
  const button=e.target.closest('[data-category]');
  if(!button)return;
  activeCategory=button.dataset.category;
  for(const filter of category.children)filter.setAttribute('aria-pressed',String(filter===button));
  renderResults();
 };
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
 results.onchange=e=>{
  const checkbox=e.target;
  if(checkbox.checked){if(!queuePart(checkbox.value))checkbox.checked=false;}
  else{selected.delete(nameKey(checkbox.value));renderSelection();}
 };
 selection.oninput=e=>{
  const row=e.target.closest('[data-key]');
  const part=row&&selected.get(row.dataset.key);
  if(part&&e.target.dataset.field)part[e.target.dataset.field]=e.target.value;
 };
 selection.onclick=e=>{
  const button=e.target.closest('button');
  if(!button)return;
  selected.delete(button.closest('[data-key]').dataset.key);
  renderResults();
  renderSelection();
  search.focus();
 };
 const addCustom=()=>{if(queuePart(custom.value.trim())){custom.value='';renderResults();}custom.focus();};
 $('opsQueueCustom').onclick=addCustom;
 custom.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addCustom();}};
 cancel.onclick=closeModal;
 form.onsubmit=async e=>{
  e.preventDefault();
  if(saving||!selected.size)return;
  saving=true;
  save.disabled=cancel.disabled=fields.disabled=true;
  close.classList.add('hidden');
  message.textContent='Saving selected parts…';
  try{
   const current=await api.workflow();
   if(!current.ok||!current.workflow)throw Error('Could not refresh the current parts list.');
   ops=current.workflow;
   let skipped=0;
   for(const [key,part] of selected){
    if(existing(key)){selected.delete(key);skipped++;continue;}
    if(!await action({type:'addPart',assetId:id,...part}))throw Error('A part could not be saved. You can retry the remaining selection.');
    added.add(key);
    selected.delete(key);
   }
   if(skipped){
    message.textContent=skipped+' already recorded. No duplicate parts were added.';
    cancel.textContent='Close';
   }else if(form.isConnected)closeModal();
  }catch(error){
   message.textContent=error.message||'Unable to save parts. You can retry the remaining selection.';
  }finally{
   saving=false;
   if(form.isConnected){
    cancel.disabled=fields.disabled=false;
    close.classList.remove('hidden');
    renderResults();
    renderSelection();
   }
  }
 };
 renderResults();
 renderSelection();
 search.focus();
}
function bulkReceiveModal(assetId='',ordersOnly=false,replacementsOnly=false){
 const rows=partList().filter(p=>(!replacementsOnly||!window.ApexRepairWork?.isCosmetic(p.name))&&item(p.assetId)&&!['Completed','On Hold'].includes(ops.jobs[p.assetId]?.status)&&p.received<p.qty&&(!assetId||(Array.isArray(assetId)?assetId.includes(p.assetId):p.assetId===assetId))&&(ordersOnly?p.onOrder>0:assetId||orderedBoard(p.assetId,ops.jobs[p.assetId].parts))).map(p=>({...p,receiveNow:ordersOnly?Math.min(p.qty-p.received,p.onOrder):p.qty-p.received}));
 if(!rows.length){notify('No outstanding parts available to receive.');return;}
 const commands=rows.map(p=>({assetId:p.assetId,partId:p.id,expectedQty:p.qty,expectedReceived:p.received,expectedOnOrder:p.onOrder,qty:p.receiveNow}));
 const devices=new Set(rows.map(p=>p.assetId)).size,total=rows.reduce((n,p)=>n+p.receiveNow,0);
 showModal(ordersOnly?'Receive all outstanding orders':'Receive all outstanding parts','PARTS / GOODS IN',`<form id="opsBulkReceiveForm" class="modal-body"><p><b>${total} unit${total===1?'':'s'} across ${rows.length} part${rows.length===1?'':'s'} · ${devices} device${devices===1?'':'s'}</b></p><p>Confirm only when every listed part has physically arrived. Completed and on-hold jobs are excluded. Fitted quantities stay unchanged.</p><div class="ops-order-lines"><table class="asset-table"><thead><tr><th>Asset</th><th>Part</th><th>Receive now</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${esc(p.assetId)}</td><td>${esc(p.name)}</td><td>${p.receiveNow}</td></tr>`).join('')}</tbody></table></div><div id="opsBulkReceiveError" class="form-error" role="alert"></div><div class="modal-actions"><button id="opsCancel" type="button" class="secondary">Cancel</button><button type="submit" class="primary">Confirm all received</button></div></form>`);
 $('opsCancel').onclick=closeModal;
 $('opsBulkReceiveForm').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;$('opsCancel').disabled=true;
  try{const r=await api.workflowAction({type:'receiveParts',ordersOnly,parts:commands});if(!r.ok){$('opsBulkReceiveError').textContent=r.error||'Receipts could not be saved.';return;}ops=r.workflow;closeModal();draw();notify('All listed receipts saved.');}
  catch{if($('opsBulkReceiveError'))$('opsBulkReceiveError').textContent='Could not confirm receipts. Refresh before retrying.';}
  finally{button.disabled=false;if($('opsCancel'))$('opsCancel').disabled=false;}
 };
}
function receivePartModal(ref){
 const [assetId,partId]=ref.split('|'),p=ops.jobs[assetId]?.parts.find(x=>x.id===partId);if(!p)return;
 const cosmetic=window.ApexRepairWork?.isCosmetic(p.name),onOrder=partList().find(x=>x.assetId===assetId&&x.id===partId)?.onOrder||0;const expectedReceived=p.received,remaining=cosmetic?Math.min(p.qty-p.received,onOrder):p.qty-p.received;if(remaining<=0)return;
 showModal(cosmetic?'Record respray returned':'Mark part received',cosmetic?'RESPRAY / RETURN':'PARTS ORDERED / GOODS IN',`<form id="opsDirectReceive" class="modal-body"><p><b>${esc(p.name)}</b> for <b>${esc(assetId)}</b></p><p>${cosmetic?expectedReceived+' returned · '+remaining+' awaiting return. Confirm only items physically returned from respray.':expectedReceived+' received · '+remaining+' still needed. Confirm only parts physically received and ready to fit. Existing linked purchase orders will be updated.'}</p><label class="field">${cosmetic?'Quantity returned now':'Quantity received now'}<input name="qty" type="number" min="1" max="${remaining}" value="${remaining}" required></label><div id="opsReceiptError" class="form-error" role="alert"></div><div class="modal-actions"><button id="opsCancel" type="button" class="secondary">Cancel</button><button type="submit" class="primary">${cosmetic?'Confirm returned':'Confirm received'}</button></div></form>`);
 $('opsCancel').onclick=closeModal;$('opsDirectReceive').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;
  try{const r=await api.workflowAction({type:'receivePart',assetId,partId,expectedReceived,cosmeticEvent:cosmetic?'return':undefined,qty:Number(new FormData(e.currentTarget).get('qty'))});if(!r.ok){$('opsReceiptError').textContent=r.error||'Receipt could not be saved.';return;}ops=r.workflow;closeModal();draw();notify(cosmetic?'Respray return recorded. Check the finish before marking checked.':'Receipt saved. Refresh Repair Station to record fitting.');}catch{if($('opsReceiptError'))$('opsReceiptError').textContent='Could not confirm receipt. Refresh before retrying.';}finally{button.disabled=false;}
 };
}
function duplicateModal(id){
 const rows=window.ApexPartRequirements.duplicates(ops.jobs[id],ops.orders);if(!rows.length){notify('No unused duplicates can be safely removed.');return;}
 showModal('Review imported duplicates','PARTS / '+id,`<form id="opsDuplicateReview" class="modal-body"><p>The following repeated imported requirements have no received/fitted work, notes or purchase-order links. One original requirement is retained for each part. Review before removing.</p><div class="ops-expanded-list">${rows.map(r=>`<label class="ops-expanded-item"><span><input type="checkbox" name="partId" value="${esc(r.removeId)}" checked> ${esc(r.name)} · Qty ${r.qty}</span><span>Remove unused duplicate</span></label>`).join('')}</div><div id="opsDuplicateError" class="form-error" role="alert"></div><div class="modal-actions"><button type="button" id="opsCancel" class="secondary">Cancel</button><button type="submit" class="primary">Remove selected duplicates</button></div></form>`);
 $('opsCancel').onclick=closeModal;$('opsDuplicateReview').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;const partIds=new FormData(e.currentTarget).getAll('partId');
  try{const r=await api.workflowAction({type:'removeDuplicateParts',assetId:id,partIds});if(!r.ok){$('opsDuplicateError').textContent=r.error||'Duplicates could not be removed.';return;}ops=r.workflow;closeModal();draw();notify('Unused duplicates removed; existing work retained.');}catch{if($('opsDuplicateError'))$('opsDuplicateError').textContent='Refresh and review again before retrying.';}finally{button.disabled=false;}
 };
}
function fitModal(id){
 const [assetId,partId]=id.split('|'),j=ops.jobs[assetId],p=j?.parts.find(x=>x.id===partId);
 if(!p||['Completed','On Hold'].includes(j.status))return;
 const cosmetic=window.ApexRepairWork?.isCosmetic(p.name);
 const max=cosmetic?p.received-p.fitted:p.qty-p.fitted;
 if(max<=0)return;
 showModal(cosmetic?'Check returned respray':'Confirm part fitted',cosmetic?'RESPRAY / FINAL CHECK':'REFURB / REPAIR',`<form class="modal-body" id="opsFitForm"><p>${cosmetic?'Confirm the returned respray has been inspected and accepted for':'Confirm the replacement has actually been fitted to'} <b>${esc(assetId)}</b>.</p><p>${esc(p.name)} · ${max} ${cosmetic?'returned awaiting check':'remaining to fit'}</p>${!cosmetic&&p.received<p.qty?'<p>This confirmation will also record receipt for the fitted quantity without creating another order.</p>':''}<label class="field">${cosmetic?'Quantity checked':'Quantity fitted'}<input type="number" min="1" max="${max}" name="qty" value="${max}" required></label><div class="modal-actions"><button type="button" class="secondary" id="opsCancel">Cancel</button><button class="primary" type="submit">${cosmetic?'Confirm checked':'Confirm fitted'}</button></div></form>`);
 $('opsCancel').onclick=closeModal;const expectedFitted=p.fitted,expectedReceived=p.received,expectedQty=p.qty;
 $('opsFitForm').onsubmit=async e=>{
  e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;
  try{
   const qty=Number(new FormData(e.target).get('qty'));
   const command=cosmetic?{type:'fitPart',assetId,partId,cosmeticEvent:'check',expectedFitted,expectedReceived,qty}:{type:'confirmPartFitted',assetId,partId,expectedQty,expectedReceived,expectedFitted,qty};
   if(await action(command))closeModal();
  }catch{notify('Could not record fitting. Refresh before retrying.');}finally{button.disabled=false;}
 };
}
function undoFitModal(ref){
 const [assetId,partId]=ref.split('|'),job=ops.jobs[assetId],part=job?.parts.find(p=>p.id===partId);
 if(!part||!Number.isSafeInteger(Number(part.fitted))||Number(part.fitted)<=0){notify('No fitted quantity to undo. Refresh the device.');return;}
 if(['Completed','On Hold'].includes(job.status)){notify('Reopen the refurbishment job before correcting fitted parts.');return;}
 if(window.ApexRepairWork?.isCosmetic(part.name)){notify('Use the respray workflow to correct cosmetic work.');return;}
 const expectedFitted=Number(part.fitted),expectedReceived=Number(part.received);
 showModal('Undo fitted part','REFURB / CORRECT FITTING',`<form class="modal-body" id="opsUndoFitForm"><p>Correct <b>${esc(part.name)}</b> on asset <b>${esc(assetId)}</b>.</p><p>${expectedFitted} fitted · ${expectedReceived} received. Received stock and purchase orders remain unchanged.</p><label class="field">Quantity to reverse<input type="number" name="qty" min="1" max="${expectedFitted}" value="1" required></label><label class="field">Reason for correction<textarea name="reason" rows="2" maxlength="200" required placeholder="e.g. Fitted marked accidentally"></textarea></label><p class="section-note">The correction is recorded in Activity History. Any completed Required parts fitted QC check will be reset.</p><div class="form-error" id="opsUndoFitError" role="alert"></div><div class="modal-actions"><button type="button" class="secondary" id="opsCancel">Cancel</button><button type="submit" class="primary">Confirm Undo Fitted</button></div></form>`);
 $('opsCancel').onclick=closeModal;
 $('opsUndoFitForm').onsubmit=async e=>{
  e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;
  try{
   const data=new FormData(e.currentTarget);
   const result=await api.workflowAction({type:'undoFittedPart',assetId,partId,qty:Number(data.get('qty')),reason:String(data.get('reason')||'').trim(),expectedFitted,expectedReceived});
   if(!result.ok){$('opsUndoFitError').textContent=result.error||'Correction was not saved.';return;}
   ops=result.workflow||ops;closeModal();draw();notify('Fitted quantity corrected and recorded in history.');
  }catch(error){if($('opsUndoFitError'))$('opsUndoFitError').textContent='Unable to correct fitting. Refresh and retry.';}
  finally{button.disabled=false;}
 };
}
let palletOrderLoading=false;
async function palletPartsOrder(names){
 if(palletOrderLoading)return;palletOrderLoading=true;
 try{
  const [data,result]=await Promise.all([api.list(),api.workflow()]);if(!data.ok||!result.ok)throw Error(data.error||result.error||'Could not load pallet parts.');
  const plan=window.ApexBulkRefurbPlan.palletOrders(result.workflow,data.items,names);
  if(!plan.lines.length){notify('No unordered replacement parts on these pallets.');return;}
  const groups=new Map();for(const line of plan.lines){const key=line.name.trim().toLowerCase();if(!groups.has(key))groups.set(key,{name:line.name,lines:[],qty:0});const g=groups.get(key);g.lines.push(line);g.qty+=line.qty;}
  const list=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
  showModal('Mark pallet parts as ordered','PALLETS / PARTS ORDERING',`<form class="modal-body" id="palletPartsOrderForm"><p class="section-note">Pallets: <b>${esc(names.join(', '))}</b>. Confirm only parts that have already been ordered. No supplier message or purchase will be sent.</p><div class="ops-metrics"><div><small>Devices on pallets</small><strong>${plan.members}</strong></div><div><small>Outstanding units</small><strong>${plan.lines.reduce((n,l)=>n+l.qty,0)}</strong></div><div><small>Already on order</small><strong>${plan.alreadyOrdered}</strong></div><div><small>Skipped devices</small><strong>${plan.skipped}</strong></div></div><div class="ops-form-grid"><label class="field">Supplier (optional)<input name="supplier" maxlength="120"></label><label class="field">Order reference (optional)<input name="reference" maxlength="90"></label></div><div class="ops-inline-row"><b>Replacement parts to record</b><label><input type="checkbox" id="palletOrderAll" checked> Select all</label></div><div class="ops-order-lines" style="max-height:250px;overflow:auto">${list.map((g,i)=>`<label><input type="checkbox" data-pallet-order-group="${i}" checked><span><b>${esc(g.name)}</b><small>${esc(g.lines.map(l=>l.assetId+' × '+l.qty).join(' · '))}</small></span><strong>${g.qty}</strong></label>`).join('')}</div><p class="section-note">Only selected outstanding replacement quantities change. Respray, fitted and received quantities remain untouched.</p><p id="palletOrderError" class="form-error" role="alert"></p><div class="modal-actions"><button id="palletOrderCancel" type="button" class="secondary">Cancel</button><button type="submit" class="primary" id="palletOrderSubmit">Mark as ordered</button></div></form>`);
  const form=$('palletPartsOrderForm'),all=$('palletOrderAll'),submit=$('palletOrderSubmit'),boxes=[...form.querySelectorAll('[data-pallet-order-group]')];
  const chosen=()=>boxes.filter(b=>b.checked).flatMap(b=>list[Number(b.dataset.palletOrderGroup)].lines);
  const sync=()=>{const count=chosen().reduce((n,l)=>n+l.qty,0);all.checked=boxes.every(b=>b.checked);all.indeterminate=!all.checked&&boxes.some(b=>b.checked);submit.disabled=!count;submit.textContent='Mark '+count+' parts as ordered';};
  all.onchange=()=>{boxes.forEach(b=>b.checked=all.checked);sync();};boxes.forEach(b=>b.onchange=sync);sync();
  $('palletOrderCancel').onclick=closeModal;
  let saving=false;
  form.onsubmit=async e=>{e.preventDefault();if(saving||!chosen().length)return;saving=true;const fields=Object.fromEntries(new FormData(form)),selected=chosen().map(l=>({assetId:l.assetId,partId:l.partId}));const controls=[...form.querySelectorAll('input,button')];controls.forEach(b=>b.disabled=true);
   try{const r=await api.workflowAction({type:'palletPartsOrder',confirmed:true,palletNames:names,expectedSignature:plan.signature,selected,supplier:fields.supplier,reference:fields.reference});
    if(!r.ok)throw Error(r.error||'Could not record order.');ops=r.workflow||ops;draw();closeModal();notify('Parts ordered for '+r.affected+' devices. Undo is available in Purchase Orders → Details.');
   }catch(error){if(form.isConnected)$('palletOrderError').textContent=error.message+' Refresh the preview before retrying.';}finally{saving=false;if(form.isConnected){controls.forEach(b=>b.disabled=false);sync();}}
  };
 }catch(error){notify(error.message);}finally{palletOrderLoading=false;}
}
function newOrderModal(assetId){const needed=partList().filter(p=>p.toOrder>0&&item(p.assetId)&&!['Completed','On Hold'].includes(ops.jobs[p.assetId]?.status)&&(!assetId||(Array.isArray(assetId)?assetId.includes(p.assetId):p.assetId===assetId)));if(!needed.length){notify('No un-ordered part requirements.');return;}
showModal('Create purchase order','PARTS / SUPPLIER ORDER',`<form class="modal-body" id="opsOrderForm"><div class="ops-form-grid"><label class="field">Supplier<input name="supplier" maxlength="120" required placeholder="Supplier name"></label><label class="field">Order reference<input name="reference" maxlength="90"></label><label class="field">Expected delivery<input type="date" name="expectedAt"></label><label class="field">Estimated cost (£)<input type="number" name="cost" min="0" step="0.01" value="0"></label></div><h3>Select parts to order</h3><div class="ops-order-lines">${needed.map((p,i)=>`<label><input type="checkbox" name="part${i}" checked><span><b>${esc(p.name)}</b><small>${esc(p.assetId)} · ${p.toOrder} outstanding</small></span><input type="number" min="1" max="${p.toOrder}" value="${p.toOrder}" name="qty${i}" aria-label="Quantity of ${esc(p.name)}"></label>`).join('')}</div><div class="modal-actions"><button id="opsCancel" type="button" class="secondary">Cancel</button><button class="primary" type="submit">Create purchase order</button></div></form>`);
$('opsCancel').onclick=closeModal;$('opsOrderForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),lines=needed.flatMap((p,i)=>f.has('part'+i)?[{assetId:p.assetId,partId:p.id,qty:Number(f.get('qty'+i))}]:[]);if(!lines.length){notify('Select a part first.');return;}if(await action({type:'createOrder',...Object.fromEntries(f),lines})){closeModal();if(!assetId)setPage('orders');}};}
function orderModal(id){const o=ops.orders.find(x=>x.id===id);if(!o)return;
if(o.status==='Draft'){
 showModal('Review automatic order draft','PARTS / APPROVAL REQUIRED',`<form class="modal-body" id="opsApproveDraft"><p class="section-note">This draft was prepared automatically from outstanding refurb requirements. It has NOT been sent to a supplier.</p><div class="ops-order-lines">${o.lines.map(l=>`<div class="ops-order-line"><b>${esc(l.name)}</b><br><small>${esc(l.assetId)} · ${l.qty} needed</small></div>`).join('')}</div><div class="ops-form-grid"><label class="field">Supplier *<input name="supplier" required placeholder="Choose supplier"></label><label class="field">Expected arrival <input name="expectedAt" type="date"></label><label class="field">Supplier reference <input name="reference" placeholder="Optional"></label></div><div class="modal-actions"><button type="button" class="secondary" id="opsCancel">Close</button><button type="button" class="secondary" id="opsDiscardDraft">Clear draft</button><button class="primary" type="submit">Approve purchase order</button></div></form>`);
 $('opsCancel').onclick=closeModal;$('opsDiscardDraft').onclick=async()=>{if(await apexConfirm('Clear the automatic draft? The original parts requirements remain.')){if(await action({type:'discardDraft',orderId:o.id}))closeModal();}};
 $('opsApproveDraft').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));if(await action({type:'approveDraft',orderId:o.id,...f}))closeModal();};return;
}

showModal('Purchase order '+id,'PARTS / ORDER DETAILS',`<div class="modal-body"><p><b>Supplier:</b> ${esc(o.supplier)} · <b>Expected:</b> ${esc(o.expectedAt||'Not set')} · <b>Status:</b> ${esc(orderState(o))}</p><p><b>Reference:</b> ${esc(o.reference||'—')} · <b>Cost:</b> £${Number(o.cost||0).toFixed(2)}</p><div class="ops-order-lines">${o.lines.map(l=>`<div class="ops-order-line"><b>${esc(l.name)}</b> · ${esc(l.assetId)}<br><small>${l.received} received / ${l.qty} ordered</small></div>`).join('')}</div><form id="opsTrackingForm"><div class="ops-form-grid"><label class="field">Tracking reference<input name="tracking" maxlength="120" value="${esc(o.tracking||'')}"></label><label class="field">Expected date<input type="date" name="expectedAt" value="${esc(o.expectedAt||'')}"></label></div><div class="modal-actions"><button class="secondary" type="button" id="opsCancel">Close</button><button class="secondary" type="button" id="opsPrintOrder">Print PO</button>${o.palletBatch?'<button class="secondary" type="button" id="opsUndoPalletOrder">Undo pallet order</button>':''}<button class="primary" type="submit">Save delivery details</button></div></form></div>`);$('opsCancel').onclick=closeModal;$('opsPrintOrder').onclick=()=>printPurchaseOrder(id);if($('opsUndoPalletOrder'))$('opsUndoPalletOrder').onclick=async()=>{if(!await apexConfirm('Undo this recorded pallet order? Outstanding quantities will be restored only if no part or job has changed. This does not cancel any supplier purchase.'))return;const b=$('opsUndoPalletOrder');b.disabled=true;try{if(await action({type:'undoPalletPartsOrder',orderId:id,confirmed:true}))closeModal();}finally{if(b.isConnected)b.disabled=false;}};$('opsTrackingForm').onsubmit=async e=>{e.preventDefault();if(await action({type:'orderTracking',orderId:id,...Object.fromEntries(new FormData(e.target))}))closeModal();};}
function receiveModal(ref){const [orderId,assetId,partId]=ref.split('|'),o=ops.orders.find(x=>x.id===orderId),l=o?.lines.find(x=>x.assetId===assetId&&x.partId===partId);if(!l)return;
const remaining=l.qty-l.received;showModal('Receive delivery','PURCHASING / GOODS IN',`<form class="modal-body" id="opsReceiveForm"><p><b>${esc(l.name)}</b> for ${esc(assetId)}<br>${esc(o.supplier)} · ${esc(orderId)}</p><p class="section-note">${remaining} outstanding · partial receipt supported.</p><label class="field">Quantity received now<input name="qty" required type="number" min="1" max="${remaining}" value="${remaining}"></label><div class="modal-actions"><button class="secondary" type="button" id="opsCancel">Cancel</button><button class="primary" type="submit">Confirm receipt</button></div></form>`);$('opsCancel').onclick=closeModal;$('opsReceiveForm').onsubmit=async e=>{e.preventDefault();if(await action({type:'receiveOrder',orderId,assetId,partId,qty:Number(new FormData(e.target).get('qty'))}))closeModal();};}
function qcModal(id){const j=ops.jobs[id];if(!j)return;
showModal('Final quality control','APEX / QC CHECKLIST',`<div class="modal-body"><p class="section-note">The job completes automatically once all four checks, replacement parts and respray work are finished.</p><p id="qcLiveStage" role="status">Job stage · ${esc(j.status)}</p><div class="ops-qc-list">${checks.map(k=>`<label><input data-check="${esc(k)}" type="checkbox" ${j.qc?.[k]?'checked':''}><span>${esc(k)}</span></label>`).join('')}</div><div class="modal-actions"><button class="secondary" type="button" id="opsCancel">Close</button><button class="primary" type="button" id="opsPrintQC">Print QC report</button></div></div>`);$('opsCancel').onclick=closeModal;$('opsPrintQC').onclick=()=>{closeModal();printQCReport(id);};const stage=$('qcLiveStage');
 let queue=Promise.resolve(),pending=0;
 document.querySelectorAll('[data-check]').forEach(e=>e.onchange=()=>{
  const check=e.dataset.check,passed=e.checked;
  pending++;e.disabled=true;stage.textContent='Saving checks…';
  $('opsPrintQC').disabled=true;
  queue=queue.then(async()=>{
   try{if(!await action({type:'qc',assetId:id,check,passed}))e.checked=!passed;}
   catch{e.checked=!passed;notify('Could not save QC. Refresh and retry.');}
   finally{
    pending--;e.disabled=false;
    if(!pending&&stage.isConnected){
     stage.textContent='Job stage · '+ops.jobs[id].status;
     $('opsPrintQC').disabled=false;
    }
   }
  });
  return queue;
 });
}
// On-screen A5 worksheet; QR encodes EXACTLY the original Diagnostics / RefurbFlow identity fields.
function worksheetMarkup(id){const a=item(id),j=ops.jobs[id];if(!a)throw Error('Unknown asset');
 const qr=window.ApexAssetLabelQR.qrCodeSvg(window.ApexAssetLabelQR.makePayload(a));
 const reqs=j?.parts||a.refurbishment?.repairs||[];
 const ref=a.refurbishment||{};const latest=Array.isArray(ref.reports)?ref.reports.find(r=>r.key===ref.latestKey)||ref.reports.at(-1):ref;const notes=latest?.notes||ref.notes||'';const cos=latest?.cosmeticIssues||ref.cosmeticIssues||'';
 const worksheetNotes=[
  ['Cosmetic findings',cos],['Inspection notes',notes],
  ['Refurbishment comments',refurbNoteView(a).text],['Repair job notes',j?.notes]
 ];
 const worksheetNotesMarkup=worksheetNotes.map(([label,value])=>{
  const lines=String(value??'').split(/\r\n?|\n/).map(line=>line.trim().replace(/^(?:[•☐▪◦]|[-*] (?=\S))\s*/u,'').trim()).filter(Boolean);
  if(!lines.length)return '';
  const entries=lines.map(line=>{
   const fault=line.match(/^(.+? — FAIL(?: \/ .+? — FAIL)*)(?: — (.*))?$/);
   const body=fault?'<strong>'+esc(fault[1])+'</strong>'+(fault[2]?' — '+esc(fault[2]):''):esc(line);
   return '<li style="display:list-item;list-style:disc outside;margin:0 0 0.7mm;line-height:1.35;overflow-wrap:anywhere;break-inside:avoid">'+body+'</li>';
  }).join('');
  return '<div class="ops-sheet-note" style="white-space:normal;max-height:none;overflow:visible"><b style="display:block;break-after:avoid">'+esc(label)+'</b><ul style="display:block;padding:0 0 0 5mm;margin:0.8mm 0 2mm">'+entries+'</ul></div>';
 }).join('')||'<p class="ops-sheet-note">No inspection or refurbishment notes submitted yet.</p>';
 return `<div class="ops-sheet"><header><div><b>APEX / REFURB MANAGEMENT</b><h1>DEVICE REPAIR WORKSHEET</h1><small>Print date: ${esc(new Date().toLocaleDateString('en-GB'))} · A4</small></div><div class="ops-paper-qr">${qr}</div></header><h2>${esc(deviceName(a))}</h2><div class="ops-sheet-cols"><span><b>ASSET ID</b><br>${window.ApexReportBarcode.inline(a.id,window.ApexAssetBarcode)}</span><span><b>SERIAL</b><br>${esc(a.serial||'—')}</span><span><b>CONDITION</b><br>${esc(a.condition)}</span><span><b>JOB STATUS</b><br>${esc(j?.status||'Received')}</span></div><h3>REPLACEMENT PARTS & REPAIRS</h3><table><thead><tr><th style="width:12mm">✓</th><th>Part / action required</th><th style="width:13mm">Qty</th></tr></thead><tbody>${reqs.map(p=>`<tr><td>☐</td><td>${esc(p.name)}</td><td>${Number(p.qty||p.quantity)||1}</td></tr>`).join('')||'<tr><td>☐</td><td>No replacement parts recorded</td><td>—</td></tr>'}</tbody></table><h3>COSMETIC / REFURB NOTES</h3>${worksheetNotesMarkup}<h3>FINAL CHECKS</h3><div class="ops-sheet-checks">${checks.map(k=>`<span>☐ ${esc(k)}</span>`).join('')}</div><footer><div>Technician: __________________________</div><div>Date: __________________</div></footer><div class="ops-paper-bottom">Place inside laptop · QR is the matching RefurbFlow / APEX Diagnostics device identity</div></div>`;}
let printCleanup=null;
function printDocument(markup,title='APEX report',paper='A4'){markup=window.ApexReportBarcode.printStyles+markup;if(window.ApexReportPreview?.capture){window.ApexReportPreview.capture(markup,title,paper,'report');return;}if(printCleanup)printCleanup();const pane=document.createElement('div');pane.id='opsPrintArea';pane.innerHTML=markup;window.ApexReportBrand.apply(pane);document.body.appendChild(pane);
const style=document.createElement('style');style.id='opsPageSize';style.textContent=`@page{size:${paper};margin:0}`;document.head.appendChild(style);
let done=false;const cleanup=()=>{if(done)return;done=true;window.removeEventListener('afterprint',cleanup);style.remove();pane.remove();printCleanup=null;};printCleanup=cleanup;window.addEventListener('afterprint',cleanup,{once:true});setTimeout(cleanup,45000);window.print();}
function printWorksheet(id){if(!id){const first=sortJobs()[0];if(!first){notify('Open a refurbishment job first.');return;}id=first.assetId;}try{printDocument(worksheetMarkup(id),'Refurb worksheet','A4');}catch(e){notify(e.message);}}
function printBatchWorksheets(ids){const list=ids.filter(id=>item(id));if(!list.length){notify('No refurbishment jobs to print.');return;}printDocument(list.map(worksheetMarkup).join(''),'Refurbishment job pack','A4');}
function qcMarkup(id){const a=item(id),j=ops.jobs[id];if(!a||!j)throw Error('A selected device has no refurbishment job for a QC report.');
 const tests=a.diagnosticTests||{};const records=Object.entries(tests).filter(([name,result])=>['pass','fail'].includes(String(result?.status||result).toLowerCase()));
 const content=`<div class="ops-sheet"><header><div><b>APEX / QUALITY CONTROL</b><h1>FINAL DEVICE INSPECTION</h1><small>Report generated ${esc(new Date().toLocaleDateString('en-GB'))}</small></div><div class="ops-paper-qr">${window.ApexAssetLabelQR.qrCodeSvg(window.ApexAssetLabelQR.makePayload(a))}</div></header><h2>${esc(deviceName(a))}</h2><div class="ops-sheet-cols"><span><b>ASSET</b><br>${window.ApexReportBarcode.inline(id,window.ApexAssetBarcode)}</span><span><b>SERIAL</b><br>${esc(a.serial||'—')}</span><span><b>STAGE</b><br>${esc(j.status)}</span><span><b>TECHNICIAN</b><br>${esc(j.technician||'Unassigned')}</span></div><h3>REPAIR COMPLETION</h3><table><thead><tr><th>Required item</th><th>Fitted</th><th>Needed</th></tr></thead><tbody>${j.parts.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.fitted}</td><td>${p.qty}</td></tr>`).join('')||'<tr><td colspan="3">No replacement parts required</td></tr>'}</tbody></table><h3>QUALITY CONTROL CHECKLIST</h3>${checks.map(k=>`<p>${j.qc?.[k]?'☑':'☐'} ${esc(k)}</p>`).join('')}<h3>IMPORTED APEX DIAGNOSTICS RESULTS</h3><table><thead><tr><th>Test</th><th>Result</th></tr></thead><tbody>${records.map(([name,r])=>`<tr><td>${esc(name)}</td><td>${esc(r.status||r)}</td></tr>`).join('')||'<tr><td colspan="2">No completed tests received</td></tr>'}</tbody></table><footer><span>QC approved by: ____________________</span><span>Date: __________________</span></footer></div>`;
return content;}
function printQCReport(id){printBatchQC([id]);}
function printBatchQC(ids){try{printDocument(ids.map(qcMarkup).join(''),'QC reports','A4');}catch(error){notify(error.message);}}
function printPurchaseOrder(id){const o=ops.orders.find(x=>x.id===id);if(!o)return;
const content=`<div class="ops-sheet"><header><div><b>APEX / PROCUREMENT</b><h1>PURCHASE ORDER · ${esc(o.id)}</h1><small>Created ${esc(fmtDate(o.createdAt))}</small></div></header><h2>${esc(o.supplier)}</h2><div class="ops-sheet-cols"><span><b>SUPPLIER REF</b><br>${esc(o.reference||'—')}</span><span><b>EXPECTED DELIVERY</b><br>${esc(o.expectedAt||'To be confirmed')}</span><span><b>TRACKING</b><br>${esc(o.tracking||'—')}</span><span><b>TOTAL COST</b><br>£${Number(o.cost||0).toFixed(2)}</span></div><h3>ORDER LINES</h3><table><thead><tr><th>Asset ID</th><th>Description</th><th>Ordered</th><th>Received</th></tr></thead><tbody>${o.lines.map(l=>`<tr>${window.ApexReportBarcode.td(l.assetId,window.ApexAssetBarcode)}<td>${esc(l.name)}</td><td>${l.qty}</td><td>${l.received}</td></tr>`).join('')}</tbody></table><p class="ops-sheet-note">${esc(o.notes||'')} </p><footer><span>Checked by: _____________________</span><span>Received date: __________________</span></footer></div>`;
closeModal();printDocument(content,'Supplier purchase order','A4');}
function printPartsReport(){const p=partList();const pages=`<div class="ops-sheet"><h1>APEX — PARTS REQUIREMENTS</h1><p>${esc(new Date().toLocaleDateString('en-GB'))}</p><table><thead><tr><th>Asset</th><th>Part</th><th>Needed</th><th>Received</th><th>To order</th></tr></thead><tbody>${p.map(x=>`<tr>${window.ApexReportBarcode.td(x.assetId,window.ApexAssetBarcode)}<td>${esc(x.name)}</td><td>${x.qty}</td><td>${x.received}</td><td>${x.toOrder}</td></tr>`).join('')}</tbody></table><h2>SUPPLIER PURCHASE ORDERS</h2><table><thead><tr><th>PO</th><th>Supplier</th><th>Due</th><th>Status</th></tr></thead><tbody>${ops.orders.map(o=>`<tr><td>${esc(o.id)}</td><td>${esc(o.supplier)}</td><td>${esc(o.expectedAt||'—')}</td><td>${esc(orderState(o))}</td></tr>`).join('')}</tbody></table></div>`;printDocument(pages,'Parts report','A4');}
function printRefurbPartsReport(selectedAssetIds){
 const rows=window.ApexRefurbExport.requiredPartsRows(items,ops,Array.isArray(selectedAssetIds)?selectedAssetIds:undefined);
 const content=`<div class="ops-sheet"><header><div><b>APEX / REFURBFLOW</b><h1>REFURB PARTS REQUIRED</h1><small>Generated ${esc(new Date().toLocaleDateString('en-GB'))}</small></div></header><table><thead><tr>${rows[0].map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(line=>`<tr>${line.map((cell,i)=>i===0?window.ApexReportBarcode.td(cell,window.ApexAssetBarcode):`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')||'<tr><td colspan="4">No refurbishment parts recorded</td></tr>'}</tbody></table></div>`;
 printDocument(content,'Refurb parts required','A4');
}
function printDiagnosticsReports(ids){
 const selected=ids.map(item);if(selected.some(a=>!a)){notify('A selected device is no longer in inventory. Refresh and try again.');return;}
 const markup=selected.map(a=>{
  const records=Object.entries(a.diagnosticTests||{}).filter(([name,r])=>['pass','fail'].includes(String(r?.status||r).toLowerCase()));
  return '<div class="ops-sheet"><header><div><b>APEX / DIAGNOSTICS</b><h1>DEVICE DIAGNOSTICS REPORT</h1><small>Generated '+esc(new Date().toLocaleDateString('en-GB'))+'</small></div></header><h2>'+esc(deviceName(a))+'</h2><div class="ops-sheet-cols"><span><b>ASSET ID</b><br>'+window.ApexReportBarcode.inline(a.id,window.ApexAssetBarcode)+'</span><span><b>SERIAL</b><br>'+esc(a.serial||'Not recorded')+'</span><span><b>GRADE</b><br>'+esc(a.condition||'Not assessed')+'</span><span><b>STATUS</b><br>'+esc(a.status)+'</span></div><h3>RECORDED DIAGNOSTICS</h3><table><thead><tr><th>Test</th><th>Result</th></tr></thead><tbody>'+records.map(([name,r])=>'<tr><td>'+esc(typeof APEX_TEST_LABELS!=='undefined'?(APEX_TEST_LABELS[name]||name):name)+'</td><td>'+esc(String(r?.status||r).toUpperCase())+'</td></tr>').join('')+(records.length?'':'<tr><td colspan="2">No completed diagnostics results recorded.</td></tr>')+'</tbody></table></div>';
 }).join('');printDocument(markup,'Device diagnostics reports','A4');
}
// Wrap existing UI flows to keep job view and hub records synchronized.
const originalOpenAsset=openAsset;openAsset=function(...args){const r=originalOpenAsset(...args);load(true);return r;};
const originalRefresh=refresh;refresh=async function(...args){await originalRefresh(...args);if(!$('appPage').classList.contains('hidden'))await load(true);};
const originalSetPage=setPage;setPage=function(page,force){const result=originalSetPage(page,force);if(result&&pages[page])load(true);return result;};
$('opsPrintJob').onclick=()=>printWorksheet(activeAssetId);
$('reportJobSheet').onclick=()=>{const jobs=sortJobs();showModal('Print job worksheet','APEX / PRINT A4',`<div class="modal-body"><label class="field">Select laptop<select id="opsPrintAsset">${jobs.map(j=>`<option value="${esc(j.assetId)}">${esc(j.assetId)} · ${esc(deviceName(item(j.assetId)))}</option>`).join('')}</select></label><div class="modal-actions"><button class="secondary" type="button" id="opsCancel">Cancel</button><button class="primary" type="button" id="opsPrintSelected">Print A4 worksheet</button></div></div>`);$('opsCancel').onclick=closeModal;$('opsPrintSelected').onclick=()=>{const id=$('opsPrintAsset')?.value;closeModal();printWorksheet(id);};};
$('reportPartsSheet').onclick=printPartsReport;
window.ApexOps=Object.freeze({palletPartsOrder,printDocument,printBatchQC,printDiagnosticsReports,printWorksheet,printBatchWorksheets,printPartsReport,printRefurbPartsReport,printQCReport,printPurchaseOrder,orderModal,load,orderParts:newOrderModal,receiveParts:bulkReceiveModal,receivePart:receivePartModal,fitPart:fitModal,quality:qcModal,reviewDuplicates:duplicateModal,openJob:jobModal,action,markPartOrdered});
})();

