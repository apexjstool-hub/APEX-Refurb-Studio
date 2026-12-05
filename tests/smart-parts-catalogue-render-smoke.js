'use strict';
const {app,BrowserWindow}=require('electron');
const {readFileSync,mkdtempSync,writeFileSync,rmSync}=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const renderer=path.join(__dirname,'../src/renderer');
const profile=mkdtempSync(path.join(os.tmpdir(),'apex-parts-smoke-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

function runCatalogue(){
 const $=id=>document.getElementById(id);
 const PAGE_NAMES={},PAGE_SUBS={};
 const html=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const items=[{id:'DEMO-1',model:'Test Laptop',refurbNotes:'Damaged LCD. Battery tested OK.',engineerNotes:'Touchpad not working.'}];
 const activeAssetId=items[0].id;
 const deviceName=a=>a.model;
 let openAsset=()=>{},refresh=async()=>{},setPage=()=>true;
 const notify=()=>{},shortDate=()=>'';
 const workflow={jobs:{'DEMO-1':{assetId:'DEMO-1',status:'Awaiting Parts',parts:[
  {id:'p1',name:'  keyboard ',qty:1,received:0,fitted:0}
 ]}},audit:[],orders:[]};
 const saved=[];
 let failCustom=true;
 const api={
  workflow:async()=>({ok:true,workflow:structuredClone(workflow)}),
  workflowAction:async command=>{
   if(command.name==='Adapter <test>'&&failCustom){failCustom=false;return {ok:false,error:'Fixture write failed'};}
   saved.push(command);
   workflow.jobs[command.assetId].parts.push({...command,id:'part-'+saved.length,qty:Number(command.qty),received:0,fitted:0});
   return {ok:true,workflow:structuredClone(workflow)};
  }
 };
 function showModal(title,eyebrow,content){
  $('modalTitle').textContent=title;
  $('modalEyebrow').textContent=eyebrow;
  $('modalContent').innerHTML=content;
  $('modalLayer').classList.remove('hidden');
 }
 function closeModal(){
  $('modalLayer').classList.add('hidden');
  $('modalContent').replaceChildren();
 }
 /* RENDERER_SCRIPTS */
 return (async()=>{
  document.getElementById('loginPage').classList.add('hidden');
  document.getElementById('appPage').classList.remove('hidden');
  await window.ApexOps.load();
  const open=()=>document.querySelector('#assetJobProgress [data-op="part"]').click();
  const set=(element,value,event='input')=>{element.value=value;element.dispatchEvent(new Event(event,{bubbles:true}));};
  const option=name=>[...$('opsCatalogueResults').querySelectorAll('input')].find(input=>input.value===name);
  open();
  const palette=[];
  const geometry=[];
  const root=document.documentElement;
  root.classList.add('apex-v34');
  root.dataset.studioAccent='cobalt';
  const card=$('modalLayer').querySelector('.modal-card');
  for(const theme of ['light','dark']){
   root.dataset.theme=theme;
   root.dataset.apexDesign=theme==='dark'?'classic':'minimal';
   await new Promise(resolve=>setTimeout(resolve,300));
   palette.push({
    background:getComputedStyle(card).backgroundColor,
    paper:getComputedStyle(root).getPropertyValue('--ev-paper').trim(),
    panel:getComputedStyle(card).getPropertyValue('--parts-paper').trim()
   });
   geometry.push([card.getBoundingClientRect().width,getComputedStyle($('opsCatalogueForm').querySelector('.catalogue-grid')).display]);
  }
  $('opsPartCategory').querySelector('[data-category=Input]').click();
  const categoryWorks=!!option('Touchpad')&&!option('LCD panel');
  const existingBlocked=option('Keyboard').disabled;
  $('opsSuggestionsTab').click();
  const suggestionsWork=!!option('LCD panel')&&!!option('Touchpad')&&!option('Battery');
  option('LCD panel').click();
  $('opsCatalogueTab').click();
  $('opsPartCategory').firstElementChild.click();
  set($('opsPartSearch'),'trackpad');
  const aliasSearchWorks=!!option('Touchpad')&&!option('LCD panel');
  option('Touchpad').click();
  $('opsPartSelection').querySelector('[data-key="touchpad"] button').click();
  const removeWorks=!option('Touchpad').checked;
  set($('opsCustomPart'),'lcd  PANEL');
  $('opsQueueCustom').click();
  const selectedCountWorks=$('opsSelectedCount').textContent==='1';
  const selectedDuplicateBlocked=/already/.test($('opsPartMessage').textContent)&&$('opsPartSelection').children.length===1;
  set($('opsCustomPart'),'Adapter <test>');
  $('opsQueueCustom').click();
  const customEscaped=$('opsPartSelection').textContent.includes('Adapter <test>');
  set($('opsPartSelection').querySelector('[data-field="qty"]'),'2');
  set($('opsPartSelection').querySelector('[data-field="notes"]'),'Match connector');
  await $('opsCatalogueForm').onsubmit({preventDefault(){}});
  const partialSave=saved.length===1&&$('opsSaveParts').textContent==='Add 1 part'&&/retry/.test($('opsPartMessage').textContent);
  await $('opsCatalogueForm').onsubmit({preventDefault(){}});
  const closed=$('modalLayer').classList.contains('hidden');
  open();
  set($('opsPartSearch'),'lcd panel');
  const savedDuplicateBlocked=option('LCD panel').disabled;
  return {palette,geometry,categoryWorks,existingBlocked,suggestionsWork,aliasSearchWorks,removeWorks,selectedCountWorks,selectedDuplicateBlocked,customEscaped,partialSave,closed,savedDuplicateBlocked,saved};
 })();
}

app.whenReady().then(async()=>{
 const markup=readFileSync(path.join(renderer,'index-evolution.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const fixture=path.join(renderer,'.smart-parts-smoke-'+process.pid+'.html');
 const win=new BrowserWindow({show:false,width:1280,height:720,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 try{
  writeFileSync(fixture,markup);
  await win.loadFile(fixture);
  const scripts=['../part-requirements.js','../repair-work-type.js','refurb-ui.js'].map(file=>readFileSync(path.join(renderer,file),'utf8')).join('\n;\n');
  const run=runCatalogue.toString().replace('/* RENDERER_SCRIPTS */',()=>scripts);
  const {palette,geometry,saved,...checks}=await win.webContents.executeJavaScript('('+run+')()');
  for(const [check,passed] of Object.entries(checks))assert.equal(passed,true,check);
  assert.notEqual(palette[0].background,palette[1].background,JSON.stringify(palette));
  for(const [width,display] of geometry){assert.ok(width>=800,'Catalogue fits both columns');assert.equal(display,'grid');}
  assert.deepEqual(saved,[
   {type:'addPart',assetId:'DEMO-1',name:'LCD panel',qty:'2',notes:'Match connector'},
   {type:'addPart',assetId:'DEMO-1',name:'Adapter <test>',qty:'1',notes:''}
  ]);
  console.log('Smart Parts Catalogue Electron smoke passed');
 }finally{
  win.destroy();
  rmSync(fixture,{force:true});
 }
}).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
