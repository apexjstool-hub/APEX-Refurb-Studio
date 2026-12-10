'use strict';
// Whole-pallet storage is independent of device locations and device membership.
(function(){
 const host=$('palletLocationsContent');if(!host)return;
 let viewed=null,query='';const jobSelection=new Set();
 let openMenu=null;
 let exportingParts=false,mdCountRevision=0;
 function closeActions(){
  if(!openMenu)return;
  const {popup,wrap,toggle}=openMenu;
  popup.hidden=true;toggle.setAttribute('aria-expanded','false');
  if(wrap.isConnected)wrap.appendChild(popup);else popup.remove();
  openMenu=null;
 }
 document.addEventListener('click',event=>{
  if(openMenu&&!openMenu.popup.contains(event.target)&&!openMenu.toggle.contains(event.target))closeActions();
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&openMenu){const target=openMenu.toggle;closeActions();target.focus();}
 });
 window.addEventListener('resize',closeActions);
 window.addEventListener('scroll',closeActions,true);
 const microdream=name=>String(name||'').trim().toLowerCase().replace(/\s/g,'')==='microdream';
 const same=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();
 const data=()=>window.ApexPalletLocationData||{names:[],available:false};
 const pallets=()=>managedPallets;
 const names=()=>[...new Set([...data().names,...pallets().map(p=>p.storageLocation).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const at=name=>pallets().filter(p=>same(p.storageLocation,name));
 const ready=()=>data().available&&!!api.createPalletLocation&&!!api.movePallets;
 function render(){
  const locations=names().filter(n=>!window.ApexCompletedQA?.same(n,'Completed QA')),located=pallets().filter(p=>String(p.storageLocation||'').trim()).length;
  const assetCounts=new Map();for(const asset of items){if(asset.deletedAt||!asset.pallet)continue;const key=String(asset.pallet).trim().toLowerCase();assetCounts.set(key,(assetCounts.get(key)||0)+1);}
  const devicesFor=pallet=>assetCounts.get(String(pallet.name||'').trim().toLowerCase())||0;
  const devicesAt=name=>at(name).reduce((total,p)=>total+devicesFor(p),0);
  const totalDevices=pallets().reduce((total,p)=>total+devicesFor(p),0);
  const summary='<div class="pl-overview" aria-label="Pallet storage overview">'+[['Storage locations',locations.length],['Total pallets',pallets().length],['Pallets located',located],['Devices on pallets',totalDevices]].map(([label,value])=>'<div class="pl-metric"><span>'+html(label)+'</span><strong>'+value+'</strong></div>').join('')+'</div>';
  host.innerHTML=`${summary}${ready()?'':'<div class="pl-notice" role="status">Pallet storage is not enabled on this connection yet. Update the shared hub, or apply the pallet-locations cloud migration.</div>'}<div class="section-panel pl-list"><div class="pl-list-heading management-toolbar"><div class="management-toolbar-title"><h3>Pallet locations</h3><span class="management-total">${names().length} ${names().length===1?'location':'locations'}</span></div><label class="pl-search-label"><span class="sr-only">Search locations</span><input type="search" id="plSearch" aria-label="Search pallet locations" placeholder="Search locations…" value="${html(query)}"></label><span class="pl-search-count" id="plResultCount" aria-live="polite"></span><button type="button" class="primary" id="plAddLocation" ${!ready()?'disabled':''}>＋ Add pallet location</button><button type="button" class="secondary" id="plMove" ${!ready()||!pallets().length?'disabled':''}>Move pallets</button></div><div class="pl-scroll"><table class="asset-table"><thead><tr><th>Location name</th><th>Pallets</th><th>Devices</th><th class="storage-actions-heading">Actions</th></tr></thead><tbody>${locations.map(n=>`<tr data-pl-location="${html(n)}"><td><strong>${html(n)}</strong></td><td>${microdream(n)?'<span class="pl-md-count"><span class="pl-count" data-md-overview-references>—</span><small class="pl-md-count-caption">Active references</small></span>':`<span class="pl-count">${at(n).length}</span>`}</td><td>${microdream(n)?'<span class="pl-md-count"><span class="pl-count" data-md-overview-devices>—</span></span>':`<span class="pl-device-count">${devicesAt(n)}</span>`}</td><td class="storage-actions-cell"><div class="storage-row-actions"><button type="button" class="secondary" data-pl-view="${html(n)}">${microdream(n)?'Open dispatch':'View pallets'}</button> ${microdream(n)?'':`<button type="button" class="secondary" data-pl-assign="${html(n)}" ${!ready()||!pallets().length?'disabled':''}>Move pallets here</button>`} <button type="button" class="secondary pl-delete-location" data-pl-delete="${html(n)}" ${!ready()||at(n).length||microdream(n)?'disabled':''} title="${at(n).length?'Move the pallets out before deleting this location.':'Delete this empty pallet location'}">Delete location</button></div></td></tr>`).join('')||'<tr class="pl-no-locations"><td colspan="4" class="pl-empty">No pallet locations created yet. Use Add pallet location to get started.</td></tr>'}<tr data-pl-location="Unassigned pallets"><td>Unassigned pallets</td><td><span class="pl-count">${at('').length}</span></td><td><span class="pl-device-count">${devicesAt('')}</span></td><td class="storage-actions-cell"><div class="storage-row-actions"><button type="button" class="secondary" data-pl-view="">View pallets</button></div></td></tr></tbody></table><p id="plSearchEmpty" class="pl-empty pl-search-empty" hidden>No locations match this search.</p></div></div>`;
  const applySearch=()=>{
   const q=query.trim().toLocaleLowerCase();
   let shown=0;
   host.querySelectorAll('tr[data-pl-location]').forEach(row=>{const match=!q||row.dataset.plLocation.toLocaleLowerCase().includes(q);row.hidden=!match;if(match)shown++;});
   const empty=$('plSearchEmpty');if(empty)empty.hidden=shown!==0||!locations.length&&!q;
   const count=$('plResultCount');if(count)count.textContent=q?shown+' matching locations':locations.length+' locations';
  };
  $('plSearch').oninput=e=>{query=e.target.value;applySearch();};applySearch();
  $('plMove').onclick=()=>move();
  host.querySelectorAll('[data-pl-view]').forEach(b=>b.onclick=()=>openLocation(b.dataset.plView));
  host.querySelectorAll('[data-pl-assign]').forEach(b=>b.onclick=()=>move([],b.dataset.plAssign));
  host.querySelectorAll('[data-pl-delete]').forEach(b=>b.onclick=()=>removeLocation(b.dataset.plDelete,b));

  $('plAddLocation').onclick=createLocation;
  const mdCount=host.querySelector('[data-md-overview-references]');
  if(mdCount&&window.ApexMicrodreamSimple&&api.workflow){
   const revision=++mdCountRevision;
   api.workflow().then(result=>{
    if(mdCount.isConnected&&revision===mdCountRevision&&result.ok)updateMicrodreamCounts(window.ApexMicrodreamSimple.summary(result.workflow));
   }).catch(()=>{if(mdCount.isConnected)mdCount.title='Could not load Microdream references';});
  }
  window.ApexDeleteControls?.decorate(host);
 }
 function updateMicrodreamCounts(counts){
  mdCountRevision++;
  const refs=host.querySelector('[data-md-overview-references]'),devices=host.querySelector('[data-md-overview-devices]');
  if(!refs||!devices)return;
  refs.textContent=counts.references;devices.textContent=counts.devices;
  const remove=refs.closest('tr').querySelector('[data-pl-delete]');
  remove.disabled=!ready()||at(remove.dataset.plDelete).length>0||counts.references>0;
  if(counts.references)remove.title='Finish active references before deleting this location.';
 }
 function createLocation(){window.ApexManagementUI.createLocation('pallet');}

 async function removeLocation(name,button){
  if(at(name).length){notify('Move the pallets out before deleting this location.');return;}
  if(!api.deletePalletLocation){notify('Update this connection to enable pallet-location deletion.');return;}
  window.ApexManagementUI.confirmDelete({kind:'location',name,remove:()=>api.deletePalletLocation({name})});
 }
 function countInventory(pallet){return items.filter(a=>!a.deletedAt&&same(a.pallet,pallet.name)).length;}
 function openLocation(name){
  const before=viewed;viewed=name;
  if(!setPage('palletLocationDetail')){viewed=before;return false;}
  return true;
 }
 function openInventory(name){
  if(!pallets().some(p=>same(p.name,name))){notify('This pallet no longer exists. Refresh the location.');return;}
  window.ApexContainerInventory?.open('pallet',name,{returnPage:'palletLocationDetail'});
 }
 async function exportPalletParts(names){
  const label=names.length===1?names[0]:'Selected pallets';
  if(exportingParts)return;
  exportingParts=true;
  try{
   const [inventory,result]=await Promise.all([api.list(),api.workflow()]);
   if(!inventory.ok||!Array.isArray(inventory.items))throw Error(inventory.error||'Could not load current pallet assets.');
   if(!result.ok)throw Error(result.error||'Could not load current parts requirements.');
   const assets=inventory.items.map(core.normalize);
   const active=window.ApexCompletedQA?.partition(assets,inventory.pallets||[]).active||assets;
   const members=active.filter(asset=>names.some(name=>same(asset.pallet,name)));
   const rows=window.ApexRefurbExport.templatePartsRows(members,result.workflow);
   if(rows.length===1){notify('No parts still to order for '+label+'.');return;}
   const saved=await api.exportXlsx(rows,'refurb-parts',label);
   if(saved.ok)notify('Parts Needed exported for '+label+'.');
   else if(!saved.cancelled)notify(saved.error||'Excel export failed.');
  }catch(error){notify(error.message||'Excel export failed.');}
  finally{exportingParts=false;}
 }
 function renderDetail(){
  closeActions();
  const detail=$('palletLocationDetailContent');if(!detail)return;
  const list=viewed===null?[]:at(viewed),total=list.reduce((n,p)=>n+countInventory(p),0);
  const showJobs=microdream(viewed),validNames=new Set(list.map(p=>p.name));
  for(const name of jobSelection)if(!showJobs||!validNames.has(name))jobSelection.delete(name);
  const canMove=viewed!==null&&ready()&&pallets().length>0;
  detail.innerHTML=`<button type="button" class="secondary pl-back" id="plBackToLocations">← Back to Pallet locations</button><section class="section-panel pl-location-pallets pl-location-table-panel"><div class="pl-detail-toolbar"><div class="pl-location-heading"><span class="pl-eyebrow">PALLET LOCATION</span><h1>${html(viewed===null?'Choose a location':viewed||'Unassigned pallets')}</h1><div class="pl-inline-metrics" aria-label="Pallet location totals"><span><strong>${list.length}</strong> ${list.length===1?'pallet':'pallets'}</span><span><strong>${total}</strong> laptops</span>${showJobs?'<span class="pl-location-type">Respray location · pallet inventory retained</span>':''}</div></div><div class="pl-detail-toolbar-actions"><button type="button" class="secondary" id="plLocationRefresh">Refresh</button>${list.length?`<button type="button" class="primary" data-pl-detail-move ${!canMove?'disabled':''}>Move pallets here</button>`:''}</div></div>${list.length?`<div class="pl-detail-search"><label for="plDetailSearch">Find a pallet<input id="plDetailSearch" type="search" placeholder="Search pallet name or description…" autocomplete="off"></label><span id="plDetailMatches" aria-live="polite"></span></div>`:""}${showJobs&&list.length?`<div class="md-pallet-selection" id="plCompactSelection" ${!jobSelection.size?'hidden':''}><span id="plJobSelectionCount" aria-live="polite"></span><button type="button" class="primary" id="plCreateMicrodreamOrder" disabled>Create purchase order</button></div>`:''}${list.length?`<div class="pl-location-table-scroll"><table class="asset-table ${showJobs?'md-pallet-table':''}"><thead><tr>${showJobs?'<th class="md-select-column"><input id="plSelectJobPallets" type="checkbox" aria-label="Select all Microdream pallets"></th>':''}<th>Pallet number</th>${showJobs?'<th>Reference</th>':''}<th>Description</th><th>Created</th><th>Pallet location</th><th>${showJobs?'Pallet inventory':'Inventory'}</th><th class="storage-actions-heading">Actions</th></tr></thead><tbody>${list.map(p=>`<tr class="pl-pallet-row" data-pl-pallet-name="${html(p.name)}" data-pl-pallet-description="${html(p.label||'')}">${showJobs?`<td class="md-select-column"><input type="checkbox" data-pl-job-select="${html(p.name)}" aria-label="Select pallet ${html(p.name)}" ${jobSelection.has(p.name)?'checked':''}></td>`:''}<td><strong>${html(p.name)}</strong></td>${showJobs?`<td class="pl-microdream-reference" data-md-reference="${html(p.name)}">—</td>`:'' }<td>${html(p.label||'—')}</td><td>${html(p.createdAt?new Date(p.createdAt).toLocaleDateString():'—')}</td><td>${html(p.storageLocation||'Unassigned')}</td><td class="pl-pallet-count"><strong>${countInventory(p)}</strong></td><td class="storage-actions-cell"><div class="pl-compact-actions"><a href="#inventory" class="pl-view-inventory" data-pl-inventory="${html(p.name)}">View inventory</a>${showJobs?`<button type="button" class="secondary" data-pl-view-respray="${html(p.name)}">View respray</button>`:'' }<div class="pl-actions-wrap"><button type="button" class="secondary pl-actions-toggle" data-pl-actions-toggle="${html(p.name)}" aria-haspopup="true" aria-expanded="false" aria-label="More actions for pallet ${html(p.name)}">Actions <span aria-hidden="true">▾</span></button><div class="pl-actions-popup" hidden role="group" aria-label="Pallet actions">${showJobs?`<button type="button" data-pl-report="${html(p.name)}">View report</button><button type="button" data-pl-respray="${html(p.name)}">Respray QR / status</button><button type="button" data-pl-assign-respray="${html(p.name)}">Assign respray assets / reference</button>`:''}<button type="button" data-pl-asset-labels="${html(p.name)}">Print all asset labels</button><button type="button" data-pl-export-parts="${html(p.name)}">Export Parts Needed</button><button type="button" data-pl-order-parts="${html(p.name)}">Mark all required parts as ordered</button><button type="button" data-pl-rename="${html(p.name)}">Rename pallet</button><button type="button" data-pl-move="${html(p.name)}" ${!ready()?'disabled':''}>Move pallet</button><button type="button" class="pl-action-danger" data-pl-remove-pallet="${html(p.name)}" aria-label="Delete empty pallet ${html(p.name)}" title="Delete empty pallet">Delete empty pallet</button></div></div></div></td></tr>`).join('')}</tbody></table></div>`:`<div class="pl-location-empty"><span class="pl-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/></svg></span><h2>No pallets here yet</h2><p>${pallets().length?'Move pallets into this location to organise your stock.':'Create a pallet in Pallets, then move it into this location.'}</p><button type="button" class="primary" data-pl-detail-move ${!canMove?'disabled':''}>Move pallets here</button></div>`}</section>`;
  if(showJobs&&list.length){
   const syncSelection=()=>{const checks=[...detail.querySelectorAll('[data-pl-job-select]')],selected=list.filter(p=>jobSelection.has(p.name)),devices=selected.reduce((n,p)=>n+(window.ApexPalletStatusPolish?.count(p.name)??countInventory(p)),0);$('plCompactSelection').hidden=!selected.length;$('plJobSelectionCount').textContent=selected.length+' of '+list.length+' pallets selected · '+devices+' devices';$('plCreateMicrodreamOrder').disabled=!selected.length||!devices;$('plSelectJobPallets').checked=!!checks.length&&checks.every(b=>b.checked);$('plSelectJobPallets').indeterminate=checks.some(b=>b.checked)&&!$('plSelectJobPallets').checked;};
   detail.querySelectorAll('[data-pl-job-select]').forEach(b=>b.onchange=()=>{if(b.checked)jobSelection.add(b.dataset.plJobSelect);else jobSelection.delete(b.dataset.plJobSelect);syncSelection();});
   $('plSelectJobPallets').onchange=e=>{for(const b of detail.querySelectorAll('[data-pl-job-select]')){b.checked=e.target.checked;if(b.checked)jobSelection.add(b.dataset.plJobSelect);else jobSelection.delete(b.dataset.plJobSelect);}syncSelection();};
   $('plCreateMicrodreamOrder').onclick=()=>window.ApexMicrodreamRequests.open([...jobSelection]);syncSelection();
  }
  detail.querySelectorAll('[data-pl-actions-toggle]').forEach(toggle=>toggle.onclick=()=>{
   if(openMenu?.toggle===toggle){closeActions();return;}
   closeActions();
   const wrap=toggle.closest('.pl-actions-wrap'),popup=wrap.querySelector('.pl-actions-popup');
   if(!popup)return;
   popup.addEventListener('click',event=>{if(event.target.closest('button'))closeActions();},{once:true});
   document.body.appendChild(popup);popup.hidden=false;
   const rect=toggle.getBoundingClientRect(),width=210;
   popup.style.left=Math.max(8,Math.min(rect.right-width,window.innerWidth-width-8))+'px';
   popup.style.top=(rect.bottom+popup.offsetHeight+8<=window.innerHeight?rect.bottom+5:Math.max(8,rect.top-popup.offsetHeight-5))+'px';
   toggle.setAttribute('aria-expanded','true');openMenu={popup,wrap,toggle};
  });
  detail.querySelectorAll('[data-pl-report]').forEach(b=>b.onclick=()=>window.ApexMicrodreamRequests.view(list.find(p=>p.name===b.dataset.plReport)));
  detail.querySelectorAll('[data-pl-respray]').forEach(b=>b.onclick=()=>window.ApexMicrodreamRespray?.open(b.dataset.plRespray));
  detail.querySelectorAll('[data-pl-assign-respray]').forEach(b=>b.onclick=()=>window.ApexMicrodreamRespray?.assign(b.dataset.plAssignRespray));
  detail.querySelectorAll('[data-pl-asset-labels]').forEach(b=>b.onclick=()=>window.ApexSelectionPreviews.palletAssets([b.dataset.plAssetLabels]));
  detail.querySelectorAll('[data-pl-order-parts]').forEach(b=>b.onclick=()=>window.ApexOps.palletPartsOrder([b.dataset.plOrderParts]));
  detail.querySelectorAll('[data-pl-export-parts]').forEach(b=>b.onclick=()=>exportPalletParts([b.dataset.plExportParts]));
  detail.querySelectorAll('[data-pl-rename]').forEach(b=>b.onclick=()=>window.ApexPalletPage.rename(b.dataset.plRename));
  const detailSearch=$('plDetailSearch');if(detailSearch){
   const filter=()=>{const q=detailSearch.value.trim().toLocaleLowerCase();let shown=0;detail.querySelectorAll('tr[data-pl-pallet-name]').forEach(row=>{const ok=!q||(row.dataset.plPalletName+' '+row.dataset.plPalletDescription+' '+(row.querySelector('[data-md-reference]')?.textContent||'')).toLocaleLowerCase().includes(q);row.hidden=!ok;if(ok)shown++;});$('plDetailMatches').textContent=shown+' of '+list.length+' pallets';};
   detailSearch.oninput=filter;filter();
  }
  $('plBackToLocations').onclick=()=>setPage('palletLocations');
  $('plLocationRefresh').onclick=async()=>{const b=$('plLocationRefresh');b.disabled=true;try{await refresh();renderDetail();}finally{if(b.isConnected)b.disabled=false;}};
  detail.querySelectorAll('[data-pl-inventory]').forEach(a=>a.onclick=e=>{e.preventDefault();openInventory(a.dataset.plInventory);});
  detail.querySelectorAll('[data-pl-view-respray]').forEach(b=>b.onclick=()=>window.ApexMicrodreamRespray?.view(b.dataset.plViewRespray));
  detail.querySelectorAll('[data-pl-detail-move]').forEach(b=>b.onclick=()=>move([],viewed||''));
  detail.querySelectorAll('[data-pl-move]').forEach(b=>b.onclick=()=>move([b.dataset.plMove]));
  detail.querySelectorAll('[data-pl-remove-pallet]').forEach(b=>b.onclick=()=>window.ApexPalletPage.remove(b.dataset.plRemovePallet,b));
  window.ApexDeleteControls?.decorate(detail);
  if(showJobs){
   window.ApexMicrodreamSimple?.mount(detail,updateMicrodreamCounts);
   window.ApexPalletStatusPolish?.refresh();
  }
  if(currentPage==='palletLocationDetail')$('breadSub').textContent=viewed||'Unassigned pallets';
 }
 function move(initial=[],target=null){
  if(!ready()){notify('Enable pallet locations on your shared connection first.');return;}
  const list=pallets().map(p=>({...p}));
  if(!list.length){notify('Create a pallet first.');return;}
  showModal('Move pallets','INVENTORY / PALLET LOCATIONS',`<form id="plMoveForm" class="modal-body"><label class="field">Move to<select name="location" required><option value="" disabled ${target===null?'selected':''}>Choose a location</option><option value="__apex_unassigned__" ${target===''?'selected':''}>Unassigned</option>${names().map(n=>`<option value="${html(n)}" ${same(n,target)?'selected':''}>${html(n)}</option>`).join('')}</select></label><label class="pl-move-search">Scan a pallet or search<input id="plMoveSearch" type="search" autocomplete="off" placeholder="Scan IR-560 or search pallets"></label><p id="plMoveScanStatus" role="status"></p><div id="plMoveSelected" class="pl-move-selected" aria-label="Selected pallets"></div><div class="pl-select-heading"><label><input type="checkbox" id="plSelectAll"> Select all visible pallets</label><span id="plSelectionCount" aria-live="polite"></span></div><div class="pl-pick-list">${list.map(p=>`<label data-pl-choice="${html(p.name)}" data-pl-description="${html(p.label||'')}" data-pl-current="${html(p.storageLocation||'Unassigned')}"><input type="checkbox" name="pallet" value="${html(p.name)}" ${initial.some(n=>same(n,p.name))?'checked':''}><span><strong>${html(p.name)}</strong><small>${html(p.label||'No description')} · ${html(p.storageLocation||'Unassigned')}</small></span></label>`).join('')}</div><div id="plMoveError" class="form-error" role="alert"></div><div class="modal-actions"><button type="button" class="secondary" id="plCancel">Cancel</button><button type="submit" class="primary" id="plSaveMove" disabled>Move selected pallets</button></div></form>`);
  const form=$('plMoveForm'),boxes=[...form.querySelectorAll('[name=pallet]')],all=$('plSelectAll');
  const choices=[...form.querySelectorAll('.pl-pick-list>label')],search=$('plMoveSearch');
  const visible=()=>boxes.filter(b=>!b.closest('label').hidden);
  const destination=form.elements.location;
  const selected=$('plMoveSelected'),scanStatus=$('plMoveScanStatus');
  let moving=false;
  const sync=()=>{
   const checked=boxes.filter(b=>b.checked),count=checked.length,shown=visible();
   $('plSelectionCount').textContent=count+' selected · '+shown.length+' shown';
   $('plSaveMove').disabled=moving||!count||!destination.value;
   $('plSaveMove').textContent=count?'Move '+count+' '+(count===1?'pallet':'pallets'):'Move pallets';
   all.disabled=!shown.length;all.checked=!!shown.length&&shown.every(b=>b.checked);
   all.indeterminate=shown.some(b=>b.checked)&&!all.checked;
   selected.replaceChildren(...checked.map(b=>{
    const chip=document.createElement('button');
    chip.type='button';chip.className='secondary';chip.textContent=b.value+' ×';
    chip.setAttribute('aria-label','Remove '+b.value+' from selection');
    chip.onclick=()=>{b.checked=false;sync();};
    return chip;
   }));
  };
  const filter=()=>{const q=search.value.trim().toLocaleLowerCase();for(const choice of choices){const haystack=(choice.dataset.plChoice+' '+choice.dataset.plDescription+' '+choice.dataset.plCurrent).toLocaleLowerCase();choice.hidden=!!q&&!haystack.includes(q);}sync();};
  destination.onchange=sync;
  search.onkeydown=e=>{
   if(e.key!=='Enter')return;
   e.preventDefault();
   const code=search.value.trim().replace(/^APEX[- :]*PALLET[- :]+/i,'');
   if(!code||moving)return;
   const pallet=boxes.find(b=>same(b.value,code));
   if(!pallet){scanStatus.textContent='No exact pallet match. Choose a pallet from the filtered list.';return;}
   scanStatus.textContent=pallet.checked?pallet.value+' already selected.':pallet.value+' added.';
   pallet.checked=true;search.value='';filter();
  };
  boxes.forEach(b=>b.onchange=sync);all.onchange=()=>{for(const b of visible())b.checked=all.checked;sync();};search.oninput=filter;filter();$('plCancel').onclick=closeModal;search.focus();
  form.onsubmit=async e=>{
   e.preventDefault();const names=boxes.filter(b=>b.checked).map(b=>b.value);if(!names.length||!destination.value||moving)return;
   const targetLocation=destination.value==='__apex_unassigned__'?'':destination.value;
   const button=$('plSaveMove');moving=true;sync();
   try{
    if(window.ApexCompletedQA?.same(targetLocation,'Completed QA')&&!await apexConfirm('Move '+names.length+' pallet(s) to Completed QA? All devices on these pallets will be archived from active Inventory and Work Queue, without changing the pallet IDs. Any unfinished repairs will be shown in the QA manifest.'))return;
    // Capture the affected active assets before moving their pallet to the archive.
    // In cloud mode a pallet move and asset Location updates are separate writes.
    const isQA=window.ApexCompletedQA?.same(targetLocation,'Completed QA');
    const members=isQA?items.filter(a=>!a.deletedAt&&names.some(n=>same(n,a.pallet))):[];
    const r=await api.movePallets({names,location:targetLocation,expected:names.map(name=>({name,location:list.find(p=>same(p.name,name)).storageLocation||''}))});
    if(!r.ok){$('plMoveError').textContent=r.error||'Could not move pallets.';return;}
    const incomplete=[];
    if(isQA){
     for(const asset of members){
      const saved=await api.update(asset.id,{location:'Completed QA'});
      if(!saved?.ok)incomplete.push(asset.id);
     }
    }
    closeModal();
    await refresh();
    if(incomplete.length)notify('Pallet moved, but '+incomplete.length+' asset Location fields need attention: '+incomplete.slice(0,5).join(', ')+'. Review Completed QA.','error');
    else notify(`${r.moved||names.length} pallet(s) moved`);}
   catch{if($('plMoveError'))$('plMoveError').textContent='Unable to save. Refresh before trying again.';}finally{moving=false;if(button.isConnected)sync();}
  };
 }
 window.ApexPalletLocations={render:()=>{render();renderDetail();},move,open:openLocation,exportParts:exportPalletParts};
 const previous=setPage;setPage=function(page,force){const ok=previous(page,force);if(ok&&page==='palletLocations')render();if(ok&&page==='palletLocationDetail')renderDetail();return ok;};
 render();renderDetail();
})();

