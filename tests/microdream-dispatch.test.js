'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const md=require('../src/microdream-dispatch'),flow=require('../src/refurb-workflow');
const docs=require('../src/microdream-documents'),inventory=require('../src/inventory-workflow');
const part=(name,fitted=0)=>({id:name,name,qty:1,received:fitted,fitted});
function fixture(){
 const requirements={A:[part('Full respray')],B:[part('Lid respray'),part('Battery',1)],
  C:[part('Lid respray'),part('Battery')],D:[part('Battery')],E:[],F:[part('Lid respray',1)],
  G:[part('Keyboard + respray')]};
 const items=Object.keys(requirements).map((id,i)=>({id,model:'Latitude',manufacturer:'Dell',
  serial:'serial-'+id,pallet:'IR-'+(551+i%3),location:'Workshop',history:[]}));
 const operations=flow.init({jobs:Object.fromEntries(Object.entries(requirements).map(([id,parts])=>
  [id,{assetId:id,status:'Inspected',parts,qc:{'Hardware retest':true}}]))});
 return {items,operations,locations:['Workshop','Receiving']};
}
const confirm=(db,assetIds,reference='MD100241187-7')=>md.apply(db,{type:'confirmMicrodreamDispatch',reference,assetIds});
test('Mixed pallets exclude outstanding parts, completed respray and unknown work',()=>{
 const db=fixture(),before=structuredClone(db);
 assert.deepEqual(db.items.map(a=>md.excluded(db.operations,a)),['','','Replacement parts still outstanding',
  'No respray required','Refurbishment requirements unknown','Respray already complete','Replacement parts still outstanding']);
 assert.equal(confirm(db,['A','C']).ok,false);
 assert.equal(confirm(db,['A','A']).ok,false);
 assert.deepEqual(db,before);
 const sent=confirm(db,['A','B']);assert.equal(sent.ok,true,sent.error);
 assert.equal(confirm(db,['A'],'MD-2').ok,false);
 assert.deepEqual(db.items.slice(2),before.items.slice(2));
 assert.deepEqual(db.items.map(a=>a.pallet),before.items.map(a=>a.pallet));
 assert.deepEqual(db.items.slice(0,2).map(a=>a.location),['Microdream','Microdream']);
 const document=docs.forDispatch(sent.dispatch);
 assert.equal(document.total,2);assert.equal(document.jobRef,'MD100241187-7');
 assert.match(docs.markup(document),/Job Details \/ Delivery Note/);
 assert.match(docs.manifestMarkup(sent.dispatch),/serial-B/);
 assert.doesNotMatch(docs.manifestMarkup(sent.dispatch),/serial-C/);
});
test('Partial return and inspection preserve recorded origin, parts and QA',()=>{
 const db=fixture();let r=confirm(db,['A','B']);
 const snapshot=docs.forDispatch(r.dispatch);
 const action=(type,assetIds,more={})=>md.apply(db,{type,assetIds,dispatchId:r.dispatch.id,expectedUpdatedAt:r.dispatch.updatedAt,...more});
 r=action('returnMicrodreamAssets',['B'],{destination:'Receiving'});assert.equal(r.ok,true,r.error);
 assert.equal(r.dispatch.status,'Partially returned');
 const view=inventory.index(db.operations);
 assert.equal(view.get('A').resprayStatus,'Sent for Respray');
 assert.equal(view.get('B').resprayStatus,'Respray Returned');
 assert.equal(db.items[1].location,'Receiving');
 assert.equal(action('inspectMicrodreamAssets',['B']).ok,false);
 r=action('inspectMicrodreamAssets',['B'],{confirmChecked:true});assert.equal(r.ok,true,r.error);
 assert.equal(db.operations.jobs.B.parts[0].fitted,1);
 assert.deepEqual(db.operations.jobs.B.parts[1],part('Battery',1));
 assert.deepEqual(db.operations.jobs.B.qc,{'Hardware retest':true});
 r=action('returnMicrodreamAssets',['A']);assert.equal(r.ok,true,r.error);
 assert.equal(db.items[0].location,'Workshop');
 r=action('inspectMicrodreamAssets',['A'],{confirmChecked:true});assert.equal(r.ok,true,r.error);
 assert.equal(r.dispatch.status,'Completed');
 assert.deepEqual(docs.forDispatch(r.dispatch),snapshot);
 assert.equal(r.dispatch.events.length,5);
});

