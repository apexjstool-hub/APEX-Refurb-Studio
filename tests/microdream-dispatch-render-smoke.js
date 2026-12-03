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
 for(const script of ['../repair-work-type.js','../microdream-dispatch.js','../microdream-template.js','../microdream-documents.js','microdream-simple-centre.js'])
  await window.webContents.executeJavaScript(fs.readFileSync(path.join(root,script),'utf8'));
 const results=await window.webContents.executeJavaScript('('+(async()=>{
  const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
  const asset=(id,pallet)=>({id,pallet,manufacturer:'Dell',model:'Latitude',serial:'DEMO-'+id});
  const part=(name)=>({id:name,name,qty:1,fitted:0});
  const items=[asset('A','IR-551'),asset('B','IR-551'),asset('C','IR-552')];
  const jobs={A:{parts:[part('Respray')]},B:{parts:[part('Respray'),part('Battery')]},C:{parts:[part('Respray')]}};
  const sent=[];
  const workflow={jobs,resprayAssignments:[],resprayPallets:[]};
  window.api={list:async()=>({ok:true,items}),workflow:async()=>({ok:true,workflow}),workflowAction:async command=>{
   sent.push(command);
   const dispatch={id:'demo',palletName:'REF:'+command.reference,reference:command.reference,dispatchVersion:2,manifest:command.assetIds.map(id=>{
    const a=items.find(x=>x.id===id);return {...a,assetId:id,originalPallet:a.pallet,parts:jobs[id].parts};
   })};
   return {ok:true,dispatch};
  }};
  const modal=document.querySelector('#modalContent');
  window.showModal=(_title,_eyebrow,markup)=>{modal.innerHTML=markup;};
  window.closeModal=()=>{modal.innerHTML='';};
  const container=document.createElement('div');container.innerHTML='<div class="pl-location-pallets"></div>';document.body.append(container);
  const find=s=>container.querySelector(s),click=s=>find('[data-md-action="'+s+'"]').click();
  window.ApexMicrodreamSimple.mount(container);await wait();
  const themes=[];
  for(const theme of ['light','dark']){
   document.documentElement.dataset.theme=theme;await wait();
   themes.push(getComputedStyle(find('#mdSimpleCentre')).backgroundColor);
  }
  click('new');
  for(const scan of ['IR-551','IR-551','APEX ASSET C']){
   find('#mdSimpleScan').value=scan;find('form').dispatchEvent(new Event('submit',{cancelable:true}));
  }
  const preview=find('#mdSimplePreview').textContent;
  click('review');const ref=modal.querySelector('#mdSimpleReference');ref.value='MD-123';ref.dispatchEvent(new Event('input'));modal.querySelector('[data-md-action="confirm"]').click();
  await wait();
  const previewFrame=modal.querySelector('iframe');
  return {themes,preview,sent,paperwork:previewFrame?.getAttribute('src'),documents:[...modal.querySelectorAll('option')].map(o=>o.textContent)};
 }).toString()+')()');
 assert.notEqual(results.themes[0],results.themes[1],JSON.stringify(results));
 assert.match(results.preview,/2 eligible · 1 excluded · 2 selected/);
 assert.match(results.preview,/Replacement parts still outstanding/);
 assert.deepEqual(results.sent,[{type:'confirmMicrodreamDispatch',reference:'MD-123',assetIds:['A','C']}]);
 assert.equal(results.paperwork,'microdream-print-page.html');
 assert.deepEqual(results.documents,['Original Microdream paperwork','Dispatch manifest']);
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
  for(const scan of ['APEX PALLET IR-551','IR-551','IR-552']){
   search.value=scan;search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
  }
  const selected=[...$('plMoveSelected').children].map(b=>b.textContent);
  const disabledBeforeDestination=save.disabled;
  $('plMoveSelected').lastElementChild.click();
  form.elements.location.value='Receiving';form.elements.location.dispatchEvent(new Event('change'));
  const label=save.textContent;
  form.dispatchEvent(new Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,50));
  return {selected,disabledBeforeDestination,label,request:window.moveRequest};
 })()`);
 assert.deepEqual(move,{selected:['IR-551 ×','IR-552 ×'],disabledBeforeDestination:true,label:'Move 1 pallet',
  request:{names:['IR-551'],location:'Receiving',expected:[{name:'IR-551',location:'Workshop'}]}});

 console.log('Microdream dispatch renderer passed in light and dark themes.');
 finish(0);
}).catch(error=>finish(1,error));
