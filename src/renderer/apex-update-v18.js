(() => {
 'use strict';
 const el=id=>document.getElementById(id), api=window.apexInventory;
 const check=el('apexUpdateCheck'),download=el('apexUpdateDownload'),install=el('apexUpdateInstall');
 if(!check||!api?.updateStatus)return;
 const panel=el('apexUpdateCentre');
 const info=document.createElement('div');info.className='apex-update-studio';info.innerHTML='<div class="apex-up-version-grid"><div><small>Installed version</small><strong id="apexUpCurrent">—</strong></div><div><small>Available version</small><strong id="apexUpAvailable">—</strong></div></div><div id="apexUpProgressWrap" hidden><div class="apex-up-progress-label"><strong id="apexUpPercent">0%</strong><span id="apexUpSpeed"></span></div><progress id="apexUpProgress" max="100" value="0" aria-label="Update download progress"></progress></div><details id="apexUpNotesWrap" hidden><summary>Release notes</summary><p id="apexUpNotes"></p></details><div id="apexUpSuccess" class="apex-up-success" hidden role="status"></div>';panel.querySelector('.apex-cloud-head').after(info);
 if(api.openLabelStudioRollback){
  const rollback=document.createElement('details');
  rollback.className='apex-update-studio';
  rollback.innerHTML='<summary>Roll back to APEX 4.4.93</summary><p class="section-note">Download the previous Windows installer. Close APEX before running it. Designs saved on 75 × 35 mm stock are available again when you return to 4.4.94 or later.</p><button type="button" class="secondary">Download 4.4.93 installer</button>';
  panel.append(rollback);
  const button=rollback.querySelector('button');
  button.onclick=async()=>{
   button.disabled=true;
   try{
    if(!await window.apexEnsureSettingsUnlocked())return;
    const result=await api.openLabelStudioRollback();
    if(!result.ok)el('apexUpdateMessage').textContent=result.error;
   }catch{el('apexUpdateMessage').textContent='Could not open the 4.4.93 installer download.';}
   finally{button.disabled=false;}
  };
 }
 const labels={idle:'Idle',unsupported:'Installer required',checking:'Checking…',current:'Up to date',available:'Update available',downloading:'Downloading…',ready:'Ready to install',installing:'Applying update…', 'starting-installer':'Preparing update…',error:'Check failed'};
 function draw(s){if(!s||s.ok===false)return;const percent=Math.min(100,Math.max(0,Number(s.progress)||0));el('apexUpCurrent').textContent=s.currentVersion||'—';el('apexUpAvailable').textContent=s.availableVersion||'—';el('apexUpProgressWrap').hidden=!['downloading','ready','installing'].includes(s.state);el('apexUpProgress').value=percent;el('apexUpPercent').textContent=percent+'%';const speed=Number(s.bytesPerSecond)||0,remaining=Number(s.total)-Number(s.transferred);el('apexUpSpeed').textContent=s.state==='downloading'&&speed>0?(speed/1048576).toFixed(1)+' MB/s'+(remaining>0?' · about '+Math.ceil(remaining/speed)+' s remaining':''):s.state==='ready'?'Verified and ready':'';const notes=typeof s.releases==='string'?s.releases:Array.isArray(s.releases)?s.releases.map(n=>String(n.note||'')).join('\n'):'';el('apexUpNotes').textContent=notes;el('apexUpNotesWrap').hidden=!notes;const success=el('apexUpSuccess');success.hidden=!s.installedNotice;success.textContent=s.installedNotice?'Successfully updated from '+s.installedNotice.from+' to '+s.installedNotice.version+'.':'';check.disabled=['checking','downloading','installing'].includes(s.state);el('apexUpdateBadge').textContent=labels[s.state]||s.state;download.disabled=s.state!=='available';install.disabled=s.state!=='ready';
  const msg={unsupported:'Portable EXE updating is not enabled yet. Install the NSIS version for public updates.',current:s.mode==='development'?'No GitHub development prerelease was found. Publish an APEX-Studio-DEV-*.zip as a prerelease first.':'Version '+s.currentVersion+' is up to date.',available:(s.mode==='development'?'GitHub development test ':'Version ')+s.availableVersion+' is available. Download it when ready.',ready:s.mode==='development'?'GitHub update downloaded. Click Install to back up and update this Management Studio folder.':'Download complete. Save your work before restarting.',checking:'Contacting GitHub…',downloading:'Downloading update '+(s.progress||0)+'%…',error:s.error||'Unable to check for updates.',installing:s.mode==='development'?'Update prepared. Closing Management Studio to apply the verified files.':'APEX will close briefly, install silently and reopen automatically.','starting-installer':'Verifying files and creating backup; APEX will stay open until ready.'};
  el('apexUpdateMessage').textContent=msg[s.state]||'Installed version: '+s.currentVersion;
 }
 api.onUpdateState?.(state=>{draw(state);window.ApexUpdateNotifications?.update(state);});api.updateStatus().then(state=>{draw(state);window.ApexUpdateNotifications?.update(state);}).catch(()=>{});
 for(const [button,fn] of [[check,'updateCheck'],[download,'updateDownload'],[install,'updateInstall']])button.addEventListener('click',async()=>{if(fn==='updateInstall'&&!await apexConfirm('Save your open work before restarting. Install this verified update and reopen APEX?',{title:'Restart and update',confirmLabel:'Restart and update'}))return;button.disabled=true;try{const r=await api[fn]();if(r?.ok===false)el('apexUpdateMessage').textContent=r.error||'Action failed.';else draw(r);}catch(e){el('apexUpdateMessage').textContent='Update action failed.';}finally{if(fn!=='updateInstall')api.updateStatus().then(draw).catch(()=>{});}});
})();
