'use strict';
(function(){
 const $=id=>document.getElementById(id),host=$('palletLocationsPage'),session=window.ApexNotificationSession,model=window.ApexPalletOptimise;if(!host||!session||!model)return;
 const pref='apex.pallet.capacity.v1';let limits={};try{const p=JSON.parse(localStorage.getItem(pref)||'{}');if(p&&typeof p==='object'&&!Array.isArray(p))limits=p;}catch{}
 const toggle=document.createElement('button');toggle.type='button';toggle.className='secondary';toggle.textContent='Smart Optimise';toggle.setAttribute('aria-expanded','false');toggle.id='poToggle';toggle.className='primary po-toggle';$('palletLocationsContent').before(toggle);
 const panel=document.createElement('aside');panel.className='po-panel';panel.hidden=true;panel.setAttribute('aria-label','Smart Pallet Optimisation');document.body.append(panel);
 const close=()=>{panel.hidden=true;panel.replaceChildren();for(const b of [toggle,document.getElementById('poPalletToggle')])b?.setAttribute('aria-expanded','false');};
 const esc=html;
 function draw(){
  if(panel.hidden)return;if(!session.active()||!['palletLocations','pallets'].includes(currentPage)){close();return;}
  const wf=window.ApexWorkflowSnapshot,known=!!wf?.jobs,s=known?window.ApexInventoryWorkflow.index(wf):new Map(),r=model.analyse(managedPallets,items,s,limits);
  const review=(title,rows)=>'<section class="po-card"><h3>'+title+' · '+rows.length+'</h3>'+rows.slice(0,30).map(a=>'<button class="secondary" data-po-asset="'+esc(a.id)+'">'+esc(a.id+' · '+deviceName(a))+'</button>').join('')+(rows.length>30?'<small>Showing first 30</small>':'')+'</section>';
  panel.innerHTML='<header><h2>Smart Pallet Optimisation</h2><button class="secondary" data-po-close>Close</button></header><p>Recommendations only. Verify physical stock before moving anything. Capacity settings are local to this computer.</p>'+(!known?'<p>Workflow unavailable; repair recommendations cannot be verified.</p>':'')+'<section class="po-card"><h3>Pallet capacity</h3>'+r.rows.map(p=>'<div class="po-cap"><strong>'+esc(p.name)+'</strong><small>'+esc(p.location||'Unassigned')+' · '+p.devices.length+' devices</small><label>Capacity <input type="number" min="1" max="10000" data-po-cap="'+esc(p.name)+'" value="'+(p.limit||'')+'" placeholder="Not set"></label>'+(p.limit?'<progress max="'+p.limit+'" value="'+Math.min(p.limit,p.devices.length)+'"></progress>'+(p.devices.length>p.limit?'<small>Over capacity</small>':''):'')+'</div>').join('')+'</section><section class="po-card"><h3>Consolidation opportunities · '+r.suggestions.length+'</h3>'+r.suggestions.map((p,i)=>'<article><strong>'+esc(p.from+' → '+p.to)+'</strong><p>'+p.ids.length+' devices · combined '+p.total+'/'+p.capacity+'</p><small>'+esc(p.ids.join(', '))+'</small><button class="secondary" data-po-pallet="'+esc(p.from)+'">Review source pallet</button></article>').join('')+'</section>'+review('Respray candidates — review before dispatch',r.review)+review('Ready for QA review — not certified',r.qa)+review('Inventory record unchanged for 14+ days',r.stale)+review('Location review',r.unassigned);
  panel.querySelector('[data-po-close]').onclick=()=>{close();toggle.focus();};
  panel.querySelectorAll('[data-po-cap]').forEach(b=>b.onchange=()=>{if(!session.active())return;const n=model.capacity(b.value);if(b.value&&!n){notify('Enter a capacity between 1 and 10000.');return;}limits={...limits,[b.dataset.poCap]:n};try{localStorage.setItem(pref,JSON.stringify(limits));}catch{notify('Capacity could not be saved.');}draw();});
  panel.querySelectorAll('[data-po-asset]').forEach(b=>b.onclick=()=>{if(session.active()&&items.some(a=>a.id===b.dataset.poAsset&&!a.deletedAt)){close();openAsset(b.dataset.poAsset);}});
  panel.querySelectorAll('[data-po-pallet]').forEach(b=>b.onclick=()=>{if(session.active()){close();window.ApexContainerInventory?.open('pallet',b.dataset.poPallet,{returnPage:'palletLocations'});}});
 }
 const open=()=>{if(!session.active())return;if(!panel.hidden){close();return;}panel.hidden=false;for(const b of [toggle,document.getElementById('poPalletToggle')])b?.setAttribute('aria-expanded','true');draw();};toggle.onclick=open;const palletToggle=toggle.cloneNode(true);palletToggle.id='poPalletToggle';$('apexCreatePallet')?.after(palletToggle);palletToggle.onclick=open;
 window.addEventListener('apex:notification-session',()=>{if(!session.active())close();});window.addEventListener('apex:workflow-updated',draw);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();toggle.focus();}});
 const prior=setPage;setPage=function(...args){const result=prior(...args);if(currentPage!=='palletLocations')close();return result;};
 const previous=render;render=function(...args){const result=previous(...args);draw();return result;};
})();
