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
test('A4 worksheet includes bulleted faults, comments and existing checks',()=>{
 const sheet=ctx.worksheetMarkup('TEST');
 const notes=sheet.split('COSMETIC / REFURB NOTES</h3>')[1].split('<h3>FINAL CHECKS')[0];
 assert.doesNotMatch(notes,/☐/);
 assert.match(notes,/<strong>Wi-Fi — FAIL<\/strong>/);
 assert.match(notes,/<strong>Battery — FAIL<\/strong> — Battery dead at 74%/);
 assert.equal(notes.match(/<li /g).length,6);
 assert.ok(sheet.includes('<td>☐</td>'));
 assert.equal(sheet.split('Low signal').length,2);assert.doesNotMatch(sheet,/Audio|Webcam|<test>/);
 for(const value of ['&lt;test','Check hinges','Keep original cover','Lid','☐ Retest'])assert.ok(sheet.includes(value));
});
test('existing note markers and blank lines do not duplicate bullets',()=>{
 const asset=ctx.item();
 asset.refurbishment={cosmeticIssues:'• Lid scratch\r\n\r\n☐ Light wear',notes:'- Inspect hinge'};
 const sheet=ctx.worksheetMarkup('TEST');
 for(const line of ['Lid scratch','Light wear','Inspect hinge'])assert.ok(sheet.includes('>'+line+'</li>'));
 assert.equal(sheet.match(/<li /g).length,9);
});
