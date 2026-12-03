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
  wrap.innerHTML='<div class="md-simple-head"><h2>Microdream Dispatch Manager</h2><div>'+button('New Microdream Dispatch','new','primary')+' '+button('Refresh','refresh')+'</div></div>'+
   '<p id="mdSimpleMessage" role="status"></p><section id="mdDispatchDraft"><form class="md-simple-scan"><label>Pallet number or Asset ID<input autocomplete="off" id="mdSimpleScan" placeholder="Scan IR-560 or enter an Asset ID"></label><button class="primary">Add scan</button></form><div id="mdSimplePreview"></div></section>'+
   '<h3>Microdream references</h3><div id="mdSimpleReferences"></div>';
  const table=detail.querySelector('.pl-location-table-scroll,.pl-location-empty');
  if(table){
   const legacy=document.createElement('details');legacy.className='md-original-pallets';legacy.innerHTML='<summary>Original pallet inventory and paperwork</summary>';
   table.before(wrap,legacy);legacy.append(table);
  }else detail.querySelector('.pl-location-pallets')?.append(wrap);
  const find=s=>wrap.querySelector(s);
  const selection=new Map(),groups=new Map();
  let state,assets=[],locations=[],busy=false;
  function status(msg){find('#mdSimpleMessage').textContent=msg;}
  let referenceDraft='';
  const ref=()=>referenceDraft.trim();
  const draft=()=>state.resprayAssignments.find(r=>same(r.palletName,'REF:'+ref()));
  const reason=a=>excluded(state,a,draft()?.id);
  const asset=id=>assets.find(a=>a.id===id);
  function ids(){return [...selection].filter(([id,checked])=>checked&&!reason(asset(id))).map(([id])=>id);}
  function draw(){
   if(!state)return;
   const host=find('#mdSimplePreview');
   const expanded=new Set([...host.querySelectorAll('details[open]')].map(r=>r.dataset.group));
   const eligible=[...selection.keys()].filter(id=>!reason(asset(id))).length;
   host.innerHTML=(selection.size?'<p>'+eligible+' eligible · '+(selection.size-eligible)+' excluded · '+ids().length+' selected</p>':'')+
    [...groups].map(([label,members])=>'<details data-group="'+esc(label)+'" '+(expanded.has(label)?'open':'')+'><summary>'+esc(label)+' · '+members.length+' assets</summary>'+
     button('Remove scan','remove-group')+'<div class="md-simple-rows">'+members.map(id=>{
      const a=asset(id),why=reason(a);
      return '<div class="md-simple-asset" data-id="'+esc(id)+'"><input type="checkbox" aria-label="Select '+esc(id)+'" '+(why?'disabled':selection.get(id)?'checked':'')+'><span><strong>'+esc(id)+'</strong><small>'+esc(a?.model)+' · '+esc(a?.pallet||'Unassigned')+'</small></span><span>'+esc(why||'Eligible for respray')+'</span>'+button('Remove asset','remove-asset')+'</div>';
     }).join('')+'</div></details>').join('')+(selection.size?button('Review Dispatch','review','primary'):'');
   const reviewButton=find('[data-md-action="review"]');if(reviewButton)reviewButton.disabled=!ids().length;
  }
  function scan(){
   if(!state||busy)return;
   const input=find('#mdSimpleScan'),raw=input.value.trim();
   const code=raw.replace(/^APEX[- :]*(?:PALLET|ASSET)[- :]+/i,'').trim();
   const pallet=assets.filter(a=>same(a.pallet,code));
   const single=assets.find(a=>same(a.id,code));
   const matched=/^APEX[- :]*PALLET[- :]+/i.test(raw)?pallet:pallet.length&&!/^APEX[- :]*ASSET[- :]+/i.test(raw)?pallet:single?[single]:[];
   const added=matched.filter(a=>!selection.has(a.id));
   if(!added.length){status(matched.length?'These assets are already in the review.':'No pallet or Asset ID matches '+raw+'.');return;}
   const label=matched===pallet?'Pallet '+pallet[0].pallet:'Asset '+single.id;
   groups.set(label,[...(groups.get(label)||[]),...added.map(a=>a.id)]);
   for(const a of added)selection.set(a.id,true);
   input.value='';input.focus();status('');draw();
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
   const reference=ref(),assetIds=ids();
   if(!assetIds.length)return;
   modal('Review dispatch','<label>Microdream reference<input id="mdSimpleReference" maxlength="75" value="'+esc(reference)+'" placeholder="MD100241187-7"></label><p>'+assetIds.length+' assets selected</p><ul>'+assetIds.map(id=>'<li>'+esc(id)+' · '+esc(asset(id)?.model)+' · '+esc(asset(id)?.pallet||'Unassigned')+'</li>').join('')+'</ul>'+
    button('Confirm Dispatch &amp; Generate Paperwork','confirm','primary')+'<p role="status"></p>',host=>{
    const input=host.querySelector('#mdSimpleReference');
    input.oninput=()=>{referenceDraft=input.value;};
    input.focus();
    host.querySelector('[data-md-action="confirm"]').onclick=()=>{
     if(!/^[-A-Za-z0-9/._ ]{1,75}$/.test(ref())){
      host.querySelector('[role="status"]').textContent='Enter a valid Microdream reference.';input.focus();return;
     }
     change({type:'confirmMicrodreamDispatch',reference:ref(),assetIds},r=>{
      selection.clear();groups.clear();referenceDraft='';draw();queueMicrotask(refresh);paperwork(r);
     });
    };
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
   if(action==='View Paperwork'||action==='Reprint Paperwork'){paperwork(r,action==='Reprint Paperwork');return;}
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
     '<label>Actions <select data-record="'+esc(r.id)+'"><option value="">Choose action</option>'+['View Assets','View Paperwork','Reprint Paperwork','Manage Returns','View History','Record Cost'].map(a=>'<option>'+a+'</option>').join('')+'</select></label></article>';
   }).join('')+state.resprayAssignments.filter(r=>r.palletName.startsWith('REF:')).map(r=>'<p>'+esc(r.reference)+' · '+r.assetIds.length+' draft assets '+button('Load draft','load-draft').replace('data-md-action=','data-record="'+esc(r.id)+'" data-md-action=')+'</p>').join('');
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
  function newDraft(){groups.clear();selection.clear();referenceDraft='';find('form').reset();draw();find('#mdSimpleScan').focus();}
  wrap.onclick=e=>{
   const control=e.target.closest('[data-md-action]');
   if(!control)return;
   const action=control.dataset.mdAction;
   if(action==='new'&&!busy)newDraft();
   if(action==='refresh')refresh();
   if(action==='review'&&!busy)review();
   if(action==='remove-group'||action==='remove-asset'){
    const key=control.closest('details').dataset.group;
    const remove=action==='remove-group'?groups.get(key):[control.closest('[data-id]').dataset.id];
    for(const id of remove)selection.delete(id);
    const remaining=groups.get(key).filter(id=>!remove.includes(id));
    if(remaining.length)groups.set(key,remaining);else groups.delete(key);
    draw();
   }
   if(action==='load-draft'){
    const stored=state.resprayAssignments.find(r=>r.id===control.dataset.record);
    newDraft();referenceDraft=stored.reference;
    groups.set('Saved draft',stored.assetIds);
    for(const id of stored.assetIds)selection.set(id,true);
    draw();find('#mdSimpleScan').focus();
   }
  };
  wrap.onchange=e=>{if(e.target.matches('[data-id] input')){selection.set(e.target.closest('[data-id]').dataset.id,e.target.checked);draw();}};
  find('form').onsubmit=e=>{e.preventDefault();scan();};
  refresh();
 }
 window.ApexMicrodreamSimple=Object.freeze({mount});
})();
