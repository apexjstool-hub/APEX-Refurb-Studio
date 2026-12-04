'use strict';
const {BrowserWindow,dialog}=require('electron'),path=require('node:path'),fs=require('node:fs');
const {withDeadline,printWithDeadline,createOutputGate}=require('./label-print-recovery');
const outputGate=createOutputGate();
const sizes={'2x1':[50.8,25.4],'50x25':[50,25],'50x30':[50,30],'60x40':[60,40],'40x30':[40,30],'80x30':[80,30],'75x35':[75,35]};
function sanitise(input){
 if(!input||!sizes[input.size]||!['asset','assetDevice','refurb','custom','qa'].includes(input.type)||![203,300,600].includes(input.dpi))throw Error('Invalid label settings.');
 const normalise=raw=>{const record={};for(const [key,max] of Object.entries({id:80,manufacturer:90,model:140,serial:90,processor:140,ram:70,storage:140,condition:90,pallet:80}))record[key]=String(raw?.[key]??'').trim().slice(0,max);
 if(!record.id&&input.type!=='qa')throw Error('Asset ID is required.');if(input.type==='assetDevice'&&!record.model)throw Error('Device model is required for Asset Labels.');return record;};
 const records=Array.isArray(input.records)?input.records:[input.record];if(!records.length||records.length>300)throw Error('Select between 1 and 300 devices for labels.');
 if(input.type==='custom'&&input.template?.designerVersion===2&&(input.template.size!==input.size||Number(input.template.dpi)!==input.dpi))throw Error('The design paper size and DPI must match the print settings.');
 const assetOptions=input.type==='assetDevice'?(()=>{
  const allowed=['serial','processor','ram','storage','condition'],raw=input.assetOptions||{};
  const fields=Array.isArray(raw.fields)?[...new Set(raw.fields.filter(x=>allowed.includes(x)))]:[];
  return {fields:fields.slice(0,5),barcodeHeight:['small','medium','large'].includes(raw.barcodeHeight)?raw.barcodeHeight:'medium',align:raw.align==='left'?'left':'center',detailSize:['compact','normal','large'].includes(raw.detailSize)?raw.detailSize:'normal'};
 })():null;
 const cleaned=records.map(normalise);return {record:cleaned[0],...(cleaned.length>1?{records:cleaned}:{}),size:input.size,type:input.type,dpi:input.dpi,preview:false,...(input.type==='custom'?{template:require('./custom-labels').template(input.template)}:{}),...(input.type==='qa'?{qa:require('./custom-labels').qa(input.qa)}:{}),...(assetOptions?{assetOptions}:{})};
}
async function renderLabelDocument(input,parent,job){
 const payload=sanitise(input),[w,h]=sizes[payload.size];
 const window=new BrowserWindow({show:false,width:600,height:400,...(parent&&!parent.isDestroyed()?{parent}:{}),webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,backgroundThrottling:false}});
 if(job){job.cleanup=()=>{if(!window.isDestroyed())window.destroy();};if(job.cancelled){job.cleanup();throw Error('Label output cancelled.');}}
 window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 try{
  await withDeadline(window.loadFile(path.join(__dirname,'renderer/asset-label-page.html'),{query:{label:JSON.stringify(payload)}}),20000,'Label document did not load. Please retry.');
  const error=await withDeadline(window.webContents.executeJavaScript('(async()=>{if(!window.apexLabelReady)throw Error("Label renderer not ready.");await window.apexLabelReady;return window.apexLabelError||null;})()'),20000,'Label preparation timed out. Please retry.');
  if(error)throw Error(error);
  return {window,payload,w,h};
 }catch(error){if(!window.isDestroyed())window.destroy();throw error;}
}
function pdfOptions(w,h){return {pageSize:{width:Math.min(w,h)/25.4,height:Math.max(w,h)/25.4},preferCSSPageSize:true,printBackground:true,landscape:w>h,scale:1,margins:{top:0,bottom:0,left:0,right:0}};}
function printerOptions(w,h,dpi){return {silent:false,pageSize:{width:Math.min(w,h)*1000,height:Math.max(w,h)*1000},landscape:w>h,scaleFactor:100,margins:{marginType:'none'},printBackground:true,copies:1,dpi:{horizontal:dpi,vertical:dpi}};}
function outputLabel(input,parent,mode){return outputGate.run(job=>performOutput(input,parent,mode,job));}
async function performOutput(input,parent,mode,job){
 let rendered;
 try{
  rendered=await renderLabelDocument(input,parent,job);if(job.cancelled)return {ok:false,cancelled:true};const {window,w,h,payload}=rendered;
  // Own the native dialog with a visible, focused print document, not a hidden child.
  window.setTitle('APEX Label Output — close to cancel');window.show();window.focus();
  const closed=new Promise(resolve=>window.once('closed',()=>resolve({ok:false,cancelled:true})));
  if(mode==='pdf'){
   const selected=await Promise.race([closed,withDeadline(dialog.showSaveDialog(window,{title:'Save label PDF ('+w+' × '+h+' mm)',defaultPath:'APEX-'+(payload.records?payload.records.length+'-labels':payload.record.id.replace(/[^a-zA-Z0-9_-]/g,'_'))+'-'+payload.type+'.pdf',filters:[{name:'PDF label',extensions:['pdf']}]}),180000,'Save dialog timed out. Please retry.')]);
   if(job.cancelled||selected.cancelled||selected.canceled||!selected.filePath)return {ok:false,cancelled:true};
   const pdf=await withDeadline(window.webContents.printToPDF(pdfOptions(w,h)),30000,'PDF preparation timed out. Please retry.');await fs.promises.writeFile(selected.filePath,pdf);return {ok:true};
  }
  return await Promise.race([closed,printWithDeadline(window.webContents,printerOptions(w,h,payload.dpi),180000)]);
 }catch(error){return {ok:false,error:error.message};}
 finally{if(rendered&&!rendered.window.isDestroyed())rendered.window.destroy();}
}
module.exports={renderLabelDocument,pdfOptions,printerOptions,outputLabel,sanitise,recoverLabelOutput:()=>outputGate.recover()};


