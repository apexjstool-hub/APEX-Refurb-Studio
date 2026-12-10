'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const auto=require('../src/auto-text-formatting');
test('hardware auto formatting is on by default and preserves protected fields',()=>{
 const input={id:'abc-1',manufacturer:'hewlett packard',model:'HP PROBOOK 440 G8',processor:'intel core i5 1135g7',ram:'16gb ddr4',storage:'512gb nvme ssd',serial:'case-Sensitive',notes:'usb-c intermittent .',refurbNotes:'abc  def',pallet:'IR-551',location:'Repair',status:'Processed',parts:[{name:'LCD'}]};
 const before=JSON.stringify(input),out=auto.format(input);
 assert.deepEqual(out,{...input,manufacturer:'HP',model:'HP ProBook 440 G8',processor:'Intel Core i5-1135G7',ram:'16 GB DDR4',storage:'512 GB NVME SSD'});
 assert.equal(JSON.stringify(input),before);assert.deepEqual(auto.format(out),out);
});
test('disabled preferences and selective opt-in work on supplied fields only',()=>{
 const partial={location:'LT Respray',pallet:'IR-551',status:'Processed'};
 assert.deepEqual(auto.format(partial),partial);
 const input={ram:'8gb',serial:'ab0-01',notes:'screen scratched . needs checking'};
 assert.deepEqual(auto.format(input,{enabled:false}),input);
 assert.deepEqual(auto.format(input,{enabled:true,hardware:false,serial:true,notes:true}),{ram:'8gb',serial:'AB0-01',notes:'Screen scratched. Needs checking'});
 assert.deepEqual(auto.format({refurbNotes:'',ram:null}),{refurbNotes:'',ram:null});
});
test('preferences persist separately without touching inventory',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'apex-autoformat-'));
 try{const file=path.join(dir,'auto-text-formatting.json'),db=path.join(dir,'inventory-db.json');fs.writeFileSync(db,'{"items":[]}');assert.deepEqual(auto.read(file),auto.defaults);
 const prefs={enabled:false,hardware:true,serial:true,notes:false};assert.deepEqual(auto.save(file,prefs),prefs);assert.deepEqual(auto.read(file),prefs);assert.equal(fs.readFileSync(db,'utf8'),'{"items":[]}');
 fs.writeFileSync(file,'invalid');assert.equal(auto.read(file).enabled,false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('normal add and update IPC format before routing to local, cloud or hub; manual review retained',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8');
 const main=read('main.js'),preload=read('preload.js'),ui=read('renderer/smart-data-cleaner-ui.js');
 assert.match(main,/data=formatAssetWrite\(data\);const result=await inventoryCall/);
 assert.match(main,/patch=formatAssetWrite\(patch\);return inventoryCall/);
 assert.match(main,/inventory:autoFormattingSettings/);
 assert.match(preload,/autoFormattingSettings:input/);
 assert.match(ui,/button\.onclick=open/);
 assert.match(ui,/apexAutoFormatEnabled/);
});
