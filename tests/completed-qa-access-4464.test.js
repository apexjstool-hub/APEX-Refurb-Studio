'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=p=>fs.readFileSync(require('node:path').join(__dirname,'../src/renderer',p),'utf8');
test('detail lookup resolves active and archived assets without changing active inventory',()=>{
 const active={id:'A1'},archived={id:'QA1',location:'Completed QA',diagnosticTests:{keyboard:{status:'pass'}}},deleted={id:'QA2',deletedAt:'2026-01-01'};
 const items=[active],window={ApexCompletedQAArchive:{assets:[archived,deleted]}};
 const code=source('app.js').split('function findAssetForDetails(id){')[1].split("function openAsset(id=''){")[0];
 const ctx={items,window};vm.createContext(ctx);vm.runInContext('function findAssetForDetails(id){'+code,ctx);
 assert.equal(ctx.findAssetForDetails(' qa1 '),archived);assert.equal(ctx.findAssetForDetails('A1'),active);assert.equal(ctx.findAssetForDetails('QA2'),undefined);assert.equal(ctx.findAssetForDetails(''),undefined);assert.equal(items.length,1);assert.equal(archived.location,'Completed QA');
});
test('QA overview buttons use archive-checked workspace route; detail, history and print share lookup',()=>{
 assert.match(source('completed-qa-ui.js'),/data-qa-open/);
 assert.match(source('completed-qa-ui.js'),/openNew\('asset',id\)/);
 assert.match(source('workspace-tabs-v2.js'),/!findAssetForDetails\(code\)/);
 assert.match(source('app.js'),/stored=findAssetForDetails\(code\)/);
 assert.match(source('v3-ui.js'),/asset=findAssetForDetails\(activeAssetId\)/);
 assert.match(source('asset-label-print.js'),/record=findAssetForDetails\(assetId\)/);
});
