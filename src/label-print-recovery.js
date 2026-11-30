'use strict';
function withDeadline(promise,ms,message){
 let timer;
 return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
function printWithDeadline(contents,options,ms){
 const task=new Promise(resolve=>contents.print(options,(success,reason)=>{
  if(success)resolve({ok:true});
  else if(!reason||/cancel/i.test(reason))resolve({ok:false,cancelled:true});
  else resolve({ok:false,error:String(reason)});
 }));
 return withDeadline(task,ms,'Printer did not respond. Close any printer dialog and check the Windows print queue before retrying, to avoid duplicate stickers.');
}
// Single native label output across all label screens. A cancelled job is never retried automatically.
function createOutputGate(){
 let active=null;
 function run(task){
  if(active)return Promise.resolve({ok:false,error:'Another label output is open. Finish it or use Recover printing.'});
  let stop;const cancelled=new Promise(resolve=>{stop=resolve;});
  const job={cancelled:false,cleanup:null};active=job;
  job.cancel=()=>{if(job.cancelled)return;job.cancelled=true;try{job.cleanup?.();}catch{}stop({ok:false,cancelled:true,recovered:true});};
  const work=Promise.resolve().then(()=>job.cancelled?{ok:false,cancelled:true}:task(job));
  return Promise.race([work,cancelled]).catch(e=>({ok:false,error:e.message})).finally(()=>{if(active===job)active=null;});
 }
 function recover(){if(!active)return {ok:true,recovered:false};active.cancel();return {ok:true,recovered:true};}
 return {run,recover};
}
module.exports={withDeadline,printWithDeadline,createOutputGate};
