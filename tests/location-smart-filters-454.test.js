'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'../src/renderer/',p),'utf8');
test('grouped filters use OR within a group and AND across groups',()=>{
 const source=read('inventory-workflow-ui.js');
 const block=source.slice(source.indexOf(' const statusGroups='),source.indexOf(' function decorate(){'));
 const nodes={},toolbar={appendChild:n=>nodes[n.id]=n},document={createElement:()=>({addEventListener(){}})};
 const context={toolbar,document,window:{},$:id=>nodes[id]};
 vm.createContext(context);vm.runInContext(block+';globalThis.matches=matchesGroups;',context);
 const sample={partsStatus:'Parts Fitted',resprayStatus:'Sent for Respray',key:'respray-sent'};
 assert.equal(context.matches(sample),true);
 nodes.partsStatusFilter.value='Parts Fitted|Parts Ordered';
 nodes.resprayStatusFilter.value='Sent for Respray';
 assert.equal(context.matches(sample),true);
 assert.equal(context.matches({...sample,partsStatus:'Parts Needed'}),false);
 assert.equal(context.matches({...sample,resprayStatus:'Awaiting Respray'}),false);
 nodes.resprayStatusFilter.value='Respray Complete';
 assert.equal(context.matches({...sample,resprayStatus:'Respray Completed'}),true);
});
test('group controls survive toolbar relocation and clear-all includes them',()=>{
 const ui=read('inventory-selection.js'),reset=read('apex-inventory-v4.js');
 assert.ok(ui.includes('field.appendChild(stateInput)'));
 assert.ok(ui.includes('group.options.filter'));
 assert.ok(reset.includes('ApexStatusFilterGroups'));
});
async function rename({mode='cloud',fail=false,name='New room'}={}){
 const source=read('app.js');
 const reserved=source.slice(source.indexOf('const reservedDeviceLocation='),source.indexOf('function renderSupplementalPages(){'));
 const body=source.slice(source.indexOf('function renameDeviceLocation(name){'),source.indexOf('function confirmDeleteLocation(name){'));
 const submit={},cancel={},error={},form={elements:{name:{value:name,select(){}}},querySelector:()=>submit};
 const calls=[],items=[{id:'A1',location:'Old room',pallet:'IR-551',updatedAt:'1'}];
 const context={items,syncMode:mode,$:id=>({renameDeviceLocationForm:form,renameDeviceLocationError:error,renameDeviceLocationCancel:cancel}[id]),html:String,showModal(){},closeModal(){},notify(){},refresh:async()=>{},summarizeLocations:()=>[{location:'Old room'}],api:{
 addLocation:async n=>{calls.push(['add',n]);return {ok:true}},
 bulkSetAssetLocation:async p=>{calls.push(['batch',p]);return {ok:!fail,error:'Conflict'}},
 deleteLocation:async(n,d)=>{calls.push(['delete',n,d]);return {ok:true}}
 }};
 vm.createContext(context);vm.runInContext(reserved+body+";renameDeviceLocation('Old room');",context);
 await form.onsubmit({preventDefault(){}});
 return {calls,error};
}
test('cloud rename transfers existing assets with expected pallet before removing old name',async()=>{
 const {calls}=await rename();
 assert.equal(calls[0][0],'add');assert.equal(calls[1][0],'batch');
 assert.equal(calls[1][1].expectedAssignments[0].pallet,'IR-551');
 assert.equal(calls[2][0],'delete');assert.equal(calls[2][2],'');
});
test('cloud failure does not delete original location',async()=>{
 const {calls,error}=await rename({fail:true});assert.equal(calls.length,2);assert.match(error.textContent,/not confirmed/);
});
test('local rename uses existing transfer API and reserved destinations are rejected',async()=>{
 const {calls}=await rename({mode:'local'});assert.equal(calls[1][0],'delete');assert.equal(calls[1][2],'New room');
 const invalid=await rename({name:'Completed QA'});assert.equal(invalid.calls.length,0);
});
