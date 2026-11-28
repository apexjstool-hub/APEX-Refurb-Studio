'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),model=require('../src/pallet-optimise');
const pallets=[{name:'A',storageLocation:'Workshop'},{name:'B',storageLocation:'Workshop'}];
const assets=[{id:'1',pallet:'A',location:'Workshop'},{id:'2',pallet:'B',location:'Workshop'}];
const wf=new Map(assets.map(a=>[a.id,{key:'order'}]));
test('only recommend compatible pallets with explicit capacity',()=>{assert.equal(model.analyse(pallets,assets,wf,{}).suggestions.length,0);assert.equal(model.analyse(pallets,assets,wf,{A:2,B:2}).suggestions.length,1);assert.equal(model.analyse(pallets,assets,wf,{A:1,B:1}).suggestions.length,0);assert.equal(model.analyse(pallets,assets,new Map(),{A:2,B:2}).suggestions.length,0);});
test('archived assets and microdream pallets are excluded from consolidation',()=>{assert.equal(model.analyse(pallets,assets.map(a=>({...a,location:'Completed QA'})),wf,{A:2,B:2}).suggestions.length,0);assert.equal(model.analyse(pallets.map(p=>({...p,storageLocation:'Microdream'})),assets,wf,{A:2,B:2}).suggestions.length,0);});
test('capacity validation and QA review',()=>{assert.equal(model.capacity(''),null);assert.equal(model.capacity(-1),null);assert.equal(model.capacity('50'),50);assert.equal(model.analyse(pallets,assets,new Map([['1',{key:'qc'}]]),{}).qa.length,1);});
