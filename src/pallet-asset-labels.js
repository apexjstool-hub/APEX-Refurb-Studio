'use strict';
// One label per current, non-deleted asset, regardless of workflow stage or page filters.
const key=v=>String(v??'').trim().toLowerCase();
function select(items,names){
 if(!Array.isArray(names)||!names.length||names.length>300||names.some(n=>typeof n!=='string'||!key(n)||n.length>80))return {ok:false,error:'Select valid pallet names.'};
 const wanted=new Set(names.map(key)),unique=new Map();
 for(const a of items||[]){if(a&&!a.deletedAt&&key(a.id)&&wanted.has(key(a.pallet)))unique.set(key(a.id),a);}
 const records=[...unique.values()].sort((a,b)=>String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
 if(!records.length)return {ok:false,error:'No assets are assigned to the selected pallets.'};
 if(records.length>300)return {ok:false,error:'This selection contains '+records.length+' assets. The current printer batch limit is 300 labels. Select fewer pallets or print smaller asset batches.'};
 if(records.some(a=>!String(a.model||'').trim()))return {ok:false,error:'Save the device model for asset '+records.find(a=>!String(a.model||'').trim()).id+' before printing pallet asset labels.'};
 return {ok:true,records};
}
function verify(items,names,ids){
 const result=select(items,names);if(!result.ok)return result;
 const requested=new Set((Array.isArray(ids)?ids:[]).map(key));
 if(requested.size!==result.records.length||result.records.some(a=>!requested.has(key(a.id))))return {ok:false,error:'Pallet contents changed since preview. Close this preview and reopen pallet asset labels to review the updated list.'};
 return result;
}
module.exports={select,verify};
