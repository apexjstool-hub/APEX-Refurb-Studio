'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const D=require('../src/label-designer');
const source=fs.readFileSync(path.join(__dirname,'../src/renderer/label-designer-ui.js'),'utf8');
const encoders={ApexAssetBarcode:{code128Svg:()=>'<svg viewBox="0 0 100 30"><rect width="100" height="30"/></svg>'},ApexAssetLabelQR:{}};
test('barcode width and bar height percentages save in normalized designs and old templates default to 100%',()=>{
 const t=D.preset('barcode');
 const e=t.elements[0];
 assert.equal(e.barcodeWidthPct,100);
 assert.equal(e.barcodeHeightPct,100);
 e.barcodeWidthPct=75;e.barcodeHeightPct=50;e.fontSize=9;
 const saved=D.normalise(t);
 assert.equal(saved.elements[0].barcodeWidthPct,75);
 assert.equal(saved.elements[0].barcodeHeightPct,50);
 assert.equal(saved.elements[0].fontSize,9);
 const legacy=D.preset('barcode');delete legacy.elements[0].barcodeWidthPct;delete legacy.elements[0].barcodeHeightPct;
 assert.equal(D.normalise(legacy).elements[0].barcodeWidthPct,100);
 assert.equal(D.normalise(legacy).elements[0].barcodeHeightPct,100);
});
test('barcode bar sizes change without scaling the caption font or caption reserve',()=>{
 const e={...D.preset('barcode').elements[0],w:45,h:15,fontSize:9,value:'123456'};
 const full=D.geometry(e,{},203,encoders);
 const reduced=D.geometry({...e,barcodeWidthPct:60,barcodeHeightPct:50},{},203,encoders);
 assert(reduced.width<full.width);
 assert(reduced.height<full.height);
 assert.equal(reduced.human,full.human);
 assert.equal(e.fontSize,9);
 const html=D.markup({...D.preset('barcode'),elements:[{...e,barcodeWidthPct:60,barcodeHeightPct:50}]},{},203,encoders);
 assert.match(html,/class="ld-human">123456/);
});
test('barcode sizing controls are specific to barcode selection and caption remains a separate font field',()=>{
 assert(source.includes('Barcode width (% of box)'));
 assert(source.includes('Bar height (% of available space)'));
 assert(source.includes('data-ld-prop="barcodeWidthPct"'));
 assert(source.includes('data-ld-prop="barcodeHeightPct"'));
 assert(source.includes("e.type==='barcode'?'Caption text size':'Font size'"));
});
test('invalid barcode percentages are rejected to keep print layout predictable',()=>{
 const e=D.preset('barcode').elements[0];
 for(const pct of [-1,0,101,NaN])assert.throws(()=>D.normalise({...D.preset('barcode'),elements:[{...e,barcodeWidthPct:pct}]}));
});

test('Back Market saved labels reopen at the exact dimensions saved',()=>{
 const t=D.preset('text-barcode');
 t.name='Back Market';
 Object.assign(t.elements[1],{x:9,w:31,h:11,barcodeWidthPct:85,barcodeHeightPct:60});
 const saved=D.normalise(t);
 assert.deepEqual(D.fromLegacy(saved),saved);
 assert(source.includes('id="ldPrintedBarcodeSize"'));
 assert(source.includes("coordinates(['w','h'])"));
});

test('compact Back Market Code 128 reads back the original value with full quiet zones',()=>{
 require('../src/renderer/asset-label-barcode');
 const {BinaryBitmap,Code128Reader,HybridBinarizer,RGBLuminanceSource}=require('@zxing/library');
 for(const payload of ['123456789012','1234567890123','BM123456789012ab']){
  const e={...D.preset('barcode').elements[0],value:payload};
  const normal=D.geometry(e,{},203);
  const compact=D.geometry(e,{},203,globalThis,true);
  assert(compact.dots>normal.dots);
  const modules=Number(compact.svg.match(/viewBox="0 0 (\d+)/)[1]);
  const width=modules*compact.dots,height=40;
  const pixels=new Uint8ClampedArray(width*height).fill(255);
  for(const [,x,w] of compact.svg.matchAll(/<rect x="(\d+)" y="0" width="(\d+)"/g)){
   assert(+x>=12&&+x+ +w<=modules-12);
   for(let row=0;row<height;row++)pixels.fill(0,row*width+x*compact.dots,row*width+(+x+ +w)*compact.dots);
  }
  assert.equal(new Code128Reader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels,width,height)))).getText(),payload);
 }
});

test('75 mm stock fits a two-dot SKU while leaving an adjacent element in place',()=>{
 require('../src/renderer/asset-label-barcode');
 const design=D.preset('barcode','75x35');
 design.name='Back Market SKU';
 const barcode=design.elements[0];
 Object.assign(barcode,{x:8,y:2,w:40,h:12,value:'HP-L-70-99-8-512-6'});
 const text={...D.element('text',75,35,'caption'),x:4,y:20,w:62,h:6,value:'Caption'};
 design.elements.push(text);
 const fitted=D.fitBarcode(design,barcode.id);
 assert.deepEqual(fitted.elements[1],text);
 assert.equal(fitted.elements[0].w,73.5);
 assert.equal(D.geometry(fitted.elements[0],{},203,globalThis,true).dots,2);
 const busy={...design,elements:[barcode,{...text,x:10,y:5,h:6}]};
 assert.throws(()=>D.fitBarcode(busy,barcode.id),/Move the barcode clear/);
});

test('wider designs survive without exposing unknown stock to the 4.4.93 settings reader',()=>{
 const os=require('node:os'),store=require('../src/label-studio-settings');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'apex-label-rollback-'));
 try{
  const file=path.join(temp,'labels.json');
  const wide={id:'wide',...D.preset('barcode','75x35')},narrow={id:'standard',...D.preset('barcode')};
  store.save(file,{templates:[wide,narrow],expectedRevision:0});
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).templates,[narrow]);
  assert.deepEqual(store.read(file).templates,[narrow,wide]);
  store.save(file,{templates:[wide],expectedRevision:1});
  assert.deepEqual(store.read(file).templates,[wide]);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('width steps change the actual barcode by one whole printer dot per module',()=>{
 require('../src/renderer/asset-label-barcode');
 const design=D.preset('barcode','75x35');
 design.name='Back Market SKU';
 const barcode=design.elements[0];
 Object.assign(barcode,{x:8,w:44,value:'HP-L-70-99-8-512-6'});
 let steps=D.barcodeWidthSteps(design,barcode.id,{},globalThis);
 assert.equal(steps.current.dots,1);
 assert.equal(steps.narrower,null);
 assert(steps.wider);
 Object.assign(barcode,steps.wider);
 steps=D.barcodeWidthSteps(design,barcode.id,{},globalThis);
 assert.equal(steps.current.dots,2);
 assert.equal(steps.wider,null);
 assert(steps.narrower);
 Object.assign(barcode,steps.narrower);
 assert.equal(D.barcodeWidthSteps(design,barcode.id,{},globalThis).current.dots,1);
});
