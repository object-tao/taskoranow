import {mergeState} from './merge.js';
import {ruleEditor} from './rule-editor.js';
import {installCloud} from './cloud.js';
import {queueBackup,backups} from './backup.js';
import {completedPage, completionDate, pageControls} from './completed.js';
import {installTablet} from './tablet.js';
import {installMobile} from './mobile.js';
import {icon} from './icons.js';
import {day,uid,normalize,children,descendants,available,shift,complete,matches,folderIds,folderPath,updateFolder,removeProject,removeFolder,effective,sidebarCounts,scheduledOn,matchesForecast,isOverdue,localNow,dateDay,firstAvailable,setProjectStatus,moveTasks,renameTag,removeTag,tagIds,tagPath} from './model.js';
const $=s=>document.querySelector(s), node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
export function startWorkspace(session, warn) {
const owner = session.user.id;
const KEY = 'taskoranow-user:' + owner;
const lastOwner = localStorage.getItem('taskoranow-current-owner');
let dirty=false, db, loadError=false;
let lastStored=localStorage.getItem(KEY);
try {
  db=lastStored ? normalize(JSON.parse(lastStored)) : normalize({schemaVersion:3,tasks:[],projects:[]});
} catch {
  loadError=true;
  db=normalize({schemaVersion:3,tasks:[],projects:[]});
}
localStorage.setItem('taskoranow-current-owner',owner);
let onChange=()=>{};
let view='today',selected='',query='',dateFilter='',calendarMonth=day().slice(0,7),sortDue=false,groupProjects=true,visibility='remaining',history=[],editing=null,collapsed=new Set(),foldedFolders=new Set();
const titles={inbox:'收件箱',today:'今日',past:'过去',forecast:'预测',projects:'项目',tags:'标签',flagged:'已标记',available:'可执行',review:'回顾',done:'已完成',folder:'项目文件夹',dropped:'已放弃',perspective:'自定义透视'};
function toast(s){if($('#delete-library').open){$('#delete-error').textContent=s;return}const error=$('#folder-error');if(error&&$('#editor').open){error.textContent=s;return}$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),3500)}
function commit(fn){if(localStorage.getItem(KEY)!==lastStored){toast('其他窗口已修改数据，请刷新后再操作，避免覆盖。');return false}if(loadError){toast('原有数据读取失败，请先导出原始数据并检查备份，暂不覆盖。');return false}const before=JSON.stringify(db);try{fn();db=normalize(db);localStorage.setItem(KEY,JSON.stringify(db));lastStored=localStorage.getItem(KEY);queueBackup(KEY,before);onChange();history.push(before);if(history.length>30)history.shift();render();return true}catch(e){db=JSON.parse(before);toast('保存失败：'+e.message);render();return false}}
function go(v,id=''){if($('#editor').open){if(dirty&&!confirm('放弃尚未保存的修改？'))return;dirty=false;$('#editor').close()}mobile?.reset();tablet?.reset();view=v;selected=id;
 if(v==='forecast'){dateFilter=day();calendarMonth=dateFilter.slice(0,7)}
 else dateFilter='';
 bulkSelection.clear();recentCompleted.clear();readView();render();$('#sidebar').classList.remove('open')}
function button(text,fn,cls){const b=node('button',text,cls);b.type='button';b.onclick=fn;return b}
function navButton(text,v,id='',count){const b=button('',()=>go(v,id),(view===v&&selected===id)?'nav-item active':'nav-item');const names={inbox:'inbox',today:'sun',past:'history',forecast:'calendar',flagged:'flag',available:'check',projects:'folder',tags:'check',review:'review',done:'check',dropped:'close',folder:'folder',perspective:'review'};const mark=node('span',undefined,'nav-icon');mark.append(icon(names[v]||'folder'));b.append(mark,node('span',text.replace(/^[^\s]+\s+/u,''),'nav-label'));if(count!==undefined)b.append(node('span',String(count),'nav-count'));return b}
function folderEditButton(folder){
 const editButton=button('编辑',()=>edit('folder',folder.id),'folder-edit');
 editButton.setAttribute('aria-label','编辑文件夹 '+folder.name);
 editButton.title='编辑名称和上级文件夹';
 return editButton;
}
function showLibraryMenu(event,kind,id){
 event.preventDefault();
 const menu=$('#context-menu');
 const label=kind==='folder'?'文件夹':'项目';
 menu.replaceChildren(button('编辑'+label,()=>edit(kind,id)));
 if(kind==='folder')menu.append(
  button('新建子文件夹',()=>edit('folder','',id)),
  button('新建项目',()=>edit('project','',id))
 );
 menu.append(deleteButton(kind,id));
 menu.hidden=false;
 menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-menu.offsetWidth))+'px';
 menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-menu.offsetHeight))+'px';
}
function folderActions(label,folder){
 label.dataset.folderId=folder.id;
 label.title=folderPath(db,folder.id)+' · F2 编辑';
 label.setAttribute('aria-keyshortcuts','F2');
 label.oncontextmenu=event=>showLibraryMenu(event,'folder',folder.id);
}
document.addEventListener('keydown',event=>{
 if(event.key==='Escape')$('#context-menu').hidden=true;
 if(event.key!=='F2'||document.querySelector('dialog[open]')||
    event.target.closest('input,textarea,select,[contenteditable=true]'))return;
 const id=event.target.closest('[data-folder-id]')?.dataset.folderId||(view==='folder'&&selected);
 if(id){event.preventDefault();$('#context-menu').hidden=true;edit('folder',id)}
});
function renderFolderCards(list,parent){
 for(const folder of db.folders.filter(f=>f.parent===parent)){
  const card=node('div',undefined,'folder-card');
  const open=button('',()=>go('folder',folder.id),'folder-open');
  open.append(icon('folder'),node('span',folder.name));
  folderActions(open,folder);
  card.append(open,folderEditButton(folder));
  list.append(card);
 }
}
function expandParents(parent){
 while(parent){
  foldedFolders.delete(parent);
  parent=db.folders.find(f=>f.id===parent)?.parent;
 }
}
function renderNav(counts){
 const n=$('#nav');n.replaceChildren();for(const [v,icon]of [['inbox','▣'],['today','☀'],['past','◷'],['forecast','▦'],['flagged','⚑'],['available','◉'],['projects','▤'],['tags','♧'],['review','↻'],['done','✓'],['dropped','⊘']]){let count=v==='inbox'?db.tasks.filter(t=>!t.done&&t.status!=='dropped'&&!t.project).length:v==='today'||v==='past'?counts[v]:undefined;const nav=navButton(icon+'　'+titles[v],v,'',count);if(v==='inbox')dragTarget(nav,'inbox','');n.append(nav)}const pn=$('#project-nav');pn.replaceChildren();function tree(parent='',depth=0){for(const f of db.folders.filter(f=>(f.parent||'')===parent)){const row=node('div',undefined,'folder-row');row.style.paddingLeft=`${Math.min(depth*14,70)}px`;const toggle=button(foldedFolders.has(f.id)?'▸':'▾',()=>{foldedFolders.has(f.id)?foldedFolders.delete(f.id):foldedFolders.add(f.id);render()},'folder-toggle');toggle.setAttribute('aria-label',(foldedFolders.has(f.id)?'展开 ':'折叠 ')+f.name);toggle.setAttribute('aria-expanded',String(!foldedFolders.has(f.id)));const label=navButton('▱ '+f.name,'folder',f.id,counts.folders.get(f.id));folderActions(label,f);dragTarget(label,'folder',f.id);row.append(toggle,label,folderEditButton(f));pn.append(row);if(!foldedFolders.has(f.id))tree(f.id,depth+1)}for(const p of db.projects.filter(p=>(p.folder||'')===parent)){const b=navButton((p.mode==='sequential'?'→ ':'≡ ')+p.name,'projects',p.id,counts.projects.get(p.id));b.style.paddingLeft=`${18+Math.min(depth*14,70)}px`;const oldIcon=b.querySelector('.nav-icon');oldIcon.replaceChildren();const dot=node('i',undefined,'project-dot');dot.style.background=['#557c6a','#c08a55','#6d8ca8','#9a7b91'][db.projects.indexOf(p)%4];oldIcon.append(dot);b.title=folderPath(db,p.folder)+(p.folder?' / ':'')+p.name;b.oncontextmenu=e=>showLibraryMenu(e,'project',p.id);dragTarget(b,'project',p.id);pn.append(b)}}tree();const tags=$('#tag-nav');tags.replaceChildren();function tagTree(parent='',depth=0){for(const tag of db.tags.filter(t=>(t.parent||'')===parent)){const b=button(tag.name,()=>go('tags',tag.name),tag.status!=='active'?'inactive-tag':'');b.title=tagPath(db,tag.id)+(tag.status==='hold'?' · 暂停':tag.status==='dropped'?' · 已放弃':'');b.style.marginLeft=depth*6+'px';dragTarget(b,'tag',tag.id);tags.append(b);tagTree(tag.id,depth+1)}}tagTree();if(!tags.children.length)tags.append(node('span','为任务添加标签，快速找到下一步。','tag-placeholder'));const ps=$('#perspective-nav');ps.replaceChildren();for(const p of db.perspectives)ps.append(navButton('◈ '+p.name,'perspective',p.id))}
