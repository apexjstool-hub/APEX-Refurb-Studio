'use strict';
const {app,BrowserWindow,ipcMain}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),output=require('../src/label-output'),store=require('../src/label-studio-settings');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{const folder=fs.mkdtempSync(path.join(os.tmpdir(),'apex-custom-labels-'));let win,rendered;try{
 const renderer=path.resolve(__dirname,'../src/renderer'),file=path.join(folder,'settings.json'),record={id:'APEX-10001',manufacturer:'Dell',model:'Latitude 5420',serial:'ABC123456',condition:'Good',pallet:'Pallet 1'},qa={technician:'Alex Morgan',serial:'',createdDate:'2026-10-19'};
 fs.mkdirSync('qa-print',{recursive:true});
 for(const size of ['2x1','50x25','50x30','60x40','40x30','80x30']){
  rendered=await output.renderLabelDocument({type:'qa',record:{id:'QA'},qa,size,dpi:203});const pdf=await rendered.window.webContents.printToPDF(output.pdfOptions(rendered.w,rendered.h));assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
  const media=pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)/);assert(Math.abs(Number(media[1])-rendered.w*72/25.4)<1&&Math.abs(Number(media[2])-rendered.h*72/25.4)<1);if(size==='2x1')fs.writeFileSync('qa-print/qa-sticker-2x1.pdf',pdf);rendered.window.destroy();rendered=null;
 }
 for(const code of ['qr','barcode','none'])for(const dpi of [203,300,600]){
  rendered=await output.renderLabelDocument({type:'custom',records:[record,{...record,id:'APEX-10002'},{...record,id:'APEX-10003'}],template:{heading:'APEX ASSET',name:'QA test',fields:['id','model','serial'],code},size:'2x1',dpi});const pdf=await rendered.window.webContents.printToPDF(output.pdfOptions(50.8,25.4));assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,3);rendered.window.destroy();rendered=null;
 }
 rendered=await output.renderLabelDocument({type:'qa',records:[{id:'QA'},{id:'QA'},{id:'QA'}],qa,size:'2x1',dpi:203});const batch=await rendered.window.webContents.printToPDF(output.pdfOptions(50.8,25.4));assert.equal((batch.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,3);rendered.window.destroy();rendered=null;
 win=new BrowserWindow({show:false,width:850,height:500,webPreferences:{contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});win.setContentSize(800,400);await win.loadFile(path.join(renderer,'asset-label-page.html'),{query:{label:JSON.stringify({type:'qa',record:{id:'QA'},qa,size:'2x1',dpi:203,preview:true})}});await win.webContents.executeJavaScript('window.apexLabelReady');fs.writeFileSync('qa-print/qa-sticker-preview.png',(await win.webContents.capturePage()).toPNG());win.destroy();win=null;
 const index=fs.readFileSync(path.join(renderer,'index.html'),'utf8');assert(index.includes('LABELS &amp; PRINTING')&&index.includes('data-page="labelStudio"'));
 const links=[...index.matchAll(/<link[^>]+href="([^"]+\.css)"[^>]*>/g)].map(m=>'<link rel="stylesheet" href="'+pathToFileURL(path.join(renderer,m[1])).href+'">').join('');
 fs.writeFileSync(path.join(folder,'index.html'),'<!doctype html><html class="apex-v34" data-theme="light"><head><meta charset="utf-8">'+links+'</head><body><main style="padding:24px"><section id="labelStudioPage"><div id="customLabelStudioContent"></div></section><section id="qaStickersPage"><div id="qaStickerStudioContent"></div></section></main><div id="qaTestModal"></div></body></html>');
 let printInput=null;ipcMain.handle('labels:settings',(_e,c)=>{try{return {ok:true,settings:c.action==='save'?store.save(file,c):store.read(file)};}catch(e){return {ok:false,error:e.message};}});ipcMain.handle('labels:print',(_e,c)=>{printInput=c;return {ok:true};});
 fs.writeFileSync(path.join(folder,'preload.js'),"const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('labelTest',{labelStudioSettings:c=>ipcRenderer.invoke('labels:settings',c),printAssetLabel:c=>ipcRenderer.invoke('labels:print',c),saveLabelPdf:c=>ipcRenderer.invoke('labels:print',c)});");
 win=new BrowserWindow({show:false,width:1440,height:1000,webPreferences:{preload:path.join(folder,'preload.js'),contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});await win.loadFile(path.join(folder,'index.html'));
 await win.webContents.executeJavaScript("var $=id=>document.getElementById(id),api=window.labelTest,items="+JSON.stringify([record])+",currentPage='qaStickers';function notify(){};function showModal(t,e,c){$('qaTestModal').innerHTML='<div class=modal-card>'+c+'</div>'};function closeModal(){$('qaTestModal').innerHTML=''};function setPage(page){currentPage=page;$('labelStudioPage').hidden=page!=='labelStudio';$('qaStickersPage').hidden=page!=='qaStickers';return true};window.ApexPreviewBase="+JSON.stringify(pathToFileURL(renderer+path.sep).href)+';void 0;');
 for(const name of ['delete-controls.js','asset-label-barcode.js','asset-label-qr.js','asset-label-print.js'])await win.webContents.executeJavaScript(fs.readFileSync(path.join(renderer,name),'utf8'));await win.webContents.executeJavaScript(fs.readFileSync(path.join(renderer,'../label-designer.js'),'utf8'));await win.webContents.executeJavaScript(fs.readFileSync(path.join(renderer,'label-designer-ui.js'),'utf8'));await win.webContents.executeJavaScript(fs.readFileSync(path.join(renderer,'../custom-labels.js'),'utf8'));await win.webContents.executeJavaScript(fs.readFileSync(path.join(renderer,'label-studio.js'),'utf8')+";ApexLabelStudio.open('qaStickers');void 0;");
 const execute=async code=>{
  const wrapped='(()=>{try{return {value:eval('+JSON.stringify(code)+')}}catch(e){return {error:e.stack}}})()';
  const result=await win.webContents.executeJavaScript(wrapped);
  if(result.error)throw Error(code+'\n'+result.error);
  return result.value;
 };
 async function wait(expression){for(let i=0;i<100;i++){if(await execute(expression))return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+expression);}
 await wait("!!$('qaTechnician')");assert(await execute("$('qaManageTechnicians').click();$('qaTechnicianDialog').open"));assert(await execute("$('qaPrint').disabled"));
 await execute("$('qaNewTechnician').value='Alex Morgan';$('qaAddTechnician').click();void 0;");await wait("$('qaTechnician').value==='Alex Morgan'");await execute("$('qaCloseTechnicians').click();void 0;");await execute("$('qaCreate').click();void 0;");await wait("!$('qaPrint').disabled");assert.equal(store.read(file).lastQa.technician,'Alex Morgan');const frozenDate=store.read(file).lastQa.createdDate;
 await execute("$('qaCopies').value='3';$('qaPrint').click();void 0;");for(let i=0;i<50&&!printInput;i++)await new Promise(r=>setTimeout(r,30));assert.equal(printInput.records.length,3);assert.equal(printInput.qa.createdDate,frozenDate);
 await execute("$('qaSerial').value='CHANGED';$('qaSerial').dispatchEvent(new Event('input'));void 0;");assert(await execute("$('qaPrint').disabled"));
 await execute("ApexLabelStudio.open('labelStudio');void 0;");await wait("!!$('lsSaveTemplate')");await execute("$('lsName').value='Workshop QR';$('lsSaveTemplate').click();void 0;");await wait("$('lsSaveStatus').textContent.includes('Design saved')");assert.equal(store.read(file).templates[0].name,'Workshop QR');
 await execute("document.querySelector('[data-ls-asset]').click();void 0;");await wait("!$('lsPrint').disabled");
 await execute("ApexLabelStudio.open('qaStickers');void 0;");await wait("!!$('qaTechnician')&&$('qaTechnician').value==='Alex Morgan'&&!$('qaPrint').disabled");await wait("$('qaPreview').contentDocument?.querySelector('.qa-date')?.textContent==="+JSON.stringify(frozenDate.split('-').reverse().join('/')));
 fs.writeFileSync('qa-print/qa-sticker-studio.png',(await win.webContents.capturePage()).toPNG());
 const beforeReset=store.read(file);
 await execute("$('qaNewTechnician').value='Unsaved name';$('qaSerial').value='UNSAVED-SERIAL';$('qaCopies').value='9';$('qaResetBlank').click();void 0;");
 await wait("$('qaCreateStatus').textContent.includes('reset to blank')&&!$('qaResetBlank').disabled");
 assert(await execute("$('qaTechnician').value===''&&$('qaNewTechnician').value===''&&$('qaSerial').value===''&&$('qaCopies').value==='1'&&$('qaPrint').disabled&&$('qaPdf').disabled&&!!$('qaPreview').srcdoc"));
 const afterReset=store.read(file);assert.equal(afterReset.lastQa,null);assert.deepEqual(afterReset.technicians,beforeReset.technicians);assert.deepEqual(afterReset.templates,beforeReset.templates);
 await execute("ApexLabelStudio.open('labelStudio');void 0;");await wait("!!$('lsSaveTemplate')");
 await execute("ApexLabelStudio.open('qaStickers');void 0;");await wait("!!$('qaResetBlank')&&!!$('qaPreview').srcdoc");
 assert(await execute("$('qaTechnician').value===''&&$('qaSerial').value===''&&$('qaPrint').disabled"));
 await execute("$('qaTechnician').value='Alex Morgan';$('qaTechnician').dispatchEvent(new Event('change'));void 0;");
 assert(await execute("$('qaPrint').disabled"));
 await execute("$('qaCreate').click();void 0;");await wait("!$('qaPrint').disabled");assert(store.read(file).lastQa?.createdDate);
 // Saved names can be deleted through the app's standard bin confirmation.
 await execute("$('qaNewTechnician').value='Jordan Lee';$('qaAddTechnician').click();void 0;");await wait("$('qaTechnician').value==='Jordan Lee'&&!$('qaAddTechnician').disabled");
 await execute("$('qaTechnician').value='Alex Morgan';$('qaTechnician').dispatchEvent(new Event('change'));$('qaCreate').click();void 0;");await wait("!$('qaPrint').disabled");
 const beforeDelete=store.read(file);assert.deepEqual(beforeDelete.technicians,['Alex Morgan','Jordan Lee']);
 assert(await execute("!$('qaDeleteTechnician').disabled&&!!$('qaDeleteTechnician').querySelector('svg')"));
 await execute("$('qaDeleteTechnician').click();void 0;");
 assert(await execute("$('qaTestModal').textContent.includes('Alex Morgan')&&!!$('qaConfirmDeleteName').querySelector('svg')"));
 await execute("$('qaCancelDeleteName').click();void 0;");assert.deepEqual(store.read(file),beforeDelete);
 await execute("$('qaDeleteTechnician').click();$('qaConfirmDeleteName').click();void 0;");await wait("$('qaCreateStatus').textContent.includes('name deleted')&&!$('qaResetBlank').disabled");
 const afterDelete=store.read(file);assert.deepEqual(afterDelete.technicians,['Jordan Lee']);assert.deepEqual(afterDelete.templates,beforeDelete.templates);assert.equal(afterDelete.lastQa,null);
 assert(await execute("$('qaTechnician').value===''&&$('qaDeleteTechnician').disabled&&$('qaPrint').disabled&&$('qaPdf').disabled&&!Array.from($('qaTechnician').options).some(o=>o.value==='Alex Morgan')"));
 await execute("ApexLabelStudio.open('labelStudio');void 0;");await wait("!!$('lsSaveTemplate')");await execute("ApexLabelStudio.open('qaStickers');void 0;");await wait("!!$('qaTechnician')&&!!$('qaPreview').srcdoc");
 assert(await execute("!Array.from($('qaTechnician').options).some(o=>o.value==='Alex Morgan')&&Array.from($('qaTechnician').options).some(o=>o.value==='Jordan Lee')"));
 await execute("$('qaTechnician').value='Jordan Lee';$('qaTechnician').dispatchEvent(new Event('change'));$('qaCreate').click();void 0;");await wait("!$('qaPrint').disabled");assert.equal(store.read(file).lastQa.technician,'Jordan Lee');
 // Saved QR/barcode design names can be removed without losing the open canvas.
 await execute("ApexLabelStudio.open('labelStudio');void 0;");await wait("!!$('lsDeleteTemplate')&&!$('lsDeleteTemplate').disabled");
 const beforeDesignDelete=store.read(file),canvasBefore=await execute("$('ldPaper').innerHTML");
 await execute("$('lsDeleteTemplate').click();void 0;");assert(await execute("$('qaTestModal').textContent.includes('Workshop QR')&&!!$('lsConfirmDeleteTemplate').querySelector('svg')"));
 await execute("$('lsCancelDeleteTemplate').click();void 0;");assert.deepEqual(store.read(file),beforeDesignDelete);
 await execute("$('lsDeleteTemplate').click();$('lsConfirmDeleteTemplate').click();void 0;");await wait("$('lsSaveStatus').textContent.includes('Saved design deleted')");
 assert.equal(store.read(file).templates.length,0);assert.deepEqual(store.read(file).technicians,beforeDesignDelete.technicians);assert.deepEqual(store.read(file).lastQa,beforeDesignDelete.lastQa);
 assert.equal(await execute("$('ldPaper').innerHTML"),canvasBefore);assert(await execute("$('lsTemplate').value===''&&$('lsDeleteTemplate').disabled"));
 await execute("ApexLabelStudio.open('qaStickers');void 0;");await wait("!!$('qaTechnician')&&$('qaTechnician').value==='Jordan Lee'");await execute("ApexLabelStudio.open('labelStudio');void 0;");await wait("!!$('lsTemplate')&&$('lsTemplate').options.length===1");
 console.log('PASS: QA and custom labels print at exact physical sizes with one label per page; batch counts, technician persistence, saved templates, frozen QA date, bin confirmation/cancellation and persistent technician-name deletion verified.');win.destroy();app.exit(0);
 }catch(e){console.error(e);if(win&&!win.isDestroyed())win.destroy();if(rendered&&!rendered.window.isDestroyed())rendered.window.destroy();app.exit(1);}finally{fs.rmSync(folder,{recursive:true,force:true});}});

