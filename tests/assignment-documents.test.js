'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),docs=require('../src/assignment-documents');
const data={locations:['LT PARTS'],pallets:[{name:'PALLET-0001',label:'Refurb batch',createdAt:'2026-10-14T10:00:00Z'}],items:[{id:'00001',pallet:'PALLET-0001',location:'Unassigned',model:'HP EliteBook',serial:'001234',ram:'16 GB',storage:'512 GB'},{id:'2',location:'LT PARTS',pallet:''},{id:'3',pallet:'PALLET-0001',deletedAt:'2026-01-01'},{id:'4',pallet:'PALLET-0002',location:'LT PARTS'}]};
test('Manifest uses only current active pallet members and recorded metadata',()=>{
 const before=JSON.stringify(data),meta=docs.select(data,'pallet','pallet-0001');assert.equal(meta.assets.length,1);assert.equal(meta.assets[0].id,'00001');const html=docs.manifestDocument(meta,'2026-10-14T11:00:00Z');assert.match(html,/00001/);assert.match(html,/001234/);assert.match(html,/Refurb batch/);assert.match(html,/14 Oct 2026/);assert.equal(JSON.stringify(data),before);assert.equal(docs.select(data,'location','LT PARTS').assets.length,1);
});
test('Thermal label geometry preserves integer printer dots and refuses dense names',()=>{
 for(const name of ['PALLET-0001','LT PARTS']){const geometry=docs.barcodeGeometry(name,'2x1',203);assert(geometry.dots>=1);assert.match(docs.labelDocument({...data.pallets[0],name,kind:'pallet'}),/@page\{size:50.8mm 25.4mm/);}
 assert.throws(()=>docs.barcodeGeometry('X'.repeat(80),'2x1',203),/too long/);assert.throws(()=>docs.barcodeGeometry('PALLET-0001','other',203),/Invalid/);
});
test('Empty pallets, missing dates and HTML text are handled literally',()=>{
 const empty={kind:'pallet',name:'PALLET-0002',label:'<script>bad</script>',assets:[]};assert.match(docs.manifestDocument(empty),/This pallet is empty/);assert.match(docs.manifestDocument(empty),/&lt;script&gt;/);assert.match(docs.labelDocument(empty),/Created: Not recorded/);assert.throws(()=>docs.select(data,'pallet','missing'),/no longer exists/);
});

test('Location labels omit creation text while pallet labels retain recorded dates',()=>{
 for(const createdAt of ['', '2026-10-14T10:00:00Z']){
  const markup=docs.labelDocument({kind:'location',name:'LT PARTS',createdAt});
  assert.match(markup,/LT PARTS/);assert.doesNotMatch(markup,/class="label-date"|Created:|Not recorded/);
 }
 assert.match(docs.labelDocument({...data.pallets[0],kind:'pallet'}),/Created: 14 Oct 2026/);
});

test('A4 pallet barcode uses a scannable Code128 SVG on one portrait sheet',()=>{
 const meta=docs.select(data,'pallet','PALLET-0001');
 const html=docs.a4BarcodeDocument(meta);
 assert.match(html,/@page\{size:A4 portrait;margin:0\}/);
 assert.match(html,/width:210mm;height:297mm/);
 assert.match(html,/class="barcode"/);
 assert.match(html,/PALLET-0001/);
 assert.match(html,/Refurb batch/);
 assert.match(html,/Created: 14 Oct 2026/);
 assert.match(html,/<svg[^>]*viewBox=/);
 assert.doesNotMatch(html,/asset-table|<table/);
 assert.throws(()=>docs.a4BarcodeDocument({...meta,kind:'location'}),/pallets only/);
});
test('A4 pallet barcode escapes user-controlled display strings',()=>{
 const html=docs.a4BarcodeDocument({kind:'pallet',name:'PALLET-0001',label:'<img src=x onerror=alert(1)>',createdAt:''});
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(html,/<img src=x/);
});

test('Microdream thermal QR encodes the saved reference',()=>{
 const zxing=require('@zxing/library');
 const reference='MD100241187-7';
 const meta=docs.select({resprayPallets:[{id:'shipment',dispatchVersion:2,reference,manifest:[{assetId:'A'}]}]},'microdream','shipment');
 for(const [size,pageSize,qrSize] of [['2x1','50.8mm 25.4mm',20],['4x2','101.6mm 50.8mm',36],['a4','210mm 297mm',110]]){
  const html=docs.microdreamLabelDocument(meta,size);
  assert(html.includes('@page{size:'+pageSize+';'));
  assert(html.includes('svg{width:'+qrSize+'mm'));
 assert.match(html,/MD100241187-7/);
 const modules=Number(html.match(/viewBox="0 0 (\d+) \d+"/)[1]);
 const scale=5,width=modules*scale,pixels=new Uint8ClampedArray(width*width).fill(255);
 for(const [,x,y] of html.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1"\/>/g)){
  const offset=Number(y)*scale*width+Number(x)*scale;
  for(let row=0;row<scale;row++)pixels.fill(0,offset+row*width,offset+row*width+scale);
 }
 const bitmap=new zxing.BinaryBitmap(new zxing.HybridBinarizer(new zxing.RGBLuminanceSource(pixels,width,width)));
 assert.equal(new zxing.QRCodeReader().decode(bitmap).getText(),'APEX-MD:'+reference);
 }
 assert.throws(()=>docs.select({},'microdream','shipment'),/not found/i);
});

test('Microdream return printing sends a horizontal Zebra form and a separate A4 job',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),jobs=[];
 class PrintWindow {
  webContents={
   setWindowOpenHandler(){},
   async executeJavaScript(){},
   print(options,callback){jobs.push(options);callback(true);}
  };
  async loadURL(){}
  isDestroyed(){return false;}
  destroy(){}
 }
 const file=require.resolve('../src/assignment-output');
 const module={exports:{}};
 const localRequire=require('node:module').createRequire(file);
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module,require:name=>name==='electron'?{BrowserWindow:PrintWindow}:name==='./label-output'?{
  printerOptions:()=>({landscape:true,pageSize:{width:25400,height:50800}})
 }:localRequire(name)});
 const parent={webContents:{getPrintersAsync:async()=>[{name:'Zebra'},{name:'A4 printer'}]}};
 const workflow={resprayPallets:[{id:'dispatch',reference:'MD100241187-9',dispatchVersion:2,manifest:[]}]};
 const input={kind:'microdream',name:'dispatch',document:'barcode',mode:'silent'};
 assert.equal((await module.exports.output({...input,size:'2x1',deviceName:'Zebra'},parent,workflow)).ok,true);
 assert.equal((await module.exports.output({...input,size:'a4',deviceName:'A4 printer'},parent,workflow)).ok,true);
 assert.equal((await module.exports.output({...input,size:'2x1',deviceName:'Missing'},parent,workflow)).ok,false);
 assert.deepEqual(JSON.parse(JSON.stringify(jobs.map(({deviceName,pageSize,landscape,silent})=>({deviceName,pageSize,landscape,silent})))),[
  {deviceName:'Zebra',pageSize:{width:50800,height:25400},landscape:false,silent:true},
  {deviceName:'A4 printer',pageSize:'A4',landscape:false,silent:true}
 ]);
});