function scopeTasks(){const now=localNow(),today=dateDay(now);return db.tasks.filter(t=>{const e=effective(db,t);if(view==='inbox')return !t.project;if(view==='today')return scheduledOn(e,today);if(view==='past')return matchesForecast(e,'past',today);if(view==='flagged')return e.flagged;if(view==='folder'){const p=db.projects.find(p=>p.id===t.project);return p&&folderIds(db,selected).has(p.folder)}if(view==='projects'&&selected)return t.project===selected;if(view==='tags'&&selected){const tag=db.tags.find(x=>x.name===selected);const names=tag?db.tags.filter(x=>tagIds(db,tag.id).has(x.id)).map(x=>x.name):[selected];return e.tags.some(n=>names.includes(n))}if(view==='forecast')return matchesForecast(e,dateFilter,now);return true}).filter(t=>!query||[t.title,t.note,...effective(db,t).tags].join(' ').toLowerCase().includes(query.toLowerCase()))}
let completedPageNumber = 1;
function showingCompleted() {
  return view === 'done' || visibility === 'done';
}
function chooseFilter(value) {
  visibility = value;
  completedPageNumber = 1;
  bulkSelection.clear();
  if (value === 'done') recentCompleted.clear();
  // Keep history temporary so reopening a project still shows its usual work list.
  if (value !== 'done') writeView();
  render();
}
function canFilterCompleted() {
  return !['review','dropped','available'].includes(view);
}
function renderFilters() {
  const completed = showingCompleted();
  for (const key of ['remaining','available','done']) {
    const tab = $('#filter-' + key);
    const active = key === 'done' ? completed : !completed && visibility === key;
    tab.classList.toggle('filter-active', active);
    tab.setAttribute('aria-pressed', String(active));
    tab.hidden = view === 'done' ? key !== 'done' :
      key === 'done' && !canFilterCompleted();
  }
  $('#sort').hidden = $('#group').hidden = completed;
  $('#capture').hidden = completed || view === 'past';
  $('.list-summary').hidden = completed;
}
function renderCompleted(list, tasks) {
  const result = completedPage(tasks, completedPageNumber);
  completedPageNumber = result.page;
  renderBulk(result.items);
  const info = '已完成 ' + result.total + ' 项 · 最近完成在前';
  if (!result.total) {
    empty(list, '暂无已完成事项', query ? '试试其他搜索内容。' : '当前清单中还没有完成记录。');
    return;
  }
  const top = node('div', undefined, 'completed-top');
  top.append(node('span', info, 'completed-count'));
  list.append(top);
  function changePage(page) {
    completedPageNumber = page;
    bulkSelection.clear();
    list.replaceChildren();
    renderCompleted(list, tasks);
    const toolbar = $('.list-toolbar');
    if (toolbar.getBoundingClientRect().top < 0) toolbar.scrollIntoView({block:'start'});
    $('.completed-top select')?.focus({preventScroll:true});
  }
  if (result.pages > 1) top.append(pageControls(result, changePage));
  renderRows(list, result.items, true);
  if (result.pages > 1) list.append(pageControls(result, changePage));
}
function taskSet(){
  if (showingCompleted()) {
    const perspective = view === 'perspective' && db.perspectives.find(p=>p.id===selected);
    return scopeTasks().filter(t => effective(db,t).done &&
      (!perspective || matches(db,t,perspective.rules || {})));
  }
  let tasks=scopeTasks().filter(t=>{const e=effective(db,t);if(view==='dropped')return e.dropped;if(view==='perspective'){const p=db.perspectives.find(p=>p.id===selected);return matches(db,t,p?.rules||{status:'remaining'})}if(visibility==='all'&&['projects','folder','tags'].includes(view))return true;return (!e.done||cleanupMode==='deferred'&&recentCompleted.has(t.id))&&!e.dropped});if(view==='available'||visibility==='available')tasks=tasks.filter(t=>available(db,t)&&!children(db,t.id).some(c=>!effective(db,c).done&&!effective(db,c).dropped));if(visibility==='first')tasks=tasks.filter(t=>firstAvailable(db,t));if(sortDue)tasks.sort((a,b)=>(effective(db,a).due||'9999').localeCompare(effective(db,b).due||'9999'));return tasks}
