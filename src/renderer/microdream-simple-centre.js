'use strict';
(function(){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const {same,excluded}=window.ApexMicrodreamDispatch;
 const docs=window.ApexMicrodreamDocuments;
 const button=(label,action,style='secondary')=>'<button class="'+style+'" type="button" data-md-action="'+action+'">'+label+'</button>';
 const work=m=>m.parts.map(p=>p.name).join(', ');
 function mount(detail){
  if(!detail||detail.querySelector('#mdSimpleCentre'))return;
  const wrap=document.createElement('section');wrap.id='mdSimpleCentre';wrap.className='md-simple-centre';
  wrap.innerHTML='<div class="md-simple-head"><h2>Microdream Dispatch Manager</h2><div>'+button('New reference','new','primary')+' '+button('Refresh','refresh')+'</div></div>'+
   '<p id="mdSimpleMessage" role="status"></p><section id="mdDispatchDraft" hidden><header class="md-reference-header"><h3 id="mdActiveReference"></h3>'+button('Close reference','leave')+'</header><form class="md-simple-scan"><label>Pallet number, Asset ID or location<input autocomplete="off" id="mdSimpleScan" placeholder="Scan a pallet, asset or LT Respray"></label><button class="primary">Add scan</button></form><div id="mdSimplePreview"></div></section>'+
   '<h3>Microdream references</h3><div id="mdSimpleReferences"></div>';
  const table=detail.querySelector('.pl-location-table-scroll,.pl-location-empty');
  if(table){
   const legacy=document.createElement('details');legacy.className='md-original-pallets';legacy.innerHTML='<summary>Original pallet inventory and paperwork</summary>';
   table.before(wrap,legacy);legacy.append(table);
  }else detail.querySelector('.pl-location-pallets')?.append(wrap);
  const find=s=>wrap.querySelector(s);
  let state,assets=[],locations=[],busy=false,reference='',scanNote='';
  const status=msg=>{find('#mdSimpleMessage').textContent=msg;};
  const draft=()=>state?.resprayAssignments.find(r=>same(r.palletName,'REF:'+reference));
  const asset=id=>assets.find(a=>a.id===id);
  function draw(){
   const r=draft();
   find('#mdDispatchDraft').hidden=!r;
   if(!r)return;
   find('#mdActiveReference').textContent=r.reference;
   const grouped=new Map();
   for(const id of r.assetIds){
    const pallet=asset(id)?.pallet||'Unassigned';
    if(!grouped.has(pallet))grouped.set(pallet,[]);
    grouped.get(pallet).push(id);
   }
   find('#mdSimplePreview').innerHTML='<p role="status">'+esc(scanNote)+'</p><p>'+r.assetIds.length+' assets · '+grouped.size+' source pallets</p>'+
    [...grouped].map(([pallet,ids])=>'<details><summary>'+esc(pallet)+' · '+ids.length+' assets</summary><div class="md-simple-rows">'+ids.map(id=>
    '<div class="md-reference-asset"><span>'+esc(id)+' · '+esc(asset(id)?.model||'Unavailable')+'</span><button type="button" class="secondary" data-md-action="remove" data-id="'+esc(id)+'">Remove</button></div>'
    ).join('')+'</div></details>').join('')+
    (r.assetIds.length?'<div class="md-reference-actions">'+button('Generate editable paperwork','paper','primary')+' '+button('Mark as dispatched','review')+'</div>':'');
  }
  async function saveReference(name,assetIds,existing){
   const result=await api.workflowAction({type:'saveResprayAssignment',referenceWorkspace:true,
    palletName:'REF:'+name,reference:name,assetIds,expectedAssignmentId:existing?.id||null,expectedUpdatedAt:existing?.updatedAt||''});
   if(!result.ok)throw Error(result.error);
   state=result.workflow;
   reference=result.assignment.reference;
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
  function paperwork(r,reprint=false){
   const doc=docs.forDispatch(r);
   modal('Paperwork · '+r.reference,'<label>Document <select id="mdDocumentType"><option value="original">Original Microdream paperwork</option><option value="manifest">Dispatch manifest</option></select></label>'+
    '<iframe title="Paperwork preview" src="microdream-print-page.html" class="md-dispatch-preview"></iframe><div class="modal-actions">'+button(reprint?'Reprint':'Print','print','primary')+' '+button('Save PDF','pdf')+'</div><p role="status"></p>',host=>{
    const frame=host.querySelector('iframe'),select=host.querySelector('select');
    function preview(){frame.contentWindow.postMessage({type:'apex-microdream-preview',document:doc,manifest:select.value==='manifest'?r:undefined},'*');}
    frame.addEventListener('load',preview);select.onchange=preview;
    for(const mode of ['print','pdf'])host.querySelector('[data-md-action="'+mode+'"]').onclick=async()=>{
     const result=await api.printMicrodreamRequest({dispatchId:r.id,mode,documentType:select.value,expectedFingerprint:doc.fingerprint});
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
  function review(){
   const r=draft();
   if(!r?.assetIds.length)return;
   modal('Mark '+r.reference+' as dispatched','<div class="md-reference-form"><p>'+r.assetIds.length+' assets from '+r.sourcePallets.length+' pallets will be marked as dispatched.</p>'+
    '<ul>'+r.sourcePallets.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul><p role="status"></p>'+
    button('Confirm dispatch','confirm','primary')+'</div>',host=>{
    host.querySelector('[data-md-action="confirm"]').onclick=()=>change({
     type:'confirmMicrodreamDispatch',reference:r.reference,assetIds:r.assetIds,expectedAssignmentId:r.id,expectedUpdatedAt:r.updatedAt
    },()=>{reference='';draw();queueMicrotask(refresh);});
   });
  }
  function returns(r){
   modal('Manage returns · '+r.reference,'<div class="md-simple-rows">'+r.manifest.map(m=>'<label><input type="checkbox" value="'+esc(m.assetId)+'" data-stage="'+(m.inspectedAt?'complete':m.returnedAt?'inspect':'return')+'" '+(m.inspectedAt?'disabled':'')+'> '+esc(m.assetId)+' · '+esc(m.model)+' · '+(m.inspectedAt?'Inspected':m.returnedAt?'Awaiting inspection':'Outstanding return')+'</label>').join('')+'</div>'+
    '<label>Return destination <select><option value="">Previous location</option>'+locations.map(l=>'<option>'+esc(l)+'</option>').join('')+'</select></label>'+
    '<p><label><input type="checkbox" id="mdInspectionConfirmed"> I inspected and accepted the selected respray work</label></p>'+
    button('Record selected returns','return','primary')+' '+button('Complete selected inspections','inspect')+'<p role="status"></p>',host=>{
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
   if(action==='View Paperwork'||action==='Reprint Paperwork'){editablePaperwork(r.reference);return;}
   if(action==='Dispatch Manifest'){paperwork(r);return;}
   if(action==='Manage Returns'){returns(r);return;}
   if(action==='Record Cost'){
    modal('Recorded cost · '+r.reference,'<label>Cost in GBP <input type="number" min="0" step="0.01" value="'+(r.costPence===undefined?'':r.costPence/100)+'"></label> '+button('Save cost','cost','primary')+'<p role="status"></p>',host=>{
     host.querySelector('[data-md-action="cost"]').onclick=()=>change({type:'recordMicrodreamCost',dispatchId:r.id,expectedUpdatedAt:r.updatedAt,cost:host.querySelector('input').value},()=>queueMicrotask(refresh));
    });return;
   }
   const rows=action==='View History'?r.events.map(e=>[new Date(e.at).toLocaleString(),e.by,e.type.replace(/([A-Z])/g,' $1'),e.assetIds.join(', '),e.destination].filter(Boolean).join(' · ')):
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
   const host=find('#mdSimpleReferences');
   const records=state.resprayPallets.filter(r=>r.dispatchVersion===2);
   host.innerHTML=records.map(r=>{
    const returned=r.manifest.filter(m=>m.returnedAt).length,inspected=r.manifest.filter(m=>m.inspectedAt).length;
    const pallets=[...new Set(r.manifest.map(m=>m.originalPallet).filter(Boolean))];
    return '<article class="md-simple-group"><div><strong>'+esc(r.reference)+'</strong> <span>'+esc(r.status)+'</span></div><p>'+new Date(r.dispatchedAt).toLocaleDateString()+' · '+esc(pallets.join(', ')||'Unassigned')+'</p>'+
     '<p>'+r.manifest.length+' dispatched · '+returned+' returned · '+(r.manifest.length-returned)+' outstanding · '+inspected+' inspected · '+(r.costPence===undefined?'Cost unrecorded':'£'+(r.costPence/100).toFixed(2))+'</p>'+
     '<label>Actions <select data-record="'+esc(r.id)+'"><option value="">Choose action</option>'+['View Assets','View Paperwork','Reprint Paperwork','Dispatch Manifest','Manage Returns','View History','Record Cost'].map(a=>'<option>'+a+'</option>').join('')+'</select></label></article>';
   }).join('')+state.resprayAssignments.filter(r=>r.palletName.startsWith('REF:')).map(r=>'<p>'+esc(r.reference)+' · '+r.assetIds.length+' assets '+button('Open reference','load-draft').replace('data-md-action=','data-record="'+esc(r.id)+'" data-md-action=')+'</p>').join('');
   host.innerHTML+=state.resprayPallets.filter(r=>r.dispatchVersion!==2&&r.palletName.startsWith('REF:')).map(r=>
    '<p>'+esc(r.reference||r.palletName.slice(4))+' · '+esc(r.status)+' · '+r.manifest.length+' assets <button type="button" class="secondary" data-legacy="'+esc(r.id)+'">View legacy dispatch</button></p>').join('');
   host.querySelectorAll('[data-legacy]').forEach(el=>el.onclick=()=>legacyReference(state.resprayPallets.find(r=>r.id===el.dataset.legacy)));
   if(!host.innerHTML)host.textContent='No dispatches or drafts.';
   host.querySelectorAll('select').forEach(el=>el.onchange=()=>{const action=el.value;el.value='';if(action)showReference(records.find(r=>r.id===el.dataset.record),action);});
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
   if(action==='new')create();
   if(action==='leave'){reference='';draw();}
   if(action==='review')review();
   if(action==='paper')editablePaperwork(reference);
   if(action==='load-draft'){
    const stored=state.resprayAssignments.find(r=>r.id===control.dataset.record);
    if(!stored)return;
    reference=stored.reference;scanNote='';draw();find('#mdSimpleScan').focus();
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
 window.ApexMicrodreamSimple=Object.freeze({mount});
})();
