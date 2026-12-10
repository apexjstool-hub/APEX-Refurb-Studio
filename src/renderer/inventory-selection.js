'use strict';
(function(){
 const selected={inventory:new Set(),location:new Set(),pallet:new Set()};
 const scopes={inventory:{page:'inventoryPage',table:'inventoryTable',label:'devices'},location:{page:'locationsPage',table:'locationsTable',label:'locations'},pallet:{page:'palletsPage',table:'apexPalletTable',label:'pallets'}};

 function names(kind){return kind==='inventory'?items.map(a=>a.id):kind==='location'?summarizeLocations().map(l=>l.location):managedPallets.map(p=>p.name);}
 function devices(kind){const values=new Set([...selected[kind]].map(value=>String(value).trim().toUpperCase())),has=value=>values.has(String(value||'').trim().toUpperCase());return kind==='inventory'?items.filter(a=>has(a.id)):kind==='pallet'?items.filter(a=>has(a.pallet)):items.filter(a=>!a.pallet&&has(a.location));}
 function ids(kind){return devices(kind).map(a=>a.id);}
 function closeMenus(){closeStatusDropdowns();document.querySelectorAll('.inventory-action-menu,.inventory-filter-menu').forEach(m=>{if(m.matches(':popover-open'))m.hidePopover();m.hidden=true;});document.querySelectorAll('[data-selection-menu],#inventoryFiltersButton').forEach(b=>b.setAttribute('aria-expanded','false'));}
 function update(kind){
  const host=$('selection-toolbar-'+kind);if(!host)return;
  const total=host.querySelector('.management-total');if(total)total.textContent=names(kind).length+' '+(names(kind).length===1?(kind==='pallet'?'pallet':'location'):scopes[kind].label);
  const n=selected[kind].size;host.querySelector('.inventory-selection-count').textContent=n?n+' '+scopes[kind].label+' selected':kind==='inventory'?'Select '+scopes[kind].label:'';
  host.querySelectorAll('[data-selection-menu]').forEach(b=>b.disabled=!n);
  const table=$(scopes[kind].table)?.querySelector('table');if(!table)return;
  const allBoxes=[...table.querySelectorAll('tbody input[data-select-row]')],boxes=allBoxes.filter(b=>!b.closest('tr').hidden);
  for(const input of allBoxes){input.checked=selected[kind].has(input.dataset.selectRow);input.closest('tr').classList.toggle('inventory-row-selected',input.checked);}
  const all=table.querySelector('[data-select-all]');if(all){all.checked=boxes.length>0&&boxes.every(b=>b.checked);all.indeterminate=boxes.some(b=>b.checked)&&!all.checked;}
 }
 function placeMenu(kind){
  const button=$('selection-toolbar-'+kind)?.querySelector('[data-selection-menu]'),menu=$('selection-actions-'+kind);if(!button||!menu||menu.hidden)return;
  const r=button.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';menu.style.right='auto';menu.style.top=(r.bottom-1)+'px';menu.style.maxHeight=Math.max(60,innerHeight-r.bottom-12)+'px';
 }
 function ensureToolbar(kind){
  if($('selection-toolbar-'+kind))return;
  const scope=scopes[kind],host=$(scope.table);if(!host)return;
  const bar=document.createElement('div');bar.id='selection-toolbar-'+kind;bar.className='inventory-selection-toolbar';
  const labels=kind==='inventory'?'<button type="button" data-selection-action="asset">Asset barcode</button><button type="button" data-selection-action="refurb">QR Refurb</button>':'<button type="button" data-selection-action="assignment">'+(kind==='pallet'?'Pallet':'Location')+' barcode</button>'+(kind==='pallet'?'<button type="button" data-selection-action="palletAssetLabels">Print all asset labels</button>':'');
  bar.innerHTML='<button type="button" class="secondary inventory-selection-scan"><span aria-hidden="true">▦</span> Scan</button><div class="inventory-menu-wrap"><button type="button" class="secondary" data-selection-menu="actions" aria-expanded="false" aria-controls="selection-actions-'+kind+'" disabled>Actions <span aria-hidden="true">↓</span></button><div id="selection-actions-'+kind+'" class="inventory-action-menu" popover="manual" hidden><div data-menu-level="root"><button type="button" data-selection-group="labels">Labels <span aria-hidden="true">›</span></button><button type="button" data-selection-group="reports">Reports <span aria-hidden="true">›</span></button>'+(kind==='pallet'?'<button type="button" data-selection-action="palletPartsOrder">Mark all required parts as ordered</button>':'')+'<button type="button" data-selection-action="clear">Clear selection</button></div><div data-menu-level="labels" hidden><button type="button" class="inventory-menu-back">‹ Labels</button>'+labels+'</div><div data-menu-level="reports" hidden><button type="button" class="inventory-menu-back">‹ Reports</button>'+(kind==='pallet'?'<button type="button" data-selection-action="manifest">A4 pallet manifest</button><button type="button" data-selection-action="partsExcel">Export Parts Needed to Excel</button>':'')+'<button type="button" data-selection-action="inventory">Inventory report</button><button type="button" data-selection-action="worksheet">Refurbishment worksheets</button><button type="button" data-selection-action="diagnostics">Diagnostics reports</button><button type="button" data-selection-action="qc">Quality control reports</button><button type="button" data-selection-action="parts">Parts required report</button>'+(kind==='inventory'?'<button type="button" data-selection-action="partsExcel">Export parts to Excel</button>':'')+'</div></div></div><div class="inventory-inline-search"></div><span class="inventory-selection-count">Select '+scope.label+'</span>';
  host.before(bar);
  if(kind==='inventory'){
   const bulk=document.createElement('button');bulk.type='button';bulk.id='inventoryBulkRefurbButton';
   bulk.className='primary inventory-bulk-refurb-launch';bulk.textContent='Bulk refurbishment';
   bulk.title='Scan or select multiple laptops, then update their replacement-part status';
   bulk.onclick=()=>window.ApexBulkRefurb?.open([...selected.inventory]);
   const scan=bar.querySelector('.inventory-selection-scan');scan?.after(bulk);
  }
  if(kind!=='inventory'){
   bar.classList.add('management-toolbar');
   const heading=document.createElement('div');heading.className='management-toolbar-title';heading.innerHTML='<h3>'+(kind==='pallet'?'Pallets':'Locations')+'</h3><span class="management-total" aria-live="polite"></span>';bar.prepend(heading);
   const create=$(kind==='pallet'?'apexCreatePallet':'apexAddLocation');if(create)bar.appendChild(create);
   if(kind==='location')$(scope.page).querySelector('.section-panel-head')?.remove();
  }
  const search=kind==='inventory'?$('inventorySearch'):document.createElement('input'),old=search.closest('.table-search');
  search.type='search';search.placeholder=kind==='inventory'?'Search asset ID, serial, model, location or pallet…':'Search...';search.setAttribute('aria-label','Search '+scope.label);if(kind!=='inventory'){search.id='selectionSearch-'+kind;search.oninput=()=>filter(kind);}
  bar.querySelector('.inventory-inline-search').appendChild(search);old?.remove();
  bar.querySelector('.inventory-selection-scan').onclick=()=>{closeMenus();setPage('bulk');};
  if(kind==='inventory'){
   const quick=document.createElement('div');quick.id='inventoryQuickFilters';quick.className='inventory-quick-filters';quick.setAttribute('aria-label','Quick inventory filters');bar.after(quick);
   const active=document.createElement('div');active.id='inventoryActiveFilters';active.className='inventory-active-filters';active.setAttribute('aria-label','Active inventory filters');quick.after(active);
   quick.addEventListener('click',event=>{const target=event.target.closest('[data-quick-repair]');if(!target)return;const control=$('repairFilter');if(!control)return;control.value=target.dataset.quickRepair;control.dispatchEvent(new Event('change',{bubbles:true}));});
   active.addEventListener('click',event=>{const target=event.target.closest('[data-clear-filter]');if(!target)return;const control=$(target.dataset.clearFilter);if(!control)return;control.value=control.id==='statusFilter'?'All statuses':'';control.dispatchEvent(new Event(control.id==='inventorySearch'?'input':'change',{bubbles:true}));});
  }
  const menu=bar.querySelector('.inventory-action-menu'),button=bar.querySelector('[data-selection-menu]');
  const level=name=>{menu.querySelectorAll('[data-menu-level]').forEach(p=>p.hidden=p.dataset.menuLevel!==name);placeMenu(kind);};
  button.onclick=()=>{
   const open=menu.hidden;closeMenus();if(!open)return;const deviceIds=ids(kind);
   menu.querySelectorAll('[data-selection-action]').forEach(b=>{const action=b.dataset.selectionAction;b.disabled=['inventory','worksheet','diagnostics','qc','parts'].includes(action)&&!deviceIds.length;if(action==='qc'&&deviceIds.some(id=>!window.ApexWorkflowSnapshot?.jobs?.[id])){b.disabled=true;b.title='Each selected device needs a refurbishment job for a QC report.';}});
   menu.hidden=false;menu.showPopover();button.setAttribute('aria-expanded','true');level('root');
  };
  menu.querySelectorAll('[data-selection-group]').forEach(b=>b.onclick=()=>level(b.dataset.selectionGroup));menu.querySelectorAll('.inventory-menu-back').forEach(b=>b.onclick=()=>level('root'));
  menu.querySelectorAll('[data-selection-action]').forEach(b=>b.onclick=()=>action(kind,b.dataset.selectionAction));
 }
 function filter(kind){
  if(kind==='inventory')return;const query=$('selectionSearch-'+kind)?.value.trim().toLowerCase()||'',table=$(scopes[kind].table)?.querySelector('table');
  if(table)for(const row of table.tBodies[0].rows)row.hidden=!!query&&!row.textContent.toLowerCase().includes(query);update(kind);
 }
 function closeStatusDropdowns(except=null){
  document.querySelectorAll('.inventory-status-options').forEach(options=>{if(options===except)return;if(options.matches(':popover-open'))options.hidePopover();options.hidden=true;options.closest('.inventory-status-dropdown')?.querySelector('.inventory-status-trigger')?.setAttribute('aria-expanded','false');});
 }
 function placeStatusDropdown(trigger,options){
  const r=trigger.getBoundingClientRect(),below=innerHeight-r.bottom-8,above=r.top-8;
  const up=below<Math.min(options.scrollHeight,210)&&above>below;
  options.style.width=Math.min(Math.max(r.width,190),innerWidth-16)+'px';
  options.style.maxHeight=Math.max(60,Math.min(260,up?above:below))+'px';
  options.style.left=Math.max(8,Math.min(r.left,innerWidth-options.offsetWidth-8))+'px';
  options.style.top=(up?Math.max(8,r.top-options.offsetHeight-3):r.bottom+3)+'px';
 }
 function setupFilters(){
  const bar=$('selection-toolbar-inventory');if(!bar||$('inventoryFiltersButton'))return;
  const head=$('inventoryPage').querySelector('.section-panel-head'),results=$('inventoryPage').querySelector('.apex-inventory-results');
  const count=$('apexInventoryResults');if(count){count.classList.add('inventory-inline-results');count.setAttribute('aria-live','polite');bar.insertBefore(count,bar.querySelector('.inventory-selection-count'));}
  const button=document.createElement('button');button.type='button';button.id='inventoryFiltersButton';button.className='secondary inventory-filter-button';button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','inventoryFiltersMenu');bar.appendChild(button);
  const menu=document.createElement('div');menu.id='inventoryFiltersMenu';menu.className='inventory-filter-menu';menu.setAttribute('popover','manual');menu.hidden=true;
  menu.innerHTML='<div class="inventory-filter-heading"><strong>Filter inventory</strong><button type="button" id="inventoryFiltersClose" aria-label="Close filters">×</button></div><div class="inventory-filter-fields"></div><div class="inventory-filter-footer"></div>';
  bar.appendChild(menu);
  for(const [id,label] of [['locationFilter','Location'],['gradeFilter','Grade'],['statusFilter','Status'],['palletFilter','Pallet'],['repairFilter','Repair stage'],['apexInventoryDensity','Row spacing']]){
   const control=$(id);if(!control)continue;const field=document.createElement('label');field.className='field';field.htmlFor=id;const text=document.createElement('span');text.textContent=label;field.append(text,control);menu.querySelector('.inventory-filter-fields').appendChild(field);
  }
  const fields=menu.querySelector('.inventory-filter-fields');
  for(const group of window.ApexStatusFilterGroups||[]){
   const field=document.createElement('div');field.className='field inventory-status-dropdown';
   const title=document.createElement('span');title.id=group.id+'Title';title.textContent=group.title;
   const trigger=document.createElement('button');trigger.type='button';trigger.className='inventory-status-trigger';trigger.id=group.id+'Trigger';trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',group.id+'Options');trigger.setAttribute('aria-labelledby',title.id+' '+group.id+'Summary');
   const summary=document.createElement('span');summary.id=group.id+'Summary';summary.textContent='All statuses';
   const arrow=document.createElement('span');arrow.className='inventory-status-arrow';arrow.setAttribute('aria-hidden','true');trigger.append(summary,arrow);
   const options=document.createElement('div');options.className='inventory-status-options';options.id=group.id+'Options';options.setAttribute('popover','manual');options.setAttribute('role','group');options.setAttribute('aria-labelledby',title.id);options.hidden=true;
   const clear=document.createElement('button');clear.type='button';clear.className='inventory-status-clear';clear.textContent='All statuses / clear';clear.onclick=()=>{const input=$(group.id);input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));};
   options.appendChild(clear);
   for(const [value,label] of group.options){
    const row=document.createElement('label');row.className='inventory-status-option';
    const box=document.createElement('input');box.type='checkbox';box.dataset.statusGroup=group.id;box.value=value;
    box.onchange=()=>{const input=$(group.id);input.value=[...options.querySelectorAll('input:checked')].map(c=>c.value).join('|');input.dispatchEvent(new Event('change',{bubbles:true}));};
    row.append(box,document.createTextNode(label));options.appendChild(row);
   }
   const stateInput=$(group.id);if(stateInput)field.appendChild(stateInput);
   field.append(title,trigger,options);fields.appendChild(field);
   trigger.onclick=()=>{const open=options.hidden;closeStatusDropdowns();if(!open)return;options.hidden=false;options.showPopover();trigger.setAttribute('aria-expanded','true');placeStatusDropdown(trigger,options);};
  }
  const reset=$('apexInventoryReset');if(reset)menu.querySelector('.inventory-filter-footer').appendChild(reset);
  const done=document.createElement('button');done.type='button';done.className='primary';done.textContent='Done';done.onclick=closeMenus;menu.querySelector('.inventory-filter-footer').appendChild(done);
  head?.remove();results?.remove();
  button.onclick=()=>{const open=menu.hidden;closeMenus();if(!open)return;menu.hidden=false;menu.showPopover();button.setAttribute('aria-expanded','true');placeFilters();};
  $('inventoryFiltersClose').onclick=closeMenus;
 }
 function placeFilters(){
  const menu=$('inventoryFiltersMenu'),button=$('inventoryFiltersButton');if(!menu||!button||menu.hidden)return;
  const r=button.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(r.right-menu.offsetWidth,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=(r.bottom+5)+'px';menu.style.maxHeight=Math.max(80,innerHeight-r.bottom-14)+'px';
 }
 function updateQuickFilters(){
  const quick=$('inventoryQuickFilters'),active=$('inventoryActiveFilters');if(!quick||!active)return;
  const current=$('repairFilter')?.value||'',snapshot=window.ApexWorkflowSnapshot;
  const summaries=snapshot&&window.ApexInventoryWorkflow?.index?window.ApexInventoryWorkflow.index(snapshot):new Map();
  const counts={all:0,order:0,respray:0,delivery:0,completed:0,hold:0};
  for(const asset of items){
   if(asset.deletedAt)continue;counts.all++;
   const s=summaries.get(asset.id);if(!s)continue;
   if(s.key==='completed'){counts.completed++;continue;}
   if(s.key==='hold'){counts.hold++;continue;}
   if((s.needsOrdering>0||s.key==='order'))counts.order++;
   if(s.sprayOutstanding)counts.respray++;
   if((s.awaitingDelivery>0&&s.manualBoard!=='needed'))counts.delivery++;
  }
  const opts=[['','All devices',counts.all],['order','Needs ordering',counts.order],['respray','Needs respray',counts.respray],['delivery','Parts ordered',counts.delivery],['completed','Completed',counts.completed],['hold','On hold',counts.hold]];
  quick.innerHTML=opts.map(([value,label,n])=>'<button type="button" class="inventory-quick-chip'+(current===value?' is-active':'')+'" data-quick-repair="'+html(value)+'" aria-pressed="'+String(current===value)+'"><span>'+html(label)+'</span><b>'+n+'</b></button>').join('');
  const filterLabels=[['inventorySearch','Search'],['locationFilter','Location'],['gradeFilter','Grade'],['statusFilter','Asset status'],['palletFilter','Pallet'],['repairFilter','Repair']];
  const entries=filterLabels.flatMap(([id,label])=>{const el=$(id);if(!el)return [];const value=String(el.value||'');if(!value||(id==='statusFilter'&&value==='All statuses'))return [];const shown=id==='inventorySearch'?value:(el.selectedOptions?.[0]?.textContent?.trim()||value);return [{id,label,value:shown}];});
  for(const group of window.ApexStatusFilterGroups||[]){const selected=($(group.id)?.value||'').split('|').filter(Boolean);for(const box of document.querySelectorAll('input[data-status-group="'+group.id+'"]'))box.checked=selected.includes(box.value);const summary=$(group.id+'Summary');if(summary)summary.textContent=selected.length===1?(group.options.find(([value])=>value===selected[0])?.[1]||selected[0]):selected.length?selected.length+' selected':'All statuses';if(selected.length)entries.push({id:group.id,label:group.title,value:group.options.filter(([value])=>selected.includes(value)).map(([,label])=>label).join(', ')});}
  active.hidden=!entries.length;
  active.innerHTML=entries.map(e=>'<button type="button" class="inventory-active-chip" data-clear-filter="'+html(e.id)+'" aria-label="Clear '+html(e.label)+' filter"><span>'+html(e.label)+': '+html(e.value.slice(0,42))+'</span><span aria-hidden="true">×</span></button>').join('');
 }
 function filterBadge(){
  const button=$('inventoryFiltersButton');if(!button)return;
  const active=['locationFilter','gradeFilter','statusFilter','palletFilter','repairFilter',...(window.ApexStatusFilterGroups||[]).map(g=>g.id)].filter(id=>$(id)&&(id==='statusFilter'?$(id).value!=='All statuses':Boolean($(id).value))).length;
  button.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 4h18l-7 8v7l-4 2v-9Z"/></svg><span>Advanced filters'+(active?' ('+active+')':'')+'</span>';button.classList.toggle('has-active-filters',active>0);
 }
 function decorate(){
  for(const kind of Object.keys(scopes)){
   const allowed=new Set(names(kind));for(const value of selected[kind])if(!allowed.has(value))selected[kind].delete(value);
   ensureToolbar(kind);const table=$(scopes[kind].table)?.querySelector('table');if(!table){update(kind);continue;}
   if(!table.dataset.selection){
    table.dataset.selection='1';const head=document.createElement('th');head.className='inventory-selection-cell';head.innerHTML='<input type="checkbox" class="inventory-row-select" data-select-all aria-label="Select all '+scopes[kind].label+' on this page">';table.tHead.rows[0].prepend(head);
    for(const row of [...table.tBodies[0].rows]){
     const key=kind==='inventory'?row.querySelector('[data-asset]')?.dataset.asset:kind==='location'?row.querySelector('[data-jump-location]')?.dataset.jumpLocation:row.querySelector('[data-pallet-show]')?.dataset.palletShow;
     if(!key){if(row.classList.contains('inventory-repair-row'))row.cells[0].colSpan=table.tHead.rows[0].cells.length;continue;}
     const cell=document.createElement('td');cell.className='inventory-selection-cell';const box=document.createElement('input');box.type='checkbox';box.className='inventory-row-select';box.dataset.selectRow=key;box.setAttribute('aria-label','Select '+key);cell.appendChild(box);row.prepend(cell);box.onchange=()=>{if(box.checked)selected[kind].add(key);else selected[kind].delete(key);update(kind);};
    }
    head.querySelector('input').onchange=e=>{for(const input of [...table.querySelectorAll('tbody input[data-select-row]')].filter(b=>!b.closest('tr').hidden)){if(e.target.checked)selected[kind].add(input.dataset.selectRow);else selected[kind].delete(input.dataset.selectRow);}update(kind);};
   }
   table.querySelectorAll('[data-print-asset],[data-assignment-label]').forEach(b=>b.remove());
   window.ApexDeleteControls?.decorate(table);
   filter(kind);update(kind);
  }
  setupFilters();filterBadge();updateQuickFilters();
 }
 function action(kind,name){
  closeMenus();if(name==='clear'){selected[kind].clear();update(kind);return;}
  if(kind==='pallet'&&name==='palletPartsOrder'){window.ApexOps.palletPartsOrder([...selected.pallet]);return;}
  if(kind==='pallet'&&name==='partsExcel'){
   const pallets=[...selected.pallet];
   if(pallets.length)window.ApexPalletLocations.exportParts(pallets);
   return;
  }
  if(kind==='pallet'&&name==='palletAssetLabels'){window.ApexSelectionPreviews.palletAssets([...selected.pallet]);return;}
  const deviceIds=ids(kind);
  if(kind==='inventory'&&name==='partsExcel'){
   if(!deviceIds.length){notify('Select at least one asset to export.');return;}
   if(currentPage==='asset'&&dirty){notify('Save your device changes before exporting.');return;}
   if(!window.ApexRefurbExport?.templatePartsRows||!api?.exportXlsx){
    notify('Excel export is unavailable. Reopen APEX Management Studio and try again.');return;
   }
   const rows=window.ApexRefurbExport.templatePartsRows(devices(kind),window.ApexWorkflowSnapshot||{jobs:{},orders:[]},deviceIds);
   if(rows.length===1){notify('No outstanding parts found for the selected assets.');return;}
   Promise.resolve(api.exportXlsx(rows,'refurb-parts')).then(result=>{
    if(result?.ok)notify('Professional parts Excel workbook saved.');
    else if(!result?.cancelled)notify(result?.error||'Could not export parts to Excel.');
   }).catch(()=>notify('Could not export parts to Excel.'));
   return;
  }
  if(name==='asset'||name==='refurb'){labelDialog(kind,name);return;}
  if(name==='assignment'||name==='manifest'){labelDialog(kind,name==='manifest'?'manifest':'barcode');return;}
  if(!deviceIds.length){notify('No devices are assigned to the selected '+scopes[kind].label+'.');return;}
  if(currentPage==='asset'&&dirty){notify('Save your device changes before printing.');return;}
  window.ApexSelectionPreviews.capture(()=>{switch(name){case 'inventory':printInventory(deviceIds);break;case 'worksheet':window.ApexOps.printBatchWorksheets(deviceIds);break;case 'diagnostics':window.ApexOps.printDiagnosticsReports(deviceIds);break;case 'qc':window.ApexOps.printBatchQC(deviceIds);break;case 'parts':window.ApexOps.printRefurbPartsReport(deviceIds);break;}});
 }
 function labelDialog(kind,type){
  const values=[...selected[kind]];if(!values.length)return;if(values.length>300){notify('Select up to 300 rows for one print job.');return;}
  window.ApexSelectionPreviews.labels(kind,type,values,scopes[kind].label);
 }
 for(const id of ['inventorySearch','locationFilter','gradeFilter','statusFilter','palletFilter','repairFilter',...(window.ApexStatusFilterGroups||[]).map(g=>g.id)])document.addEventListener(id==='inventorySearch'?'input':'change',event=>{if(event.target?.id===id)updateQuickFilters();});
 window.addEventListener('apex:workflow-updated',updateQuickFilters);
 document.addEventListener('click',event=>{if(!event.target.closest('.inventory-status-dropdown'))closeStatusDropdowns();if(!event.target.closest('.inventory-menu-wrap,.inventory-filter-menu,#inventoryFiltersButton'))closeMenus();});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const open=document.querySelector('.inventory-status-options:popover-open');if(open){event.preventDefault();closeStatusDropdowns();open.closest('.inventory-status-dropdown')?.querySelector('.inventory-status-trigger')?.focus();}else closeMenus();});
 window.addEventListener('resize',()=>{closeStatusDropdowns();Object.keys(scopes).forEach(placeMenu);placeFilters();});document.addEventListener('scroll',event=>{if(!event.target.closest?.('.inventory-status-options'))closeStatusDropdowns();Object.keys(scopes).forEach(placeMenu);},true);
 const previous=render;render=function(...args){const result=previous(...args);decorate();return result;};
 const previousPage=setPage;setPage=function(...args){closeMenus();return previousPage(...args);};
 window.ApexInventorySelection={decorate,selected,ids};decorate();
})();