function render(){scheduleDateRefresh();const counts=sidebarCounts(db);renderNav(counts);mobile?.update(view,query,batchMode);tablet?.update(batchMode);const project=view==='projects'&&db.projects.find(p=>p.id===selected),perspective=view==='perspective'&&db.perspectives.find(p=>p.id===selected);const folder=view==='folder'&&db.folders.find(f=>f.id===selected);$('#title').textContent=folder?.name||project?.name||perspective?.name||(view==='tags'&&selected?'标签 · '+selected:titles[view]);$('#date').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});$('#eyebrow').textContent=folder?folderPath(db,folder.id):project?({parallel:'并行项目',sequential:'顺序项目',single:'单动作清单'}[project.mode]+' · '+({active:'进行中',hold:'暂停',completed:'已完成',dropped:'已放弃'}[project.status])):view==='review'?'整理方向，保持清晰':'你的个人工作台';$('#undo').disabled=!history.length;$('#forecast').replaceChildren();document.querySelector('.task-panel').classList.toggle('forecast-mode',view==='forecast');if(view==='forecast')renderCalendar(counts.past);updateProgress();renderFilters();$('#sort').textContent=sortDue?'截止日期 ↑':'原始顺序 ↓';$('#group').textContent=groupProjects?'按项目分组':'不分组';const tools=$('#tools');tools.replaceChildren();const cleanup=node('select');for(const [value,text]of [['immediate','完成后立即清理'],['deferred','切换视图时清理']])cleanup.append(Object.assign(node('option',text),{value}));cleanup.value=cleanupMode;cleanup.setAttribute('aria-label','完成后清理方式');cleanup.onchange=()=>{cleanupMode=cleanup.value;writeView();render()};if(!showingCompleted())tools.append(cleanup);if(!showingCompleted()&&recentCompleted.size)tools.append(button('清理已完成',()=>{recentCompleted.clear();render()}));const select=node('select');select.setAttribute('aria-label','事项筛选');for(const [value,text]of [['remaining','未完成'],['available','仅可执行'],...(canFilterCompleted()?[['done','已完成']]:[]),['first','第一可执行'],['all','包括完成与放弃']])select.append(Object.assign(node('option',text),{value}));select.value=visibility;select.onchange=()=>chooseFilter(select.value);if(view!=='done'&&view!=='dropped'&&view!=='review')tools.append(select);if(view==='projects'){tools.append(button('＋ 项目',()=>edit('project')),button('＋ 文件夹',()=>edit('folder')));if(project)tools.append(button('项目设置',()=>edit('project',project.id)),deleteButton('project',project.id))}if(folder){tools.append(button('＋ 项目',()=>edit('project')),button('＋ 子文件夹',()=>edit('folder')),button('编辑文件夹',()=>edit('folder',folder.id),'edit-current-folder'),deleteButton('folder',folder.id))}if(view==='perspective'){tools.append(button('编辑透视',()=>edit('perspective',selected)))}if(view==='tags'){tools.append(button('＋ 新建标签',()=>edit('tag')));const tag=db.tags.find(t=>t.name===selected);if(tag)tools.append(button('标签设置',()=>edit('tag',tag.id)));const tags=db.tags.map(t=>t.name);tools.append(button('全部标签',()=>go('tags')));for(const tag of tags)tools.append(button('# '+tag,()=>go('tags',tag),selected===tag?'selected':''))}let tasks=taskSet();$('#subtitle').textContent=view==='review'?'定期检查项目是否仍有清晰的下一步。':`${tasks.length} 个事项${view==='today'?' · 今天计划执行或截止':view==='past'?' · 计划日期或截止日期早于今天':''}`;const list=$('#list');list.replaceChildren();if(showingCompleted()){renderCompleted(list,tasks);return}renderBulk(tasks);if(view==='review'){renderReview(list);return}if(view==='folder'||view==='projects'&&!selected){renderFolderCards(list,folder?.id||'');const folderScope=folder?folderIds(db,folder.id):null;for(const p of db.projects.filter(p=>(!folderScope||folderScope.has(p.folder))&&(visibility==='all'||!['completed','dropped'].includes(p.status)))){const group=node('section',undefined,'project-group');const h=node('div',undefined,'group-heading');h.append(button((folderPath(db,p.folder)?folderPath(db,p.folder)+' / ':'')+(p.mode==='sequential'?'→ ':'≡ ')+p.name,()=>go('projects',p.id)),button('设置',()=>edit('project',p.id),'tiny'));h.firstElementChild.oncontextmenu=e=>showLibraryMenu(e,'project',p.id);group.append(h);renderRows(group,tasks.filter(t=>t.project===p.id));list.append(group)}if(tasks.some(t=>!t.project)){list.append(node('h3','收件箱'));renderRows(list,tasks.filter(t=>!t.project))}if(!list.childElementCount)empty(list,'把目标变成项目','点击“＋ 项目”，创建你的第一个项目。')}else if(groupProjects&&['today','past','inbox','flagged','available','tags','perspective'].includes(view)&&tasks.length){const projectIds=[...new Set(tasks.map(t=>t.project||''))];for(const id of projectIds){const h=node('div',undefined,'group-heading');const p=db.projects.find(p=>p.id===id);h.append(node('span',p?.name||'收件箱'),node('span',String(tasks.filter(t=>(t.project||'')===id).length),'nav-count'));list.append(h);renderRows(list,tasks.filter(t=>(t.project||'')===id))}}else renderRows(list,tasks);}
function empty(list,title,note){const e=node('div',undefined,'empty');e.append(node('div','◌','empty-icon'),node('h3',title),node('p',note));list.append(e)}
function addScheduleLabels(row,meta,eff){
  const pending=!eff.done&&!eff.dropped;
  const late=pending&&isOverdue(eff.due);
  const missed=pending&&!late&&eff.planned&&dateDay(eff.planned)<day();
  if(late){
    row.classList.add('is-overdue');
    meta.prepend(node('span','已逾期','date-badge late-badge'));
  }
  if(eff.planned&&!((mobile||tablet)&&view==='today'&&eff.planned===day())){
    const planned=prettyDate(eff.planned);
    if(missed)meta.prepend(node('span','计划已过 · '+planned,'date-badge missed-badge'));
    else meta.append(node('span','计划 '+planned));
  }
  const due=node('span',eff.due?prettyDate(eff.due):'','task-due'+(late?' overdue':''));
  due.title=eff.due||'';
  return due;
}
function renderRows(list,tasks,flat=false){if(!tasks.length){empty(list,'这里很清爽','添加事项，或调整筛选条件。');return}const ids=new Set(tasks.map(t=>t.id));const ordered=[];function walk(t,depth){ordered.push([t,depth]);if(!collapsed.has(t.id))for(const c of tasks.filter(x=>x.parent===t.id))walk(c,depth+1)}if(flat){for(const t of tasks)ordered.push([t,0])}else for(const t of tasks)if(!ids.has(t.parent))walk(t,0);for(const [t,depth]of ordered){const eff=effective(db,t);const row=node('article',undefined,'task'+(eff.done?' completed':'')+(!available(db,t)&&!eff.done?' blocked':''));row.dataset.id=t.id;row.classList.toggle('selected',$('#editor').open&&editing?.kind==='task'&&editing.id===t.id);row.style.setProperty('--depth',Math.min(depth,8));const check=node('input');check.type='checkbox';check.checked=eff.done;check.setAttribute('aria-label','完成 '+t.title);check.onchange=()=>{
  if(tablet&&$('#editor').open&&editing?.kind==='task'&&descendants(db,t.id).has(editing.id)){
    if(dirty&&!confirm('放弃尚未保存的修改？')){check.checked=eff.done;return}
    dirty=false;
    $('#editor').close();
  }
  if(cleanupMode==='deferred'&&check.checked)for(const id of descendants(db,t.id))recentCompleted.add(id);commit(()=>complete(db,t.id,check.checked))};if(mobile||tablet){const target=node('label',undefined,'complete-target');target.append(check);row.append(target)}else row.append(check);wireTaskRow(row,t);const body=node('div',undefined,'task-body');const title=button(t.title,()=>{if(!title.isContentEditable)edit('task',t.id)},'task-title');body.append(title);const meta=node('div',undefined,'task-meta');const p=db.projects.find(p=>p.id===t.project);if(flat){
  const date=completionDate(t);
  meta.append(node('span',date ? '完成于 '+date : '完成日期未知','completion-date'));
  const parent=db.tasks.find(item=>item.id===t.parent);
  if(parent)meta.append(node('span','子任务 · '+parent.title));
}
if(p&&(view!=='projects'||!selected))meta.append(node('span',p.name));const tagSet=node('div',undefined,'task-tags');for(const tag of eff.tags)tagSet.append(button(tag,()=>go('tags',tag),'tag'));if(t.estimate)meta.append(node('span',t.estimate+' 分钟'));const due=addScheduleLabels(row,meta,eff);if(eff.defer)meta.append(node('span','推迟至 '+prettyDate(eff.defer)));if(t.repeat)meta.append(node('span','↻ 重复'));if(!available(db,t)&&!eff.done)meta.append(node('span','暂不可执行'));if(t.note)meta.append(node('span','☷ 备注'));const cs=children(db,t.id);if(!flat&&cs.length)meta.append(button((collapsed.has(t.id)?'▸':'▾')+` ${cs.filter(t=>t.done).length}/${cs.length}`,()=>{collapsed.has(t.id)?collapsed.delete(t.id):collapsed.add(t.id);render()},'tiny'));body.append(meta,tagSet);const up=button('↑',()=>moveTask(t,-1),'row-move');up.title='上移事项';const down=button('↓',()=>moveTask(t,1),'row-move');down.title='下移事项';const flag=button('',()=>{if(!t.flagged&&eff.flagged){toast('此标记继承自项目或父任务，请编辑上级标记。');return}const changed=commit(()=>t.flagged=!t.flagged);
  if(changed&&tablet&&$('#editor').open&&editing?.kind==='task'&&editing.id===t.id){
    $('#fields [name=flagged]').checked=t.flagged;
  }
},'flag'+(eff.flagged?' flagged':''));flag.append(icon('flag'));flag.setAttribute('aria-label',(t.flagged?'取消标记 ':'标记 ')+t.title);const subtask=button('＋',()=>edit('task','',t.id),'row-add');subtask.setAttribute('aria-label','添加子任务 '+t.title);if(mobile||tablet){if(eff.due){due.prepend('截止 ');meta.append(due)}row.append(body,flag,subtask)}else row.append(body,...(flat?[]:[up,down]),flag,due,subtask);list.append(row)}}
function moveTask(t,direction){const peers=db.tasks.filter(x=>(x.parent||'')===(t.parent||'')&&(x.project||'')===(t.project||''));const other=peers[peers.indexOf(t)+direction];if(!other)return;commit(()=>{const a=db.tasks.indexOf(t),b=db.tasks.indexOf(other);[db.tasks[a],db.tasks[b]]=[db.tasks[b],db.tasks[a]]})}function renderReview(list){const due=db.projects.filter(p=>!['completed','dropped'].includes(p.status)&&(!p.reviewed||shift(p.reviewed,p.reviewDays||7,'day')<=day()));$('#subtitle').textContent=`${due.length} 个项目待回顾`;if(!due.length)empty(list,'所有项目都已回顾','定期回来看一看，让计划保持清晰。');for(const p of due){const card=node('section',undefined,'review-card');card.append(node('h3',p.name),node('p',`${db.tasks.filter(t=>t.project===p.id&&!t.done).length} 个未完成事项 · 每 ${p.reviewDays||7} 天回顾`),button('查看项目',()=>go('projects',p.id)),button('标记已回顾',()=>commit(()=>p.reviewed=day()),'primary'));list.append(card)}}
function field(label,name,type='text',value='',options){const wrap=node('label',undefined,'field');wrap.append(node('span',label));let input;if(options){input=node('select');for(const [v,n]of options)input.append(Object.assign(node('option',n),{value:v}))}else input=node(type==='textarea'?'textarea':'input');input.name=name;if(input.tagName==='INPUT')input.type=type;if(type==='checkbox')input.checked=!!value;else input.value=value??'';wrap.append(input);return wrap}
const collection = kind => ({task:'tasks',project:'projects',folder:'folders',perspective:'perspectives',tag:'tags'}[kind]);
const statuses=[['active','进行中'],['hold','暂停'],['completed','已完成'],['dropped','已放弃']];
function repeatFields(f,item){f.append(field('重复','repeatUnit','',item.repeat?.unit||'',[['','不重复'],['day','天'],['weekday','工作日'],['week','周'],['month','月']]),field('每隔多少个周期','interval','number',item.repeat?.interval||1),field('重复依据','repeatFrom','',item.repeat?.from||'schedule',[['schedule','原计划日期'],['completion','完成日期']]));f.querySelector('[name=interval]').min=1;}
function dateFields(f,item,isTask=false) {
  const fields=[['planned','计划执行'],['defer','推迟至'],['due','截止']];
  const rows=[];
  const heading=node('div',undefined,'schedule-heading');
  const summary=node('span');
  const hint=node('p',undefined,'schedule-hint');
  const unscheduled=node('input');
  unscheduled.type='hidden';
  unscheduled.name='unscheduled';
  unscheduled.value=item.unscheduled?'1':'';
  const toggle=button('暂不安排',()=>{
    if(unscheduled.value)unscheduled.value='';
    else {
      for(const row of rows)row.date.value=row.time.value='';
      unscheduled.value='1';
    }
    dirty=true;
    refresh();
  },'schedule-toggle');
  if(isTask) {
    heading.append(summary,toggle);
    hint.setAttribute('aria-live','polite');
    f.append(heading,hint,unscheduled);
  }
  function refresh() {
    const local={};
    for(const row of rows) {
      const {date,time}=row;
      local[date.name]=date.value+(date.value&&time.value?'T'+time.value:'');
      row.clearDate.hidden=!date.value;
      row.clearTime.hidden=!time.value;
      for(const input of [date,time]) {
        if(input.value)delete input.parentElement.dataset.empty;
        else input.parentElement.dataset.empty=input===date?'选择日期':'时间（可选）';
      }
      if(date.name==='due')date.classList.toggle('has-date',!!date.value);
    }
    if(!isTask)return;
    const hasLocal=rows.some(({date,time})=>date.value||time.value);
    if(hasLocal)unscheduled.value='';
    const parent=f.querySelector('[name=parent]').value;
    const project=f.querySelector('[name=project]').value;
    const dates=effective(db,{...item,...local,project,parent,unscheduled:false});
    const inherited=fields.filter(([key])=>dates[key]&&dates[key]!==local[key])
      .map(([key,label])=>label+' '+dates[key].replace('T',' '));
    const detached=!!unscheduled.value;
    const scheduled=hasLocal||(!detached&&inherited.length>0);
    summary.textContent=scheduled?'日期与时间':'未安排日期';
    toggle.hidden=!scheduled&&!(detached&&inherited.length);
    toggle.textContent=detached?'跟随上级':'暂不安排';
    hint.hidden=!inherited.length;
    hint.textContent=detached?'此事项不跟随上级日期。':'继承上级日期 · '+inherited.join('，');
  }
  for(const [name,label] of fields) {
    const wrap=node('div',undefined,'field date-field');
    const line=node('div',undefined,'date-label');
    const pair=node('div',undefined,'date-pair');
    function makeInput(type) {
      const input=node('input');
      input.type=type;
      input.name=type==='date'?name:name+'Time';
      input.value=type==='date'?dateDay(item[name]):item[name]?.slice(11)||'';
      input.setAttribute('aria-label',label+(type==='date'?'日期':'时间（可选）'));
      const slot=node('label',undefined,'date-slot');
      slot.append(input);
      pair.append(slot);
      input.addEventListener('input',refresh);
      input.addEventListener('change',refresh);
      return input;
    }
    const date=makeInput('date'),time=makeInput('time');
    const clearTime=button('清除时间',()=>{
      time.value='';
      time.dispatchEvent(new Event('input',{bubbles:true}));
    });
    const clearDate=button('清除日期',()=>{
      date.value=time.value='';
      date.dispatchEvent(new Event('input',{bubbles:true}));
    });
    clearTime.setAttribute('aria-label','清除'+label+'时间，保留日期');
    clearDate.setAttribute('aria-label','清除'+label+'日期及时间');
    rows.push({date,time,clearDate,clearTime});
    line.append(node('span',label),clearTime,clearDate);
    wrap.append(line,pair);
    f.append(wrap);
  }
  refresh();
  return refresh;
}

