'use strict';
const api=window.apexInventory;
const core=window.ApexInventoryCore;
const $=id=>document.getElementById(id);
let cloudRefreshFailed=false,cloudLastRefresh=0;
let inventoryIndex=null;
let items=[],managedLocations=[],managedPallets=[],currentPage='dashboard',activeAssetId=null,dirty=false,toastTimer,scannerControls=null,cameraStream=null,scanRunning=false,syncMode='local',syncBusy=false,inventoryPageIndex=0,lastHubVersion=null,lastFullRefreshAt=0;
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shortDate=s=>s?new Date(s).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
const grade=a=>`<span class="grade-badge grade-${html(a.grade||'Pending')}">${html(a.grade||'Pending')}</span>`;
const state=a=>`<span class="status ${a==='Processed'?'ready':'testing'}">● ${html(a||'Awaiting Processing')}</span>`;
function notify(msg,kind='info'){$('toast').dataset.kind=kind;$('toast').textContent=msg;$('toast').classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.add('hidden'),3200);}
const PAGE_NAMES={actionCentre:'Smart Action Centre',connect:'APEX Connect',labelStudio:'Labels & Printing',assetLabels:'Labels & Printing',qaStickers:'Labels & Printing',refurbWorkspace:'Refurbishment',dispatch:'Dispatch',dashboard:'Dashboard',inventory:'Inventory',scan:'Inventory',workstation:'Workstation',asset:'Inventory',locations:'Locations',bulk:'Scan',reports:'Reports',users:'Users',settings:'Admin Centre',pallets:'Pallets',palletLocations:'Pallet locations',palletLocationDetail:'Pallet locations',completedQA:'Completed QA',containerInventory:'Inventory contents'};
const PAGE_SUBS={actionCentre:'Workshop priorities',connect:'Team messages',labelStudio:'Custom Asset Labels',assetLabels:'Asset Labels',qaStickers:'QA Stickers',refurbWorkspace:'Work queue',dispatch:'Microdream pallets',dashboard:'Overview',inventory:'Asset register',scan:'Scan asset',workstation:'Smart Barcode Workstation',asset:'Asset details',locations:'Warehouse',bulk:'Batch transfer',reports:'Export',users:'Access',settings:'Configuration',pallets:'Register',palletLocations:'Storage',palletLocationDetail:'Location pallets',completedQA:'Archived assets & manifest',containerInventory:'Contained items'};
function setPage(page,force=false){
 if(!PAGE_NAMES[page])return false;
 if(currentPage==='asset'&&dirty&&!force){apexConfirm('Leave this asset without saving your changes?',{title:'Discard unsaved changes?',tone:'warning',confirmLabel:'Discard changes'}).then(ok=>{if(ok){dirty=false;setPage(page,true);}});return false;}
 if(currentPage==='scan'&&page!=='scan')stopCamera();dirty=false;currentPage=page;document.documentElement.dataset.apexPage=page;
 for(const name of Object.keys(PAGE_NAMES))$(name+'Page').classList.toggle('hidden',name!==page);
 document.querySelectorAll('.menu-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page||(['asset','scan'].includes(page)&&b.dataset.page==='inventory')));
 $('breadPage').textContent=PAGE_NAMES[page];$('breadSub').textContent=PAGE_SUBS[page];
 document.querySelector('.main').scrollTop=0;render();if(page==='dispatch')window.ApexDispatchCentre?.open();return true;
}
function rows(data,actions){
 if(!data.length)return '<div class="empty"><strong>No assets found</strong>Scan another ID or add a new asset.</div>';
 return `<table class="asset-table"><thead><tr><th>Asset ID</th><th>Full device name</th><th>Condition</th><th>Location</th><th>Status</th>${actions?'<th>Action</th>':''}</tr></thead><tbody>${data.map(a=>`<tr><td><button class="asset-link" data-asset="${html(a.id)}">${html(a.id)}</button></td><td><b>${html(deviceName(a))}</b><div class="section-note">${html(a.serial||a.productType)}</div></td><td>${conditionBadge(a.condition)}</td><td>${html(a.location||'Unassigned')}</td><td>${state(a.status)}</td>${actions?`<td class="v32-row-actions"><button type="button" class="v3-delete" data-delete-asset="${html(a.id)}" aria-label="Delete ${html(a.id)}">Delete</button></td>`:''}</tr>`).join('')}</tbody></table>`;
}
function deviceName(a){const maker=String(a.manufacturer||'').trim(),model=String(a.model||'').trim();return !maker?model||'New asset':model.toLowerCase().startsWith(maker.toLowerCase()+' ')?model:maker+(model?' '+model:'');}
function conditionBadge(c){const cls=['A','Excellent'].includes(c)?'cond-good':['D'].includes(c)?'cond-bad':['C','Fair'].includes(c)?'cond-warn':'cond-neutral';return `<span class="condition-pill ${cls}">${html(c||'Not assessed')}</span>`;}
function legacyInventoryRender(){
 const sorted=[...items].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
 $('sideCount').textContent=$('mTotal').textContent=$('inventoryCount').textContent=items.length;
 $('mReady').textContent=items.filter(a=>a.status==='Processed').length;
 $('mTesting').textContent=items.filter(a=>a.status==='Awaiting Processing').length;
 $('mRepair').textContent=items.filter(a=>a.grade==='D'||a.condition==='D').length;
 $('recentTable').innerHTML=rows(sorted.slice(0,4),false);
 const locationCounts=new Map(managedLocations.map(name=>[name,0]));
 for(const asset of items){const name=asset.location||'Unassigned';locationCounts.set(name,(locationCounts.get(name)||0)+1);}
 const locations=[...locationCounts.keys()].sort();const previous=$('locationFilter').value;
 $('locationFilter').innerHTML='<option value="">All locations</option>'+locations.map(l=>`<option value="${html(l)}">${html(l)}</option>`).join('');$('locationFilter').value=locations.includes(previous)?previous:'';
 $('locationSummary').innerHTML=locations.length?locations.map(loc=>`<button class="location-chip" data-location="${html(loc)}"><span>${html(loc)}</span><strong>${locationCounts.get(loc)||0}</strong></button>`).join(''):'<span class="section-note">No locations yet.</span>';
 const gradeCounts=new Map();
 for(const asset of items)gradeCounts.set(asset.grade,(gradeCounts.get(asset.grade)||0)+1);
 $('gradeSummary').innerHTML=['A','B','C','D','Pending'].map(g=>`<div class="grade-tile"><b>${g}</b><small>${gradeCounts.get(g)||0} assets</small></div>`).join('');
 const q=$('inventorySearch').value.trim().toLowerCase(),loc=$('locationFilter').value,g=$('gradeFilter').value,s=$('statusFilter').value;
 const filtered=sorted.filter(a=>(!loc||a.location===loc)&&(!g||a.grade===g)&&(s==='All statuses'||a.status===s)&&(!q||[a.id,a.model,a.manufacturer,a.serial,a.location,a.pallet,a.sku,a.processor,a.gpu,a.productType].some(v=>String(v??'').toLowerCase().includes(q)))&&(!window.ApexInventoryTracker||window.ApexInventoryTracker.matches(a)));
 // Only draw the current page. Exports and scans still use the entire items array.
 const ordered=window.ApexInventorySort?window.ApexInventorySort.sort(filtered,window.ApexWorkflowSnapshot):filtered;
 const pageSize=100, pageCount=Math.max(1,Math.ceil(ordered.length/pageSize));
 inventoryPageIndex=Math.min(Math.max(0,inventoryPageIndex),pageCount-1);
 const first=inventoryPageIndex*pageSize;
 $('inventoryTable').innerHTML=rows(ordered.slice(first,first+pageSize),true)+
  `<div class="v395-pagebar" role="navigation" aria-label="Inventory pages"><span>${filtered.length?`${first+1}–${Math.min(filtered.length,first+pageSize)} of ${filtered.length} devices`:'0 devices'} · Page ${inventoryPageIndex+1} of ${pageCount}</span><div><button type="button" data-inventory-page="prev" ${inventoryPageIndex===0?'disabled':''} aria-label="Previous page">← Previous</button><button type="button" data-inventory-page="next" ${inventoryPageIndex>=pageCount-1?'disabled':''} aria-label="Next page">Next →</button></div></div>`;
 $('inventoryTable').querySelectorAll('[data-inventory-page]').forEach(button=>button.onclick=()=>{
   inventoryPageIndex+=button.dataset.inventoryPage==='next'?1:-1;
   render();
 });
 document.querySelectorAll('[data-asset]').forEach(b=>b.onclick=()=>openAsset(b.dataset.asset));
 document.querySelectorAll('[data-print-asset]').forEach(b=>b.onclick=()=>openAssetPrintDialog(b.dataset.printAsset));
 document.querySelectorAll('[data-delete-asset]').forEach(b=>b.onclick=()=>window.apexDeleteAsset?.(b.dataset.deleteAsset));
 document.querySelectorAll('[data-location]').forEach(b=>b.onclick=()=>window.ApexContainerInventory?.open('location',b.dataset.location));
 renderSupplementalPages();window.ApexInventoryTracker?.decorate();window.ApexInventoryRefinement?.decorate();window.ApexPalletPage?.render();window.ApexPalletLocations?.render();window.ApexCompletedQAUI?.render();
}
function render(){
 if(typeof inventoryIndex==='undefined'||!window.ApexInventoryPerformance)return legacyInventoryRender();
 const index=(typeof inventoryIndex!=='undefined'&&window.ApexInventoryPerformance)
  ?(inventoryIndex||(inventoryIndex=window.ApexInventoryPerformance.build(items)))
  :{sorted:[...items].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)),
    stats:{processed:items.filter(a=>a.status==='Processed').length,awaiting:items.filter(a=>a.status==='Awaiting Processing').length,
      needsRepair:items.filter(a=>a.grade==='D'||a.condition==='D').length},
    filter:({query='',location='',grade='',status='All statuses',matches}={})=>sorted.filter(a=>
      (!location||a.location===location)&&(!grade||a.grade===grade)&&(status==='All statuses'||a.status===status)&&
      (!query||[a.id,a.model,a.manufacturer,a.serial,a.location,a.pallet,a.sku,a.processor,a.gpu,a.productType].some(v=>String(v??'').toLowerCase().includes(query)))&&
      (!matches||matches(a)))};
 const sorted=index.sorted;
 $('sideCount').textContent=$('mTotal').textContent=$('inventoryCount').textContent=items.length;
 $('mReady').textContent=index.stats.processed;
 $('mTesting').textContent=index.stats.awaiting;
 $('mRepair').textContent=index.stats.needsRepair;
 $('recentTable').innerHTML=rows(sorted.slice(0,4),false);
 const locationCounts=new Map(managedLocations.map(name=>[name,0]));
 for(const asset of items){const name=asset.location||'Unassigned';locationCounts.set(name,(locationCounts.get(name)||0)+1);}
 const locations=[...locationCounts.keys()].sort();const previous=$('locationFilter').value;
 $('locationFilter').innerHTML='<option value="">All locations</option>'+locations.map(l=>`<option value="${html(l)}">${html(l)}</option>`).join('');$('locationFilter').value=locations.includes(previous)?previous:'';
 $('locationSummary').innerHTML=locations.length?locations.map(loc=>`<button class="location-chip" data-location="${html(loc)}"><span>${html(loc)}</span><strong>${locationCounts.get(loc)||0}</strong></button>`).join(''):'<span class="section-note">No locations yet.</span>';
 const gradeCounts=new Map();
 for(const asset of items)gradeCounts.set(asset.grade,(gradeCounts.get(asset.grade)||0)+1);
 $('gradeSummary').innerHTML=['A','B','C','D','Pending'].map(g=>`<div class="grade-tile"><b>${g}</b><small>${gradeCounts.get(g)||0} assets</small></div>`).join('');
 const q=$('inventorySearch').value.trim().toLowerCase(),loc=$('locationFilter').value,g=$('gradeFilter').value,s=$('statusFilter').value;
 const filtered=index.filter({query:q,location:loc,grade:g,status:s,matches:window.ApexInventoryTracker?a=>window.ApexInventoryTracker.matches(a):null});
 // Only draw the current page. Exports and scans still use the entire items array.
 const ordered=window.ApexInventorySort?window.ApexInventorySort.sort(filtered,window.ApexWorkflowSnapshot):filtered;
 const pageSize=100, pageCount=Math.max(1,Math.ceil(ordered.length/pageSize));
 inventoryPageIndex=Math.min(Math.max(0,inventoryPageIndex),pageCount-1);
 const first=inventoryPageIndex*pageSize;
 $('inventoryTable').innerHTML=rows(ordered.slice(first,first+pageSize),true)+
  `<div class="v395-pagebar" role="navigation" aria-label="Inventory pages"><span>${filtered.length?`${first+1}–${Math.min(filtered.length,first+pageSize)} of ${filtered.length} devices`:'0 devices'} · Page ${inventoryPageIndex+1} of ${pageCount}</span><div><button type="button" data-inventory-page="prev" ${inventoryPageIndex===0?'disabled':''} aria-label="Previous page">← Previous</button><button type="button" data-inventory-page="next" ${inventoryPageIndex>=pageCount-1?'disabled':''} aria-label="Next page">Next →</button></div></div>`;
 $('inventoryTable').querySelectorAll('[data-inventory-page]').forEach(button=>button.onclick=()=>{
   inventoryPageIndex+=button.dataset.inventoryPage==='next'?1:-1;
   render();
 });

 document.querySelectorAll('[data-asset]').forEach(b=>b.onclick=()=>openAsset(b.dataset.asset));
 document.querySelectorAll('[data-print-asset]').forEach(b=>b.onclick=()=>openAssetPrintDialog(b.dataset.printAsset));
 document.querySelectorAll('[data-delete-asset]').forEach(b=>b.onclick=()=>window.apexDeleteAsset?.(b.dataset.deleteAsset));
 document.querySelectorAll('[data-location]').forEach(b=>b.onclick=()=>window.ApexContainerInventory?.open('location',b.dataset.location));
 renderSupplementalPages();window.ApexInventoryTracker?.decorate();window.ApexInventoryRefinement?.decorate();window.ApexPalletPage?.render();window.ApexPalletLocations?.render();window.ApexCompletedQAUI?.render();
}
function summarizeLocations(){
 const map=new Map(managedLocations.filter(name=>String(name).trim().toLowerCase()!=='unassigned').map(name=>[name,[]]));
 for(const item of items){const location=item.location||'Unassigned';if(location.trim().toLowerCase()==='unassigned')continue;if(!map.has(location))map.set(location,[]);map.get(location).push(item);}
 return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([location,assets])=>({location,assets}));
}
const reservedDeviceLocation=name=>['unassigned','completed qa','microdream'].includes(String(name||'').trim().toLowerCase());
function renderSupplementalPages(){
 const locs=summarizeLocations();
 $('locationCards').innerHTML=`<div class="loc-metric"><span>Active locations</span><strong>${locs.length}</strong><small>Locations with recorded assets</small></div><div class="loc-metric"><span>Assets tracked</span><strong>${items.length}</strong><small>Current inventory</small></div><div class="loc-metric"><span>Processed</span><strong>${items.filter(a=>a.status==='Processed').length}</strong><small>Finished devices</small></div>`;
 $('locationsTable').innerHTML=locs.length?`<table class="asset-table locations-table"><thead><tr><th>Location</th><th>Assets</th><th>Processed</th><th></th></tr></thead><tbody>${locs.map(l=>`<tr><td><b>${html(l.location)}</b></td><td>${l.assets.length}</td><td>${l.assets.filter(a=>a.status==='Processed').length}</td><td class="v344-location-actions"><button class="text-button" data-jump-location="${html(l.location)}">View assets →</button>${reservedDeviceLocation(l.location)?'':`<button class="text-button" type="button" data-rename-device-location="${html(l.location)}" aria-label="Rename location ${html(l.location)}">Rename</button>`}${l.location.toLowerCase()==='unassigned'?'':`<button class="v344-delete-location" type="button" data-delete-location="${html(l.location)}" aria-label="Delete location ${html(l.location)}" title="Delete location">Delete</button>`}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No inventory locations yet.</div>';
 document.querySelectorAll('[data-jump-location]').forEach(b=>b.onclick=()=>window.ApexContainerInventory?.open('location',b.dataset.jumpLocation));
 document.querySelectorAll('[data-rename-device-location]').forEach(b=>b.onclick=()=>renameDeviceLocation(b.dataset.renameDeviceLocation));
 document.querySelectorAll('[data-delete-location]').forEach(b=>b.onclick=()=>confirmDeleteLocation(b.dataset.deleteLocation));
 $('reportTotal').textContent=items.length;$('reportProcessed').textContent=items.filter(a=>a.status==='Processed').length;$('reportAwaiting').textContent=items.filter(a=>a.status==='Awaiting Processing').length;
 $('reportLocationSummary').innerHTML=locs.length?locs.map(l=>`<div class="report-location"><span>${html(l.location)}</span><strong>${l.assets.length} assets</strong></div>`).join(''):'<p class="section-note">No locations yet.</p>';
 $('settingsConnectionText').textContent=syncMode==='cloud'?'Shared cloud inventory · Supabase':syncMode==='shared'?'Connected to shared inventory hub · refreshed every four seconds':'Local workspace · this computer only';
}
function renameDeviceLocation(name){
 if(reservedDeviceLocation(name))return;
 const same=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();
 const count=items.filter(a=>!a.deletedAt&&same(a.location,name)).length;
 showModal('Rename location','INVENTORY / LOCATIONS',`<form id="renameDeviceLocationForm" class="modal-body management-create-form"><p>Rename the device location <strong>${html(name)}</strong>. ${count} assigned asset(s) will retain their original asset and pallet IDs.</p><label class="field">New location name<input name="name" maxlength="90" required autocomplete="off" value="${html(name)}"></label><div class="form-error" id="renameDeviceLocationError" role="alert"></div><div class="modal-actions"><button type="button" class="secondary" id="renameDeviceLocationCancel">Cancel</button><button class="primary" type="submit">Save name</button></div></form>`);
 const form=$('renameDeviceLocationForm'),error=$('renameDeviceLocationError'),submit=form.querySelector('[type=submit]'),cancel=$('renameDeviceLocationCancel');
 cancel.onclick=closeModal;form.elements.name.select();
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled)return;
  const next=form.elements.name.value.trim().replace(/\s+/g,' ');
  if(!next||/[<>\r\n]/.test(next)||next.length>90||reservedDeviceLocation(next)){error.textContent='Enter a valid, non-reserved location name.';return;}
  if(same(next,name)){error.textContent='Enter a different location name. Case-only renames are not supported.';return;}
  if(summarizeLocations().some(l=>same(l.location,next))){error.textContent='This location already exists. Choose a unique name.';return;}
  submit.disabled=true;cancel.disabled=true;error.textContent='';
  let created=false;
  try{
   const added=await api.addLocation(next);
   if(!added?.ok){error.textContent=added?.error||'Could not create the new name. Refresh to confirm before retrying.';return;}
   created=true;
   // Existing backend transfer removes only the old device-location name.
   // This is a two-step operation; never delete the new location to recover
   // from an ambiguous response or a concurrent inventory change.
   let moved;
   if(syncMode==='cloud'){
    // Cloud delete only accepts an empty location. Use the existing
    // guarded asset-location batch API, preserving pallet membership.
    const affected=items.filter(a=>!a.deletedAt&&same(a.location,name));
    const groupId='rename-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
    for(let i=0;i<affected.length;i+=300){
     const batch=affected.slice(i,i+300);
     const result=await api.bulkSetAssetLocation({ids:batch.map(a=>a.id),location:next,groupId,expectedAssignments:batch.map(a=>({id:a.id,location:a.location,pallet:a.pallet,updatedAt:a.updatedAt}))});
     if(!result.ok)throw Error(result.error||'Asset locations were not fully updated.');
    }
    moved=await api.deleteLocation(name,'');
   }else{
    moved=await api.deleteLocation(name,next);
   }
   if(!moved?.ok){error.textContent='New location created, but rename was not confirmed. Refresh Locations and inspect both names before retrying. '+(moved?.error||'');await refresh();return;}
   closeModal();await refresh();notify('Location renamed to '+next);
  }catch(e){error.textContent=created?'Rename was not confirmed. Refresh and inspect both names before retrying. '+(e.message||''):'Could not confirm the new location. Refresh before retrying.';await refresh();}
  finally{submit.disabled=false;cancel.disabled=false;}
 };
}
function confirmDeleteLocation(name){
 const affected=items.filter(a=>(a.location||'Unassigned').toLowerCase()===name.toLowerCase());
 const alternatives=[...new Set([...managedLocations,...items.map(a=>a.location||'Unassigned'),'Unassigned'])].filter(l=>l.toLowerCase()!==name.toLowerCase()).sort();
 const needMove=affected.length>0;
 showModal('Delete location','INVENTORY / LOCATIONS',`<div class="modal-body v344-location-dialog"><p>Delete <strong>${html(name)}</strong> from the location list?</p>${needMove?`<p class="v344-move-note">${affected.length} laptop${affected.length===1?' is':'s are'} currently assigned here. Select where to move ${affected.length===1?'it':'them'} before deleting.</p><label class="field" for="v344MoveDestination">Move ${affected.length===1?'laptop':'laptops'} to<select id="v344MoveDestination" required>${alternatives.map(l=>`<option value="${html(l)}">${html(l)}</option>`).join('')}</select></label>`:'<p>This location is empty and can be deleted immediately.</p>'}<p class="v344-location-warning">This removes the location name. Laptop records and refurbishment information will not be deleted.</p><div class="form-error" id="v344DeleteLocationError" role="alert"></div><div class="modal-actions"><button id="v344CancelDeleteLocation" class="secondary" type="button">Cancel</button><button id="v344ConfirmDeleteLocation" class="v344-confirm-delete" type="button">${needMove?'Move assets & delete':'Delete location'}</button></div></div>`);
 $('v344CancelDeleteLocation').onclick=closeModal;
 $('v344ConfirmDeleteLocation').onclick=async()=>{
  const button=$('v344ConfirmDeleteLocation');button.disabled=true;
  try{
   const destination=needMove?$('v344MoveDestination')?.value||'':'';
   const result=await api.deleteLocation(name,destination);
   if(!result.ok){$('v344DeleteLocationError').textContent=result.error||'Could not delete location.';return;}
   closeModal();await refresh();notify(`${name} deleted${result.moved?` · ${result.moved} laptop(s) moved to ${result.moveTo}`:''}`);
  }catch(e){$('v344DeleteLocationError').textContent='Could not delete location. Please try again.';}
  finally{button.disabled=false;}
 };
}
function inventoryCsv(){
 const fields=[['id','Asset ID'],['manufacturer','Manufacturer'],['model','Model'],['productType','Product Type'],['serial','Serial Number'],['processor','Processor'],['gpu','GPU'],['ram','RAM'],['ramType','RAM Type'],['storage','Main SSD'],['operatingSystem','Operating System'],['location','Location'],['condition','Condition'],['sku','SKU'],['status','Status'],['grade','Suggested Grade'],['notes','Notes']];
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return '\uFEFF'+[fields.map(x=>cell(x[1])).join(','),...items.map(a=>fields.map(([key])=>cell(a[key])).join(','))].join('\r\n');
}
async function exportInventory(){
 try{const text=inventoryCsv();if(api.exportCsv){const r=await api.exportCsv(text);if(r.ok)notify('Inventory CSV saved');else if(!r.cancelled)notify(r.error||'Export failed');}
 else{const blob=new Blob([text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download='APEX-Inventory-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);notify('Inventory CSV downloaded');}}
 catch(e){notify('Unable to export the CSV');}
}
let inventoryPrintCleanup=null;
function printInventory(selectedAssetIds){
 const ids=Array.isArray(selectedAssetIds)?new Set(selectedAssetIds):null,reportItems=ids?items.filter(a=>ids.has(a.id)):items;
 if(inventoryPrintCleanup)inventoryPrintCleanup();
 const content=`${window.ApexReportBarcode.printStyles}${window.ApexReportBrand.header()}<h1>APEX Smart Inventory — Asset Register</h1><p>Generated ${html(new Date().toLocaleString('en-GB'))} · ${reportItems.length} assets</p><table><thead><tr><th>Asset ID</th><th>Device</th><th>Serial</th><th>Location</th><th>Condition</th><th>Status</th></tr></thead><tbody>${reportItems.map(a=>`<tr>${window.ApexReportBarcode.td(a.id,window.ApexAssetBarcode)}<td>${html(deviceName(a))}</td><td>${html(a.serial)}</td><td>${html(a.location)}</td><td>${html(a.condition)}</td><td>${html(a.status)}</td></tr>`).join('')}</tbody></table>`;
 if(window.ApexReportPreview?.capture){window.ApexReportPreview.capture(content,'Inventory report','A4','inventory');return;}
 printInventoryMarkup(content);
}
function printInventoryMarkup(content){
 if(inventoryPrintCleanup)inventoryPrintCleanup();
 const pane=document.createElement('div');pane.id='printPane';pane.innerHTML=content;document.body.appendChild(pane);
 let timeout,cleaned=false;
 const cleanup=()=>{if(cleaned)return;cleaned=true;clearTimeout(timeout);window.removeEventListener('afterprint',cleanup);pane.remove();inventoryPrintCleanup=null;};
 inventoryPrintCleanup=cleanup;window.addEventListener('afterprint',cleanup,{once:true});
 timeout=setTimeout(cleanup,600000);
 // Electron's print dialog can return before it captures the report.
 try{window.print();}catch(error){cleanup();notify('Unable to print inventory: '+error.message);}
}
function adminPasswordModal(){
 showModal('Change admin password','USERS / SECURITY',`<form id="adminPasswordForm" class="modal-body"><p class="help-text">Update the administrator password used to sign in to this computer.</p><label class="field">Current password<input name="old" type="password" required autocomplete="current-password"></label><label class="field">New password (8+ characters)<input name="next" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirm" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label><div class="form-error" id="adminPasswordError"></div><div class="modal-actions"><button class="secondary" type="button" id="adminPasswordCancel">Cancel</button><button class="primary" type="submit">Save password</button></div></form>`);
 $('adminPasswordCancel').onclick=closeModal;
 $('adminPasswordForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(f.get('next')!==f.get('confirm')){$('adminPasswordError').textContent='Passwords do not match.';return;}const r=await api.changePassword(f.get('old'),f.get('next'));if(!r.ok){$('adminPasswordError').textContent=r.error||'Could not update password.';return;}closeModal();notify('Admin password updated');};
}
function updateConnection(online=true){$('connectionLabel').textContent=syncMode==='cloud'?'Shared cloud inventory':syncMode==='shared'?'Shared inventory hub':'Local workspace';$('connectionDetail').textContent=syncMode==='cloud'?(online?'Connected to Supabase':'Cloud inventory unavailable'):syncMode==='shared'?(online?'Connected · auto-refresh':'Hub unavailable'):'This computer only';$('syncHint').textContent=syncMode==='cloud'?(online?'● CLOUD CONNECTED':'● CLOUD OFFLINE'):syncMode==='shared'?(online?'● SHARED LIVE · 4s':'● OFFLINE'):'● LOCAL LIVE';$('syncHint').style.color=online?'#8be4bc':'#f3b58c';}
async function refresh(silent=false,forceFull=false){
 if(syncBusy)return;
 syncBusy=true;
 try{
  // Read-only polling can ask the Hub for a version only. Force a complete
  // re-read every 60 seconds, after explicit writes, and after reconnection.
  const useVersion=Boolean(silent&&syncMode==='shared'&&Number.isSafeInteger(lastHubVersion)&&Date.now()-lastFullRefreshAt<60000);
  const r=await api.list(forceFull?undefined:useVersion?lastHubVersion:(silent&&syncMode==='cloud'?{background:true}:undefined));
  if(r.ok){
   if(r.mode==='cloud')syncMode='cloud';
   if(r.unchanged){updateConnection(true);return;}
   if(!Array.isArray(r.items))throw Error('Inventory response is missing asset records.');
   const allAssets=r.items.map(core.normalize);
   const allPallets=Array.isArray(r.pallets)?r.pallets:[];
   const qa=window.ApexCompletedQA?.partition(allAssets,allPallets)||{active:allAssets,archived:[],activePallets:allPallets,archivedPallets:[]};
   // Every existing Inventory, search, Work Queue, report and pallet view consumes
   // active records only. The reserved Completed QA page owns archived records.
   items=qa.active;
   inventoryIndex=null;
   managedLocations=(Array.isArray(r.locations)?r.locations:[]).filter(n=>!window.ApexCompletedQA?.same(n,'Completed QA'));
   managedPallets=qa.activePallets;
   window.ApexCompletedQAArchive={assets:qa.archived,pallets:qa.archivedPallets,allPallets};
   window.ApexPalletLocationData={names:Array.isArray(r.palletLocations)?r.palletLocations:[],available:r.mode==='local'||Array.isArray(r.palletLocations)&&r.palletLocationsAvailable!==false};
   lastHubVersion=Number.isSafeInteger(r.version)?r.version:null;
   lastFullRefreshAt=Date.now();
   if(syncMode==='cloud'){cloudRefreshFailed=false;cloudLastRefresh=Date.now();}
   render();updateAssetPalletReference();updateConnection(true);
   return true;
  }else{lastHubVersion=null;if(syncMode==='cloud')cloudRefreshFailed=true;updateConnection(false);if(!silent)notify(r.error);}
 }catch(e){lastHubVersion=null;if(syncMode==='cloud')cloudRefreshFailed=true;updateConnection(false);if(!silent)notify(e.message||'Inventory refresh failed');}
 finally{syncBusy=false;}
}
function showModal(title,eyebrow,content,closable=true){$('modalTitle').textContent=title;$('modalEyebrow').textContent=eyebrow;$('modalContent').innerHTML=content;$('modalClose').classList.toggle('hidden',!closable);$('modalLayer').classList.remove('hidden');}
function closeModal(){$('modalLayer').classList.add('hidden');$('modalContent').innerHTML='';}
const optionHtml=(name,values,selected)=>`<select name="${html(name)}">${values.map(v=>`<option ${v===selected?'selected':''}>${html(v)}</option>`).join('')}</select>`;
function fillOptions(id,choices,value){$(id).innerHTML=choices.map(v=>`<option value="${html(v)}" ${v===value?'selected':''}>${html(v)}</option>`).join('');}
const APEX_TEST_LABELS={"display":"Display / LCD","touchscreen":"Touchscreen","keyboard":"Keyboard","pointer":"Touchpad","audio":"Speakers","microphone":"Microphone","camera":"Webcam","wifi":"Wi-Fi","bluetooth":"Bluetooth","battery":"Battery","physical":"Ports / connections","system":"Storage / internal hardware","hardware":"Hardware checks","health":"Windows health","gauntlet":"Stability test","advanced":"Advanced diagnostics","cosmetics":"Cosmetic inspection"};
// Derive fault lines from current tests. Never copy generated text into saved notes.
function refurbNoteView(asset){
 const manual=String(asset.refurbNotes||'').replace(/\r\n?/g,'\n');
 const lines=manual?manual.split('\n'):[];
 const key=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
 const groups=new Map();
 for(const [id,value] of Object.entries(asset.diagnosticTests||{})){
  if(!Object.hasOwn(APEX_TEST_LABELS,id)||String(value?.status||value).toLowerCase()!=='fail')continue;
  const label=APEX_TEST_LABELS[id]+' — FAIL';
  const comment=String(value?.comment||'').trim().replace(/\s*\r?\n\s*/g,' ');
  const group=comment?key(comment):'\n'+id;
  if(!groups.has(group))groups.set(group,{labels:[],comment});
  groups.get(group).labels.push(label);
 }
 const extra=[],decorated=new Map();
 for(const {labels,comment} of groups.values()){
  const label=labels.join(' / '),full=label+(comment?' — '+comment:'');
  const exact=lines.findIndex(line=>key(line)===key(full));
  const index=exact>=0?exact:comment?lines.findIndex(line=>key(line)===key(comment)):-1;
  if(index<0)extra.push({text:full,fault:true});
  else decorated.set(index,exact>=0?lines[index]:label+' — '+lines[index]);
 }
 const rows=extra.concat(lines.map((line,i)=>({text:decorated.get(i)??line,original:line,fault:decorated.has(i)})));
 const text=rows.map(row=>row.text).join('\n');
 function saved(value){
  if(value===text)return manual;
  const pending=rows.filter(row=>row.fault);
  return value.split('\n').flatMap(line=>{
   const i=pending.findIndex(row=>row.text===line);
   if(i<0)return [line];
   const [row]=pending.splice(i,1);
   return row.original===undefined?[]:[row.original];
  }).join('\n');
 }
 return {text,rows,saved,limit:5000+Math.max(0,text.length-manual.length)};
}
let activeRefurbView=null;
function renderImportedTests(asset){
 const recorded=Object.entries(asset.diagnosticTests||{}).filter(([key,value])=>APEX_TEST_LABELS[key]&&['pass','fail','unsupported'].includes(value?.status||value));
 const passed=recorded.filter(([,v])=>(v?.status||v)==='pass').length;
 const failed=recorded.filter(([,v])=>(v?.status||v)==='fail').length;
 const unsupported=recorded.length-passed-failed;
 $('apexTestTotals').innerHTML=`<span class="apex-test-total apex-test-total-pass"><strong>${passed}</strong><small>Passed</small></span><span class="apex-test-total apex-test-total-fail"><strong>${failed}</strong><small>Failed</small></span>${unsupported?`<span class="apex-test-total"><strong>${unsupported}</strong><small>Unsupported</small></span>`:''}`;
 $('apexTestList').innerHTML=recorded.length?recorded.map(([id,value])=>{
  const outcome=value?.status||value,ok=outcome==='pass',na=outcome==='unsupported',comment=typeof value==='object'&&value?String(value.comment||''):'';
  return `<div class="apex-test-tile ${ok?'apex-test-tile-ok':na?'':'apex-test-tile-bad'}"><span class="apex-test-symbol" aria-hidden="true">${ok?'✓':na?'–':'!'}</span><span class="apex-test-name">${html(APEX_TEST_LABELS[id])}${comment?`<small class="apex-test-comment">${html(comment)}</small>`:''}</span><b class="apex-test-result ${ok?'apex-test-pass':na?'':'apex-test-fail'}">${outcome.toUpperCase()}</b></div>`;
 }).join(''):'<div class="apex-test-empty"><span class="apex-test-empty-icon">▦</span><div><strong>No tests received yet</strong><p>Enter this Asset ID in APEX Diagnostics, connect to the hub and mark completed checks Pass or Fail.</p></div></div>';
 const commented=Object.entries(asset.diagnosticTests||{}).filter(([id,value])=>APEX_TEST_LABELS[id]&&typeof value==='object'&&String(value.comment||'').trim());
 const notes=rows=>rows.map(([id,value])=>`<p><strong>${html(APEX_TEST_LABELS[id])} — ${html((value?.status||value).toUpperCase())}</strong>${typeof value==='object'&&value?.comment?`<span>${html(value.comment)}</span>`:''}</p>`).join('');
 const engineer=$('apexDiagnosticEngineerNotes');
 if(engineer)engineer.innerHTML=commented.length?`<h4>Imported engineer notes from Diagnostics</h4>${notes(commented)}<small>Read-only diagnostic evidence. Edit test comments in Diagnostics.</small>`:'';
 activeRefurbView=refurbNoteView(asset);
 const field=$('editRefurbNotes');
 field.maxLength=activeRefurbView.limit;
 field.value=activeRefurbView.text;
 $('refurbNotesHelp').textContent='Failed tests appear here automatically and print on the repair worksheet. Add your own notes on separate lines. Update test results in Diagnostics.';
}
function renderRefurbishment(asset){
 const box=$('refurbContent'),status=$('refurbSyncLabel');
 if(!box||!status)return;
 const r=asset.refurbishment;
 if(!r||!Array.isArray(r.reports)||!r.reports.length){
  status.textContent='● No RefurbFlow report';status.className='refurb-sync-state waiting';
  box.innerHTML='<div class="refurb-empty"><div class="refurb-empty-icon">▤</div><div><strong>No RefurbFlow report received</strong><p>Send this laptop directly from RefurbFlow Android to APEX Smart Inventory on the same private network. Approve the phone once in Settings; the Office Receiver is not required.</p></div></div>';return;
 }
 status.textContent='● Received from RefurbFlow';status.className='refurb-sync-state synced';
 const records=[...r.reports].sort((a,b)=>Number(b.sourceUpdatedAt||0)-Number(a.sourceUpdatedAt||0));
 const latest=records[0],resprays=(latest.repairs||[]).filter(x=>/respray|re-?spray|paint/i.test(x.name));
 const asLines=v=>String(v||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const multiline=v=>v?`<div class="refurb-text">${asLines(v).map(x=>`<div>${html(x)}</div>`).join('')}</div>`:'<span class="refurb-muted">Not recorded</span>';
 const repairs=(latest.repairs||[]);
 box.innerHTML=`<div class="refurb-facts"><div><small>RefurbFlow status</small><strong>${html(latest.status||'Not specified')}</strong></div><div><small>Parts / repairs</small><strong>${repairs.length}</strong></div><div><small>Respray items</small><strong>${resprays.length}</strong></div><div><small>Imported reports</small><strong>${records.length}</strong></div></div>
  <div class="refurb-info-grid"><div class="refurb-info-card"><h4>Technician notes</h4>${multiline(latest.notes)}</div><div class="refurb-info-card"><h4>Cosmetic findings</h4>${multiline(latest.cosmeticIssues)}</div><div class="refurb-info-card"><h4>Functionality observations</h4>${multiline(latest.functionalityResults)}</div><div class="refurb-info-card"><h4>Parts and repair requirements</h4>${repairs.length?`<div class="refurb-repairs">${repairs.map(x=>`<div><span>${html(x.name)}</span><b>× ${Number(x.quantity)||1}</b></div>`).join('')}</div>`:'<span class="refurb-muted">No parts selected</span>'}</div></div>
  ${resprays.length?`<div class="refurb-respray"><b>Respray required</b> · ${resprays.map(x=>html(x.name)).join(' · ')}</div>`:''}
  <div class="refurb-foot">Last received: ${html(shortDate(latest.receivedAt))} · RefurbFlow batch ${html((latest.batchId||'').slice(0,12))} · ${records.length} stored report${records.length===1?'':'s'}</div>`;
}
function findAssetForDetails(id){
 const code=String(id||'').trim().toUpperCase();
 if(!code)return undefined;
 return items.find(a=>a.id===code&&!a.deletedAt)||window.ApexCompletedQAArchive?.assets?.find(a=>a.id===code&&!a.deletedAt);
}
function openAsset(id=''){
 const code=String(id||'').trim().toUpperCase();const stored=findAssetForDetails(code);
 if(currentPage==='asset'&&dirty){apexConfirm('Open another asset without saving your changes?',{title:'Discard unsaved changes?',tone:'warning',confirmLabel:'Discard changes'}).then(ok=>{if(ok){dirty=false;openAsset(id);}});return;}
 activeAssetId=stored?.id||null;const a=stored||core.normalize({id:code,manufacturer:'',model:'',serial:'',productType:'Laptop',location:'Inspection',status:'Awaiting Processing',condition:'Not assessed'});
 if(!setPage('asset',true))return;
 const form=$('assetEditor');for(const [name,value] of Object.entries(a)){const field=form.elements.namedItem(name);if(field&&['INPUT','TEXTAREA'].includes(field.tagName))field.value=value??'';}
 fillOptions('editProductType',core.productTypes,a.productType);fillOptions('editRamType',core.ramTypes,a.ramType);fillOptions('editSsdType',core.ssdTypes,a.ssdType);
 fillOptions('editPallet',['',...new Set([...managedPallets.map(p=>p.name),...items.map(i=>i.pallet).filter(Boolean),a.pallet||''])].sort(),a.pallet||'');
 $('editPallet').options[0].textContent='No pallet';
 fillOptions('editLocation',[...new Set(['Unassigned','Completed QA',...managedLocations,...items.map(i=>i.location).filter(Boolean),a.location||'Inspection'])].sort(),a.location);
 fillOptions('editCondition',core.conditions,a.condition);fillOptions('editStatus',core.statuses,a.status);
 fillOptions('editCosmetic',core.cosmetics,a.inspection.cosmetic);fillOptions('editFunctional',core.functions,a.inspection.functional);fillOptions('editBattery',core.batteries,a.inspection.battery);
 
 $('editAssetId').readOnly=Boolean(stored);$('editAssetId').title=stored?'Asset IDs cannot be changed on an existing record.':'';
 $('assetPageLabel').textContent=stored?'Asset Details':'New Asset Intake';
 $('assetTopSave').textContent=stored?'✓ Save changes':'＋ Add inventory';$('assetBottomSave').textContent=stored?'▣ Save Changes':'＋ Save New Asset';
 $('assetActivity').innerHTML=(a.history||[]).length?`${a.history.slice().reverse().slice(0,12).map(e=>`<div class="asset-event"><time>${html(shortDate(e.at))}</time><b>${html(e.type)}</b><span>${html(e.detail)}</span></div>`).join('')}`:'<p class="section-note">Activity is recorded once the asset is saved.</p>';
 renderImportedTests(a);renderRefurbishment(a);
 $('assetError').textContent='';$('assetEditedHint').textContent='Changes are saved only when you press Save.';dirty=false;
 $('assetAdvanced').classList.add('hidden');$('assetAdvancedToggle').setAttribute('aria-expanded','false');$('assetAdvancedToggle').textContent='Advanced inspection & history ↓';
 updateAssetOverview();
}
function readAsset(){const f=Object.fromEntries(new FormData($('assetEditor')));if(activeRefurbView&&typeof f.refurbNotes==='string')f.refurbNotes=activeRefurbView.saved(f.refurbNotes);f.id=String(f.id||'').trim().toUpperCase();f.inspection={cosmetic:f.cosmetic,functional:f.functional,battery:f.battery};return f;}
function updateAssetPalletReference(){
 if(currentPage!=='asset')return;
 const input=$('editPalletReference');
 if(!input)return;
 const asset=findAssetForDetails(activeAssetId);
 input.value=window.ApexDispatchStatus?.palletReference(asset,window.ApexWorkflowSnapshot)||'';
}
function updateAssetOverview(){if(currentPage!=='asset')return;updateAssetPalletReference();const a=readAsset();const name=deviceName(a),suggested=core.assess(a.inspection),saved=findAssetForDetails(activeAssetId),assignedGrade=window.ApexDeviceSummary.grade(a,suggested),work=window.ApexDeviceSummary.process({...saved,...a,refurbishment:saved?.refurbishment},window.ApexWorkflowSnapshot);
 window.ApexGradeProjectionUI?.render({...saved,...a,refurbishment:saved?.refurbishment},window.ApexWorkflowSnapshot,{loading:!!activeAssetId&&!window.ApexWorkflowSnapshot});
 $('assetSummary').innerHTML=window.ApexDeviceSummary.card(a,work,assignedGrade,html,name);
 const printButton=$('assetPrintLabel');
 if(printButton){printButton.disabled=!activeAssetId;printButton.onclick=openAssetPrintDialog;}
 $('assetGradeSuggestion').innerHTML=`<span>Suggested grade</span>${grade(suggested)}<small>${html(suggested.reason)}</small>`;
 $('applySuggested').disabled=suggested.grade==='Pending';
}
window.addEventListener('apex:workflow-updated',()=>{if(currentPage==='asset')updateAssetOverview();});
async function saveAsset(e){e?.preventDefault();if($('assetTopSave').disabled)return;const savedSection=$('assetPage').dataset.section;const data=readAsset();if(data.refurbNotes?.length>5000){$('assetError').textContent='Keep your own refurb notes within 5,000 characters.';return;}if(!data.id||!data.model.trim()){$('assetError').textContent='Asset ID and model are required.';return;}
 if(!data.location.trim()){$('assetError').textContent='Location is required.';return;}
 const qaArchive=window.ApexCompletedQA?.same(data.location,'Completed QA');
 if(qaArchive&&!await apexConfirm('Move '+data.id+' to Completed QA? This saves Completed QA in the asset Location field and archives it from active pages, keeping the original pallet ID and repair history.'))return;
 $('assetTopSave').disabled=true;$('assetBottomSave').disabled=true;$('refurbNotesSave').disabled=true;$('assetError').textContent='';
 try{const r=activeAssetId?await api.update(activeAssetId,data):await api.add(data);if(!r.ok){$('assetError').textContent=r.error||'Could not save asset.';return;}
 activeAssetId=r.item.id;dirty=false;await refresh();if(qaArchive){activeAssetId=null;setPage('completedQA',true);notify(`Archived ${r.item.id} · Location: Completed QA`);}else{openAsset(r.item.id);if(savedSection)document.querySelector('[data-asset-tab="'+savedSection+'"]')?.click();notify(`Saved ${r.item.id} · ${r.item.status}`);}
 }finally{$('assetTopSave').disabled=false;$('assetBottomSave').disabled=false;$('refurbNotesSave').disabled=false;}
}
function openScan(){if(!setPage('scan'))return;$('inlineScanInput').value='';$('pageScanHelp').textContent='USB/Bluetooth keyboard scanners typically press Enter after a successful scan.';$('inlineScanInput').focus();}
function inventoryLookupFeedback(found){notify(found?'Inventory found':'Inventory not found',found?'success':'warning');}
function resolveScan(raw){const id=window.ApexAssetLabelQR?.readAssetId(raw)||String(raw??'').trim().toUpperCase();if(!id)return;const asset=items.find(i=>i.id===id);inventoryLookupFeedback(Boolean(asset));if(!asset)return;stopCamera();openAsset(asset.id);}
async function toggleCamera(){if(scanRunning||scannerControls||cameraStream){stopCamera();return;}scanRunning=true;$('pageCameraFrame').classList.add('visible');$('pageCameraToggle').textContent='Stop camera';$('pageScanHelp').textContent='Starting camera…';try{
 const video=$('pageCameraVideo');if(window.ZXingBrowser?.BrowserMultiFormatReader){const reader=new window.ZXingBrowser.BrowserMultiFormatReader();scannerControls=await reader.decodeFromVideoDevice(undefined,video,result=>{if(result)resolveScan(result.getText());});}
 else if('BarcodeDetector' in window){const detector=new BarcodeDetector({formats:['qr_code','code_128','code_39','ean_13']});cameraStream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});video.srcObject=cameraStream;await video.play();const tick=async()=>{if(!cameraStream||currentPage!=='scan')return;try{const codes=await detector.detect(video);if(codes.length){resolveScan(codes[0].rawValue);return;}}catch{}requestAnimationFrame(tick);};requestAnimationFrame(tick);}
 else throw Error('Camera barcode scanning is not supported on this device. Use a USB/Bluetooth scanner instead.');
 if(scanRunning)$('pageScanHelp').textContent='Camera active. Show the asset barcode or QR code.';
 }catch(e){stopCamera();$('pageScanHelp').textContent=e?.message||'Camera unavailable.';}
}
function stopCamera(){scanRunning=false;try{scannerControls?.stop();}catch{}scannerControls=null;try{cameraStream?.getTracks().forEach(t=>t.stop());}catch{}cameraStream=null;const v=$('pageCameraVideo');if(v){try{v.pause();v.srcObject=null;}catch{}}$('pageCameraFrame').classList.remove('visible');$('pageCameraToggle').textContent='◎ Open camera scanner';}
async function pairWizard(){
 const status=await api.hubStatus(),active=status.ok&&(status.mode==='shared'||!!status.adminHubUrl);
 showModal('Automatic device connections','SMART INVENTORY / NETWORK',`<div class="modal-body pair-setup">
  <div class="hub-summary"><b>Smart Inventory · Automatic discovery</b><p>Start sharing on your Inventory PC. APEX Diagnostics and the RefurbFlow Android and APEX Diagnostics can find it on the same private local network. No pairing links.</p></div>
  <div class="pair-step"><span>01</span><div><strong>Shared inventory hub</strong><p>Your hub starts automatically on future launches after you enable it once. This computer must stay powered on for live transfers.</p><button id="pairStart" class="primary" type="button">${active?'✓ Hub connected':'▶ Start sharing on this PC'}</button><button id="pairExisting" class="secondary" type="button">Advanced / existing hub</button></div></div>
  <div class="pair-step"><span>02</span><div><strong>Device access</strong><p>For best security, approve the first connection from each laptop. You can instead permit automatic acceptance on a trusted, isolated office LAN.</p>
  <label style="display:flex;align-items:flex-start;gap:10px;margin-top:12px;"><input type="checkbox" id="pairAutoApprove" style="width:18px;min-width:18px;margin-top:2px;" ${active?'':'disabled'}><span><b>Automatically accept new local-network devices</b><br><small>This allows other computers on this network to submit inventory updates. Do not use on guest/public Wi-Fi.</small></span></label>
  <div id="pairDeviceList" style="margin-top:12px"></div><div id="pairRevokedList" style="margin-top:14px"></div><button id="pairRefresh" class="secondary" type="button" ${active?'':'disabled'}>Refresh connected devices</button></div></div>
  <div class="pair-step"><span>03</span><div><strong>Open your other apps</strong><p>Start APEX Diagnostics or direct-sync RefurbFlow Android on the trusted network. Once trusted, devices reconnect without any manual setup.</p></div></div>
  <p id="pairMessage" class="pair-message" role="status">${active?'Hub connected: '+html(status.adminHubUrl||status.url):'Click Start sharing on this PC once to enable discovery.'}</p>
  <div class="modal-actions"><button id="pairClose" class="secondary" type="button">Done</button></div></div>`);
 const msg=$('pairMessage');$('pairClose').onclick=closeModal;$('pairExisting').onclick=hubModal;
 const loadDevices=async()=>{
  const result=await api.hubDevices();
  if(!result.ok){msg.textContent=result.error||'Cannot read devices. Start hub first.';return;}
  $('pairAutoApprove').checked=!!result.autoApprove;
  const devices=result.devices||[],revoked=result.revokedDevices||[];
  $('pairDeviceList').innerHTML=devices.length?devices.map(d=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:9px;border:1px solid var(--line,#484359);border-radius:8px;padding:9px;margin:5px 0;flex-wrap:wrap;"><div><b>${html(d.label)}</b><br><small>${html(d.scope)} · ${html(d.ip||'network')} · ${d.approved?'Approved':'Awaiting approval'}</small></div><div style="display:flex;gap:6px;">${d.approved?'':`<button class="primary" type="button" data-approve="${html(d.id)}">Approve</button>`}<button class="secondary" type="button" data-revoke="${html(d.id)}">Block</button></div></div>`).join(''):'<p class="section-note">No devices discovered yet. Open Diagnostics or the Office Receiver and press Refresh.</p>';
  const revokedList=$('pairRevokedList');
  if(revokedList)revokedList.innerHTML=revoked.length?`<div class="v32-revoked-title">Blocked devices · ${revoked.length}</div>${revoked.map(d=>`<div class="v32-device-row"><div><b>${html(d.label||'Previously blocked device')}</b><small>${html(d.scope||'Diagnostics')} · ID ${html(d.id).slice(0,8)}…</small></div><button class="secondary" type="button" data-unrevoke="${html(d.id)}">Allow reconnect</button></div>`).join('')}`:'<p class="section-note">No devices blocked.</p>';
  document.querySelectorAll('[data-unrevoke]').forEach(b=>b.onclick=async()=>{
   if(!await apexConfirm('Allow this previously blocked device to request access again? You may still need to approve it.'))return;
   const result=await api.hubUnrevoke(b.dataset.unrevoke);
   msg.textContent=result.ok?'Unblocked. Reopen Diagnostics or wait for its next connection attempt, then approve the device if prompted.':result.error;
   await loadDevices();
  });
  document.querySelectorAll('[data-approve]').forEach(b=>b.onclick=async()=>{const r=await api.hubApprove(b.dataset.approve);msg.textContent=r.ok?'Device approved. It will connect automatically.':r.error;await loadDevices();});
  document.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=async()=>{const r=await api.hubRevoke(b.dataset.revoke);msg.textContent=r.ok?'Device access removed.':r.error;await loadDevices();});
 };
 $('pairStart').onclick=async()=>{msg.textContent='Starting shared hub…';const r=await api.hubStart();if(!r.ok){msg.textContent=r.error;return;}syncMode='shared';await refresh();$('pairAutoApprove').disabled=false;$('pairRefresh').disabled=false;msg.textContent='Hub running. Connect devices on your trusted local network; network firewall must allow TCP 4217 and UDP 4218.';await loadDevices();};
 $('pairRefresh').onclick=loadDevices;
 $('pairAutoApprove').onchange=async e=>{const enabled=e.currentTarget.checked;
  if(enabled&&!await apexConfirm('Enable automatic acceptance of new testing devices on this private local network? Only use on a trusted office LAN, not guest/public Wi-Fi.')){e.currentTarget.checked=false;return;}
  const r=await api.hubAutoApprove(enabled);msg.textContent=r.ok?(enabled?'Trusted-LAN automatic access enabled. No pairing links needed.':'New devices will require one click to approve.'):(r.error||'Could not save connection setting');if(!r.ok)e.currentTarget.checked=!enabled;await loadDevices();
 };
 if(active)await loadDevices();
}
async function hubModal(){const r=await api.hubStatus();const active=r.ok&&r.mode==='shared';
 showModal('Advanced hub connection','SMART INVENTORY / CONNECTION',`<div class="modal-body"><div class="hub-summary"><b>${active?'● Shared hub connected':'● Local workspace'}</b><p>${active?html(r.url):'Assets are stored locally until a shared hub is connected.'}</p></div><p class="section-note">Usually, use Automatic discovery instead. This advanced screen supports existing hubs and admin keys.</p><button id="openPairWizard" type="button" class="primary">Automatic connection setup →</button><form id="connectForm" style="margin-top:18px"><label class="field">Hub address<input name="url" required placeholder="http://192.168.1.15:4217" value="${active?html(r.url):''}"></label><label class="field">Admin hub token<input type="password" name="token" minlength="32" required autocomplete="off" placeholder="Admin hub token"></label><p class="hub-warning">Trusted private LAN / VPN only for HTTP. Switching to a shared hub does not merge local items automatically.</p><div class="form-error" id="hubError"></div><div class="modal-actions"><button type="button" class="secondary" id="hubCancel">Close</button>${active?'<button type="button" class="secondary" id="hubDisconnect">Disconnect</button>':''}<button type="submit" class="primary">Connect hub ↗</button></div></form></div>`);
 $('openPairWizard').onclick=pairWizard;$('hubCancel').onclick=closeModal;
 $('connectForm').onsubmit=async e=>{e.preventDefault();const c=Object.fromEntries(new FormData(e.currentTarget));const res=await api.hubConnect(c);if(!res.ok){$('hubError').textContent=res.error;return;}syncMode='shared';items=[];inventoryIndex=null;closeModal();setPage('inventory',true);$('inventorySearch').value='';await refresh();notify('Connected to shared hub');};
 if(active)$('hubDisconnect').onclick=async()=>{const res=await api.hubDisconnect();if(!res.ok){$('hubError').textContent=res.error;return;}syncMode='local';items=[];inventoryIndex=null;closeModal();setPage('inventory',true);$('inventorySearch').value='';await refresh();notify('Showing local inventory');};
}
function changePasswordModal(){showModal('Set your admin password','SECURITY / FIRST SIGN-IN',`<form id="passwordForm" class="modal-body"><p class="help-text">Change the temporary admin password before using your desktop inventory.</p><label class="field">Temporary password<input name="old" type="password" required autocomplete="current-password"></label><label class="field">New password (8 or more characters)<input name="next" type="password" minlength="8" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirm" type="password" minlength="8" required autocomplete="new-password"></label><div class="form-error" id="passwordError"></div><div class="modal-actions"><button type="submit" class="primary">Save password & continue</button></div></form>`,false);
 $('passwordForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(f.get('next')!==f.get('confirm')){$('passwordError').textContent='Passwords do not match.';return;}const r=await api.changePassword(f.get('old'),f.get('next'));if(!r.ok){$('passwordError').textContent=r.error;return;}closeModal();const ticket=window.ApexNotificationSession.ticket();await loadSession();window.ApexNotificationSession.start(ticket);notify('Admin password changed');};}
async function loadSession(){const s=await api.hubStatus();syncMode=s.ok?s.mode:'local';cloudRefreshFailed=false;cloudLastRefresh=0;lastHubVersion=null;await refresh();}
let apexLoginMode='local',apexRememberedEmail='';
function updateLoginPassword(){const saved=apexLoginMode==='cloud'&&apexRememberedEmail&&$('apexRememberCloud').checked&&$('loginCloudEmail').value.trim().toLowerCase()===apexRememberedEmail.toLowerCase();$('loginPass').required=!saved;$('loginPass').placeholder=saved?'Saved on this PC':'Enter password';$('loginSavedHint').classList.toggle('hidden',!saved);$('apexForgetCloud').classList.toggle('hidden',apexLoginMode!=='cloud'||!apexRememberedEmail);}
$('loginCloudEmail').addEventListener('input',updateLoginPassword);$('apexRememberCloud').addEventListener('change',updateLoginPassword);
function selectLoginMode(mode){apexLoginMode=mode;const cloud=mode==='cloud';$('apexCloudCredentials').classList.toggle('hidden',!cloud);$('apexRememberCloudBox').classList.toggle('hidden',!cloud);$('apexRememberCloudBox').style.display=cloud?'flex':'none';$('apexLocalUsername').classList.toggle('hidden',cloud);$('apexLocalHint').classList.toggle('hidden',cloud);$('loginLocalMode').classList.toggle('selected',!cloud);$('loginCloudMode').classList.toggle('selected',cloud);$('loginError').textContent='';$('loginUser').required=!cloud;$('loginCloudEmail').required=cloud;$('apexLoginDescription').textContent=cloud?'Sign in with your shared APEX email and password.':'Open the local workspace or administer this hub PC.';$('apexLoginFooter').textContent=cloud?'SHARED APEX WORKSPACE':'LOCAL / HUB ADMINISTRATOR';$('apexLoginHelp').textContent=cloud?'Need an account? Ask your administrator.':'Administrator access for this PC or trusted hub. Use shared sign-in for cloud inventory.';updateLoginPassword();}
$('loginLocalMode').onclick=()=>selectLoginMode('local');$('loginCloudMode').onclick=()=>selectLoginMode('cloud');
async function restoreLoginChoice(){
 const saved=await api.cloudRememberedInfo();
 apexRememberedEmail=saved?.email||'';
 $('apexRememberCloud').checked=!!saved?.remembered;
 if(saved?.remembered){$('loginCloudEmail').value=apexRememberedEmail;selectLoginMode('cloud');}
 else updateLoginPassword();
}
api.cloudLoginInfo().then(async r=>{selectLoginMode(r?.ok&&r.configured?'cloud':'local');await restoreLoginChoice();}).catch(()=>{});
$('apexForgetCloud').onclick=async()=>{
 const result=await api.cloudForget();
 if(!result?.ok){$('loginError').textContent=result?.error||'Could not forget saved sign-in.';return;}
 await restoreLoginChoice();
 $('loginPass').focus();
};
$('apexStaffAuthSave').onclick=async()=>{if(window.apexEnsureSettingsUnlocked&&!await window.apexEnsureSettingsUnlocked())return;const r=await api.cloudLoginConfigure({url:$('apexStaffAuthUrl').value,anonKey:$('apexStaffAuthKey').value});$('apexStaffAuthResult').textContent=r?.ok?'Staff login configured for this computer. Staff can now sign in with email and password.':r?.error||'Unable to save.';if(r?.ok){$('apexStaffAuthKey').value='';$('apexStaffAuthUrl').value='';}};
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginError').textContent='';const useSaved=apexLoginMode==='cloud'&&apexRememberedEmail&&$('apexRememberCloud').checked&&!$('loginPass').value&&$('loginCloudEmail').value.trim().toLowerCase()===apexRememberedEmail.toLowerCase();const r=useSaved?await api.cloudResume():apexLoginMode==='cloud'?await api.cloudStaffLogin({email:$('loginCloudEmail').value,password:$('loginPass').value,rememberMe:$('apexRememberCloud').checked}):await api.login({username:$('loginUser').value,password:$('loginPass').value});if(!r.ok){if(useSaved)await restoreLoginChoice();$('loginError').textContent=r.error||'Please enter your password and sign in again.';return;}if(r.warning)notify(r.warning);$('loginPass').value='';$('loginPage').classList.add('hidden');$('appPage').classList.remove('hidden');if(r.mustChangePassword)changePasswordModal();else{const ticket=window.ApexNotificationSession.ticket();await loadSession();window.ApexNotificationSession.start(ticket);}};
document.querySelectorAll('[data-eye]').forEach(b=>b.onclick=()=>{const f=$(b.dataset.eye);f.type=f.type==='password'?'text':'password';b.textContent=f.type==='password'?'Show':'Hide';});
document.querySelectorAll('.menu-item').forEach(b=>b.onclick=()=>setPage(b.dataset.page));
for(const id of ['dashAdd','invAdd'])$(id).onclick=()=>openAsset();
for(const id of ['topScan','invScan'])$(id).onclick=openScan;
for(const id of ['dashBrowse','viewAll','assetBack','assetCancel','scanBack','deviceReturnInventory'])$(id)?.addEventListener('click',()=>setPage('inventory'));
$('assetEditor').onsubmit=saveAsset;$('assetTopSave').onclick=()=>$('assetEditor').requestSubmit();
$('editRefurbNotes').addEventListener('input',()=>{dirty=true;$('assetEditedHint').textContent='Unsaved refurb notes · press Save notes when ready.';});
$('assetEditor').addEventListener('input',()=>{dirty=true;updateAssetOverview();$('assetEditedHint').textContent='Unsaved changes · press Save changes when ready.';});
$('assetEditor').addEventListener('change',()=>{dirty=true;updateAssetOverview();});
$('applySuggested').onclick=()=>{const suggestion=core.assess(readAsset().inspection).grade;if(suggestion==='Pending')return;$('editCondition').value=suggestion;dirty=true;updateAssetOverview();};
$('inlineScanForm').onsubmit=e=>{e.preventDefault();resolveScan($('inlineScanInput').value);};$('pageCameraToggle').onclick=toggleCamera;
$('assetAdvancedToggle').onclick=()=>{const opening=$('assetAdvanced').classList.contains('hidden');$('assetAdvanced').classList.toggle('hidden',!opening);$('assetAdvancedToggle').setAttribute('aria-expanded',String(opening));$('assetAdvancedToggle').textContent=opening?'Hide inspection & history ↑':'Advanced inspection & history ↓';};
$('locScan').onclick=openScan;
$('reportExport').onclick=exportInventory;$('settingsExport').onclick=exportInventory;
$('reportPrint').onclick=printInventory;
$('userChangePassword').onclick=adminPasswordModal;
$('settingsHubButton').onclick=hubModal;$('settingsPairButton').onclick=pairWizard;
$('hubSettings').onclick=pairWizard;$('modalClose').onclick=closeModal;$('modalLayer').onclick=e=>{if(e.target===$('modalLayer')&&!$('modalClose').classList.contains('hidden'))closeModal();};
let inventorySearchTimer;
 for(const id of ['inventorySearch','locationFilter','gradeFilter','statusFilter'])$(id).addEventListener(id==='inventorySearch'?'input':'change',()=>{
  inventoryPageIndex=0;
  if(id==='inventorySearch'){clearTimeout(inventorySearchTimer);inventorySearchTimer=setTimeout(render,120);}
  else render();
 });
$('inventorySearch').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(inventoryLookupTimer);resolveScan(e.currentTarget.value);}});
let inventoryLookupTimer;
$('inventorySearch').addEventListener('input',()=>{clearTimeout(inventoryLookupTimer);const value=$('inventorySearch').value.trim();if(!value)return;inventoryLookupTimer=setTimeout(()=>{const code=(window.ApexAssetLabelQR?.readAssetId(value)||value).toUpperCase(),found=items.some(a=>a.id===code);if(found)inventoryLookupFeedback(true);else if(!items.some(a=>[a.id,a.model,a.manufacturer,a.serial].some(v=>String(v||'').toLowerCase().includes(value.toLowerCase()))))inventoryLookupFeedback(false);},650);});
let arrivalTimer=null,arrivalPending=false,arrivalSession=0;
function scheduleArrival(delay=0){
 if(arrivalTimer!==null)return;
 arrivalTimer=setTimeout(async()=>{
  arrivalTimer=null;
  if(!arrivalPending||$('appPage').classList.contains('hidden'))return;
  if(syncBusy||(currentPage==='asset'&&dirty)||!$('modalLayer').classList.contains('hidden')){
   scheduleArrival(500);return;
  }
  arrivalPending=false;
  const session=arrivalSession;
  const loaded=await refresh(true,true);
  if(!loaded&&arrivalSession===session){arrivalPending=true;scheduleArrival(5000);}
 },delay);
}
api.onInventoryArrived?.(event=>{
 if($('appPage').classList.contains('hidden'))return;
 if(event?.open&&!(currentPage==='asset'&&dirty)&&$('modalLayer').classList.contains('hidden'))setPage('inventory');
 arrivalPending=true;
 scheduleArrival();
});
$('globalSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();resolveScan(e.target.value);e.target.value='';}};
$('sidebarUser').onclick=async()=>{if(currentPage==='asset'&&dirty&&!await apexConfirm('Sign out without saving changes?',{title:'Sign out and discard changes?',tone:'warning',confirmLabel:'Sign out'}))return;arrivalSession++;clearTimeout(arrivalTimer);arrivalTimer=null;arrivalPending=false;window.ApexNotificationSession.stop();stopCamera();closeModal();await api.logout();items=[];inventoryIndex=null;syncMode='local';lastHubVersion=null;dirty=false;$('appPage').classList.add('hidden');$('loginPage').classList.remove('hidden');await restoreLoginChoice();($('loginPass').required?$('loginPass'):$('loginForm').querySelector('[type=submit]'))?.focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modalLayer').classList.contains('hidden')&&!$('modalClose').classList.contains('hidden'))closeModal();});
// Refresh only while the workspace is in use. Background windows do not need
// repeated IPC/network requests; resuming the window triggers a fresh check.
function canBackgroundRefresh(){
 return document.visibilityState!=='hidden' &&
  (syncMode==='shared'||syncMode==='cloud') && !$('appPage').classList.contains('hidden') &&
  !(syncMode==='cloud'&&currentPage==='asset'&&dirty) &&
  $('modalLayer').classList.contains('hidden') && !syncBusy;
}
setInterval(()=>{if(canBackgroundRefresh())refresh(true);},10000);
document.addEventListener('visibilitychange',()=>{
 if(canBackgroundRefresh())refresh(true);
});
updateConnection();
// One preference for login and all workspace pages. Apply before sign-in to avoid flashing themes.
const appearanceKey='apex-inventory-appearance-v1';
function applyTheme(theme,persist=true){
 const mode=theme==='light'?'light':'dark';document.documentElement.dataset.theme=mode;document.documentElement.dataset.apexDesign=mode==='light'?'minimal':'classic';
 if(persist){try{if(window.ApexAppearance){const next={...window.ApexAppearance.read(localStorage),theme:mode};window.ApexAppearance.apply(document.documentElement,window.ApexAppearance.save(localStorage,next));}else localStorage.setItem(appearanceKey,mode);}catch{}}
 const button=$('topTheme');if(button)button.innerHTML=mode==='dark'?'☀ <span>Light</span>':'☾ <span>Dark</span>';
 document.querySelectorAll('[data-set-theme]').forEach(b=>{b.classList.toggle('selected',b.dataset.setTheme===mode);b.setAttribute('aria-pressed',String(b.dataset.setTheme===mode));});
}
try{applyTheme(window.ApexAppearance?window.ApexAppearance.read(localStorage).theme:localStorage.getItem(appearanceKey)||'light',false);}catch{applyTheme('light',false);}
$('topTheme').onclick=()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
document.querySelectorAll('[data-set-theme]').forEach(b=>b.onclick=()=>applyTheme(b.dataset.setTheme));


