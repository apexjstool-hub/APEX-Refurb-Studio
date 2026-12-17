'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const app=fs.readFileSync('src/renderer/app.js','utf8'),ui=fs.readFileSync('src/renderer/refurb-ui.js','utf8');
const asset={id:'TEST',refurbNotes:'Low signal\nBattery dead at 74%\nKeep original cover',diagnosticTests:{wifi:'fail',bluetooth:{status:'fail',comment:'Low signal'},battery:{status:'fail',comment:'Battery dead at 74%'},audio:'pass',camera:'unsupported',keyboard:{status:'fail',comment:'<test>'}}};
const ctx={item:()=>asset,ops:{jobs:{TEST:{parts:[{name:'Lid',qty:1}],notes:'Check hinges'}}},checks:['Retest'],deviceName:()=> 'Demo',esc:s=>String(s).replaceAll('<','&lt;'),window:{ApexAssetLabelQR:{qrCodeSvg:()=>'',makePayload:()=>''},ApexReportBarcode:{inline:()=>''}}};
vm.runInNewContext(app.slice(app.indexOf('const APEX_TEST_LABELS='),app.indexOf('function renderImportedTests'))+ui.slice(ui.indexOf('function worksheetMarkup'),ui.indexOf('let printCleanup')),ctx);
const {app:electronApp,BrowserWindow}=require('electron');
electronApp.whenReady().then(async()=>{
 asset.diagnosticTests.bluetooth.comment='Low signal. Check the antenna and retest with a second device before replacing the wireless card.';
 const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,nodeIntegration:false}});
 await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<style>body{width:85mm;font:14px Arial}</style>'+ctx.worksheetMarkup('TEST')));
 const ok=await win.webContents.executeJavaScript(`(()=>{
  const lines=[...document.querySelectorAll('.ops-sheet-note li')];
  return lines.length>0&&lines.every(e=>getComputedStyle(e).listStyleType==='disc'&&e.scrollWidth<=e.clientWidth)&&lines.some(e=>e.clientHeight>30);
 })()`);
 assert.ok(ok);
 const pdf=await win.webContents.printToPDF({pageSize:'A4'});
 assert.equal(pdf.subarray(0,4).toString(),'%PDF');
 electronApp.exit(0);
}).catch(e=>{console.error(e);electronApp.exit(1);});
