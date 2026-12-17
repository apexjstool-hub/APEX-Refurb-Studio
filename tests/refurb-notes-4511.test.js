'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const app=fs.readFileSync('src/renderer/app.js','utf8'),ui=fs.readFileSync('src/renderer/refurb-ui.js','utf8');
const asset={id:'TEST',refurbNotes:'Low signal\nBattery dead at 74%\nKeep original cover',diagnosticTests:{wifi:'fail',bluetooth:{status:'fail',comment:'Low signal'},battery:{status:'fail',comment:'Battery dead at 74%'},audio:'pass',camera:'unsupported',keyboard:{status:'fail',comment:'<test>'}}};
const ctx={item:()=>asset,ops:{jobs:{TEST:{parts:[{name:'Lid',qty:1}],notes:'Check hinges'}}},checks:['Retest'],deviceName:()=> 'Demo',esc:s=>String(s).replaceAll('<','&lt;'),window:{ApexAssetLabelQR:{qrCodeSvg:()=>'',makePayload:()=>''},ApexReportBarcode:{inline:()=>''}}};
vm.runInNewContext(app.slice(app.indexOf('const APEX_TEST_LABELS='),app.indexOf('function renderImportedTests'))+ui.slice(ui.indexOf('function worksheetMarkup'),ui.indexOf('let printCleanup')),ctx);
test('faults and manual notes survive editor round trips without duplicates',()=>{
 const view=ctx.refurbNoteView(asset);
 assert.match(view.text,/Wi-Fi — FAIL/);assert.match(view.text,/Bluetooth — FAIL — Low signal/);
 assert.equal(view.text.split('Low signal').length,2);
 assert.equal(view.saved(view.text),asset.refurbNotes);
 assert.equal(view.saved(view.text+'\nNew note'),asset.refurbNotes+'\nNew note');
 assert.equal(ctx.refurbNoteView({...asset,diagnosticTests:{wifi:'pass'}}).text,asset.refurbNotes);
 assert.equal(ctx.refurbNoteView({...asset,refurbNotes:''}).saved(ctx.refurbNoteView({...asset,refurbNotes:''}).text),'');
});
test('A4 worksheet includes fault checkboxes, comments and existing checks',()=>{
 const sheet=ctx.worksheetMarkup('TEST');
 assert.match(sheet,/☐ Wi-Fi — FAIL/);assert.match(sheet,/☐ Battery — FAIL — Battery dead at 74%/);
 assert.equal(sheet.split('Low signal').length,2);assert.doesNotMatch(sheet,/Audio|Webcam|<test>/);
 for(const value of ['&lt;test','Check hinges','Keep original cover','Lid','☐ Retest'])assert.ok(sheet.includes(value));
});