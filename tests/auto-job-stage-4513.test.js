'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../src/refurb-workflow');
function setup(names=[]){
 const assets=[{id:'A'}],state=W.init(),job=W.ensure(state,'A',assets);
 job.status='Awaiting Parts';
 job.parts=names.map(name=>({id:name,name,qty:1,received:0,fitted:0}));
 const run=cmd=>{const result=W.apply(state,assets,{assetId:'A',...cmd});assert.ok(result.ok,result.error);return result.workflow.jobs.A.status;};
 const fit=partId=>run({type:'confirmPartFitted',partId,expectedQty:1,expectedFitted:0,expectedReceived:0,qty:1});
 const qc=(check,passed=true)=>run({type:'qc',check,passed});
 return {state,job,run,fit,qc};
}
test('parts then respray then final QC, including reopening',()=>{
 const {fit,job,qc,run}=setup(['Battery','Fan','Lid respray']);
 assert.equal(fit('Battery'),'Awaiting Parts');
 assert.equal(fit('Fan'),'Awaiting Respray');
 job.parts[2].received=1;
 assert.equal(run({type:'fitPart',partId:'Lid respray',cosmeticEvent:'check',expectedReceived:1,expectedFitted:0,qty:1}),'Awaiting QC');
 assert.deepEqual(W.QC.map(k=>qc(k)),['Awaiting QC','Awaiting QC','Awaiting QC','Completed']);
 assert.equal(qc(W.QC[0],false),'Awaiting QC');
});
test('no respray and no parts cases',()=>{
 assert.equal(setup(['Battery']).fit('Battery'),'Awaiting QC');
 const {qc,job}=setup();W.QC.forEach(k=>qc(k));assert.equal(job.status,'Completed');
});
test('QC cannot skip work or override a hold',()=>{
 const {qc,job,fit}=setup(['Fan']);W.QC.forEach(k=>qc(k));assert.equal(job.status,'Awaiting Parts');
 assert.equal(fit('Fan'),'Completed');
 job.status='On Hold';assert.equal(qc(W.QC[0]),'On Hold');
});
test('Microdream inspection advances only after final respray task',()=>{
 const {job,state}=setup(['Lid respray','Base respray']);
 const check=p=>W.completeDispatchedRespray(state,job,p,'A',new Date().toISOString(),'tester');
 check(job.parts[0]);assert.equal(job.status,'Awaiting Respray');
 check(job.parts[1]);assert.equal(job.status,'Awaiting QC');
});

test('partial quantities and received-only respray stay open',()=>{
 const {job,run}=setup(['Battery','Respray']);
 job.parts[0].qty=2;
 assert.equal(run({type:'confirmPartFitted',partId:'Battery',expectedQty:2,expectedReceived:0,expectedFitted:0,qty:1}),'Awaiting Parts');
 job.parts[1].received=1;
 assert.equal(run({type:'confirmPartFitted',partId:'Battery',expectedQty:2,expectedReceived:1,expectedFitted:1,qty:1}),'Awaiting Respray');
});
