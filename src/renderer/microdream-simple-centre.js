'use strict';
(function(){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const {same,excluded,matchesReference}=window.ApexMicrodreamDispatch;
 const docs=window.ApexMicrodreamDocuments;
 const button=(label,action,style='secondary')=>'<button class="'+style+'" type="button" data-md-action="'+action+'">'+label+'</button>';
 const canUndo=r=>r.dispatchVersion===2&&r.status==='Dispatched'&&r.manifest.every(m=>!m.returnedAt&&!m.inspectedAt);
 const work=m=>m.parts.map(p=>p.name).join(', ');
 function referenceRows(workflow){
  const records=(workflow.resprayPallets||[]).filter(r=>r.dispatchVersion===2||r.palletName.startsWith('REF:'));
  const sent=records.map(r=>{
   const remaining=['Returned','Completed'].includes(r.status)?0:r.manifest.filter(m=>!m.returnedAt).length;
   return {record:r,remaining,history:remaining===0};
  });
  const drafts=(workflow.resprayAssignments||[]).filter(r=>r.palletName.startsWith('REF:')&&
   !sent.some(row=>!row.history&&same(row.record.palletName,r.palletName)));
  return {sent,drafts};
 }
 function summary(workflow){
  const {sent,drafts}=referenceRows(workflow),active=sent.filter(row=>!row.history);
  const ids=new Set(drafts.flatMap(r=>r.assetIds));
  for(const {record} of active)for(const item of record.manifest)if(!item.returnedAt)ids.add(item.assetId);
  return {references:drafts.length+active.length,devices:ids.size};
 }
 function resolveReturn(workflow,raw){
  const reference=String(raw||'').trim().replace(/^APEX-MD:/i,'').trim();
  return (workflow.resprayPallets||[]).find(r=>r.dispatchVersion===2&&matchesReference(r,reference));
 }
 const printerKey='apex.microdream.labelPrinter';
 const paperworkPrinterKey='apex.microdream.a4Printer';
 const savedPaperworkPrinter=()=>localStorage.getItem(paperworkPrinterKey)||'';
 const savedPrinter=()=>localStorage.getItem(printerKey)||'';
 function setupPrinterSettings(){
  const anchor=document.querySelector('#saSettings');
  if(!anchor)return;
  const panel=document.createElement('section');panel.id='mdPrinterSettings';
  panel.innerHTML='<h3>Dispatch printers</h3><p class="section-note">Dispatch printing sends the paperwork to your A4 printer and one 2 × 1 inch reference QR to your label printer.</p><label class="field">Label printer<select name="labelPrinter"><option value="">Choose label printer</option></select></label><label class="field">A4 paperwork printer<select name="paperworkPrinter"><option value="">Choose A4 printer</option></select></label><div class="md-reference-actions"><button type="button" class="secondary" data-md-load-printers>Load Windows printers</button><button type="button" class="primary" data-md-save-printer disabled>Save printers</button></div><p role="status"></p>';
  anchor.before(panel);
  const select=panel.querySelector('[name=labelPrinter]'),paperwork=panel.querySelector('[name=paperworkPrinter]'),hint=panel.querySelector('[role="status"]');
  const load=panel.querySelector('[data-md-load-printers]'),save=panel.querySelector('[data-md-save-printer]');
  hint.textContent='A4: '+(savedPaperworkPrinter()||'Choose printer')+' · Label: '+(savedPrinter()||'Choose printer');
  load.onclick=async()=>{
   load.disabled=save.disabled=true;hint.textContent='';
   try{
    const result=await api.listMicrodreamPrinters();
    if(!result.ok)throw Error(result.error);
    select.replaceChildren(new Option('Manual printing',''),...result.printers.map(p=>new Option(p.displayName||p.name,p.name)));
    select.value=result.printers.some(p=>p.name===savedPrinter())?savedPrinter():'';
    paperwork.replaceChildren(new Option('Choose A4 printer',''),...result.printers.map(p=>new Option(p.displayName||p.name,p.name)));
    paperwork.value=result.printers.some(p=>p.name===savedPaperworkPrinter())?savedPaperworkPrinter():'';
    save.disabled=false;
    if(!result.printers.length)hint.textContent='No Windows printer queues found.';
   }catch(e){hint.textContent=e.message||'Could not load printers.';}
   finally{load.disabled=false;}
  };
  save.onclick=()=>{
   localStorage.setItem(printerKey,select.value);
   localStorage.setItem(paperworkPrinterKey,paperwork.value);
   hint.textContent='Printer settings saved on this workstation.';
  };
 }
 setupPrinterSettings();
 function mount(detail,onSummary){
  if(!detail||detail.querySelector('#mdSimpleCentre'))return;
  const wrap=document.createElement('section');wrap.id='mdSimpleCentre';wrap.className='md-simple-centre';
  wrap.innerHTML='<div class="md-simple-head"><div><h1>Microdream</h1><p id="mdOverviewCount" aria-live="polite">Loading references…</p></div><div>'+button('Scan return','scan-return')+' '+button('New reference','new','primary')+' '+button('Refresh','refresh')+'</div></div>'+
   '<nav class="md-reference-tabs" aria-label="Microdream references">'+button('Active references','active')+' '+button('History','history')+'</nav><div id="mdSimpleReferences"></div><section id="mdReferenceDetail" hidden></section>'+
   '<p id="mdSimpleMessage" role="status"></p><section id="mdDispatchDraft" hidden><header class="md-reference-header"><h3 id="mdActiveReference"></h3>'+'<div class="md-reference-tabs">'+button('Rename reference','rename')+' '+button('Close reference','leave')+'</div>'+'</header><form class="md-simple-scan"><label>Pallet number, Asset ID or location<input autocomplete="off" id="mdSimpleScan" placeholder="Scan a pallet, asset or LT Respray"></label><button class="primary">Add scan</button></form><div id="mdSimplePreview"></div></section>';
  const table=detail.querySelector('.pl-location-table-scroll,.pl-location-empty');
  const toolbar=detail.querySelector('.pl-detail-toolbar');
  if(table){
   const legacy=document.createElement('details');legacy.className='md-original-pallets';legacy.innerHTML='<summary>Original pallet inventory and paperwork</summary>';
   const legacyControls=[toolbar,detail.querySelector('.pl-detail-search'),detail.querySelector('.md-pallet-selection'),table].filter(Boolean);
   (toolbar||table).before(wrap,legacy);legacy.append(...legacyControls);
   if(toolbar){
    toolbar.querySelector('.pl-location-heading')?.remove();
    toolbar.querySelector('#plLocationRefresh')?.remove();
    if(!toolbar.querySelector('button'))toolbar.remove();
   }
  }else detail.querySelector('.pl-location-pallets')?.append(wrap);
  const find=s=>wrap.querySelector(s);
  let state,assets=[],locations=[],busy=false,reference='',scanNote='',tab='active',openedId='';
  const status=msg=>{find('#mdSimpleMessage').textContent=msg;};
  const draft=()=>state?.resprayAssignments.find(r=>same(r.palletName,'REF:'+reference));
  const asset=id=>assets.find(a=>a.id===id);
  function assetTable(rows,editable=false){
   if(!rows.length)return '<p class="md-reference-empty">Scan to add devices to this reference.</p>';
   return '<div class="md-inventory-frame"><table class="asset-table md-inventory-table"><thead><tr><th scope="col">Asset ID</th><th scope="col">Model</th><th scope="col">Original pallet</th></tr></thead><tbody>'+
    rows.map(({id,model,pallet,inventory})=>{
     const remove=editable?'<button type="button" class="secondary md-remove-asset" data-md-action="remove" data-id="'+esc(id)+'" title="Remove from reference" aria-label="Remove asset '+esc(id)+' from this reference"><span aria-hidden="true">×</span></button>':'';
     return '<tr><td>'+(inventory?'<button type="button" class="asset-link" data-md-action="open-asset" data-id="'+esc(id)+'">'+esc(id)+'</button>':esc(id))+
      '</td><td>'+esc(model||'—')+'</td><td><div class="md-pallet-cell"><span>'+esc(pallet||'Unassigned')+'</span>'+remove+'</div></td></tr>';
    }).join('')+'</tbody></table></div>';
  }
  function draw(){
   const r=draft();
   find('#mdDispatchDraft').hidden=!r;
   if(!r)return;
   find('#mdActiveReference').textContent=r.reference;
   const rows=r.assetIds.map(id=>{
    const inventory=asset(id);
    return {id,inventory,model:inventory?.model,pallet:inventory?.pallet};
   });
   const pallets=new Set(rows.map(row=>row.pallet).filter(Boolean)).size;
   const label=(count,noun)=>count+' '+noun+(count===1?'':'s');
   find('#mdSimplePreview').innerHTML=(scanNote?'<p class="md-scan-result" role="status">'+esc(scanNote)+'</p>':'')+
    '<p class="md-reference-count">'+label(rows.length,'asset')+' · '+label(pallets,'source pallet')+'</p>'+assetTable(rows,true)+
    (rows.length?'<div class="md-reference-actions">'+button('Generate editable paperwork','paper','primary')+' '+button('Mark as dispatched','review')+(r.referenceAliases?.length?' '+button('Previous paperwork','previous-paperwork'):'')+'</div>':'');
  }
  async function saveReference(name,assetIds,existing){
   const result=await api.workflowAction({type:'saveResprayAssignment',referenceWorkspace:true,
    palletName:'REF:'+name,reference:name,assetIds,expectedAssignmentId:existing?.id||null,expectedUpdatedAt:existing?.updatedAt||''});
   if(!result.ok)throw Error(result.error);
   state=result.workflow;
   reference=result.assignment.reference;tab='active';
   draw();references();
  }
  async function scan(){
   const r=draft();
   if(!r||busy)return;
   const input=find('#mdSimpleScan'),raw=input.value.trim();
   if(!raw)return;
   const prefix=raw.match(/^APEX[- :]+(PALLET|ASSET|LOCATION|LOC)[- :]+/i)||raw.match(/^(PALLET|ASSET|LOCATION|LOC):\s*/i);
   const kind=prefix?.[1].toUpperCase(),code=raw.slice(prefix?.[0].length||0).trim();
   const inventory=assets.filter(a=>!a.deletedAt);
   const pallet=inventory.filter(a=>same(a.pallet,code));
   const single=inventory.find(a=>same(a.id,code));
   const locationCode=code.replace(/\s+/g,' ');
   const fromLocation=inventory.filter(a=>a.location&&same(a.location.trim().replace(/\s+/g,' '),locationCode));
   const locationScan=kind==='LOCATION'||kind==='LOC';
   let matched;
   if(locationScan)matched=fromLocation;
   else if(kind==='PALLET')matched=pallet;
   else if(kind==='ASSET')matched=single?[single]:[];
   else matched=pallet.length?pallet:single?[single]:fromLocation;
   if(!matched.length){
    const knownLocation=locations.some(name=>same(name.trim().replace(/\s+/g,' '),locationCode));
    status((locationScan||!kind)&&knownLocation?'No assets at '+code+'.':'No pallet, Asset ID or location matches '+raw+'.');
    return;
   }
   const skipped=new Map(),eligible=[];
   for(const a of matched){
    const why=excluded(state,a,r.id);
    if(why)skipped.set(why,(skipped.get(why)||0)+1);else eligible.push(a);
   }
   const added=eligible.filter(a=>!r.assetIds.includes(a.id));
   busy=true;
   try{
    scanNote=raw+' · '+added.length+' added · '+(eligible.length-added.length)+' already included · '+(matched.length-eligible.length)+' skipped'+(skipped.size?' ('+[...skipped].map(([why,count])=>count+' '+why.toLowerCase()).join(', ')+')':'');
    if(added.length)await saveReference(r.reference,[...r.assetIds,...added.map(a=>a.id)],r);
    else draw();
    input.value='';status('');
   }catch(e){status(e.message);}
   finally{busy=false;input.focus();}
  }
  async function editablePaperwork(name){
   if(busy)return;
   busy=true;
   try{await window.ApexMicrodreamRequests.openReference(name);}
   catch(e){status(e.message);}
   finally{busy=false;}
  }
  function create(){
   modal('Create Microdream reference','<form class="md-reference-form"><label>Reference number<input id="mdSimpleReference" maxlength="75" required placeholder="MD100241187-7"></label><p role="status"></p><button class="primary">Create and start scanning</button></form>',host=>{
    const form=host.querySelector('form'),input=host.querySelector('input');
    input.focus();
    form.onsubmit=async e=>{
     e.preventDefault();
     if(busy)return;
     const name=input.value.trim(),hint=host.querySelector('[role="status"]');
     if(!/^[-A-Za-z0-9/._ ]{1,75}$/.test(name)){hint.textContent='Enter a valid Microdream reference.';return;}
     if(state.resprayAssignments.some(r=>same(r.palletName,'REF:'+name))){hint.textContent='This reference already exists. Open it from the list.';return;}
     busy=true;
     try{scanNote='';await saveReference(name,[],null);closeModal();find('#mdSimpleScan').focus();}
     catch(err){hint.textContent=err.message;}
     finally{busy=false;}
    };
   });
  }
  function modal(title,body,bind){
   showModal(title,'MICRODREAM','<div class="modal-body">'+body+'<div class="modal-actions">'+button('Close','close')+'</div></div>');
   const host=[...document.querySelectorAll('.modal-body')].at(-1);
   host.querySelector('[data-md-action="close"]').onclick=closeModal;
   bind?.(host);
  }
  function paperwork(r){
   const doc=docs.forDispatch(r);
   modal('Manifest · '+r.reference,
    '<iframe title="Paperwork preview" src="microdream-print-page.html" class="md-dispatch-preview"></iframe><div class="modal-actions">'+button('Print','print','primary')+' '+button('Save PDF','pdf')+'</div><p role="status"></p>',host=>{
    const frame=host.querySelector('iframe');
    function preview(){frame.contentWindow.postMessage({type:'apex-microdream-preview',document:doc,manifest:r},'*');}
    frame.addEventListener('load',preview);
    for(const mode of ['print','pdf'])host.querySelector('[data-md-action="'+mode+'"]').onclick=async()=>{
     const result=await api.printMicrodreamRequest({dispatchId:r.id,mode,documentType:'manifest',expectedFingerprint:doc.fingerprint});
     host.querySelector('[role="status"]').textContent=result.error||'';
    };
   });
  }
  async function change(command,done){
   if(busy)return;
   busy=true;
   try{
    const result=await api.workflowAction(command);
    if(!result.ok)throw Error(result.error);
    closeModal();done?.(result.dispatch);
   }catch(e){status(e.message);const hint=[...document.querySelectorAll('.modal-body [role="status"]')].at(-1);if(hint)hint.textContent=e.message;}
   finally{busy=false;}
  }
  async function printDispatch(record,request){
   const a4=savedPaperworkPrinter(),label=savedPrinter();
   if(!a4||!label)return {ok:false,error:'Set both printers in Settings → Microdream Printing.'};
   const installed=await api.listMicrodreamPrinters();
   if(!installed.ok)return installed;
   if(![a4,label].every(name=>installed.printers.some(printer=>printer.name===name)))
    return {ok:false,error:'A saved printer is unavailable. Check Settings → Microdream Printing.'};
   const paperwork=await api.printMicrodreamRequest({...request,mode:'silent',deviceName:a4});
   if(!paperwork.ok)return {ok:false,error:paperwork.error||'Windows did not accept the paperwork print job.'};
   try{
    const result=await api.printAssignment({kind:'microdream',name:record.id,document:'barcode',mode:'silent',size:'2x1',deviceName:label});
    if(result.ok)return result;
    return {ok:false,error:'Paperwork was sent. Open the reference and choose Actions → Labels to print the QR. '+(result.error||'')};
   }catch(e){return {ok:false,error:'Paperwork was sent. Open the reference and choose Actions → Labels to print the QR. '+e.message};}
  }
  async function openDispatchPaperwork(record){
   try{await window.ApexMicrodreamRequests.openReference(record.reference,request=>printDispatch(record,request));}
   catch(e){status('Dispatch is saved. '+e.message+' Open the reference and choose Actions → Paperwork to try again.');}
  }
  function printReference(r){
   modal('Return labels · '+r.reference,'<div class="md-reference-actions">'+
    button('Print small label','2x1','primary')+' '+button('Print large A4 QR','a4')+'</div><p role="status"></p>',host=>{
    const hint=host.querySelector('[role="status"]');
    const controls=[...host.querySelectorAll('button[data-md-action]')];
    for(const control of controls)control.onclick=async()=>{
     const size=control.dataset.mdAction;
     const deviceName=size==='a4'?savedPaperworkPrinter():savedPrinter();
     if(!deviceName){hint.textContent='Choose the '+(size==='a4'?'A4':'label')+' printer in Settings → Microdream Printing.';return;}
     controls.forEach(button=>button.disabled=true);
     hint.textContent='Sending to '+deviceName+'…';
     try{
      const result=await api.printAssignment({kind:'microdream',name:r.id,document:'barcode',mode:'silent',size,deviceName});
      hint.textContent=result.ok?'Sent to '+deviceName+'.':result.error||'Could not print the return QR.';
     }catch(e){hint.textContent=e.message||'Could not print the return QR.';}
     finally{controls.forEach(button=>button.disabled=false);}
    };
   });
  }
  function renameReference(record,dispatched=false){
   modal('Rename Microdream reference','<form class="md-reference-form"><label>Reference name<input required maxlength="75" value="'+esc(record.reference)+'"></label><p role="status"></p><button class="primary">Save name</button></form>',host=>{
    const form=host.querySelector('form'),input=form.querySelector('input'),hint=form.querySelector('[role="status"]');
    input.focus();input.select();
    form.onsubmit=async e=>{
     e.preventDefault();if(busy)return;
     const name=input.value.trim();
     if(!/^[-A-Za-z0-9/._ ]{1,75}$/.test(name)){hint.textContent='Enter a valid Microdream reference.';return;}
     if(name===record.reference){closeModal();return;}
     busy=true;
     try{
      const result=await api.workflowAction({type:'renameMicrodreamReference',
       ...(dispatched?{dispatchId:record.id}:{assignmentId:record.id}),
       expectedUpdatedAt:record.updatedAt,reference:name});
      if(!result.ok)throw Error(result.error||'Could not rename this reference.');
      state=result.workflow;
      if(!dispatched)reference=result.assignment.reference;
      closeModal();draw();references();status('Reference renamed to '+name+'.');
     }catch(err){hint.textContent=err.message;}
     finally{busy=false;}
    };
   });
  }
  async function previousPaperwork(record){
   if(busy)return;
   busy=true;
   try{await window.ApexMicrodreamRequests.openPreviousReferences(record.referenceAliases||[]);}
   catch(e){status(e.message);}
   finally{busy=false;}
  }
  function review(){
   const r=draft();
   if(!r?.assetIds.length)return;
   modal('Mark '+r.reference+' as dispatched','<div class="md-reference-form"><p>'+r.assetIds.length+' assets from '+r.sourcePallets.length+' pallets will be marked as dispatched.</p>'+
    '<ul>'+r.sourcePallets.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul><p role="status"></p>'+
    '<div class="md-reference-actions">'+button('Confirm dispatch','confirm','primary')+'</div></div>',host=>{
    host.querySelector('[data-md-action="confirm"]').onclick=()=>change({
     type:'confirmMicrodreamDispatch',reference:r.reference,assetIds:r.assetIds,expectedAssignmentId:r.id,expectedUpdatedAt:r.updatedAt
    },record=>{reference='';draw();queueMicrotask(async()=>{await refresh();await openDispatchPaperwork(record);});});
   });
  }
  function scanReturn(){
   modal('Scan Microdream return','<form class="md-reference-form"><label>Scan the QR label or enter the reference<input autocomplete="off" required></label><p role="status"></p><button class="primary">Find dispatch</button></form>',host=>{
    const form=host.querySelector('form'),input=form.querySelector('input'),hint=form.querySelector('[role="status"]');
    input.focus();
    form.onsubmit=async e=>{
     e.preventDefault();
     if(busy)return;
     busy=true;
     try{
      const result=await api.workflow();
      if(!result.ok)throw Error(result.error||'Could not load dispatches.');
      const record=resolveReturn(result.workflow,input.value);
      if(!record)throw Error('No dispatched Microdream reference matches that scan.');
      state=result.workflow;
      if(!record.manifest.some(m=>!m.returnedAt))throw Error('This reference has already returned. Open History to manage inspections.');
      returns(record,true);
     }catch(err){hint.textContent=err.message;input.select();}
     finally{busy=false;}
    };
   });
  }
  function returns(r,selectOutstanding=false){
   modal('Manage returns · '+r.reference,'<div class="md-simple-rows">'+r.manifest.map(m=>'<label><input type="checkbox" value="'+esc(m.assetId)+'" data-stage="'+(m.inspectedAt?'complete':m.returnedAt?'inspect':'return')+'" '+(m.inspectedAt?'disabled':selectOutstanding&&!m.returnedAt?'checked':'')+'> '+esc(m.assetId)+' · '+esc(m.model)+' · '+(m.inspectedAt?'Inspected':m.returnedAt?'Awaiting inspection':'Outstanding return')+'</label>').join('')+'</div>'+
    '<label>Return destination <select><option value="">Previous location</option>'+locations.map(l=>'<option>'+esc(l)+'</option>').join('')+'</select></label>'+
    '<p><label><input type="checkbox" id="mdInspectionConfirmed"> I inspected and accepted the selected respray work</label></p>'+
    button('Record returned','return','primary')+' '+button('Complete selected inspections','inspect')+'<p role="status"></p>',host=>{
    for(const [stage,type] of [['return','returnMicrodreamAssets'],['inspect','inspectMicrodreamAssets']]){
     host.querySelector('[data-md-action="'+stage+'"]').onclick=()=>{
      const checked=[...host.querySelectorAll('[data-stage]:checked')];
      if(!checked.length||checked.some(el=>el.dataset.stage!==stage)){host.querySelector('[role="status"]').textContent='Select assets at the same return or inspection stage.';return;}
      change({type,dispatchId:r.id,expectedUpdatedAt:r.updatedAt,assetIds:checked.map(el=>el.value),destination:stage==='return'?host.querySelector('select').value:'',confirmChecked:host.querySelector('#mdInspectionConfirmed').checked},()=>queueMicrotask(refresh));
     };
    }
   });
  }
  function showReference(r,action){
   if(action==='Undo dispatch'){
    if(!canUndo(r))return;
    modal('Undo dispatch · '+r.reference,'<p>Move '+r.manifest.length+' devices back to their previous locations and reopen this reference for preparation?</p><p role="status"></p>'+button('Undo dispatch','undo','primary'),host=>{
     host.querySelector('[data-md-action="undo"]').onclick=()=>change({
      type:'undoMicrodreamDispatch',dispatchId:r.id,expectedUpdatedAt:r.updatedAt
     },()=>{openedId='';reference=r.reference;tab='active';queueMicrotask(refresh);});
    });
    return;
   }
   if(action==='Rename Reference'){renameReference(r,true);return;}
   if(action==='Previous Paperwork'){previousPaperwork(r);return;}
   if(action==='Paperwork'){openDispatchPaperwork(r);return;}
   if(action==='Manifest'){paperwork(r);return;}
   if(action==='Manage Returns'){returns(r);return;}
   if(action==='Labels'){printReference(r);return;}
   if(action==='Record Cost'){
    modal('Recorded cost · '+r.reference,'<label>Cost in GBP <input type="number" min="0" step="0.01" value="'+(r.costPence===undefined?'':r.costPence/100)+'"></label> '+button('Save cost','cost','primary')+'<p role="status"></p>',host=>{
     host.querySelector('[data-md-action="cost"]').onclick=()=>change({type:'recordMicrodreamCost',dispatchId:r.id,expectedUpdatedAt:r.updatedAt,cost:host.querySelector('input').value},()=>queueMicrotask(refresh));
    });return;
   }
   const rows=action==='View History'?r.events.map(e=>[new Date(e.at).toLocaleString(),e.by,e.type.replace(/([A-Z])/g,' $1'),e.assetIds.join(', '),e.previousReference&&e.reference?e.previousReference+' → '+e.reference:e.destination].filter(Boolean).join(' · ')):
    r.manifest.map(m=>[m.assetId,m.manufacturer,m.model,m.serial,m.originalPallet,work(m)].filter(Boolean).join(' · '));
   modal(action+' · '+r.reference,'<ul>'+rows.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>');
  }
  function legacyReference(r){
   const rows=r.manifest.map(m=>'<li>'+esc(m.assetId)+' · '+esc(m.originalPallet)+' · '+esc(work(m))+'</li>').join('');
   const action=r.status==='Dispatched'?'returnResprayPallet':r.status==='Returned'?'completeResprayPallet':null;
   modal('Legacy dispatch · '+r.reference,'<ul>'+rows+'</ul>'+(action?button(action==='returnResprayPallet'?'Record shipment returned':'Confirm inspection and complete respray','legacy-change','primary'):'')+'<p role="status"></p>',host=>{
    const control=host.querySelector('[data-md-action="legacy-change"]');
    if(control)control.onclick=async()=>{
     if(!await apexConfirm(action==='returnResprayPallet'?'Has the entire original dispatch returned?':'Have you inspected and accepted all respray work on this dispatch?'))return;
     change({type:action,palletName:r.palletName,expectedDispatchId:r.id,confirmChecked:true},()=>queueMicrotask(refresh));
    };
   });
  }
  function references(){
   const host=find('#mdSimpleReferences'),counts=summary(state),{sent,drafts}=referenceRows(state);
   find('#mdOverviewCount').textContent=counts.references+' active '+(counts.references===1?'reference':'references')+' · '+counts.devices+' '+(counts.devices===1?'device':'devices');
   onSummary?.(counts);
   for(const name of ['active','history'])find('[data-md-action="'+name+'"]').setAttribute('aria-pressed',String(tab===name));
   const row=(title,stateText,devices,pallets,action)=>'<tr><th scope="row">'+esc(title)+'</th><td><span class="md-reference-status">'+esc(stateText)+'</span></td><td>'+devices+'</td><td>'+pallets+'</td><td class="md-reference-action-cell">'+action+'</td></tr>';
   const visible=sent.filter(r=>r.history===(tab==='history'));
   const draftsMarkup=tab==='active'?drafts.map(r=>row(r.reference,'Preparing',r.assetIds.length,(r.sourcePallets||[]).length,
    '<button class="secondary" type="button" data-md-action="load-draft" data-record="'+esc(r.id)+'" aria-expanded="'+same(r.reference,reference)+'">'+(same(r.reference,reference)?'Open':'Open reference')+'</button>')).join(''):'';
   const dispatchedMarkup=visible.map(({record:r,remaining,history})=>{
    const pallets=new Set(r.manifest.map(m=>m.originalPallet).filter(Boolean)).size;
    const actions=r.dispatchVersion===2?'<button type="button" class="secondary" data-md-action="open-reference" data-record="'+esc(r.id)+'">Open reference</button>':
     '<button type="button" class="secondary" data-legacy="'+esc(r.id)+'">View dispatch</button>';
    return row(r.reference||r.palletName.slice(4),r.status,history?r.manifest.length:remaining,pallets,actions);
   }).join('');
   host.innerHTML=draftsMarkup||dispatchedMarkup?'<div class="pl-scroll"><table class="asset-table md-reference-list"><thead><tr><th>Reference</th><th>Status</th><th>Devices</th><th>Source pallets</th><th class="md-reference-action-cell">Actions</th></tr></thead><tbody>'+draftsMarkup+dispatchedMarkup+'</tbody></table></div>':
    '<p class="md-reference-empty">'+(tab==='active'?'No active references.':'No returned dispatches.')+'</p>';
   host.querySelectorAll('[data-legacy]').forEach(el=>el.onclick=()=>legacyReference(visible.find(x=>x.record.id===el.dataset.legacy).record));
   const record=sent.find(row=>row.record.id===openedId)?.record;
   const page=find('#mdReferenceDetail');
   page.hidden=!record;
   wrap.querySelectorAll('.md-simple-head,.md-reference-tabs[aria-label],#mdSimpleReferences').forEach(el=>el.hidden=Boolean(record));
   if(wrap.nextElementSibling?.classList.contains('md-original-pallets'))wrap.nextElementSibling.hidden=Boolean(record);
   if(!record){openedId='';page.textContent='';return;}
   find('#mdDispatchDraft').hidden=true;
   const rows=record.manifest.map(m=>({id:m.assetId,model:m.model,pallet:m.originalPallet,inventory:asset(m.assetId)}));
   const outstanding=record.manifest.filter(m=>!m.returnedAt).length;
   page.innerHTML=button('← Back to Microdream','back-references')+
    '<header class="md-reference-header"><div><h2>'+esc(record.reference)+'</h2><p class="md-reference-count">'+esc(record.status)+' · '+rows.length+' devices · '+outstanding+' outstanding</p></div>'+
    '<div class="md-reference-actions">'+(outstanding?button('Manage returns','reference-returns','primary'):'')+
    '<select aria-label="Actions for '+esc(record.reference)+'"><option value="">Actions</option><option>Labels</option><option>Paperwork</option><option>Manifest</option></select>'+
    '<details><summary>Reference details</summary>'+button('History','reference-history')+' '+button('Rename','reference-rename')+' '+button('Record cost','reference-cost')+
    (canUndo(record)?' '+button('Undo dispatch','reference-undo'):'')+
    (record.referenceAliases?.length?' '+button('Previous paperwork','reference-previous'):'')+'</details></div></header>'+assetTable(rows);
   const menu=page.querySelector('select');
   menu.onchange=()=>{const action=menu.value;menu.value='';if(action)showReference(record,action);};
  }
  async function refresh(){
   if(busy)return;
   busy=true;
   try{
    const [a,w]=await Promise.all([api.list(),api.workflow()]);
    if(!a.ok||!w.ok)throw Error(a.error||w.error);
    state=w.workflow;assets=a.items;locations=a.locations||[];draw();references();status('');
   }catch(e){status(e.message||'Could not load Microdream.');}
   finally{busy=false;}
  }
  wrap.onclick=async e=>{
   const control=e.target.closest('[data-md-action]');
   if(!control||busy)return;
   const action=control.dataset.mdAction;
   if(action==='refresh'){refresh();return;}
   if(!state)return;
   if(action==='open-reference'){openedId=control.dataset.record;reference='';draw();references();find('#mdReferenceDetail button').focus();}
   if(action==='back-references'){const id=openedId;openedId='';draw();references();[...wrap.querySelectorAll('[data-md-action="open-reference"]')].find(el=>el.dataset.record===id)?.focus();}
   const detailAction={'reference-returns':'Manage Returns','reference-history':'View History','reference-rename':'Rename Reference','reference-cost':'Record Cost','reference-undo':'Undo dispatch','reference-previous':'Previous Paperwork'}[action];
   if(detailAction){const record=state.resprayPallets.find(r=>r.id===openedId);if(record)showReference(record,detailAction);}
   if(action==='new')create();
   if(action==='scan-return')scanReturn();
   if(action==='leave'){reference='';draw();references();}
   if(action==='active'||action==='history'){tab=action;if(tab==='history')reference='';draw();references();}
   if(action==='review')review();
   if(action==='rename'&&draft())renameReference(draft());
   if(action==='previous-paperwork'&&draft())previousPaperwork(draft());
   if(action==='paper')editablePaperwork(reference);
   if(action==='open-asset')window.openAsset?.(control.dataset.id);
   if(action==='load-draft'){
    const stored=state.resprayAssignments.find(r=>r.id===control.dataset.record);
    if(!stored)return;
    reference=stored.reference;scanNote='';draw();references();find('#mdSimpleScan').focus();
   }
   if(action==='remove'){
    const r=draft();if(!r)return;
    busy=true;
    try{scanNote='';await saveReference(r.reference,r.assetIds.filter(id=>id!==control.dataset.id),r);}
    catch(err){status(err.message);}
    finally{busy=false;}
   }
  };
  find('form').onsubmit=e=>{e.preventDefault();scan();};
  refresh();
 }
 window.ApexMicrodreamSimple=Object.freeze({mount,summary});
})();