test('Reference saves eligible assets before dispatch and reopens edited paperwork after dispatch',()=>{
 const db=fixture(),reports=require('../src/microdream-reports');
 const save=(assetIds,previous)=>flow.apply(db.operations,db.items,{type:'saveResprayAssignment',referenceWorkspace:true,
  palletName:'REF:MD-TEST',reference:'MD-TEST',assetIds,expectedAssignmentId:previous?.id,expectedUpdatedAt:previous?.updatedAt});
 const created=save([]);assert.equal(created.ok,true,created.error);db.operations=created.workflow;
 assert.equal(save(['C'],created.assignment).ok,false);
 const added=save(['B','A'],created.assignment);assert.equal(added.ok,true,added.error);db.operations=added.workflow;
 const request={action:'create',referenceName:'MD-TEST'},first=reports.apply(db,request);
 assert.equal(first.ok,true,first.error);
 assert.equal(first.reports[0].document.total,2);
 const report=first.reports[0],edit=docs.editable(report.document);
 edit.rows[0].comment='Custom respray note';
 assert.equal(reports.apply(db,{action:'update',id:report.id,expectedRevision:1,edits:edit}).ok,true);
 assert.equal(md.apply(db,{type:'confirmMicrodreamDispatch',reference:'MD-TEST',assetIds:['B','A'],expectedAssignmentId:added.assignment.id,expectedUpdatedAt:'stale'}).ok,false);
 assert.equal(db.items[0].location,'Workshop');
 const sent=md.apply(db,{type:'confirmMicrodreamDispatch',reference:'MD-TEST',assetIds:['B','A'],expectedAssignmentId:added.assignment.id,expectedUpdatedAt:added.assignment.updatedAt});
 assert.equal(sent.ok,true,sent.error);
 const reopened=reports.apply(db,request);
 assert.equal(reopened.reports[0].id,report.id);
 assert.equal(reopened.reports[0].document.rows[0].comment,'Custom respray note');
});

test('Pallet Reference projects the active reference across restart and individual returns',()=>{
 const {palletReference}=require('../src/dispatch-status-v4116');
 const db=fixture();
 assert.equal(palletReference(db.items[0],db.operations),'');
 const sent=confirm(db,['A','B']);
 assert.equal(sent.ok,true,sent.error);
 const restarted=JSON.parse(JSON.stringify(db));
 const first=restarted.items[0],second=restarted.items[1];
 assert.equal(first.pallet,'IR-551');
 assert.equal(first.location,'Microdream');
 assert.equal(palletReference(first,restarted.operations),'MD100241187-7');
 const returned=md.apply(restarted,{type:'returnMicrodreamAssets',dispatchId:sent.dispatch.id,
  expectedUpdatedAt:sent.dispatch.updatedAt,assetIds:['A'],destination:'Receiving'});
 assert.equal(returned.ok,true,returned.error);
 assert.equal(first.pallet,'IR-551');
 assert.equal(first.location,'Receiving');
 assert.equal(palletReference(first,restarted.operations),'');
 assert.equal(palletReference(second,restarted.operations),'MD100241187-7');
 assert(first.history.some(event=>event.detail.includes('MD100241187-7')));
 assert.equal(palletReference({...first,location:'Microdream'},restarted.operations),'');
 const remaining=md.apply(restarted,{type:'returnMicrodreamAssets',dispatchId:sent.dispatch.id,
  expectedUpdatedAt:returned.dispatch.updatedAt,assetIds:['B']});
 assert.equal(remaining.ok,true,remaining.error);
 assert.equal(second.location,'Workshop');
 assert.equal(palletReference(second,restarted.operations),'');
});

