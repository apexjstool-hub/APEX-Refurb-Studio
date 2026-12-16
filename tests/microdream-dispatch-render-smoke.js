'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'apex-dispatch-'));
const root=path.join(__dirname,'../src/renderer');
const fixture=path.join(root,'.microdream-dispatch-smoke.html');
app.setPath('userData',dir);app.disableHardwareAcceleration();
let window;
const timer=setTimeout(()=>finish(1,Error('Dispatch smoke timed out')),25000);
function finish(code,error){
 clearTimeout(timer);if(error)console.error(error);
 if(window&&!window.isDestroyed())window.destroy();
 fs.rmSync(fixture,{force:true});app.exit(code);
}
app.whenReady().then(async()=>{
 const html=fs.readFileSync(path.join(root,'index-evolution.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 fs.writeFileSync(fixture,html);
 window=new BrowserWindow({show:false,width:1280,height:900,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await window.loadFile(fixture);
 for(const script of ['../repair-work-type.js','../microdream-dispatch.js','../microdream-template.js','../microdream-documents.js','asset-label-qr.js','../assignment-documents.js','microdream-simple-centre.js'])
  await window.webContents.executeJavaScript(fs.readFileSync(path.join(root,script),'utf8'));
 const results=await window.webContents.executeJavaScript('('+(async()=>{
  const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
  async function ready(control){
   for(let i=0;i<30&&control.disabled;i++)await wait();
   if(control.disabled)throw Error('Print preview did not load: '+modal.textContent);
  }
  const asset=(id,pallet)=>({id,pallet,manufacturer:'Dell',model:'Latitude',processor:'Core i5',ram:'16 GB',storage:'512 GB SSD',serial:'DEMO-'+id});
  const part=(name)=>({id:name,name,qty:1,fitted:0});
  const items=[{...asset('A','IR-551'),location:'LT RESPRAY'},{...asset('B','IR-551'),location:'LT Respray'},{...asset('C','IR-552'),location:'LT Respray'},asset('D','IR-553')];
  const jobs={A:{parts:[part('Respray')]},B:{parts:[part('Respray'),part('Battery')]},C:{parts:[part('Respray')]},D:{parts:[part('Respray')]}};
  const sent=[],printJobs=[];
  const workflow={jobs,resprayAssignments:[],resprayPallets:[
   {id:'partial',palletName:'REF:PARTIAL',reference:'PARTIAL RENAMED',referenceAliases:['PARTIAL'],dispatchVersion:2,status:'Partially returned',updatedAt:'revision-1',manifest:[{assetId:'R1',model:'Latitude',parts:[],returnedAt:'2026-12-03',originalPallet:'X1'},{assetId:'R2',model:'Latitude',parts:[],originalPallet:'X1'},{assetId:'R4',model:'Latitude',parts:[],originalPallet:'X1'}]},
   {id:'returned',palletName:'REF:RETURNED',reference:'RETURNED',dispatchVersion:2,status:'Completed',manifest:[{assetId:'R3',returnedAt:'2026-12-03',inspectedAt:'2026-12-03',originalPallet:'X2'}]}
  ]};
  window.api={microdreamReports:async()=>({ok:true,reports:[{id:'saved-report',revision:1,document:{fingerprint:'snapshot',jobRef:'PARTIAL RENAMED',rows:[{model:'Dell Latitude',type:'Laptop',language:'Reprint UK',comment:'Respray',quantity:2,received:''}]}}]}),listMicrodreamPrinters:async()=>({ok:true,printers:[{name:'ZDesigner ZD421',displayName:'Zebra'},{name:'Office A4',displayName:'Office A4'}]}),
   printMicrodreamRequest:async input=>{printJobs.push(input);return {ok:true};},
   printAssignment:async input=>{printJobs.push(input);return {ok:true};},
   list:async()=>({ok:true,items}),workflow:async()=>({ok:true,workflow}),workflowAction:async command=>{
   if(command.type==='confirmMicrodreamDispatch'){
    const dispatch={id:'zebra-batch',palletName:'REF:'+command.reference,reference:command.reference,
     dispatchVersion:2,status:'Dispatched',manifest:command.assetIds.map(assetId=>({assetId,model:'Latitude',parts:[]}))};
    if(window.finishDispatch){
     workflow.resprayAssignments=[];
     workflow.resprayPallets.push(dispatch);
    }
    return {ok:true,dispatch};
   }
   if(command.type==='undoMicrodreamDispatch'){
    window.undoCommand=command;
    workflow.resprayPallets=workflow.resprayPallets.filter(r=>r.id!==command.dispatchId);
    return {ok:true};
   }
   if(command.type==='returnMicrodreamAssets'){
    window.returnCommand=command;
    const record=workflow.resprayPallets.find(r=>r.id===command.dispatchId);
    for(const item of record.manifest)if(command.assetIds.includes(item.assetId))item.returnedAt='2026-12-04';
    record.status='Returned';
    return {ok:true};
   }
   sent.push(command);
   const assignment={id:'draft',palletName:command.palletName,reference:command.reference,
    assetIds:command.assetIds,sourcePallets:['IR-551','IR-552'],updatedAt:String(sent.length)};
   workflow.resprayAssignments=[assignment];
   return {ok:true,assignment,workflow};
  }};
  const paperwork=[];
  let dispatchPrint;
  window.ApexMicrodreamRequests={openReference:async (reference,print)=>{if(print)dispatchPrint=print;else paperwork.push(reference);}};
  const savedReport={reportId:'saved-report',expectedRevision:1,expectedFingerprint:'snapshot'};
  const modal=document.querySelector('#modalContent');
  const modalLayer=document.querySelector('#modalLayer');
  window.showModal=(_title,_eyebrow,markup)=>{modal.innerHTML=markup;modalLayer.classList.remove('hidden');};
  window.closeModal=()=>{modalLayer.classList.add('hidden');modal.innerHTML='';};
  const container=document.createElement('div');container.innerHTML='<div class="pl-location-pallets"></div>';document.body.append(container);
  const find=s=>container.querySelector(s),click=s=>find('[data-md-action="'+s+'"]').click();
  window.ApexMicrodreamSimple.mount(container);await wait();
  const themes=[];
  for(const theme of ['light','dark']){
   document.documentElement.dataset.theme=theme;await wait();
   themes.push(getComputedStyle(find('#mdSimpleCentre')).backgroundColor);
  }
  click('new');
  const ref=modal.querySelector('#mdSimpleReference');ref.value='MD-123';
  modal.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));await wait();
  let locationSummary;
  for(const scan of ['IR-551','IR-551','lt   Respray','LOCATION:LT Respray','APEX ASSET D']){
   find('#mdSimpleScan').value=scan;find('form').dispatchEvent(new Event('submit',{cancelable:true}));await wait();
   if(scan==='lt   Respray')locationSummary=find('#mdSimplePreview').textContent;
  }
  const preview=find('#mdSimplePreview').textContent;
  const assetTable=[...find('.md-inventory-table tbody').rows].map(row=>[row.cells[0].textContent,row.cells[1].textContent,row.cells[2].querySelector('.md-pallet-cell > span').textContent]);
  const frame=find('.md-inventory-frame');
  container.style.width='640px';
  const fits=frame.querySelector('table').getBoundingClientRect().width<=frame.clientWidth+1;
  container.style.width='';
  const headers=[...find('.md-inventory-table thead tr').cells].map(cell=>cell.textContent);
  const removeLabels=[...find('.md-inventory-table tbody').querySelectorAll('[data-md-action="remove"]')].map(el=>el.getAttribute('aria-label'));
  click('draft-print');await wait();
  const draftPrintOptions=[...modal.querySelector('select').options].map(option=>option.disabled);
  modal.querySelector('[data-md-action="edit-paperwork"]').click();await wait();
  click('leave');
  const count=find('#mdOverviewCount').textContent;
  const active=find('#mdSimpleReferences').textContent;
  const reference=find('#mdActiveReference').firstChild.textContent.trim();
  const awaitingBadge=find('[data-stage="awaiting"]').textContent;
  click('history');const history=find('#mdSimpleReferences').textContent;
  click('scan-return');
  modal.querySelector('input').value='APEX-MD:PARTIAL';
  modal.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));await wait();
  const crateHasNoCheckboxes=!modal.querySelector('.md-return-list input');
  modal.querySelector('[data-md-action="stage-inspect"]').click();
  const inspect=modal.querySelector('[data-md-action="inspect"]');
  const inspectionStartsDisabled=inspect.disabled;
  modal.querySelector('thead input').click();
  const inspectionNeedsConfirmation=inspect.disabled;
  modal.querySelector('#mdInspectionConfirmed').click();
  const inspectionCanComplete=!inspect.disabled;
  modal.querySelector('[data-md-action="stage-return"]').click();
  modal.querySelector('[data-md-action="return"]').click();await wait();
  click('active');
  const openReference=id=>find('[data-md-action="open-reference"][data-record="'+id+'"]').click();
  const returnedBadge=find('[data-stage="returned"]').textContent;
  openReference('partial');
  const actionLayout={listHidden:find('#mdSimpleReferences').hidden,rows:find('#mdReferenceDetail tbody').rows.length};
  const partialAllowsUndo=Boolean(find('[data-md-action="reference-undo"]'));
  click('back-references');
  workflow.resprayPallets.push({id:'undo-test',palletName:'REF:UNDO',reference:'UNDO',dispatchVersion:2,status:'Dispatched',
   updatedAt:'undo-revision',manifest:[{assetId:'T',originalPallet:'X3'}]});
  click('refresh');await wait();
  openReference('undo-test');
  click('reference-undo');
  modal.querySelector('[data-md-action="undo"]').click();await wait();
  if(find('#mdSimpleReferences').hidden)click('leave');
  click('row-dispatch');modal.querySelector('[data-md-action="confirm"]').click();await wait();
  const noPrinter=await dispatchPrint(savedReport);
  const settings=document.querySelector('#mdPrinterSettings');
  settings.querySelector('[data-md-load-printers]').click();await wait();
  settings.querySelector('[name=labelPrinter]').value='ZDesigner ZD421';
  settings.querySelector('[name=paperworkPrinter]').value='Office A4';
  settings.querySelector('[data-md-save-printer]').click();
  if(find('#mdSimpleReferences').hidden)click('leave');
  window.finishDispatch=true;
  click('row-dispatch');modal.querySelector('[data-md-action="confirm"]').click();await wait();
  const dispatchRow=find('[data-record="zebra-batch"]').closest('tr').textContent;
  const buttons=[...find('[data-record="zebra-batch"]').parentElement.children].map(button=>button.getBoundingClientRect().top);
  const buttonsAligned=buttons.length===3&&buttons.every(top=>top===buttons[0]);
  const jobsBeforePrint=printJobs.length;await dispatchPrint(savedReport);
  find('[data-md-action="row-print"][data-record="partial"]').click();await wait();
  const picker=modal.querySelector('select'),print=modal.querySelector('[data-md-action="send-print"]');
  const options=[...picker.options].map(option=>option.textContent);
  await ready(print);
  const paperPreview=modal.querySelector('iframe').contentDocument.querySelector('.md-paper-preview .microdream-sheet');
  const previewShowsPaper=paperPreview?.textContent.includes('PARTIAL RENAMED');
  print.click();await wait();
  for(const type of ['2x1','a4']){
   picker.value=type;picker.dispatchEvent(new Event('change'));await ready(print);
   const label=modal.querySelector('.md-label-surface').shadowRoot.querySelector('.md-return-sheet'),qr=label.querySelector('svg'),text=label.querySelector('strong');
   const page=label.getBoundingClientRect();
   if(text.textContent!=='PARTIAL RENAMED'||[qr,text].some(el=>{const box=el.getBoundingClientRect();return box.width===0||box.left<page.left-1||box.right>page.right+1||box.bottom>page.bottom+1;}))
    throw Error('Return QR '+type+' layout: '+JSON.stringify([page.toJSON(),qr.getBoundingClientRect().toJSON(),text.getBoundingClientRect().toJSON(),text.textContent]));
   print.click();await wait();
  }
  picker.value='manifest';picker.dispatchEvent(new Event('change'));await ready(print);
  print.click();await wait();
  const manifestJob=printJobs.pop();
  return {buttonsAligned,previewShowsPaper,inspectionStartsDisabled,inspectionNeedsConfirmation,inspectionCanComplete,dispatchRow,manifestJob,printJobs,noPrinter,jobsBeforePrint,themes,preview,sent,paperwork,locationSummary,reference,count,active,history,assetTable,headers,removeLabels,fits,crateHasNoCheckboxes,awaitingBadge,returnedBadge,returned:window.returnCommand,undo:window.undoCommand,partialAllowsUndo,actionLayout,options,draftPrintOptions};
 }).toString()+')()');
 assert.notEqual(results.themes[0],results.themes[1],JSON.stringify(results));
 assert.match(results.locationSummary,/1 added · 1 already included · 1 skipped/);
 assert.match(results.preview,/3 assets · 3 source pallets/);
 assert.deepEqual(results.sent.map(c=>c.assetIds),[[],['A'],['A','C'],['A','C','D']]);
 assert(results.sent.every(c=>c.type==='saveResprayAssignment'&&c.referenceWorkspace));
 assert.equal(results.reference,'MD-123');
 assert.equal(results.fits,true);
 assert.equal(results.buttonsAligned,true);
 assert.equal(results.previewShowsPaper,true);
 assert.equal(results.inspectionStartsDisabled,true);
 assert.equal(results.inspectionNeedsConfirmation,true);
 assert.equal(results.inspectionCanComplete,true);
 assert.match(results.dispatchRow,/MD-123Dispatched/);
 assert.equal(results.manifestJob.dispatchId,'partial');
 assert.equal(results.manifestJob.documentType,'manifest');
 assert.equal(results.manifestJob.deviceName,'Office A4');
 assert.equal(results.manifestJob.mode,'silent');
 assert.equal(results.jobsBeforePrint,0);
 assert.equal(results.noPrinter.ok,false);
 assert.match(results.noPrinter.error,/Set both printers/);
 assert.deepEqual(results.printJobs,[
  {reportId:'saved-report',expectedRevision:1,expectedFingerprint:'snapshot',mode:'silent',deviceName:'Office A4'},
  {kind:'microdream',name:'zebra-batch',document:'barcode',mode:'silent',size:'2x1',deviceName:'ZDesigner ZD421'},
  {reportId:'saved-report',expectedRevision:1,expectedFingerprint:'snapshot',mode:'silent',deviceName:'Office A4'},
  {kind:'microdream',name:'partial',document:'barcode',mode:'silent',size:'2x1',deviceName:'ZDesigner ZD421'},
  {kind:'microdream',name:'partial',document:'barcode',mode:'silent',size:'a4',deviceName:'Office A4'}
 ]);
 assert.equal(results.partialAllowsUndo,false);
 assert.deepEqual(results.actionLayout,{listHidden:true,rows:3});
 assert.deepEqual(results.options,['Microdream paperwork','Manifest','Small Zebra label','Large A4 QR']);
 assert.deepEqual(results.draftPrintOptions,[false,false,false,false]);
 assert.deepEqual(results.undo,{type:'undoMicrodreamDispatch',dispatchId:'undo-test',expectedUpdatedAt:'undo-revision'});
 assert.equal(results.crateHasNoCheckboxes,true);
 assert.equal(results.awaitingBadge,'Awaiting dispatch');
 assert.equal(results.returnedBadge,'Returned · awaiting inspection');
 assert.deepEqual(results.returned,{type:'returnMicrodreamAssets',dispatchId:'partial',expectedUpdatedAt:'revision-1',assetIds:['R2','R4'],destination:'',confirmChecked:false});
 assert.deepEqual(results.headers,['Asset ID','Model','Original pallet']);
 assert.deepEqual(results.assetTable,[['A','Latitude','IR-551'],['C','Latitude','IR-552'],['D','Latitude','IR-553']]);
 assert.deepEqual(results.removeLabels,['Remove asset A from this reference','Remove asset C from this reference','Remove asset D from this reference']);
 assert.equal(results.count,'2 active references · 5 devices');
 assert.match(results.active,/PARTIAL/);
 assert.doesNotMatch(results.active,/RETURNED/);
 assert.match(results.history,/RETURNED/);
 assert.doesNotMatch(results.history,/PARTIAL|MD-123/);
 assert.deepEqual(results.paperwork,['MD-123']);
 await window.webContents.executeJavaScript(`
  window.$=id=>document.getElementById(id);
  window.html=value=>String(value??'');
  window.items=[];
  window.managedPallets=[{name:'IR-551',storageLocation:'Workshop'},{name:'IR-552',storageLocation:''}];
  window.ApexPalletLocationData={available:true,names:['Workshop','Receiving','Microdream']};
  window.currentPage='';window.setPage=()=>true;window.notify=()=>{};window.refresh=async()=>{};
  window.api.createPalletLocation=()=>{};
  window.api.movePallets=async input=>{window.moveRequest=input;return {ok:true,moved:input.names.length};};
  void 0;
 `);
 await window.webContents.executeJavaScript(fs.readFileSync(path.join(root,'pallet-locations.js'),'utf8'));
 const move=await window.webContents.executeJavaScript(`(async()=>{
  ApexPalletLocations.move();
  const search=$('plMoveSearch'),save=$('plSaveMove'),form=$('plMoveForm');
  await new Promise(r=>setTimeout(r,50));
  const badges=[...document.querySelectorAll('[data-md-overview-references],[data-md-overview-devices]')];
  const overview=badges.map(el=>el.textContent);
  const layout=document.createElement('section');
  layout.id='palletLocationsPage';
  const table=badges[0].closest('table').cloneNode(true);
  layout.append(table);document.body.append(layout);
  const visibleBadges=[...layout.querySelectorAll('[data-md-overview-references],[data-md-overview-devices]')];
  const [first,second]=visibleBadges.map(el=>el.getBoundingClientRect());
  const overviewAligned=first.height>0&&second.height>0&&Math.abs(first.top-second.top)<=1;
  layout.remove();
  for(const scan of ['APEX PALLET IR-551','IR-551','IR-552']){
   search.value=scan;search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
  }
  const selected=[...$('plMoveSelected').children].map(b=>b.textContent);
  const disabledBeforeDestination=save.disabled;
  $('plMoveSelected').lastElementChild.click();
  form.elements.location.value='Receiving';form.elements.location.dispatchEvent(new Event('change'));
  const label=save.textContent;
  form.dispatchEvent(new Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,50));
  return {selected,disabledBeforeDestination,label,overview,overviewAligned,request:window.moveRequest};
 })()`);
 assert.deepEqual(move,{selected:['IR-551 ×','IR-552 ×'],disabledBeforeDestination:true,label:'Move 1 pallet',overview:['2','3'],overviewAligned:true,
  request:{names:['IR-551'],location:'Receiving',expected:[{name:'IR-551',location:'Workshop'}]}});

 const appSource=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const locationUpdater=appSource.slice(appSource.indexOf('function updateAssetPalletReference(){'),appSource.indexOf('function updateAssetOverview(){'));
 await window.webContents.executeJavaScript(fs.readFileSync(path.join(root,'../dispatch-status-v4116.js'),'utf8'));
 const workflowListener=appSource.split('\n').find(line=>line.startsWith("window.addEventListener('apex:workflow-updated'"));
 await window.webContents.executeJavaScript(locationUpdater+'\nwindow.updateAssetOverview=updateAssetPalletReference;\n'+workflowListener);
 const overviewField=await window.webContents.executeJavaScript(`(()=>{
  const original=document.querySelector('.asset-pallet-fields');
  const source=original.querySelector('#editPalletReference');
  const layout=document.createElement('section');layout.id='assetPage';
  const form=document.createElement('form');form.className='flat-fields';
  const pair=original.cloneNode(true),field=pair.querySelector('#editPalletReference');
  form.append(pair);layout.append(form);document.body.append(layout);
  window.currentPage='asset';window.activeAssetId='A';
  const asset={id:'A',pallet:'IR-551',location:'Workshop'};
  window.findAssetForDetails=()=>asset;
  window.$=id=>id==='editPalletReference'?field:document.getElementById(id);
  window.ApexWorkflowSnapshot={resprayAssignments:[{palletName:'REF:Next Micro Dream Pallet',reference:'Next Micro Dream Pallet',assetIds:['A']}],resprayPallets:[]};
  const themes=[];
  for(const theme of ['light','dark']){
   document.documentElement.dataset.theme=theme;
   window.dispatchEvent(new Event('apex:workflow-updated'));
   const oldBox=pair.querySelector('#editPallet'),pallet=oldBox.getBoundingClientRect(),location=field.getBoundingClientRect();
   themes.push({value:field.value,aligned:location.height>0&&location.top>=pallet.bottom&&Math.abs(location.left-pallet.left)<1});
  }
  window.ApexWorkflowSnapshot.resprayAssignments[0].reference='Renamed batch';
  window.dispatchEvent(new Event('apex:workflow-updated'));
  const renamed=field.value;
  window.ApexWorkflowSnapshot.resprayAssignments=[];
  window.dispatchEvent(new Event('apex:workflow-updated'));
  const removed=field.value;
  asset.location='Microdream';
  window.ApexWorkflowSnapshot.resprayPallets=[{reference:'Renamed batch',status:'Dispatched',manifest:[{assetId:'A'}]}];
  window.dispatchEvent(new Event('apex:workflow-updated'));
  const sent=field.value;
  asset.location='Receiving';
  window.ApexWorkflowSnapshot.resprayPallets[0].manifest[0].returnedAt='2026-12-03';
  window.dispatchEvent(new Event('apex:workflow-updated'));
  return {label:source.closest('label').textContent.trim(),themes,renamed,removed,sent,returned:field.value,readOnly:source.readOnly,submitted:new FormData(form).has('palletReference')};
 })()`);
 assert.deepEqual(overviewField,{label:'Pallet Reference',themes:[{value:'Next Micro Dream Pallet',aligned:true},{value:'Next Micro Dream Pallet',aligned:true}],renamed:'Renamed batch',removed:'',sent:'Renamed batch',returned:'',readOnly:true,submitted:false});
 console.log('Microdream dispatch renderer passed in light and dark themes.');
 finish(0);
}).catch(error=>finish(1,error));
