'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const app=fs.readFileSync('src/renderer/app.js','utf8'),main=fs.readFileSync('src/main.js','utf8');
test('notification poll does not consume inventory signature or editor revisions',async()=>{
 const code=main.slice(main.indexOf(" const backgroundRefresh=route.startsWith"),main.indexOf('function arrivalWorkspace'));
 const ctx={route:'/v1/items?arrival=1',lastCloudIdentity:'test|user',cloudSession:{url:'test',userId:'user'},lastCloudInventorySignature:'old',cloudReadAllAssets:async()=>({ok:true,rows:[{payload:{id:'NEW'},revision:1}]}),core:{normalize:x=>x}};
 const result=await vm.runInNewContext('(async()=>{'+code+')()',ctx);
 assert.equal(result.items[0].id,'NEW');assert.equal(ctx.lastCloudInventorySignature,'old');
});
test('new diagnostic notification refreshes open inventory without clicking or losing edits',async()=>{
 let handler,modal=true,calls=0,renders=0;
 const timers=[];
 const ctx={syncBusy:false,dirty:false,currentPage:'inventory',syncMode:'cloud',window:{},core:{normalize:x=>x},
  $:id=>({classList:{contains:()=>id==='modalLayer'&&!modal}}),
  setTimeout:fn=>timers.push(fn),setPage:()=>assert.fail('unexpected navigation'),
  api:{onInventoryArrived:fn=>handler=fn,list:async hint=>{calls++;assert.equal(hint,undefined);return calls===1?{ok:false}:{ok:true,mode:'cloud',items:[{id:'NEW'}]};}},
  render:()=>renders++,updateConnection(){},updateAssetPalletReference(){}};
 vm.runInNewContext(app.slice(app.indexOf('async function refresh('),app.indexOf('function showModal('))+app.slice(app.indexOf('let arrivalTimer='),app.indexOf("$('globalSearch').onkeydown")),ctx);
 handler({open:false});handler({open:false});assert.equal(timers.length,1);
 await timers.shift()();modal=false;ctx.syncBusy=true;await timers.shift()();
 ctx.syncBusy=false;ctx.currentPage='asset';ctx.dirty=true;await timers.shift()();assert.equal(calls,0);
 ctx.dirty=false;await timers.shift()();await timers.shift()();
 assert.equal(ctx.items[0].id,'NEW');assert.equal(renders,1);assert.equal(timers.length,0);
});
