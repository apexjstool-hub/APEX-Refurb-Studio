'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {select,verify}=require('../src/pallet-asset-labels');
const items=[{id:'10',pallet:'IR-551',model:'Latitude 5420'},{id:'2',pallet:' ir-551 ',model:'ThinkPad',location:'Completed QA'},{id:'3',pallet:'IR-552',model:'ProBook'},{id:'4',pallet:'IR-551',model:'Deleted',deletedAt:'2026-01-01'}];
test('pallet batch includes every assigned non-deleted asset regardless of case or QA location',()=>{
 const result=select(items,['IR-551']);assert.equal(result.ok,true);assert.deepEqual(result.records.map(a=>a.id),['2','10']);
 assert.deepEqual(select(items,['IR-551','IR-552','ir-551']).records.map(a=>a.id),['2','3','10']);
 assert.equal(select(items,['unknown']).ok,false);
});
test('preview membership must match at output; new or moved assets require renewed preview',()=>{
 assert.equal(verify(items,['IR-551'],['2','10']).ok,true);
 assert.equal(verify(items,['IR-551'],['2']).ok,false);
 assert.equal(verify(items,['IR-551'],['2','10','3']).ok,false);
 assert.equal(verify([...items,{id:'5',pallet:'IR-551',model:'New'}],['IR-551'],['2','10']).ok,false);
 assert.equal(select([{id:'1',pallet:'X',model:''}],['X']).ok,false);
 assert.equal(select(Array.from({length:301},(_,i)=>({id:String(i),pallet:'X',model:'M'})),['X']).ok,false);
});
test('all pallet entry points use the shared preview and backend validates membership',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8');
 assert.match(read('renderer/inventory-selection.js'),/palletAssets\(\[\.\.\.selected\.pallet\]\)/);
 assert.match(read('renderer/container-inventory.js'),/palletAssets\(\[context\.name\]\)/);
 assert.match(read('renderer/pallet-locations.js'),/palletAssets\(\[b\.dataset\.plAssetLabels\]\)/);
 assert.match(read('renderer/selection-previews.js'),/palletNames:palletBatch\.names/);
 assert.match(read('main.js'),/require\('\.\/pallet-asset-labels'\)\.verify/);
});
