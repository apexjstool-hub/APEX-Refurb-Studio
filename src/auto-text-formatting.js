'use strict';
const fs=require('node:fs'),path=require('node:path'),cleaner=require('./smart-data-cleaner');
const defaults=Object.freeze({enabled:true,hardware:true,serial:false,notes:false});
function normalise(raw){const input=raw&&typeof raw==='object'?raw:{};return Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,typeof input[k]==='boolean'?input[k]:v]));}
function read(file){try{return normalise(JSON.parse(fs.readFileSync(file,'utf8')));}catch(error){return error.code==='ENOENT'?{...defaults}:{...defaults,enabled:false};}}
function save(file,input){const next=normalise(input);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(next,null,2),{mode:0o600});fs.renameSync(file+'.tmp',file);return next;}
function format(data,preferences=defaults){
 if(!data||typeof data!=='object'||Array.isArray(data))return data;
 const opts=normalise(preferences);if(!opts.enabled)return data;
 // Only fields explicitly supplied by the caller are eligible. Do not clean
 // an entire existing record during a location, workflow or other partial update.
 const {patch}=cleaner.plan({...data,id:'format-only'},{hardware:opts.hardware,serial:opts.serial,notes:opts.notes});
 return {...data,...patch};
}
module.exports={defaults,normalise,read,save,format};
