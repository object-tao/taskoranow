import {normalize} from './model.js';
import {mergeState} from './merge.js';
const $=s=>document.querySelector(s);
export function installCloud({getDb,getKey,session,warn,offerGuestImport,onLock,apply,toast,backup,canApply}){
 let user=session.user,working=false,timer=null,generation=0,conflictResolver=null;
 const metaKey=()=>getKey()+':sync';
 const readMeta=()=>{try{return JSON.parse(localStorage.getItem(metaKey())||'null')}catch{return null}};
 let expiresAt=Date.parse(session.session.expiresAt);
 function status(text){
  $('#sync-status').textContent=text;
  $('#profile-status').textContent=text;
  $('.workspace-footer>span').textContent='账户自动同步 · 本机离线可用';
 }
 function lock(){
  if(!user)return;
  generation++;
  user=null;
  clearTimeout(timer);
  conflictResolver?.(null);
  onLock();
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  $('#workspace').hidden=true;
  $('#workspace').inert=true;
  location.reload();
 }
 function checkResponse(r){
  if(r.status===401||r.status===403)lock();
 }
 async function api(path,options={}){
  const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,
   headers:{...(options.body?{'content-type':'application/json'}:{}),...(user?{'x-workspace-owner':user.id}:{}),...options.headers}});
  checkResponse(r);
  let data;
  try{data=await r.json()}catch{throw Error('账户服务暂时不可用')}
  if(!r.ok){
   const e=Error(data.error?.message||data.error||data.message||'请求失败');
   e.status=r.status;e.code=data.code;throw e;
  }
  return data;
 }
 function schedule(){clearTimeout(timer);if(user)timer=setTimeout(()=>sync(),1200);}
 function chooseConflict(conflicts){return new Promise(resolve=>{conflictResolver=resolve;const box=$('#conflict-list');box.replaceChildren();for(const c of conflicts){const p=document.createElement('p');const parts=c.path.split('/'),entity=getDb()[parts[0]]?.find(x=>x.id===parts[1]);p.textContent=(entity?.title||entity?.name||parts[0])+' · '+(parts[2]||'删除 / 修改冲突');box.append(p)}$('#conflict-dialog').showModal()})}
 async function sync({manual=false}={}){
  if(!user)return false;if(working)return false;if(!canApply()){status('正在编辑 · 保存后同步');return false}if(!navigator.onLine){status('离线 · 修改已保存在本机');return false}
  const owner=user.id,epoch=generation;working=true;status('正在同步…');
  try{
   for(let attempt=0;attempt<3;attempt++){
    const remote=await api('/api/state');if(epoch!==generation)return false;if(remote.owner!==owner){lock();return false}
    const meta=readMeta(),local=structuredClone(getDb()),base=meta?.base||normalize({schemaVersion:3,tasks:[],projects:[]});let merged;
    try{merged=mergeState(base,local,remote.data)}catch(e){status('结构冲突 · 请先导出备份');toast('同步无法自动合并：'+e.message);return false}
    if(merged.conflicts.length){status('同步冲突 · 等待选择');const choice=await chooseConflict(merged.conflicts);if(!choice||epoch!==generation){status('冲突待处理 · 修改已保存在本机');return false}merged=mergeState(base,local,remote.data,choice);}
    if(epoch!==generation)return false;
    const sent=merged.data;let revision=remote.revision;
    if(JSON.stringify(sent)!==JSON.stringify(remote.data)){try{const result=await api('/api/state',{method:'PUT',body:JSON.stringify({owner,revision:remote.revision,data:sent})});revision=result.revision;}catch(e){if(e.status===409)continue;throw e}}
    if(epoch!==generation)return false;
    const latest=structuredClone(getDb());let final=sent;
    if(JSON.stringify(latest)!==JSON.stringify(local)){const late=mergeState(local,latest,sent);if(late.conflicts.length){localStorage.setItem(metaKey(),JSON.stringify({base:sent,revision,time:Date.now()}));status('同步中产生新修改 · 等待下一次合并');schedule();return false}final=late.data;}
    if(!apply(final))throw Error(canApply()?'本机保存失败，请导出备份':'有未保存的编辑，请先保存后再同步');
    localStorage.setItem(metaKey(),JSON.stringify({base:sent,revision,time:Date.now()}));
    if(JSON.stringify(final)!==JSON.stringify(sent))schedule();status('已同步 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}));return true;
   }
   status('云端持续更新 · 请稍后重试');return false;
  }catch(e){if(epoch!==generation)return false;status('同步未完成 · 修改已在本机');if(manual)toast(e.message);return false}finally{working=false}
 }
 $('#account').onclick=()=>{
  $('#account-email').textContent=user.email;
  $('#account-dialog').showModal();
 };
 $('#sync-now').onclick=()=>sync({manual:true});
 $('#account-dialog').onclose=()=>{
  $('#password-form').reset();
  $('#password-error').textContent='';
 };
 $('#account-close').onclick=()=>$('#account-dialog').close();
 $('#logout').onclick=async()=>{
  if(!user)return;
  const meta=readMeta();
  if((!canApply() || JSON.stringify(meta?.base)!==JSON.stringify(getDb())) &&
    !confirm('尚有编辑或修改未同步。退出会丢弃未保存的编辑，已保存的修改会保留在本机。确定退出？'))return;
  $('#logout').disabled=true;
  try{
   await api('/api/auth/sign-out',{method:'POST',body:'{}'});
   localStorage.removeItem('taskoranow-current-owner');
   lock();
  }catch{
   if(user){
    $('#password-error').textContent='退出未完成，请检查网络后重试';
    $('#logout').disabled=false;
   }
  }
 };
 $('#password-form').onsubmit=async e=>{e.preventDefault();$('#password-error').textContent='';try{await api('/api/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword:$('#current-password').value,newPassword:$('#new-password').value,revokeOtherSessions:true})});e.target.reset();$('#password-warning').hidden=true;toast('密码已更新，其他设备会话已退出')}catch(e){$('#password-error').textContent=e.message}};
 $('#conflict-local').onclick=()=>{$('#conflict-dialog').close();conflictResolver?.('local');conflictResolver=null};$('#conflict-remote').onclick=()=>{$('#conflict-dialog').close();conflictResolver?.('remote');conflictResolver=null};$('#conflict-cancel').onclick=()=>{$('#conflict-dialog').close();conflictResolver?.(null);conflictResolver=null};$('#conflict-dialog').addEventListener('cancel',()=>{conflictResolver?.(null);conflictResolver=null});
 const attachBody=$('#attachment-list');async function loadFiles(id){attachBody.replaceChildren();if(!user){attachBody.textContent='登录后可上传附件，每个文件最大 1MB。';return}try{const files=await api('/api/attachments?task='+encodeURIComponent(id));if($('#attachment-section').dataset.task!==id)return;if(!files.length)attachBody.textContent='尚无附件';for(const file of files){const row=document.createElement('div');row.className='attachment-row';const a=document.createElement('a');a.textContent=file.name+' · '+Math.ceil(file.size/1024)+'KB';a.href='/api/attachments/'+encodeURIComponent(file.id);a.download=file.name;const b=document.createElement('button');b.type='button';b.textContent='删除';b.onclick=async()=>{if(confirm('删除此附件？'))try{await api('/api/attachments/'+file.id,{method:'DELETE'});await loadFiles(id)}catch(e){toast(e.message)}};row.append(a,b);attachBody.append(row)}}catch(e){attachBody.textContent=navigator.onLine?e.message:'离线时无法加载云端附件';}}
 $('#attachment-file').onchange=async e=>{const file=e.target.files[0],id=$('#attachment-section').dataset.task;e.target.value='';if(!file)return;if(!user)return;if(file.size>1_000_000){toast('附件不能超过 1MB');return}$('#attachment-upload').disabled=true;try{if(!await sync({manual:true}))throw Error('请先完成任务同步再上传附件');const response=await fetch('/api/attachments?task='+encodeURIComponent(id),{method:'POST',credentials:'same-origin',headers:{'content-type':file.type||'application/octet-stream','x-file-name':encodeURIComponent(file.name),'x-workspace-owner':user.id},body:file});checkResponse(response);if(!response.ok)throw Error((await response.json()).error);await loadFiles(id)}catch(e){toast(e.message)}finally{$('#attachment-upload').disabled=false}};
 $('#attachment-upload').onclick=()=>$('#attachment-file').click();
 window.addEventListener('storage',e=>{
  if(e.key==='taskoranow-current-owner'||e.key===null)lock();
 });
 // A restored browser history entry must verify the session again.
 window.addEventListener('pagehide',()=>{
  $('#workspace').hidden=true;
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 });
 window.addEventListener('pageshow',e=>{if(e.persisted)lock()});
 async function resume(){
  if(!user)return;
  if(Date.now()>=expiresAt){lock();return}
  if(!navigator.onLine)return;
  try{
   const current=await api('/api/auth/get-session');
   if(!user)return;
   if(current?.user?.id!==user.id){lock();return}
   expiresAt=Date.parse(current.session.expiresAt);
   sync();
  }catch{/* An already authenticated tab can keep working offline. */}
 }
 window.addEventListener('online',resume);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
 setInterval(()=>{
  if(!user||document.hidden)return;
  if(Date.now()>=expiresAt){lock();return}
  if(!canApply()||working)resume();else sync();
 },30000);
 $('#profile-name').textContent=user.name||user.email;
 $('#profile-avatar').textContent=(user.name||user.email).slice(0,1);
 offerGuestImport();
 sync();
 if(warn){
  $('#password-warning').hidden=false;
  $('#account').click();
 }
 return {changed:schedule,sync,loadFiles,async cloudBackups(){return user?api('/api/backups'):[]},async restoreCloud(revision){const result=await api('/api/backups/'+revision);backup(getKey(),JSON.stringify(getDb()));return apply(result.data)},isLoggedIn:()=>!!user};
}
