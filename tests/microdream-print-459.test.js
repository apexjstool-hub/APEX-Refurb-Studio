'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {draftManifest}=require('../src/microdream-dispatch');
const docs=require('../src/microdream-documents'),labels=require('../src/assignment-documents');
test('Pre-dispatch documents preserve assignments and inventory',()=>{
 const state={resprayAssignments:[{id:'draft',reference:'MD100241187',palletName:'REF:MD100241187',assetIds:['A1']}],resprayPallets:[],jobs:{A1:{parts:[{name:'Respray lid',qty:1,fitted:0}]}}};
 const items=[{id:'A1',model:'T480',serial:'SER1',pallet:'P12',location:'Workshop'}];
 const before=structuredClone({state,items});
 const draft=draftManifest(state,items,'draft');
 assert.equal(docs.forDispatch(draft).total,1);
 assert.match(docs.manifestMarkup(draft),/SER1.*P12.*Respray lid/);
 for(const size of ['2x1','a4']){
  const meta=labels.select({printDraft:draft},'microdream','draft');
  assert.match(labels.microdreamLabelDocument(meta,size),/MD100241187/);
 }
 assert.throws(()=>draftManifest(state,[],'draft'));
 assert.throws(()=>draftManifest(state,items,'missing'));
 assert.deepEqual({state,items},before);
});
