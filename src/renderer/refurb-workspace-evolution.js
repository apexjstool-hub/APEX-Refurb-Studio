'use strict';
/* Additive refurbishment workspace. All writes reuse existing authenticated operations. */
(function(){
 const $=id=>document.getElementById(id),root=$('refurbWorkspacePage');
 if(!root||!window.ApexOps)return;
 const views={bulk:['Bulk refurbishment','Scan or select laptops and update respray or replacement-part progress together.'],queue:['All refurbishment jobs','Parts, respray and the next action for each laptop.'],partsLane:['Parts required','Replacement parts only. Assets needing respray also remain in the Respray queue.'],resprayLane:['Respray required','Cosmetic respray jobs only. Existing Microdream pallet dispatch and return workflows are unchanged.'],purchasing:['Parts & purchasing','Manage requirements, supplier orders and deliveries together.'],qc:['Quality control','Use the existing checks to finish refurbishment jobs.'],completed:['Completed','Recorded completed refurbishment jobs.']};
 const filterNames={all:'All active',order:'Needs ordering',delivery:'Parts ordered',fit:'Ready to fit',respray:'Awaiting respray',both:'Both required',qc:'Awaiting QC',hold:'On hold'};
 let view='queue',purchase='parts',filter='all',query='',laneQuery='',page=0,returnToQueue=false,queueScroll=0;
 const selected=new Set(),homes=new Map();
 let boardMode=false;
 const snapshot=()=>window.ApexWorkflowSnapshot;
 const esc=html,locked=j=>['Completed','On Hold'].includes(j.status);
 const spray=p=>/respray|re[ -]?spray|paint/i.test(String(p.name||''));
 const button=(label,action,id,part='')=>'<button type="button" class="secondary" data-rw-action="'+action+'" data-rw-id="'+esc(id)+'" data-rw-part="'+esc(part)+'">'+label+'</button>';
 const active=()=>currentPage==='refurbWorkspace';
 function restorePanels(){for(const [id,marker] of homes){const node=$(id);if(node&&marker.parentNode)marker.after(node);}}
 function mount(id){
  restorePanels();const node=$(id);if(!node)return;
  if(!homes.has(id)){const marker=document.createComment('Refurbishment panel home');node.before(marker);homes.set(id,marker);}
  $('rwExistingPanel').append(node);
 }
 function entries(){
  const s=snapshot();if(!s)return [];
  const byAsset=new Map(items.filter(a=>!a.deletedAt).map(a=>[a.id,a])),summaries=window.ApexInventoryWorkflow.index(s);
  return Object.values(s.jobs||{}).filter(j=>byAsset.has(j.assetId)).map(j=>({job:j,asset:byAsset.get(j.assetId),summary:summaries.get(j.assetId),activity:window.ApexInventoryWorkflow.latest(j,s.audit)})).sort((a,b)=>String(b.job.updatedAt||'').localeCompare(String(a.job.updatedAt||''))||a.job.assetId.localeCompare(b.job.assetId,undefined,{numeric:true}));
 }
 function matches(row,value){
  const s=row.summary,j=row.job;
  if(j.status==='Completed')return false;
  if(value==='all')return true;if(value==='hold')return j.status==='On Hold';if(locked(j))return false;
  if(value==='respray')return s.parts.some(p=>spray(p)&&p.fitted<p.required);
  if(value==='both')return s.parts.some(p=>spray(p)&&p.fitted<p.required)&&s.parts.some(p=>!spray(p)&&p.fitted<p.required);
  if(value==='order')return (s.needsOrdering>0||s.key==='order');if(value==='delivery')return (s.awaitingDelivery>0&&s.manualBoard!=='needed');if(value==='fit')return s.toFit>0;
  return s.key===value;
 }
 function selectionState(){
  $('rwSelected').textContent=selected.size+' selected';$('rwSelectionBar').hidden=!selected.size;
  for(const id of ['rwBulkSelected','rwPrintSelected','rwClearSelection'])$(id).disabled=!selected.size;
 }
 // Keep the queue read-only; edit single-device work in Device Details.
 function drawBoard(list,visible,loaded,pages){
  const model=window.ApexWorkshopBoard,table=$('rwQueueTable');if(!model||!table)return;
  let toggle=$('wbToggle'),board=$('wbBoard');
  if(!toggle){toggle=document.createElement('div');toggle.id='wbToggle';toggle.className='wb-toggle';toggle.innerHTML='<button type="button" class="secondary" data-wb-mode="table">Table view</button><button type="button" class="secondary" data-wb-mode="board">Workshop Board</button>';table.before(toggle);
   toggle.querySelectorAll('button').forEach(b=>b.onclick=()=>{boardMode=b.dataset.wbMode==='board';drawQueue();});}
  if(!board){board=document.createElement('div');board.id='wbBoard';table.after(board);}
  toggle.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.wbMode==='board')===boardMode)));
  table.hidden=boardMode;board.hidden=!boardMode;if(!boardMode){board.replaceChildren();return;}
  const counts=new Map(model.group(list).map(l=>[l.key,l.rows.length]));
  board.innerHTML='<p class="wb-note">'+(loaded?'Live saved workflow · one card per job · use Open device to update progress.':'Waiting for refurbishment records…')+'</p><div class="wb-board">'+model.group(visible).map(l=>'<section class="wb-lane" data-lane="'+l.key+'"><h3>'+esc(l.label)+' <span>'+counts.get(l.key)+'</span></h3>'+ (l.rows.length?l.rows.map(r=>{
   const s=r.summary||{},id=r.job.assetId,p=model.progress(s),parts=(s.parts||[]).filter(x=>Number(x.fitted)<Number(x.required)&&!/\\bsmart[\\s_-]*key\\b/i.test(x.name||'')).map(x=>x.name).join(', ');
   return '<article class="wb-card"><label><input type="checkbox" data-wb-select="'+esc(id)+'" '+(selected.has(id)?'checked':'')+' aria-label="Select '+esc(id)+'"> <strong>'+esc(id)+'</strong></label><b>'+esc(deviceName(r.asset))+'</b><small>'+esc(r.asset.pallet||'No pallet')+' · '+esc(r.asset.location||'Unassigned')+'</small><small>Engineer: '+esc(r.job.technician||'Unassigned')+'</small><small>Parts: '+esc(s.partsStatus||'Not recorded')+'</small><small>Respray: '+esc(s.resprayStatus||'Not recorded')+'</small>'+(parts?'<small>'+esc(parts)+'</small>':'')+(p===null?'':'<progress max="100" value="'+p+'" aria-label="Repair units completed"></progress><small>'+p+'% recorded repair progress</small>')+'<small>'+esc(s.next||'Review job')+'</small><button type="button" class="secondary" data-wb-open="'+esc(id)+'">Open device</button></article>';
  }).join(''):'<p class="wb-empty">No jobs on this page</p>')+'</section>').join('')+'</div><div class="rw-pagebar"><span>'+list.length+' jobs · Page '+(page+1)+' of '+pages+'</span><div><button type="button" class="secondary" data-wb-page="-1" '+(page===0?'disabled':'')+'>Previous</button><button type="button" class="secondary" data-wb-page="1" '+(page>=pages-1?'disabled':'')+'>Next</button></div></div>';
  board.querySelectorAll('[data-wb-open]').forEach(b=>b.onclick=()=>openDevice(b.dataset.wbOpen));
  board.querySelectorAll('[data-wb-page]').forEach(b=>b.onclick=()=>{page+=Number(b.dataset.wbPage);drawQueue();});
  board.querySelectorAll('[data-wb-select]').forEach(b=>b.onchange=()=>{if(b.checked)selected.add(b.dataset.wbSelect);else selected.delete(b.dataset.wbSelect);drawQueue();});
 }
 function drawQueue(){
  const rows=entries(),valid=new Set(rows.map(r=>r.job.assetId));for(const id of selected)if(!valid.has(id))selected.delete(id);

  const queueStats=[['Active jobs',rows.filter(r=>r.job.status!=='Completed').length,'all'],['Needs ordering',rows.filter(r=>matches(r,'order')).length,'order'],['Awaiting respray',rows.filter(r=>matches(r,'respray')).length,'respray'],['Awaiting delivery',rows.filter(r=>matches(r,'delivery')).length,'delivery'],['Ready to fit',rows.filter(r=>matches(r,'fit')).length,'fit']];
  $('rwQueueSummary').innerHTML=document.documentElement.dataset.apexDesign==='minimal'
   ?queueStats.map(([label,count,key])=>'<button type="button" class="apex-b-rw-metric" data-rw-metric="'+key+'" aria-pressed="'+(filter===key)+'" title="Filter Work Queue to '+esc(label)+'"><span>'+esc(label)+'</span><strong>'+count+'</strong></button>').join('')
   :queueStats.filter(([, ,key])=>key!=='order').map(([label,count])=>'<div><span>'+label+'</span><strong>'+count+'</strong></div>').join('');
  $('rwFilters').innerHTML=Object.entries(filterNames).map(([key,name])=>'<button type="button" class="secondary '+(filter===key?'selected':'')+'" data-rw-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+name+' <span>'+rows.filter(r=>matches(r,key)).length+'</span></button>').join('');
  const q=query.trim().toLowerCase(),list=rows.filter(r=>matches(r,filter)&&(!q||[r.asset.id,deviceName(r.asset),r.asset.serial,r.asset.location,r.asset.pallet,r.job.technician,...r.summary.parts.map(p=>p.name)].some(v=>String(v||'').toLowerCase().includes(q))));
  const pages=Math.max(1,Math.ceil(list.length/50));page=Math.max(0,Math.min(page,pages-1));const visible=list.slice(page*50,page*50+50);
  $('rwResults').textContent=list.length+' of '+rows.length+' jobs';
  const loaded=!!snapshot();
  $('rwQueueTable').innerHTML=visible.length?'<div class="rw-table-scroll"><table class="asset-table rw-work-table"><thead><tr><th><input id="rwSelectVisible" class="inventory-row-select" type="checkbox" aria-label="Select visible refurbishment jobs"></th><th>Device</th><th>Progress</th><th>Next action</th></tr></thead><tbody>'+visible.map((r,i)=>{
   const id=r.job.assetId,s=r.summary,process=window.ApexDeviceSummary.process(r.asset,snapshot());
   const assignment=r.asset.location||'Unassigned',assignmentType='Asset location',pallet=r.asset.pallet||'';
   return '<tr class="rw-job-row '+(selected.has(id)?'inventory-row-selected':'')+'"><td class="inventory-selection-cell"><input type="checkbox" class="inventory-row-select" data-rw-select="'+esc(id)+'" aria-label="Select '+esc(id)+'" '+(selected.has(id)?'checked':'')+'></td><td><button type="button" class="asset-link" data-rw-action="device" data-rw-id="'+esc(id)+'">'+esc(id)+'</button><b class="rw-device-name studio-queue-device" title="'+esc(deviceName(r.asset))+'">'+esc(deviceName(r.asset))+'</b><div class="rw-device-meta"><span title="'+esc(r.asset.serial||'Not recorded')+'"><small>Serial</small> '+esc(r.asset.serial||'Not recorded')+'</span><span title="'+esc(assignment)+'"><small>'+assignmentType+'</small> '+esc(assignment)+'</span>'+(pallet?'<span title="'+esc(pallet)+'"><small>Pallet</small> '+esc(pallet)+'</span>':'')+'</div></td><td><span class="inventory-stage inventory-stage-'+s.key+'">'+esc(s.stage)+'</span><div class="rw-task-tags">'+process.labels.map(label=>'<span class="rw-tag">'+esc(label)+'</span>').join('')+'</div><div class="rw-progress-track" role="progressbar" aria-label="Parts and respray completed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.max(0,Math.min(100,s.required?Math.round(s.fitted/s.required*100):0))+'" title="'+(s.required?s.fitted+' of '+s.required+' units completed':'No parts required')+'"><span style="width:'+Math.max(0,Math.min(100,s.required?Math.round(s.fitted/s.required*100):0))+'%"></span></div><small class="rw-completion">'+(s.required?s.fitted+' of '+s.required+' units completed':'No parts required')+'</small></td><td class="rw-next-cell"><button type="button" class="secondary" data-rw-action="device" data-rw-id="'+esc(id)+'">Open device</button><small class="rw-next-description">'+esc(s.next)+'</small></td></tr>';
  }).join('')+'</tbody></table></div><div class="rw-pagebar"><span>'+list.length+' jobs · Page '+(page+1)+' of '+pages+'</span><div><button type="button" class="secondary" data-rw-page="-1" '+(page===0?'disabled':'')+'>Previous</button><button type="button" class="secondary" data-rw-page="1" '+(page>=pages-1?'disabled':'')+'>Next</button></div></div>':'<div class="empty"><strong>'+(loaded?'No matching refurbishment jobs':'Loading refurbishment records…')+'</strong>'+(loaded?'Try another filter or open a device to create its refurbishment job.':'Use Refresh if the connection is unavailable.')+'</div>';

  $('rwQueueTable').querySelectorAll('[data-rw-select]').forEach(c=>c.onchange=()=>{if(c.checked)selected.add(c.dataset.rwSelect);else selected.delete(c.dataset.rwSelect);c.closest('tr').classList.toggle('inventory-row-selected',c.checked);selectionState();syncSelectAll();});
  const all=$('rwSelectVisible');if(all)all.onchange=()=>{for(const r of visible){if(all.checked)selected.add(r.job.assetId);else selected.delete(r.job.assetId);}drawQueue();};
  $('rwQueueTable').querySelectorAll('[data-rw-page]').forEach(b=>b.onclick=()=>{page+=Number(b.dataset.rwPage);drawQueue();});
  $('rwFilters').querySelectorAll('[data-rw-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.rwFilter;page=0;drawQueue();});
  $('rwQueueSummary').querySelectorAll('[data-rw-metric]').forEach(b=>b.onclick=()=>{filter=b.dataset.rwMetric;page=0;drawQueue();});
  $('rwQueueTable').querySelectorAll('[data-rw-action]').forEach(b=>b.onclick=()=>runAction(b.dataset.rwAction,b.dataset.rwId,b.dataset.rwPart));
  selectionState();syncSelectAll();drawBoard(list,visible,loaded,pages);
 }
 function drawLane(){
  const lane=view==='resprayLane'?'respray':'parts';
  const queue=window.ApexRefurbLanes.lanes(entries()),list=queue[lane];
  const both=new Set(queue.both),q=laneQuery.trim().toLowerCase();
  const visible=list.filter(row=>!q||[row.assetId,deviceName(row.asset),row.asset.serial,row.pallet,row.location,row.parts.map(p=>p.name).join(' ')].some(v=>String(v||'').toLowerCase().includes(q)));
  $('rwLaneResults').textContent=visible.length+' of '+list.length+' devices';
  const label=lane==='respray'?'Respray':'Parts';
  $('rwLaneSummary').innerHTML='<div><small>Active '+label.toLowerCase()+' jobs</small><strong>'+list.length+'</strong></div><div><small>Also needs '+(lane==='respray'?'parts':'respray')+'</small><strong>'+list.filter(r=>both.has(r.assetId)).length+'</strong></div><p>Each asset is linked to its original refurbishment job. No duplicate asset records are created.</p>';
  $('rwLaneTable').innerHTML=visible.length?'<div class="rw-table-scroll"><table class="asset-table rw-lane-table"><thead><tr><th>Asset / device</th><th>'+label+' required</th><th>Progress</th><th>Next action</th></tr></thead><tbody>'+visible.map(row=>{
   const status='<span class="rw-lane-status rw-lane-status-'+lane+'">'+esc(row.status)+'</span>';
   const also=both.has(row.assetId)?'<span class="rw-lane-both">Also in '+(lane==='respray'?'Parts':'Respray')+'</span>':'';
   const tasks=row.parts.filter(p=>Number(p.fitted)<Number(p.required)).map(p=>'<span class="rw-lane-task">'+esc(p.name)+' <small>'+Number(p.fitted)+'/'+Number(p.required)+' done</small></span>').join('');
   return '<tr><td><button type="button" class="asset-link" data-rw-lane-open="'+esc(row.assetId)+'">'+esc(row.assetId)+'</button><strong class="rw-lane-device">'+esc(deviceName(row.asset))+'</strong><small class="rw-lane-meta">'+esc(row.asset.serial||'No serial')+' · '+esc('Asset location: '+(row.location||'Unassigned')+(row.pallet?' · Pallet: '+row.pallet:''))+'</small>'+also+'</td><td><div class="rw-lane-tasks">'+tasks+'</div></td><td>'+status+'<small class="rw-lane-meta">'+row.fitted+' of '+row.required+' completed</small></td><td><span class="rw-lane-next">'+esc(row.next)+'</span><button type="button" class="secondary" data-rw-lane-manage="'+esc(row.assetId)+'">Work on device</button></td></tr>';
  }).join('')+'</tbody></table></div>':'<div class="empty"><strong>No '+label.toLowerCase()+' jobs found</strong>Try another search, or add an outstanding '+label.toLowerCase()+' task to an asset refurbishment job.</div>';
  $('rwLaneTable').querySelectorAll('[data-rw-lane-open],[data-rw-lane-manage]').forEach(button=>button.onclick=()=>openDevice(button.dataset.rwLaneOpen||button.dataset.rwLaneManage));
 }
 function syncSelectAll(){const all=$('rwSelectVisible');if(!all)return;const checks=[...$('rwQueueTable').querySelectorAll('[data-rw-select]')],count=checks.filter(c=>c.checked).length;all.checked=!!checks.length&&count===checks.length;all.indeterminate=count>0&&count<checks.length;}
 function runAction(kind,id,part){
  const ops=window.ApexOps;if(kind==='device'){openDevice(id);return;}
  if(kind==='markPartOrdered')ops.markPartOrdered(id+'|'+part);if(kind==='order')ops.orderParts(id);if(kind==='receiveAll')ops.receiveParts(id);if(kind==='receive')ops.receivePart(id+'|'+part);if(kind==='fit')ops.fitPart(id+'|'+part);
  if(kind==='job')ops.openJob(id);if(kind==='qc')ops.quality(id);if(kind==='print')ops.printWorksheet(id);
 }
 function openDevice(id){
  if(!items.some(a=>a.id===id&&!a.deletedAt)){notify('This asset is no longer available. Refresh and try again.');return;}
  const fromWorkspace=active(),scroll=document.querySelector('.main').scrollTop;
  openAsset(id);
  if(currentPage==='asset'&&activeAssetId===id){returnToQueue=fromWorkspace;if(fromWorkspace)queueScroll=scroll;updateReturn();}
 }
 function updateReturn(){
  let back=$('rwReturnToQueue');if(!back){back=document.createElement('button');back.type='button';back.id='rwReturnToQueue';back.className='secondary';back.textContent='← Return to Refurbishment';$('deviceReturnInventory').after(back);back.onclick=()=>{if(setPage('refurbWorkspace'))returnToQueue=false;};}
  back.textContent='← Back to '+views[view][0];
  back.hidden=!(returnToQueue&&currentPage==='asset');
 }
 function draw(){
  if(!active())return;
  $('rwHeading').textContent=views[view][0];$('rwSubtitle').textContent=views[view][1];
  $('rwQueue').hidden=view!=='queue';$('rwBulkPanel').hidden=view!=='bulk';$('rwLaneView').hidden=!['partsLane','resprayLane'].includes(view);$('rwPurchasingTabs').hidden=view!=='purchasing';
   const procurement=$('rwPurchasingOverview');
   if(procurement){
    const show=view==='purchasing'&&document.documentElement.dataset.apexDesign==='minimal';
    procurement.hidden=!show;
    if(show){
     const rows=entries().filter(r=>!locked(r.job));
     const replacement=p=>!spray(p);
     const needed=rows.filter(r=>r.summary.parts.some(p=>replacement(p)&&p.toOrder>0)).length;
     const awaiting=rows.filter(r=>r.summary.parts.some(p=>replacement(p)&&p.ordered>p.received&&p.fitted<p.required)).length;
     const resprays=rows.filter(r=>r.summary.parts.some(p=>spray(p)&&p.fitted<p.required)).length;
     const wf=snapshot();
     const orders=Array.isArray(wf?.orders)?wf.orders.filter(o=>o.status!=='Draft'&&o.status!=='Received').length:0;
     const metrics=[['Parts needed',needed,'parts'],['Parts ordered',awaiting,'partsOrdered'],['Open purchase orders',orders,'orders'],['Awaiting respray',resprays,'respray']];
     procurement.innerHTML=metrics.map(([title,count,key])=>'<button type="button" data-rw-procurement="'+key+'" aria-pressed="'+(purchase===key)+'" title="View '+esc(title)+'"><span>'+esc(title)+'</span><strong>'+count+'</strong></button>').join('');
     procurement.querySelectorAll('[data-rw-procurement]').forEach(b=>b.onclick=()=>{
      if(b.dataset.rwProcurement==='respray'){view='queue';filter='respray';page=0;}
      else purchase=b.dataset.rwProcurement;
      draw();
     });
    }
   }
  document.querySelectorAll('[data-rw-view]').forEach(b=>{b.classList.toggle('selected',b.dataset.rwView===view);b.setAttribute('aria-current',b.dataset.rwView===view?'page':'false');});
  document.querySelectorAll('[data-rw-purchase]').forEach(b=>b.classList.toggle('selected',b.dataset.rwPurchase===purchase));
  $('breadSub').textContent=views[view][0];
  if(view==='queue'){restorePanels();drawQueue();}else if(view==='bulk'){restorePanels();$('rwBulkOpen').disabled=!window.ApexBulkRefurb;}else if(view==='partsLane'||view==='resprayLane'){restorePanels();drawLane();}else mount((view==='purchasing'?purchase:view)+'Content');
 }
 function openView(next){if(!views[next])return;const previous=view;view=next;if(!setPage('refurbWorkspace'))view=previous;}
 const parentPage=setPage;
 const routeViews={refurbJobs:['queue'],parts:['partsLane'],partsOrdered:['purchasing','partsOrdered'],orders:['purchasing','orders'],deliveries:['purchasing','deliveries'],qc:['qc'],completed:['completed']};
 setPage=function(target,force){
  if(routeViews[target]){const route=routeViews[target];view=route[0];if(route[1])purchase=route[1];target='refurbWorkspace';}
  const restoreScroll=returnToQueue&&currentPage==='asset'&&target==='refurbWorkspace';
  const ok=parentPage(target,force);if(!ok)return false;
  if(target==='refurbWorkspace'){draw();window.ApexOps.load(true);}else restorePanels();
  if(target!=='asset'&&target!=='refurbWorkspace')returnToQueue=false;
  updateReturn();if(restoreScroll)requestAnimationFrame(()=>{document.querySelector('.main').scrollTop=queueScroll;});return ok;
 };
 const parentRender=render;render=function(...args){const result=parentRender(...args);draw();return result;};
 window.addEventListener('apex:workflow-updated',draw);
 document.querySelectorAll('[data-rw-view]').forEach(b=>b.onclick=()=>openView(b.dataset.rwView));
 document.querySelectorAll('[data-rw-purchase]').forEach(b=>b.onclick=()=>{purchase=b.dataset.rwPurchase;draw();});
 $('rwRefresh').onclick=async()=>{const b=$('rwRefresh');b.disabled=true;try{await refresh();await window.ApexOps.load();}finally{b.disabled=false;}};
 $('rwSearch').oninput=()=>{query=$('rwSearch').value;page=0;drawQueue();};
 $('rwLaneSearch').oninput=()=>{laneQuery=$('rwLaneSearch').value;drawLane();};
 $('rwBulkSelected').onclick=()=>{if(window.ApexBulkRefurb)window.ApexBulkRefurb.open([...selected]);};
 $('rwBulkOpen').onclick=()=>{if(window.ApexBulkRefurb)window.ApexBulkRefurb.open();};
 $('rwPrintSelected').onclick=()=>window.ApexOps.printBatchWorksheets([...selected]);
 $('rwClearSelection').onclick=()=>{selected.clear();drawQueue();};
 // Original navigation handlers are attached during app initialization.
 $('refurbNav').onclick=()=>setPage('refurbWorkspace');
 window.ApexRefurbWorkspace=Object.freeze({open:openView,draw,openAsset:openDevice});
 updateReturn();
})();
