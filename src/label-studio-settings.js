'use strict';
const fs=require('node:fs'),path=require('node:path'),labels=require('./custom-labels');

const wideFile=file=>file+'.wide-stock.json';
const wide=template=>template.designerVersion===2&&template.size==='75x35';
const readJson=(file,fallback)=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fallback;
function writeJson(file,value){
 fs.writeFileSync(file+'.tmp',JSON.stringify(value,null,2),{mode:0o600});
 fs.renameSync(file+'.tmp',file);
}
function read(file){
 const raw=readJson(file,{});
 const extra=readJson(wideFile(file),[]);
 const base=labels.settings(raw);
 const templates=labels.settings({templates:[...base.templates,...extra]}).templates;
 return {...base,templates,revision:Number(raw.revision)||0,lastQa:raw.lastQa?labels.qa(raw.lastQa):null};
}
function save(file,input){
 const current=read(file);
 if(input.expectedRevision!==current.revision)throw Error('Label settings changed. Reopen Labels & Printing before saving.');
 const next={...labels.settings(input),lastQa:Object.prototype.hasOwnProperty.call(input,'lastQa')?(input.lastQa===null?null:labels.qa(input.lastQa)):current.lastQa,revision:current.revision+1};
 fs.mkdirSync(path.dirname(file),{recursive:true});
 // The rollback build reads the original file. Keep wider stock designs alongside it.
 const previousWide=current.templates.filter(wide),nextWide=next.templates.filter(wide);
 if(!previousWide.length&&!nextWide.length){writeJson(file,next);return next;}
 writeJson(wideFile(file),nextWide);
 try{writeJson(file,{...next,templates:next.templates.filter(t=>!wide(t))});}
 catch(error){writeJson(wideFile(file),previousWide);throw error;}
 return next;
}
module.exports={read,save};