test('Renaming a draft and a dispatched reference preserves membership and old return labels',()=>{
 const db=fixture();
 const draft=flow.apply(db.operations,db.items,{type:'saveResprayAssignment',referenceWorkspace:true,
  palletName:'REF:First',reference:'First',assetIds:['A']});
 db.operations=draft.workflow;
 const edited=md.apply(db,{type:'renameMicrodreamReference',assignmentId:draft.assignment.id,
  expectedUpdatedAt:draft.assignment.updatedAt,reference:'Second'});
 assert.equal(edited.ok,true,edited.error);
 assert.deepEqual(edited.assignment.assetIds,['A']);
 assert.equal(db.items[0].location,'Workshop');
 const {palletReference}=require('../src/dispatch-status-v4116');
 assert.equal(palletReference(db.items[0],draft.workflow),'First');
 assert.equal(palletReference(db.items[0],db.operations),'Second');
 const removed=flow.apply(db.operations,db.items,{type:'saveResprayAssignment',referenceWorkspace:true,
  palletName:'REF:Second',reference:'Second',assetIds:[],expectedAssignmentId:edited.assignment.id,
  expectedUpdatedAt:edited.assignment.updatedAt});
 assert.equal(removed.ok,true,removed.error);
 assert.equal(palletReference(db.items[0],removed.workflow),'');
 const sent=confirm(db,['A'],'Second');
 const renamed=md.apply(db,{type:'renameMicrodreamReference',dispatchId:sent.dispatch.id,
  expectedUpdatedAt:sent.dispatch.updatedAt,reference:'Third'});
 assert.equal(renamed.ok,true,renamed.error);
 for(const name of ['First','Second','Third'])assert(md.matchesReference(renamed.dispatch,name));
 assert.equal(db.items[0].pallet,'IR-551');
 assert.equal(require('../src/dispatch-status-v4116').palletReference(db.items[0],db.operations),'Third');
 assert.equal(confirm(db,['B'],'First').ok,false);
});

test('Undo restores the preparing batch, prior locations and paperwork and is blocked after a return',()=>{
 const db=fixture(),reports=require('../src/microdream-reports');
 const sent=confirm(db,['A','B']);
 assert.equal(sent.ok,true,sent.error);
 const request={action:'create',referenceName:sent.dispatch.reference};
 const originalReport=reports.apply(db,request).reports[0];
 const undo={type:'undoMicrodreamDispatch',dispatchId:sent.dispatch.id,expectedUpdatedAt:sent.dispatch.updatedAt};
 assert.equal(md.apply(db,{...undo,expectedUpdatedAt:'stale'}).ok,false);
 db.items[1].location='Receiving';
 assert.equal(md.apply(db,undo).ok,false);
 assert.equal(db.items[0].location,'Microdream');
 db.items[1].location='Microdream';
 const result=md.apply(db,undo);
 assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.assignment.assetIds,['A','B']);
 assert.deepEqual(db.items.slice(0,2).map(a=>[a.location,a.pallet]),[['Workshop','IR-551'],['Workshop','IR-552']]);
 assert.equal(db.operations.resprayPallets.length,0);
 assert.equal(reports.apply(db,request).reports[0].id,originalReport.id);
 const again=confirm(db,['A','B']);
 assert.equal(again.ok,true,again.error);
 assert(again.dispatch.events.some(e=>e.type==='undoMicrodreamDispatch'));
 const returned=md.apply(db,{type:'returnMicrodreamAssets',dispatchId:again.dispatch.id,expectedUpdatedAt:again.dispatch.updatedAt,assetIds:['A']});
 assert.equal(returned.ok,true,returned.error);
 assert.equal(md.apply(db,{type:'undoMicrodreamDispatch',dispatchId:again.dispatch.id,expectedUpdatedAt:returned.dispatch.updatedAt}).ok,false);
});
