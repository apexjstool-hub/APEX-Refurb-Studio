'use strict';
(function(){
 const studio=$('customLabelStudioContent'),qaHost=$('qaStickerStudioContent');if(!studio||!qaHost)return;
 const esc=window.ApexCustomLabels.escape||function(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));};
 const sizes={'2x1':'2 × 1 inch · 50.8 × 25.4 mm','50x25':'50 × 25 mm','50x30':'50 × 30 mm','60x40':'60 × 40 mm','40x30':'40 × 30 mm','80x30':'80 × 30 mm'};
 let prefs=null,loading=false,printing=false,outputGeneration=0,selected=new Set(),generation=0,refreshCurrentQA=()=>{};
 function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
 function paper(prefix){return `<div class="ls-inline"><label class="field">Label size<select id="${prefix}Size">${Object.entries(sizes).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select></label><label class="field">Printer resolution<select id="${prefix}Dpi"><option value="203">203 dpi</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label></div>`;}
 const help='<p class="ls-print-help">Match the paper size and DPI in your printer driver. Print at 100% / Actual size with no margins. Preview and PDF use the same layout as the printed label.</p>';
 async function persist(patch){const r=await api.labelStudioSettings({action:'save',expectedRevision:prefs.revision,...prefs,...patch});if(!r.ok)throw Error(r.error||'Could not save label settings.');prefs=r.settings;return prefs;}
 async function load(){if(loading)return;loading=true;try{const r=await api.labelStudioSettings({action:'get'});if(!r.ok)throw Error(r.error);prefs=r.settings;renderCustom();renderQA();}catch(e){const root=currentPage==='qaStickers'?qaHost:studio;root.innerHTML='<div class="label-studio"><h1>Labels &amp; Printing</h1><p role="alert">'+esc(e.message)+'</p><button class="secondary" id="lsRetry">Retry</button></div>';$('lsRetry').onclick=load;}finally{loading=false;}}
 async function preview(frame,payload,status,buttons,canOutput=()=>true){const token=String(++generation);frame.dataset.previewToken=token;buttons.forEach(b=>b.disabled=true);status.textContent='Preparing label…';const [w,h]=APEX_LABEL_SIZES[payload.size];frame.style.aspectRatio=w+'/'+h;
  frame.onload=async()=>{try{if(!frame.contentWindow.apexLabelReady)return;await frame.contentWindow.apexLabelReady;if(frame.dataset.previewToken!==token||!frame.isConnected)return;if(frame.contentWindow.apexLabelError)throw Error(frame.contentWindow.apexLabelError);if(!printing&&!status.dataset.qaOutputMessage)status.textContent=payload.type==='qa'?'One sticker per page · '+sizes[payload.size]:'One asset per page · '+sizes[payload.size];buttons.forEach(b=>b.disabled=printing||!canOutput());}catch(e){if(frame.isConnected&&frame.dataset.previewToken===token){if(!printing&&!status.dataset.qaOutputMessage)status.textContent=e.message;buttons.forEach(b=>b.disabled=true);}}};
  frame.removeAttribute('srcdoc');frame.src=new URL('asset-label-page.html',window.ApexPreviewBase||location.href).href+'?label='+encodeURIComponent(JSON.stringify({...payload,preview:true}));
 }
 async function output(payload,mode,buttons,status,canOutput=()=>true){
  if(printing)return;const operation=++outputGeneration;printing=true;refreshCurrentQA();buttons.forEach(b=>b.disabled=true);
  const message=mode==='pdf'?'Choose where to save the sticker PDF.':'Opening Windows printer dialog… Check for a printer window.';
  status.dataset.qaOutputMessage='1';status.textContent=message;
  let finalMessage='';
  try{
   const r=await (mode==='pdf'?api.saveLabelPdf(payload):api.printAssetLabel(payload));
   if(operation!==outputGeneration)return;
   if(!r?.ok&&!r?.cancelled)throw Error(r?.error||'Unable to print label.');
   finalMessage=r.ok?(mode==='pdf'?'Label PDF saved.':'Sticker sent to printer.'): 'Output cancelled. Sticker is ready to retry.';
   if(r.ok)notify(finalMessage);
  }catch(e){if(operation===outputGeneration){finalMessage=e.message||'Unable to print sticker.';notify(finalMessage);}}
  finally{if(operation===outputGeneration){printing=false;buttons.forEach(b=>{if(b.isConnected)b.disabled=!canOutput();});refreshCurrentQA(finalMessage);}}
 }
 function renderCustom(){window.ApexLabelDesignerUI.render(studio,{prefs:()=>prefs,persist,selected:()=>selected,notify});}
 function renderQA(){
  qaHost.innerHTML=`<div class="label-studio ls-compact-output">
   <header class="ls-heading"><h1>QA Stickers</h1><button type="button" class="secondary" id="qaManageTechnicians">Manage technicians</button></header>
   <div class="ls-grid">
    <section class="ls-panel">
     <h2>Sticker details</h2>
     <label class="field">Technician<select id="qaTechnician"><option value="">Choose a technician</option>${prefs.technicians.map(n=>`<option>${esc(n)}</option>`).join('')}</select></label>
     <label class="field">Serial number (optional)<input id="qaSerial" maxlength="90" placeholder="Leave blank for handwriting"></label>
     <div class="ls-qa-date"><strong>Sticker date</strong><time id="qaStickerDate"></time></div>
     <div class="ls-actions"><button class="primary" type="button" id="qaCreate">Create sticker</button><button class="secondary" type="button" id="qaResetBlank">Reset</button></div>
     <p id="qaCreateStatus" class="ls-status" aria-live="polite"></p>
    </section>
    <section class="ls-panel"><h2>Live print preview</h2>
     <div class="ls-preview-surface"><iframe id="qaPreview" title="QA sticker preview" sandbox="allow-scripts allow-same-origin"></iframe></div>
     <p id="qaPreviewStatus" class="ls-status" role="status"></p>
    </section>
   </div>
   <footer class="ls-compact-bar"><div class="ls-stock-controls">${paper('qa')}
    <label class="field">Copies<input id="qaCopies" type="number" min="1" max="100" value="1"></label>
   </div><div class="ls-actions"><button type="button" class="secondary" id="qaPdf" disabled>Save PDF</button><button type="button" class="primary" id="qaPrint" disabled>Print QA stickers</button></div></footer>
   <details class="ls-compact-help"><summary>Printing help</summary>${help}<button type="button" class="secondary" id="qaRecoverPrint">Recover printing</button></details>
   <dialog id="qaTechnicianDialog" class="ls-technician-dialog" aria-labelledby="qaManageTitle">
    <h2 id="qaManageTitle">Manage technicians</h2>
    <label class="field">Add technician<input id="qaNewTechnician" maxlength="60" placeholder="Technician name"></label>
    <div class="ls-actions"><button type="button" class="primary" id="qaAddTechnician">Add name</button>
    <button type="button" id="qaDeleteTechnician" class="secondary" disabled>Delete selected name</button>
    <button type="button" id="qaCloseTechnicians" class="secondary">Close</button></div>
    <p id="qaManageStatus" class="ls-status" role="status"></p>
   </dialog></div>`;

  let snapshot=prefs.lastQa?{...prefs.lastQa}:null,valid=false,mutating=false;const buttons=[$('qaPdf'),$('qaPrint')],status=$('qaPreviewStatus'),frame=$('qaPreview');
  const technicianDialog=$('qaTechnicianDialog');
  $('qaManageTechnicians').onclick=()=>{
   if(mutating||printing||technicianDialog.open)return;
   $('qaManageStatus').textContent=$('qaTechnician').value?'Selected technician: '+$('qaTechnician').value:'Choose a technician in the sticker details to remove a name.';
   technicianDialog.showModal();
  };
  $('qaCloseTechnicians').onclick=()=>technicianDialog.close();
  if(snapshot){$('qaTechnician').value=snapshot.technician;$('qaSerial').value=snapshot.serial;}
  function controls(disabled){for(const id of ['qaCreate','qaResetBlank','qaManageTechnicians','qaAddTechnician','qaDeleteTechnician','qaTechnician','qaNewTechnician','qaSerial','qaSize','qaDpi','qaCopies'])$(id).disabled=disabled;$('qaDeleteTechnician').disabled=disabled||!$('qaTechnician').value;}
  function showDate(date){$('qaStickerDate').dateTime=date;$('qaStickerDate').textContent=date.split('-').reverse().join('/');}
  function blank(){showDate(today());valid=false;frame.dataset.previewToken=String(++generation);frame.onload=null;frame.removeAttribute('src');frame.srcdoc='<!doctype html><html><body></body></html>';buttons.forEach(b=>b.disabled=true);status.textContent='Blank sticker — choose a technician and create a new sticker.';$('qaCreateStatus').textContent='No sticker created.';}
  function updateQaOutputButtons(){buttons.forEach(b=>b.disabled=!valid||printing||mutating);$('qaPrint').textContent=printing?'Output in progress…':'Print QA stickers';$('qaPrint').title=printing?'Finish or cancel the open print or save dialog.':valid?'Print the created QA sticker.':'Create a sticker first.';}
  refreshCurrentQA=(message='')=>{if(!frame.isConnected)return;updateQaOutputButtons();if(message){status.dataset.qaOutputMessage='1';status.textContent=message;}};
  function draw(){
   delete status.dataset.qaOutputMessage;
   $('qaDeleteTechnician').disabled=mutating||printing||!$('qaTechnician').value;
   if(!snapshot&&!$('qaTechnician').value&&!$('qaSerial').value){blank();return;}
   // The saved snapshot, rather than a previous iframe navigation, is the authority
   // for whether this new sticker can be printed. The print process validates fit.
   valid=!!snapshot&&$('qaTechnician').value===snapshot.technician&&$('qaSerial').value.trim()===snapshot.serial;
   const q=valid?snapshot:{technician:$('qaTechnician').value||'Technician name',serial:$('qaSerial').value,createdDate:today()};
   showDate(q.createdDate);
   preview(frame,{type:'qa',record:{id:'QA'},qa:q,size:$('qaSize').value,dpi:Number($('qaDpi').value)},status,[],()=>valid);
   updateQaOutputButtons();
   $('qaCreateStatus').textContent=valid?'Created '+snapshot.createdDate.split('-').reverse().join('/')+' · ready to print':'Preview only — choose a technician and create the sticker.';
  }
  for(const id of ['qaTechnician','qaSize','qaDpi'])$(id).onchange=draw;$('qaSerial').oninput=draw;
  $('qaAddTechnician').onclick=async()=>{if(mutating||printing)return;mutating=true;controls(true);try{const name=$('qaNewTechnician').value.trim();await persist({technicians:[...prefs.technicians,name]});$('qaTechnician').innerHTML='<option value="">Choose a technician</option>'+prefs.technicians.map(n=>`<option>${esc(n)}</option>`).join('');$('qaTechnician').value=prefs.technicians.find(n=>n.toLowerCase()===name.toLowerCase());$('qaNewTechnician').value='';$('qaManageStatus').textContent='Technician added.';draw();}catch(e){$('qaManageStatus').textContent=e.message;}finally{mutating=false;controls(false);updateQaOutputButtons();}};
  $('qaDeleteTechnician').onclick=()=>{
   const name=$('qaTechnician').value;if(!name||mutating||printing)return;
   if(technicianDialog.open)technicianDialog.close();
   showModal('Delete technician name','LABELS & PRINTING / QA STICKERS',`<div class="modal-body"><p>Delete <strong>${esc(name)}</strong> from the saved technician names?</p><p class="section-note">The current QA sticker will reset to blank.</p><p id="qaDeleteNameError" class="form-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary" id="qaCancelDeleteName">Cancel</button><button type="button" id="qaConfirmDeleteName">Delete name</button></div></div>`);
   const confirm=$('qaConfirmDeleteName'),cancel=$('qaCancelDeleteName'),error=$('qaDeleteNameError');
   cancel.onclick=closeModal;window.ApexDeleteControls?.decorate(confirm);
   confirm.onclick=async()=>{if(mutating||printing)return;mutating=true;controls(true);confirm.disabled=cancel.disabled=true;error.textContent='';
    try{await persist({technicians:prefs.technicians.filter(n=>n!==name),lastQa:null});snapshot=null;valid=false;
     $('qaTechnician').innerHTML='<option value="">Choose a technician</option>'+prefs.technicians.map(n=>`<option>${esc(n)}</option>`).join('');
     $('qaNewTechnician').value='';$('qaSerial').value='';$('qaCopies').value='1';blank();$('qaCreateStatus').textContent='Technician name deleted. Choose a technician to create a new sticker.';
     if(confirm.isConnected)closeModal();notify('Technician name deleted.');
    }catch(e){if(error.isConnected)error.textContent=e.message;else $('qaCreateStatus').textContent=e.message;}
    finally{mutating=false;controls(false);updateQaOutputButtons();if(confirm.isConnected)confirm.disabled=cancel.disabled=false;}
   };
  };
  $('qaCreate').onclick=async()=>{
   if(mutating||printing)return;mutating=true;controls(true);buttons.forEach(b=>b.disabled=true);
   let created=false;
   try{
    const q=ApexCustomLabels.qa({technician:$('qaTechnician').value,serial:$('qaSerial').value,createdDate:today()});
    await persist({lastQa:q});
    snapshot={...q};created=true;
   }catch(e){$('qaCreateStatus').textContent=e.message;}
   finally{
    mutating=false;controls(false);updateQaOutputButtons();
    if(created)draw();else updateQaOutputButtons(); // Re-arm existing valid sticker even when creation fails.
   }
  };
  $('qaResetBlank').onclick=async()=>{if(mutating||printing)return;mutating=true;controls(true);try{await persist({lastQa:null});snapshot=null;valid=false;$('qaTechnician').value='';$('qaNewTechnician').value='';$('qaSerial').value='';$('qaCopies').value='1';blank();$('qaCreateStatus').textContent='Label reset to blank. Saved technician names are still available.';}catch(e){$('qaCreateStatus').textContent=e.message;}finally{mutating=false;controls(false);updateQaOutputButtons();}};
  function print(mode){if(!valid){status.textContent='Create the sticker for the new serial number before printing.';return;}const copies=Number($('qaCopies').value);if(!Number.isInteger(copies)||copies<1||copies>100){status.textContent='Choose 1 to 100 stickers.';return;}return output({type:'qa',records:Array.from({length:copies},()=>({id:'QA'})),qa:snapshot,size:$('qaSize').value,dpi:Number($('qaDpi').value)},mode,buttons,status,()=>valid);}
  $('qaRecoverPrint').onclick=async()=>{
   if(mutating)return;
   if(!api.recoverLabelOutput){status.textContent='Printer recovery is unavailable in this version.';return;}
   const recovery=$('qaRecoverPrint');recovery.disabled=true;
   try{
    const r=await api.recoverLabelOutput();if(!r?.ok)throw Error(r?.error||'Unable to recover printing.');
    ++outputGeneration;printing=false;refreshCurrentQA('Printing reset. Check the Windows print queue before retrying to avoid duplicate stickers.');
   }catch(e){status.textContent=e.message;}
   finally{if(recovery.isConnected)recovery.disabled=false;}
  };
  $('qaPrint').onclick=()=>print('print');$('qaPdf').onclick=()=>print('pdf');window.ApexDeleteControls?.decorate(qaHost);draw();
 }
 const before=setPage;setPage=function(page,force){const ok=before(page,force);if(ok&&['labelStudio','qaStickers'].includes(page))load();return ok;};
 window.ApexLabelStudio=Object.freeze({open:(page='labelStudio')=>setPage(page),reload:load,openForAsset:id=>{selected=new Set([id]);return setPage('labelStudio');}});
})();