function edit(kind,id='',parent=''){
 if(tablet&&kind==='task'&&id&&$('#editor').open&&editing?.kind==='task'&&editing.id===id)return;
 if($('#editor').open){if(dirty&&!confirm('放弃尚未保存的修改？'))return;$('#editor').close()}dirty=false;editing={kind,id,parent};
 const item=id?db[collection(kind)].find(t=>t.id===id):{};if(!item)return;
 const f=$('#fields');f.replaceChildren();$('#attachment-section').hidden=kind!=='task'||!id;if(kind==='task'&&id){$('#attachment-section').dataset.task=id;cloud.loadFiles(id)}$('#edit-heading').textContent=(id?'编辑':'新建')+({task:'事项',project:'项目',folder:'文件夹',perspective:'透视',tag:'标签'}[kind]);$('#delete').hidden=!id;
 $('#delete').textContent=kind==='folder'?'删除文件夹':kind==='project'?'删除项目':'删除';
 const projects=[['','收件箱'],...db.projects.map(p=>[p.id,(folderPath(db,p.folder)?folderPath(db,p.folder)+' / ':'')+p.name])];
 if(kind==='task'){
  const inherited=db.tasks.find(t=>t.id===parent),excluded=id?descendants(db,id):new Set();
  f.append(field('标题','title','text',item.title),field('备注','note','textarea',item.note),field('项目','project','',item.project??inherited?.project??(view==='projects'?selected:''),projects),field('父任务','parent','',item.parent||parent,[['','无（顶层事项）'],...db.tasks.filter(t=>!excluded.has(t.id)&&!t.done).map(t=>[t.id,t.title])]),field('标签','tags','text',item.tags?.join(', ')));
  const refreshDates=dateFields(f,{...item,planned:item.planned??(!id&&view==='today'?day():'')},true);
  f.append(field('预计用时（分钟）','estimate','number',item.estimate||''),field('重要标记','flagged','checkbox',item.flagged??view==='flagged'),field('子任务执行方式','mode','',item.mode||'parallel',[['parallel','并行'],['sequential','顺序']]),field('状态','status','',item.done?'completed':item.status||'active',[['active','进行中'],['completed','已完成'],['dropped','已放弃']]),field('子任务结束后自动完成','autoComplete','checkbox',item.autoComplete));repeatFields(f,item);
  f.querySelector('[name=estimate]').min=0;
  f.querySelector('[name=tags]').placeholder=(mobile||tablet)?'用逗号分隔':'用逗号分隔，可直接创建新标签';
  if(mobile||tablet) {
    f.querySelector('[name=title]').placeholder='要完成什么？';
    const unit=f.querySelector('[name=repeatUnit]');
    unit.closest('.field').before(f.querySelector('[name=note]').closest('.field'));
    const updateRepeat=()=>{
      for(const input of f.querySelectorAll('[name=interval],[name=repeatFrom]')) {
        input.disabled=!unit.value;
        input.closest('.field').hidden=input.disabled;
      }
    };
    unit.addEventListener('change',updateRepeat);
    updateRepeat();
  }
  const projectInput=f.querySelector('[name=project]'),parentInput=f.querySelector('[name=parent]');function syncParents(){for(const o of parentInput.options)if(o.value){const t=db.tasks.find(t=>t.id===o.value);o.disabled=(t.project||'')!==projectInput.value}if(parentInput.selectedOptions[0]?.disabled)parentInput.value=''}projectInput.onchange=()=>{syncParents();refreshDates()};parentInput.onchange=refreshDates;syncParents();refreshDates();
  if(id){const e=effective(db,item);const inherited=node('p','上级继承：'+[e.flagged&&!item.flagged?'标记':'',e.tags.filter(t=>!item.tags.includes(t)).join('、')].filter(Boolean).join(' · '),'inherited-summary');if(inherited.textContent!=='上级继承：')f.append(inherited);}
 }else if(kind==='project'){
  f.append(field('项目名称','name','text',item.name),field('文件夹','folder','',item.folder??(parent||(view==='folder'?selected:'')),[['','无文件夹'],...db.folders.map(f=>[f.id,folderPath(db,f.id)])]),field('执行方式','mode','',item.mode||'parallel',[['parallel','并行项目'],['sequential','顺序项目'],['single','单动作清单']]),field('状态','status','',item.status||'active',statuses),field('标签','tags','text',item.tags?.join(', ')),field('重要标记','flagged','checkbox',item.flagged));dateFields(f,item);
  f.append(field('任务结束后自动完成','autoComplete','checkbox',item.autoComplete),field('每隔多少天回顾','reviewDays','number',item.reviewDays||7),field('备注','note','textarea',item.note));f.querySelector('[name=reviewDays]').min=1;repeatFields(f,item);
 }else if(kind==='folder'){
  const message=node('p','','form-error');message.id='folder-error';message.setAttribute('role','alert');
  const excluded=id?folderIds(db,id):new Set();f.append(field('文件夹名称','name','text',item.name),field('上级文件夹','parent','',item.parent??(parent||(view==='folder'?selected:'')),[['','顶层'],...db.folders.filter(f=>!excluded.has(f.id)).map(f=>[f.id,folderPath(db,f.id)])]),message);
 }else if(kind==='tag'){
  const excluded=id?tagIds(db,id):new Set(),current=db.tags.find(t=>t.name===selected);f.append(field('标签名称','name','text',item.name),field('上级标签','parent','',item.parent??(view==='tags'?current?.id||'':''),[['','顶层'],...db.tags.filter(t=>!excluded.has(t.id)).map(t=>[t.id,tagPath(db,t.id)])]),field('状态','status','',item.status||'active',[['active','可用'],['hold','暂停：相关任务暂不可执行'],['dropped','已放弃']]),field('子标签互斥','exclusive','checkbox',item.exclusive));
 }else{
  const rules=item.rules||{},complex=rules.all||rules.any||rules.not;
  f.append(field('透视名称','name','text',item.name),field('条件匹配','matchMode','',complex?'advanced':'simple',[['simple','简单筛选（全部满足）'],['advanced','高级规则（全部 / 任一 / 排除）']]),field('状态','status','',rules.status||'remaining',[['remaining','未完成'],['available','可执行'],['first','第一可执行'],['blocked','暂不可执行'],['done','已完成'],['dropped','已放弃'],['any','全部状态']]),field('仅显示已标记','flagged','checkbox',rules.flagged),field('项目','project','',rules.project||'',[['','所有项目'],...db.projects.map(p=>[p.id,p.name])]),field('文件夹（含子文件夹）','folder','',rules.folder||'',[['','所有文件夹'],...db.folders.map(f=>[f.id,folderPath(db,f.id)])]),field('包含标签（含子标签）','tag','',rules.tag||'',[['','所有标签'],...db.tags.map(t=>[t.name,tagPath(db,t.id)])]),field('截止范围','due','',rules.due||'',[['','不限'],['overdue','已逾期'],['today','今天及逾期'],['week','未来七天及逾期']]),field('计划执行','planned','',rules.planned||'',[['','不限'],['today','今天及之前']]),field('最长预计用时（分钟）','maxEstimate','number',rules.maxEstimate||''),field('包含文字','text','text',rules.text),field('有备注','hasNote','checkbox',rules.hasNote),field('排序','sort','',item.sort||'manual',[['manual','原始顺序'],['due','截止日期']]),field('分组','group','',item.group||'project',[['project','项目'],['none','不分组']]),field('组合条件','advanced','textarea',JSON.stringify(complex?rules:{all:[{status:'remaining'},{any:[{flagged:true},{planned:'today'}]}]},null,2)));
  const advanced=f.querySelector('[name=advanced]');advanced.hidden=true;advanced.parentElement.classList.add('wide-field');let built=false;const builder=ruleEditor(JSON.parse(advanced.value),{projects:db.projects.map(p=>[p.id,p.name]),folders:db.folders.map(f=>[f.id,folderPath(db,f.id)]),tags:db.tags.map(t=>[t.name,tagPath(db,t.id)])},value=>{advanced.value=value;if(built)dirty=true});built=true;advanced.parentElement.append(builder.element);const help=node('p','可添加条件组，组合“全部满足”“任一满足”与“排除”。不同条件组可以相互嵌套。','form-help');advanced.parentElement.append(help);const mode=f.querySelector('[name=matchMode]');const toggle=()=>{for(const el of f.querySelectorAll('.field'))if(!['name','matchMode','sort','group','advanced'].includes(el.querySelector('[name]')?.name))el.hidden=mode.value==='advanced';advanced.parentElement.hidden=mode.value!=='advanced'};mode.onchange=toggle;toggle();
 }
 const name=f.querySelector('[name=title],[name=name]');name.required=true;$('#editor').classList.toggle('inspector-editor',kind==='task');if(kind==='task'){if(mobile)$('#editor').showModal();else $('#editor').show();tablet?.openTask();for(const row of document.querySelectorAll('.task'))row.classList.toggle('selected',row.dataset.id===id)}else $('#editor').showModal();if(!tablet||kind!=='task'||!id)name.focus();if(kind==='folder'&&id)name.select();
}
$('#edit-form').onsubmit=e=>{
 e.preventDefault();const data=new FormData(e.target),v=n=>String(data.get(n)||'').trim(),bool=n=>data.has(n),date=n=>v(n)?v(n)+(v(n+'Time')?'T'+v(n+'Time'):''):'',{kind,id}=editing;
 const ok=commit(()=>{
  if(kind==='folder'&&id){updateFolder(db,id,v('parent'),v('name'));return}
  let item=db[collection(kind)].find(t=>t.id===id);const isNew=!item;if(!item){item={id:uid()};db[collection(kind)].push(item)}const repeat=v('repeatUnit')?{unit:v('repeatUnit'),interval:Math.max(1,parseInt(v('interval'))||1),from:v('repeatFrom')}:null;
  if(kind==='task'||kind==='project'){
   for(const key of ['due','defer','planned'])if(v(key+'Time')&&!v(key))throw Error('请先选择日期，再设置时间');
   if(date('due')&&date('defer')&&date('due')<date('defer'))throw Error('截止日期不能早于推迟日期');
   const common={note:v('note'),tags:[...new Set(v('tags').split(/[,，]/).map(s=>s.trim()).filter(Boolean))],due:date('due'),defer:date('defer'),planned:date('planned'),flagged:bool('flagged'),mode:v('mode'),autoComplete:bool('autoComplete'),repeat};
   if(kind==='task'){
    if(v('unscheduled')==='1')item.unscheduled=true;
    else delete item.unscheduled;
    const priorDone=!!item.done;Object.assign(item,common,{title:v('title'),estimate:Math.max(0,parseInt(v('estimate'))||0),status:v('status')==='dropped'?'dropped':'active',done:priorDone});
    moveTasks(db,[item.id],v('project'),v('parent'));if(v('status')==='completed'&&!priorDone)complete(db,item.id,true);if(v('status')!=='completed'&&priorDone)complete(db,item.id,false);
   }else{const previous=item.status;Object.assign(item,common,{name:v('name'),folder:v('folder'),reviewDays:Math.max(1,parseInt(v('reviewDays'))||7)});if(previous!==v('status')||isNew)setProjectStatus(db,item.id,v('status'));}
  }else if(kind==='folder')updateFolder(db,item.id,v('parent'),v('name'));
  else if(kind==='tag'){if(isNew){if(db.tags.some(t=>t!==item&&t.name===v('name')))throw Error('标签名称已存在');item.name=v('name')}else renameTag(db,id,v('name'));Object.assign(item,{parent:v('parent'),status:v('status'),exclusive:bool('exclusive')});if(view==='tags'&&id)selected=v('name');}
  else{let rules;if(v('matchMode')==='advanced'){try{rules=JSON.parse(v('advanced'))}catch{throw Error('高级规则 JSON 格式不正确')}}else rules={status:v('status'),flagged:bool('flagged'),project:v('project'),folder:v('folder'),tag:v('tag'),due:v('due'),planned:v('planned'),maxEstimate:Math.max(0,parseInt(v('maxEstimate'))||0),text:v('text'),hasNote:bool('hasNote')};Object.assign(item,{name:v('name'),sort:v('sort'),group:v('group'),rules});}
 });if(ok){dirty=false;$('#editor').close();if(kind==='folder')expandParents(v('parent'));if(kind==='perspective'&&view==='perspective')readView();render();if(kind==='folder')toast(id?'文件夹已更新':'文件夹已创建')}
};
const deleteDialog=$('#delete-library');
function deleteButton(kind,id){
 return button(kind==='folder'?'删除文件夹':'删除项目',()=>requestDelete(kind,id),'delete-library-action');
}
function requestDelete(kind,id,fromEditor=false){
 const item=db[collection(kind)].find(x=>x.id===id);
 if(!item||deleteDialog.open)return;
 if(!fromEditor&&$('#editor').open){
  if(dirty){toast('请先保存或取消当前编辑');return}
  $('#editor').close();
 }
 const folder=kind==='folder';
 const label=folder?'文件夹':'项目';
 const path=folderPath(db,folder?id:item.folder);
 const name=folder?path:(path?path+' / ':'')+item.name;
 $('#delete-title').textContent='删除'+label+'「'+name+'」？';
 let impact;
 if(folder){
  const subfolders=db.folders.filter(f=>f.parent===id).length;
  const projects=db.projects.filter(p=>p.folder===id).length;
  const target=item.parent?'「'+folderPath(db,item.parent)+'」':'顶层';
  impact=subfolders+projects
   ?'其中的 '+subfolders+' 个直属子文件夹和 '+projects+' 个直属项目将移到'+target+'，所有任务都会保留。'
   :'这是一个空文件夹。';
 }else{
  const count=db.tasks.filter(t=>t.project===id).length;
  impact=count?'项目中的 '+count+' 个事项将移回收件箱，保留完成状态、子任务和附件。':'这个项目没有事项。';
 }
 $('#delete-impact').textContent=impact+'删除后可点击顶部的撤销按钮恢复。';
 $('#delete-error').textContent='';
 $('#delete-confirm').onclick=()=>{
  if(!db[collection(kind)].some(x=>x.id===id)){
   $('#delete-error').textContent='该项目或文件夹已不存在，请取消后刷新页面。';
   return;
  }
  if(!commit(()=>folder?removeFolder(db,id):removeProject(db,id)))return;
  deleteDialog.close();
  if(fromEditor){dirty=false;$('#editor').close()}
  if(folder)foldedFolders.delete(id);
  if(selected===id&&view===(folder?'folder':'projects')){
   const parent=folder?item.parent:item.folder;
   view=parent?'folder':'projects';
   selected=parent||'';
   bulkSelection.clear();
   readView();
  }
  render();
  toast(label+'已删除，可撤销');
 };
 deleteDialog.showModal();
}
$('#delete-cancel').onclick=()=>deleteDialog.close();
$('#delete').onclick=()=>{
 const {kind,id}=editing;
 if(kind==='project'||kind==='folder'){requestDelete(kind,id,true);return}
 const message=kind==='tag'?'删除此标签？任务会保留，子标签提升到上一级。':kind==='task'?'确定删除此任务及其子任务？':'确定删除此透视？';
 if(!confirm(message))return;
 const ok=commit(()=>{
  if(kind==='task'){const ids=descendants(db,id);db.tasks=db.tasks.filter(t=>!ids.has(t.id))}
  else if(kind==='tag'){removeTag(db,id);selected=''}
  else{db.perspectives=db.perspectives.filter(p=>p.id!==id);view='today';selected=''}
 });
 if(ok){dirty=false;$('#editor').close();render()}
};
$('#close').onclick=$('#cancel').onclick=()=>closeEditor();$('#add').onclick=()=>edit('task');$('#new-project').onclick=()=>edit('project');$('#new-perspective').onclick=()=>edit('perspective');$('#menu').onclick=()=>$('#sidebar').classList.toggle('open');$('#nav-scrim').onclick=()=>$('#sidebar').classList.remove('open');$('#search').oninput=e=>{query=e.target.value;completedPageNumber=1;render()};$('#capture').onsubmit=e=>{e.preventDefault();const title=$('#entry').value.trim();if(title&&commit(()=>db.tasks.push({id:uid(),title,done:false,tags:view==='tags'&&selected?[selected]:[],project:view==='projects'?selected:'',planned:view==='today'?day():'',flagged:view==='flagged',due:view==='forecast'&&/^\d{4}-\d{2}-\d{2}$/.test(dateFilter)?dateFilter:'',mode:'parallel',status:'active'})))$('#entry').value=''};
$('#undo').onclick=()=>{if(!history.length)return;if(localStorage.getItem(KEY)!==lastStored){toast('其他窗口已修改数据，请刷新后再撤销');return}queueBackup(KEY,JSON.stringify(db));const previous=history[history.length-1];try{localStorage.setItem(KEY,previous);lastStored=previous;db=JSON.parse(previous);history.pop();onChange();render();toast('已撤销上一步')}catch(e){toast('撤销失败：'+e.message)}};
$('#export').onclick=()=>{const raw=loadError?localStorage.getItem(KEY):JSON.stringify(db,null,2);const u=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const a=node('a');a.href=u;a.download=`taskoranow-${day()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};$('#import').onclick=()=>$('#import-file').click();$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const imported=normalize(JSON.parse(await file.text()));if(confirm(`导入 ${imported.tasks.length} 个事项和 ${imported.projects.length} 个项目，将替换当前数据。请先导出备份。`)){if(loadError){localStorage.setItem(KEY,JSON.stringify(imported));loadError=false;lastStored=localStorage.getItem(KEY);db=imported;render()}else commit(()=>db=imported);toast('导入完成')}}catch(e){toast('导入失败：'+e.message)}e.target.value=''};document.addEventListener('keydown',e=>{if(deleteDialog.open)return;if(e.key==='Escape'&&$('#editor').open){e.preventDefault();closeEditor();return}if(e.ctrlKey||e.metaKey||e.altKey||$('#editor').open||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return;if(e.key==='n'){e.preventDefault();edit('task')}if(e.key==='/'){e.preventDefault();$('.search-box').hidden=false;$('#search').focus()}});window.addEventListener('storage',e=>{if(e.key===KEY){if($('#editor').open||deleteDialog.open){toast('另一窗口修改了数据，请关闭详情后刷新以免覆盖。');return}try{db=normalize(JSON.parse(e.newValue));lastStored=e.newValue;history=[];render()}catch{toast('另一窗口的数据无法读取，请导出备份。')}}});if(loadError)toast('原有数据读取失败，已阻止覆盖，请导出备份检查。');

function prettyDate(d){const time=d.slice(10).replace('T',' ');d=dateDay(d);if(d===day())return '今天'+time;if(d===shift(day(),1,'day'))return '明天'+time;return new Date(d+'T12:00:00').toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+time;}
function renderCalendar(past){
  const box=$('#forecast'),today=day();
  const toolbar=node('div',undefined,'forecast-toolbar'),left=node('div');
  const [year,month]=calendarMonth.split('-').map(Number);
  const move=delta=>{
    calendarMonth=day(new Date(year,month-1+delta,1,12)).slice(0,7);
    render();
  };
  const selectDate=filter=>{
    dateFilter=filter;
    completedPageNumber=1;
    render();
  };
  left.append(button('‹',()=>move(-1),'month-nav'),node('h2',`${year}年 ${month}月`),button('›',()=>move(1),'month-nav'));
  const back=button('回到今天',()=>{
    calendarMonth=today.slice(0,7);
    selectDate(today);
  },'today-jump');
  toolbar.append(left,back);

  // Index pending actions once. A plan and a deadline on the same day share one dot.
  const days=new Map();
  for(const task of db.tasks){
    const e=effective(db,task);
    if(e.done||e.dropped)continue;
    const due=dateDay(e.due);
    for(const key of new Set([due,dateDay(e.defer),dateDay(e.planned)])){
      if(!key)continue;
      if(!days.has(key))days.set(key,[]);
      days.get(key).push(key===due);
    }
  }
  const card=node('div',undefined,'calendar-card'),week=node('div',undefined,'week-row');
  for(const w of ['周一','周二','周三','周四','周五','周六','周日'])week.append(node('span',w));
  const grid=node('div',undefined,'calendar-grid'),first=new Date(year,month-1,1,12);
  const offset=(first.getDay()+6)%7,total=new Date(year,month,0).getDate(),cells=Math.ceil((offset+total)/7)*7;
  for(let i=0;i<cells;i++){
    const d=new Date(year,month-1,1-offset+i,12),key=day(d),outside=d.getMonth()!==month-1;
    const b=button('',()=>selectDate(key),'calendar-day'+(outside?' outside':'')+(key===today?' today':'')+(dateFilter===key?' selected-day':''));
    b.setAttribute('aria-label',key);
    b.setAttribute('aria-pressed',String(dateFilter===key));
    b.append(node('span',String(d.getDate()),'day-number'+(outside?' outside-number':'')));
    const events=days.get(key);
    if(events){
      const dots=node('span',undefined,'day-events');
      for(const due of events.slice(0,4)){
        const dot=node('i');
        dot.style.background=due?'var(--brand-accent)':'var(--brand-secondary)';
        dots.append(dot);
      }
      b.append(dots,node('span',`${events.length} 个事项`,'event-count'));
    }
    grid.append(b);
  }
  card.append(week,grid);
  const foot=node('div',undefined,'forecast-footer');
  const labels={past:'计划日期或截止日期早于今天',overdue:'已过截止时间','':'全部日程'};
  foot.append(node('span',labels[dateFilter]??dateFilter+' · 当日安排'));
  for(const [key,label] of [['past',showingCompleted()?'过去':'过去（'+past+'）'],['overdue','查看逾期'],['','全部日程']]){
    const option=button(label,()=>selectDate(key),key==='overdue'?'forecast-overdue':'');
    option.setAttribute('aria-pressed',String(dateFilter===key));
    foot.append(option);
  }
  box.append(toolbar,card,foot);
}
function updateProgress(){let all=scopeTasks().filter(t=>!effective(db,t).dropped);if(view==='perspective'){const p=db.perspectives.find(p=>p.id===selected);all=all.filter(t=>matches(db,t,p?.rules||{}))}const done=all.filter(t=>effective(db,t).done).length,percent=all.length?Math.round(done/all.length*100):0;$('#progress-number').textContent=all.length-done;$('#progress-percent').textContent=percent+'%';$('#progress-bar').style.width=percent+'%';$('#progress').hidden=['review','done','dropped','forecast','past'].includes(view)}
function closeEditor(){if(dirty&&!confirm('放弃尚未保存的修改？'))return;dirty=false;$('#editor').close();render()}
$('#editor').addEventListener('cancel',e=>{e.preventDefault();closeEditor()});$('#edit-form').addEventListener('input',()=>dirty=true);$('#edit-form').addEventListener('change',()=>dirty=true);for(const key of ['remaining','available','done'])$('#filter-'+key).onclick=()=>chooseFilter(key);$('#group').onclick=()=>{groupProjects=!groupProjects;writeView();render()};$('#sort').onclick=()=>{sortDue=!sortDue;writeView();render()};$('#new-folder').onclick=()=>edit('folder');$('#search-toggle').onclick=()=>$('#search').focus();$('#search-toggle').append(icon('search'));$('#search-icon').append(icon('search'));$('#detail-empty-icon').append(icon('check'));

const recentCompleted=new Set();let cleanupMode='immediate';const bulkSelection=new Set();let batchMode=false,dragging=null;const viewKey=()=>KEY+':views';
function readView(){completedPageNumber=1;let v={};try{v=JSON.parse(localStorage.getItem(viewKey())||'{}')[view+':'+selected]||{}}catch{}const p=view==='perspective'&&db.perspectives.find(p=>p.id===selected);cleanupMode=v.cleanupMode||'immediate';visibility=v.visibility||'remaining';sortDue=v.sortDue??(p?.sort==='due');groupProjects=v.groupProjects??(p?p.group!=='none':true);}
function writeView(){try{const views=JSON.parse(localStorage.getItem(viewKey())||'{}');views[view+':'+selected]={visibility,sortDue,groupProjects,cleanupMode};localStorage.setItem(viewKey(),JSON.stringify(views))}catch{toast('视图设置保存失败')}}
function roots(ids){const all=new Set(ids);return ids.filter(id=>{let parent=db.tasks.find(t=>t.id===id)?.parent;while(parent){if(all.has(parent))return false;parent=db.tasks.find(t=>t.id===parent)?.parent}return true})}
function renderBulk(rows){const box=$('#bulk-toolbar');box.replaceChildren();$('#batch-toggle').classList.toggle('active',batchMode);for(const id of bulkSelection)if(!rows.some(t=>t.id===id))bulkSelection.delete(id);if(!batchMode){box.hidden=true;return}box.hidden=false;box.append(node('span',`已选择 ${bulkSelection.size} 项`),button(showingCompleted()?'全选本页':'全选当前结果',()=>{for(const t of rows)bulkSelection.add(t.id);render()}),button('清空',()=>{bulkSelection.clear();render()}),button('批量修改',openBatch),button('移至今天',()=>{if(!bulkSelection.size)return;commit(()=>{for(const t of db.tasks)if(bulkSelection.has(t.id))t.planned=day()})}));if(!showingCompleted())box.append(button('完成',()=>commit(()=>{for(const id of roots([...bulkSelection]))complete(db,id,true)})));}
function wireTaskRow(row,t){
 const pick=node('input');pick.type='checkbox';pick.className='bulk-pick';pick.checked=bulkSelection.has(t.id);pick.hidden=!batchMode;pick.setAttribute('aria-label','选择 '+t.title);pick.onchange=()=>{pick.checked?bulkSelection.add(t.id):bulkSelection.delete(t.id);render()};row.prepend(pick);row.draggable=true;
 row.ondragstart=e=>{if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();return}dragging={kind:'task',ids:bulkSelection.has(t.id)?roots([...bulkSelection]):[t.id]};e.dataTransfer.setData('application/x-taskoranow',JSON.stringify(dragging));e.dataTransfer.effectAllowed='move';};
 row.ondragover=e=>{if(dragging?.kind==='task'){e.preventDefault();row.classList.add('drop-target')}};row.ondragleave=()=>row.classList.remove('drop-target');row.ondrop=e=>{e.preventDefault();e.stopPropagation();row.classList.remove('drop-target');if(dragging?.kind!=='task')return;const ids=dragging.ids;commit(()=>moveTasks(db,ids,t.project,e.shiftKey?t.id:t.parent,e.shiftKey?'':t.id));dragging=null;};
 row.oncontextmenu=e=>{e.preventDefault();const menu=$('#context-menu');menu.replaceChildren(button('编辑详情',()=>edit('task',t.id)),button('计划今天执行',()=>commit(()=>t.planned=day())),button('取消计划日期',()=>commit(()=>t.planned='')),button('添加子任务',()=>edit('task','',t.id)),button(t.done?'重新打开':'完成事项',()=>commit(()=>complete(db,t.id,!t.done))),button('复制事项',()=>commit(()=>{const ids=descendants(db,t.id),group=db.tasks.filter(x=>ids.has(x.id)),map=new Map(group.map(x=>[x.id,uid()]));db.tasks.push(...group.map(x=>({...structuredClone(x),id:map.get(x.id),parent:map.get(x.parent)||x.parent,title:x.id===t.id?x.title+'（副本）':x.title,done:false,completed:'',repeatNext:undefined})))})),button('放弃事项',()=>commit(()=>t.status='dropped')));menu.hidden=false;menu.style.left=Math.min(e.clientX,innerWidth-190)+'px';menu.style.top=Math.min(e.clientY,innerHeight-270)+'px';};
 if(tablet){
   row.draggable=false;
   row.addEventListener('click',e=>{
     if(!e.target.closest('button,input,label,a,select,textarea'))edit('task',t.id);
   });
   return;
 }
 row.addEventListener('dblclick',e=>{const title=e.target.closest('.task-title');if(!title)return;e.preventDefault();e.stopPropagation();if($('#editor').open){if(dirty&&!confirm('放弃尚未保存的修改？'))return;dirty=false;$('#editor').close()}title.contentEditable='true';title.draggable=false;title.focus();const original=t.title;let cancelled=false;const finish=()=>{title.contentEditable='false';const value=title.textContent.trim();if(!cancelled&&value&&value!==original)commit(()=>t.title=value);else render()};title.onblur=finish;title.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();title.blur()}if(ev.key==='Escape'){cancelled=true;title.blur()}};});
}
function dragTarget(element,kind,id){element.draggable=true;element.ondragstart=e=>{e.stopPropagation();dragging={kind,id};e.dataTransfer.setData('application/x-taskoranow',JSON.stringify(dragging));e.dataTransfer.effectAllowed='move'};element.ondragover=e=>{if(dragging){e.preventDefault();element.classList.add('drop-target')}};element.ondragleave=()=>element.classList.remove('drop-target');element.ondrop=e=>{e.preventDefault();e.stopPropagation();element.classList.remove('drop-target');if(!dragging)return;const payload=dragging;dragging=null;
 if(payload.kind==='task'&&kind==='project')commit(()=>moveTasks(db,payload.ids,id));
 else if(payload.kind==='task'&&kind==='inbox')commit(()=>moveTasks(db,payload.ids,''));
 else if(payload.kind==='task'&&kind==='tag')commit(()=>{const tag=db.tags.find(t=>t.id===id);for(const t of db.tasks)if(payload.ids.includes(t.id))t.tags=[...new Set([...t.tags,tag.name])]});
 else if(payload.kind==='project'&&(kind==='folder'||kind==='root'))commit(()=>{db.projects.find(p=>p.id===payload.id).folder=kind==='root'?'':id});
 else if(payload.kind==='folder'&&(kind==='folder'||kind==='root'))commit(()=>{const parent=kind==='root'?'':id;updateFolder(db,payload.id,parent);expandParents(parent)});
 else if(payload.kind==='tag'&&kind==='tag')commit(()=>{if(payload.id===id||tagIds(db,payload.id).has(id))throw Error('不能移入自身或子标签');db.tags.find(t=>t.id===payload.id).parent=id});
 else toast('任务请放入项目；项目与文件夹可以放入文件夹。');};}
function openBatch(){if(!bulkSelection.size){toast('请先选择事项');return}const f=$('#batch-fields');f.replaceChildren(field('移动到项目','project','', '__keep__',[['__keep__','保持不变'],['','收件箱'],...db.projects.map(p=>[p.id,p.name])]),field('状态','status','','',[['','保持不变'],['completed','完成'],['active','重新打开'],['dropped','放弃']]),field('计划日期','planned','date',''),field('清除计划日期','clearPlanned','checkbox',false),field('截止日期','due','date',''),field('清除截止日期','clearDue','checkbox',false),field('添加标签','addTags','text',''),field('移除标签','removeTags','text',''),field('标记','flagged','','',[['','保持不变'],['yes','标记'],['no','取消标记']]));$('#batch-title').textContent=`批量修改 ${bulkSelection.size} 项` ;$('#batch').showModal();}
$('#batch-form').onsubmit=e=>{e.preventDefault();const data=new FormData(e.target),v=n=>String(data.get(n)||'').trim();const ids=roots([...bulkSelection]);const ok=commit(()=>{if(v('project')!=='__keep__')moveTasks(db,ids,v('project'));for(const t of db.tasks.filter(t=>bulkSelection.has(t.id))){if(v('planned')||data.has('clearPlanned'))t.planned=data.has('clearPlanned')?'':v('planned');if(v('due')||data.has('clearDue'))t.due=data.has('clearDue')?'':v('due');const add=v('addTags').split(/[,，]/).map(s=>s.trim()).filter(Boolean),remove=v('removeTags').split(/[,，]/).map(s=>s.trim());t.tags=[...new Set([...t.tags,...add])].filter(t=>!remove.includes(t));if(v('flagged'))t.flagged=v('flagged')==='yes';}if(v('status'))for(const id of ids){const t=db.tasks.find(t=>t.id===id);if(v('status')==='dropped')t.status='dropped';else{t.status='active';complete(db,id,v('status')==='completed')}}});if(ok)$('#batch').close()};
$('#batch-toggle').onclick=()=>{batchMode=!batchMode;if(!batchMode)bulkSelection.clear();render()};$('#batch-close').onclick=()=>$('#batch').close();document.addEventListener('click',()=>$('#context-menu').hidden=true);document.addEventListener('dragend',()=>{dragging=null;document.querySelectorAll('.drop-target').forEach(e=>e.classList.remove('drop-target'))});
async function showBackups(){const box=$('#backup-list');box.replaceChildren(node('p','正在读取…'));$('#backup-dialog').showModal();try{const entries=await backups(KEY);box.replaceChildren();if(!entries.length)box.append(node('p','每次修改前自动保留快照，最多 20 份。'));for(const entry of entries){const row=node('div',undefined,'backup-row'),data=JSON.parse(entry.body);row.append(node('span',new Date(entry.time).toLocaleString('zh-CN')+` · ${data.tasks.length} 项任务`),button('恢复',()=>{if(confirm('恢复此快照？当前数据也会先保存为快照，可撤销。')&&commit(()=>db=normalize(data))){dirty=false;$('#editor').close();$('#backup-dialog').close();toast('已恢复快照')}}));box.append(row)}try{const remote=await cloud.cloudBackups();if(remote.length)box.append(node('h3','云端快照'));for(const item of remote){const row=node('div',undefined,'backup-row');row.append(node('span','云端版本 '+item.revision+' · '+new Date(item.saved_at).toLocaleString('zh-CN')),button('恢复到本机',async()=>{if(confirm('恢复云端快照到本机？当前数据会先备份。'))try{if(await cloud.restoreCloud(item.revision)){$('#backup-dialog').close();onChange();toast('快照已恢复，正在同步')}}catch(e){toast(e.message)}}));box.append(row)}}catch{box.append(node('p','云端快照暂不可用'))}}catch{box.replaceChildren(node('p','自动备份不可用，请使用 JSON 导出。'))}}
$('#backups').onclick=showBackups;$('#backups-close').onclick=()=>$('#backup-dialog').close();
function quickOpen(){const dialog=$('#quick-dialog');dialog.showModal();$('#quick-search').value='';renderQuick();$('#quick-search').focus()}
function renderQuick(){const q=$('#quick-search').value.toLowerCase(),box=$('#quick-results');box.replaceChildren();const entries=[...db.tasks.map(t=>({name:t.title,kind:'事项',go:()=>edit('task',t.id)})),...db.projects.map(p=>({name:p.name,kind:'项目',go:()=>go('projects',p.id)})),...db.folders.map(f=>({name:folderPath(db,f.id),kind:'文件夹',go:()=>go('folder',f.id)})),...db.tags.map(t=>({name:tagPath(db,t.id),kind:'标签',go:()=>go('tags',t.name)})),...db.perspectives.map(p=>({name:p.name,kind:'透视',go:()=>go('perspective',p.id)}))].filter(x=>x.name.toLowerCase().includes(q)).slice(0,50);for(const item of entries)box.append(button(item.name+'　· '+item.kind,()=>{$('#quick-dialog').close();item.go()}));if(!entries.length)box.append(node('p','没有匹配结果'));}
$('#quick-search').oninput=renderQuick;$('#quick-open').onclick=quickOpen;$('#quick-close').onclick=()=>$('#quick-dialog').close();
document.addEventListener('keydown',e=>{if(deleteDialog.open)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();quickOpen();return}if(e.target.closest('#quick-dialog')&&e.key==='Enter'&&e.target===$('#quick-search')){e.preventDefault();$('#quick-results button')?.click()}if(e.target.closest('#quick-dialog')&&e.key==='ArrowDown'){e.preventDefault();const buttons=[...$('#quick-results').querySelectorAll('button')],i=buttons.indexOf(document.activeElement);buttons[Math.min(i+1,buttons.length-1)]?.focus()}const row=document.activeElement.closest('.task');if(!row||document.activeElement.isContentEditable)return;if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const rows=[...document.querySelectorAll('.task')],i=rows.indexOf(row);rows[i+(e.key==='ArrowDown'?1:-1)]?.querySelector('.task-title').focus()}if(e.key==='Tab'&&document.activeElement.classList.contains('task-title')){e.preventDefault();const t=db.tasks.find(t=>t.id===row.dataset.id),parent=db.tasks.find(p=>p.id===t.parent);if(e.shiftKey&&parent)commit(()=>moveTasks(db,[t.id],t.project,parent.parent));else if(!e.shiftKey){const peers=db.tasks.filter(x=>x.project===t.project&&x.parent===t.parent),previous=peers[peers.indexOf(t)-1];if(previous)commit(()=>moveTasks(db,[t.id],t.project,previous.id))}}});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
const tablet = document.documentElement.classList.contains('tablet') ? installTablet({closeEditor}) : null;
const mobile = document.documentElement.classList.contains('mobile') ? installMobile({go, clearQuery:()=>{query=''}}) : null;
let lastDay=day(),dayTimer,nextRefresh;
dragTarget($('#library-root'),'root','');readView();render();

// Inherited deadlines come from these same tasks and projects. One timer
// handles both the next timed deadline and the local midnight rollover.
function scheduleDateRefresh(){
  clearTimeout(dayTimer);
  const now=new Date(),today=day(now);
  nextRefresh=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  for(const items of [db.tasks,db.projects]){
    for(const {due} of items){
      if(!due||due.length===10||dateDay(due)!==today)continue;
      const at=new Date(due).getTime();
      if(at>now&&at<nextRefresh)nextRefresh=at;
    }
  }
  dayTimer=setTimeout(refreshDay,Math.max(0,nextRefresh-Date.now())+100);
}
function refreshDay(){
  const today=day();
  if(today===lastDay&&Date.now()<nextRefresh)return;
  if(document.activeElement?.isContentEditable){
    document.activeElement.addEventListener('blur',refreshDay,{once:true});
    return;
  }
  if(today!==lastDay){
    if(view==='forecast'&&dateFilter===lastDay){
      dateFilter=today;
      calendarMonth=today.slice(0,7);
    }
    lastDay=today;
    completedPageNumber=1;
  }
  render();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay()});
window.addEventListener('pageshow',refreshDay);
window.addEventListener('focus',refreshDay);

function applyRemote(data){if(loadError||dirty||deleteDialog.open)return false;if(localStorage.getItem(KEY)!==lastStored)return false;try{const next=normalize(data),body=JSON.stringify(next);if(body===JSON.stringify(db))return true;queueBackup(KEY,JSON.stringify(db));localStorage.setItem(KEY,body);lastStored=body;db=next;history=[];render();return true}catch{return false}}
// The old guest store is considered only after a verified sign-in. Never
// use a cached owner id as proof of identity or import another account's data.
function offerGuestImport() {
  const key = 'taskoranow-v1';
  if (lastOwner || loadError || localStorage.getItem(key+':imported')) return;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const guest = normalize(JSON.parse(raw));
    if (!guest.tasks.length && !guest.projects.length) return;
    if (!confirm('发现旧版本机数据，是否导入当前账户？取消将保留原始数据。')) return;
    if (!JSON.parse(raw).schemaVersion) localStorage.setItem(key+'-before-upgrade',raw);
    const combined = mergeState(normalize({schemaVersion:3,tasks:[],projects:[]}),db,guest);
    if (combined.conflicts.length || !applyRemote(combined.data)) throw Error();
    localStorage.setItem(key+':imported','1');
  } catch { toast('无法合并旧版本机数据，已保留原始副本'); }
}
const cloud=installCloud({session,warn,offerGuestImport,getDb:()=>db,getKey:()=>KEY,
  apply:applyRemote,toast,backup:queueBackup,canApply:()=>!dirty&&!loadError&&!deleteDialog.open,
  onLock:()=>{dirty=false}});
onChange=()=>cloud.changed();
}
