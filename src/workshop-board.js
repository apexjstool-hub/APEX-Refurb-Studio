'use strict';
(function(root,factory){const m=factory();if(typeof module==='object'&&module.exports)module.exports=m;else root.ApexWorkshopBoard=m;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const lanes=[['order','Needs ordering'],['delivery','Parts ordered'],['fit','Ready to fit / repair'],['respray','Respray'],['qc','Awaiting QC'],['hold','On hold'],['review','Needs review']];
 function group(rows){const result=lanes.map(([key,label])=>({key,label,rows:[]}));for(const row of rows||[]){if(!row?.job||!row.asset||row.asset.deletedAt||row.job.status==='Completed')continue;let key=row.summary?.key;if(key==='respray-sent'||key==='respray-returned')key='respray';if(row.job.status==='On Hold')key='hold';(result.find(l=>l.key===key)||result.at(-1)).rows.push(row);}return result;}
 function progress(s){return s?.required>0?Math.max(0,Math.min(100,Math.round(100*(Number(s.fitted)||0)/s.required))):null;}
 return Object.freeze({group,progress});
});
