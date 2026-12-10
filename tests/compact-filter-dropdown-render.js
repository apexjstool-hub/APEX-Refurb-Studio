'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../src/renderer');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const watchdog=setTimeout(()=>{console.error('Compact filters smoke test timed out');app.exit(1);},60000);
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1000,height:720,webPreferences:{contextIsolation:true,sandbox:true}});
 await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><html><body><section id="inventoryPage"><div class="section-panel-head"><div class="toolbar"></div></div><div class="apex-inventory-results"><span id="apexInventoryResults"></span><button id="apexInventoryReset">Clear</button></div><div id="selection-toolbar-inventory"><span class="inventory-selection-count"></span></div><div id="inventoryQuickFilters"></div><div id="inventoryActiveFilters"></div></section></body></html>'));
 const selection=read('inventory-selection.js'),workflow=read('inventory-workflow-ui.js');
 const grab=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);if(a<0||b<0)throw Error('Missing fixture source '+start);return source.slice(a,b);};
 const code=[
 "const $=id=>document.getElementById(id),html=String,items=[],toolbar=document.querySelector('.toolbar');let inventoryPageIndex=0;function render(){updateQuickFilters();}",
 "for(const id of ['locationFilter','gradeFilter','statusFilter','palletFilter','repairFilter','apexInventoryDensity']){const select=document.createElement('select');select.id=id;toolbar.appendChild(select);}",
 grab(workflow,' const statusGroups=',' function decorate(){'),
 grab(selection,' function closeMenus(){',' function update(kind){'),
 grab(selection,' function closeStatusDropdowns(',' function filterBadge(){'),
 "const style=document.createElement('style');style.textContent="+JSON.stringify(':root{--panel:#fff;--panel2:#f3f4f6;--text:#222;--line:#ddd;--muted:#666}'+read('inventory-selection.css'))+";document.head.appendChild(style);",
 `const assert=(v,m)=>{if(!v)throw Error(m);};setupFilters();$('inventoryFiltersButton').click();
 const menu=$('inventoryFiltersMenu'),parts=$('partsStatusFilterTrigger'),spray=$('resprayStatusFilterTrigger'),opts=$('partsStatusFilterOptions');
 assert(document.querySelectorAll('.inventory-status-trigger').length===4,'Missing dropdowns');
 assert([...document.querySelectorAll('.inventory-status-options')].every(o=>o.hidden),'Options initially expanded');
 const height=menu.getBoundingClientRect().height;parts.click();
 assert(opts.matches(':popover-open'),'Parts dropdown did not open');
 assert(Math.abs(menu.getBoundingClientRect().height-height)<1,'Opening dropdown expanded filter panel');
 const boxes=[...opts.querySelectorAll('input[type=checkbox]')];boxes[0].click();boxes[1].click();
 assert($('partsStatusFilter').value==='Parts Needed|Parts Ordered','Multi-select not retained');
 assert($('partsStatusFilterSummary').textContent==='2 selected','Count missing');
 spray.click();assert(opts.hidden&&$('resprayStatusFilterOptions').matches(':popover-open'),'Only one dropdown should open');
 parts.click();assert(boxes[0].checked&&boxes[1].checked,'Selections lost on reopening');
 opts.querySelector('.inventory-status-clear').click();assert(!$('partsStatusFilter').value&&$('partsStatusFilterSummary').textContent==='All statuses','Clear failed');
 closeMenus();assert(menu.hidden&&opts.hidden,'Closing parent left dropdown open');
 return true;`
 ];
 const script='(()=>{'+code.join('\n')+'})()';
 if(!await win.webContents.executeJavaScript(script))throw Error('Compact filter fixture failed');
 console.log('PASS: four compact dropdowns, no parent height increase, multi-select, selection counts, switching, clearing and close.');win.destroy();clearTimeout(watchdog);app.exit(0);
}).catch(error=>{console.error(error);clearTimeout(watchdog);app.exit(1);});
