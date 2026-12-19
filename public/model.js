// Shared, DOM-free task model used by the browser and Cloudflare API.
export const SCHEMA = 3;
export const uid = () => crypto.randomUUID();
export const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const localNow=()=>day()+'T'+String(new Date().getHours()).padStart(2,'0')+':'+String(new Date().getMinutes()).padStart(2,'0');
export const dateDay = value => (value || '').slice(0, 10);
export function validateDate(value) {
  if (!value) return;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value)) throw Error('日期格式错误');
  const d = new Date(value.length === 10 ? value + 'T12:00:00' : value);
  if (!Number.isFinite(d.getTime()) || day(d) !== dateDay(value) || value.length > 10 && (d.getHours() !== +value.slice(11,13) || d.getMinutes() !== +value.slice(14,16))) throw Error('日期不存在');
}
export function descendants(db, id) { const ids=new Set([id]);let changed=true;while(changed){changed=false;for(const t of db.tasks)if(ids.has(t.parent)&&!ids.has(t.id)){ids.add(t.id);changed=true}}return ids; }
export const children = (db,id) => db.tasks.filter(t => t.parent === id);
export function folderIds(db,id) {return treeIds(db.folders,id)}
export function tagIds(db,id) {return treeIds(db.tags,id)}
function treeIds(items,id) { const ids=new Set([id]);let changed=true;while(changed){changed=false;for(const x of items)if(ids.has(x.parent)&&!ids.has(x.id)){ids.add(x.id);changed=true}}return ids; }
function validateTree(items,label) {
  for(const item of items){item.parent ||= '';if(item.parent&&!items.some(x=>x.id===item.parent))item.parent='';const seen=new Set([item.id]);let cur=item;while(cur.parent){if(seen.has(cur.parent))throw Error(`${label}不能移动到自身或自己的后代中`);seen.add(cur.parent);cur=items.find(x=>x.id===cur.parent);}}
}
export function validateFolders(db){validateTree(db.folders,'文件夹')}
export function folderPath(db,id){return treePath(db.folders,id)}
export function tagPath(db,id){return treePath(db.tags,id)}
function treePath(items,id){const parts=[],seen=new Set();while(id&&!seen.has(id)){seen.add(id);const x=items.find(x=>x.id===id);if(!x)break;parts.unshift(x.name);id=x.parent}return parts.join(' / ')}
export function updateFolder(db,id,parent,name) {
  const folder=db.folders.find(f=>f.id===id);
  if(!folder) throw Error('文件夹已不存在，请重新选择');
  const nextName=(name??folder.name).trim();
  if(!nextName) throw Error('请输入文件夹名称');
  if(parent&&!db.folders.some(f=>f.id===parent)) throw Error('上级文件夹已不存在，请重新选择');
  if(parent&&folderIds(db,id).has(parent)) throw Error('不能移入自身或子文件夹');
  Object.assign(folder,{name:nextName,parent});
}
export function removeProject(db,id){
  if(!id||!db.projects.some(project=>project.id===id))return;
  db.projects=db.projects.filter(project=>project.id!==id);
  // Keep task ids, parent relationships and attachments intact.
  for(const task of db.tasks)if(task.project===id)task.project='';
}
export function removeFolder(db,id){const f=db.folders.find(f=>f.id===id);if(!f)return;for(const c of db.folders)if(c.parent===id)c.parent=f.parent||'';for(const p of db.projects)if(p.folder===id)p.folder=f.parent||'';db.folders=db.folders.filter(f=>f.id!==id)}
function strings(values){return [...new Set((Array.isArray(values)?values:[]).filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim()))]}
export function normalize(raw){
  if(!raw||!Array.isArray(raw.tasks)||!Array.isArray(raw.projects))throw Error('备份格式不正确');
  if(raw.schemaVersion>SCHEMA)throw Error('数据来自更新版本，请先更新应用');
  const db=structuredClone(raw);const legacy=!raw.schemaVersion;
  for(const key of ['tasks','projects','folders','perspectives','tags']){db[key]??=[];if(!Array.isArray(db[key]))throw Error('备份格式不正确');const ids=new Set();for(const x of db[key]){if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id))throw Error('备份包含无效或重复标识');ids.add(x.id);}}
  for(const t of db.tasks){if(typeof t.title!=='string'||!t.title.trim())throw Error('任务缺少标题');t.tags=strings(t.tags);t.mode??='parallel';t.status??='active';t.parent||='';t.project||='';if(!['active','dropped'].includes(t.status))throw Error('任务状态无效');if(t.project&&!db.projects.some(p=>p.id===t.project))t.project='';if(legacy&&t.flagged&&!t.planned&&!t.unscheduled)t.planned=day();
    if(t.unscheduled!==undefined&&typeof t.unscheduled!=='boolean')throw Error('排期状态格式错误');
    if(t.planned||t.defer||t.due)delete t.unscheduled;
  }
  for(const p of db.projects){if(typeof p.name!=='string'||!p.name.trim())throw Error('项目缺少名称');p.tags=strings(p.tags);p.mode??='parallel';p.status??='active';p.reviewDays??=7;if(!['active','hold','completed','dropped'].includes(p.status))throw Error('项目状态无效');if(!Number.isInteger(p.reviewDays)||p.reviewDays<1)throw Error('回顾间隔无效');if(p.folder&&!db.folders.some(f=>f.id===p.folder))p.folder='';}
  for(const item of [...db.tasks,...db.projects]){for(const key of ['flagged','done','autoComplete'])if(item[key]!==undefined&&typeof item[key]!=='boolean')throw Error('状态字段格式错误');for(const key of ['due','defer','planned'])validateDate(item[key]);if(item.note&&typeof item.note!=='string')throw Error('备注格式错误');if(!['parallel','sequential','single'].includes(item.mode))throw Error('执行方式无效');if(item.estimate!==undefined&&(!Number.isFinite(item.estimate)||item.estimate<0))throw Error('预计用时无效');if(item.repeat&&(!['day','week','month','weekday'].includes(item.repeat.unit)||!Number.isInteger(item.repeat.interval)||item.repeat.interval<1||item.repeat.interval>3660||!['schedule','completion'].includes(item.repeat.from)))throw Error('重复规则无效');}
  for(const f of db.folders)if(typeof f.name!=='string'||!f.name.trim())throw Error('文件夹缺少名称');validateFolders(db);
  const names=new Set();for(const tag of db.tags){if(typeof tag.name!=='string'||!tag.name.trim()||names.has(tag.name))throw Error('标签名称缺失或重复');names.add(tag.name);tag.status??='active';if(!['active','hold','dropped'].includes(tag.status))throw Error('标签状态无效');}validateTree(db.tags,'标签');
  for(const name of strings([...db.tasks,...db.projects].flatMap(x=>x.tags)))if(!names.has(name)){db.tags.push({id:'tag:'+name,name,parent:'',status:'active'});names.add(name);}
  for(const p of db.perspectives){if(typeof p.name!=='string'||!p.name.trim())throw Error('透视缺少名称');p.rules??={};validateRules(p.rules);}
  for(const t of db.tasks){const seen=new Set([t.id]);let cur=t;while(cur.parent){const par=db.tasks.find(x=>x.id===cur.parent);if(!par){cur.parent='';break}if(seen.has(par.id))throw Error('任务层级存在循环');seen.add(par.id);if((par.project||'')!==(t.project||''))throw Error('父子任务必须属于同一项目');cur=par;}}
  db.schemaVersion=SCHEMA;return db;
}
function validateRules(r,depth=0){
 if(!r||typeof r!=='object'||Array.isArray(r)||depth>8)throw Error('透视规则无效或嵌套过深');
 const supported=new Set(['all','any','not','status','flagged','project','folder','tag','due','planned','maxEstimate','text','hasNote']);
 for(const key of Object.keys(r))if(!supported.has(key))throw Error('不支持的透视条件：'+key);
 for(const key of ['status','project','folder','tag','due','planned','text'])if(r[key]!==undefined&&typeof r[key]!=='string')throw Error('透视条件格式错误');
 for(const key of ['flagged','hasNote'])if(r[key]!==undefined&&typeof r[key]!=='boolean')throw Error('透视条件格式错误');
 if(r.maxEstimate!==undefined&&(!Number.isFinite(r.maxEstimate)||r.maxEstimate<0))throw Error('透视时长条件无效');
 if(r.status&&!['any','remaining','available','first','blocked','done','dropped'].includes(r.status))throw Error('透视状态条件无效');
 if(r.due&&!['overdue','today','week'].includes(r.due)||r.planned&&r.planned!=='today')throw Error('透视日期条件无效');
 for(const key of ['all','any'])if(r[key]){if(!Array.isArray(r[key])||r[key].length>50)throw Error('透视规则无效');r[key].forEach(c=>validateRules(c,depth+1));}if(r.not)validateRules(r.not,depth+1);
}
export function ancestry(db,t){const result=[],seen=new Set();let cur=t;while(cur&&!seen.has(cur.id)){seen.add(cur.id);result.push(cur);cur=db.tasks.find(x=>x.id===cur.parent)}const p=db.projects.find(p=>p.id===t.project);if(p)result.push(p);return result;}
export function effective(db,t){
  const chain=ancestry(db,t);
  // Opting out only affects this task's dates. Keep the rest of its inheritance.
  const dates=t.unscheduled&&!t.planned&&!t.defer&&!t.due?[t]:chain;
  const due=dates.map(x=>x.due).filter(Boolean).sort((a,b)=>(a.length===10?a+'T23:59':a).localeCompare(b.length===10?b+'T23:59':b)),defer=dates.map(x=>x.defer).filter(Boolean).sort((a,b)=>(a.length===10?a+'T00:00':a).localeCompare(b.length===10?b+'T00:00':b));const tags=[];for(const x of [...chain].reverse()){for(const name of x.tags||[]){const tag=db.tags.find(x=>x.name===name),parent=tag&&db.tags.find(x=>x.id===tag.parent);if(parent?.exclusive){for(let i=tags.length-1;i>=0;i--){const old=db.tags.find(x=>x.name===tags[i]);if(old?.parent===parent.id)tags.splice(i,1);}}if(!tags.includes(name))tags.push(name);}}
  return {due:due[0]||'',defer:defer.at(-1)||'',planned:dates.find(x=>x.planned)?.planned||'',flagged:chain.some(x=>x.flagged),tags,done:!!t.done||chain.some(x=>x!==t&&(x.done||x.status==='completed')),dropped:chain.some(x=>x.status==='dropped'),hold:chain.some(x=>x.status==='hold')};}
function nowValue(date){return date.length===10?date+'T23:59':date.slice(0,16)}
function deferred(value,date){return value&&(value.length===10?value>dateDay(date):value>nowValue(date))}
export function available(db,t,date=localNow(),seen=new Set()){
  if(seen.has(t.id))return false;seen.add(t.id);const e=effective(db,t);if(e.done||e.dropped||e.hold||deferred(e.defer,date))return false;
  if(t.unscheduled&&deferred(db.projects.find(p=>p.id===t.project)?.defer,date))return false;
  for(const name of e.tags){let tag=db.tags.find(x=>x.name===name);const ids=new Set();while(tag&&!ids.has(tag.id)){ids.add(tag.id);if(tag.status!=='active')return false;tag=db.tags.find(x=>x.id===tag.parent)}}
  const parent=db.tasks.find(x=>x.id===t.parent);if(parent&&!available(db,parent,date,seen))return false;const owner=parent||db.projects.find(p=>p.id===t.project);if(owner?.mode==='sequential'){const peers=db.tasks.filter(x=>(x.parent||'')===(t.parent||'')&&(x.project||'')===(t.project||''));const first=peers.find(x=>{const s=effective(db,x);return !s.done&&!s.dropped});if(first?.id!==t.id)return false}return true;
}
export function firstAvailable(db,t,date){if(!available(db,t,date)||children(db,t.id).some(x=>!effective(db,x).done&&!effective(db,x).dropped))return false;const p=db.projects.find(x=>x.id===t.project);if(p?.mode==='single')return true;return db.tasks.filter(x=>(x.parent||'')===(t.parent||'')&&(x.project||'')===(t.project||'')).find(x=>available(db,x,date))?.id===t.id;}
// Keep date membership separate from completion so progress and history use the same scope.
export function scheduledOn(e,date){
  return dateDay(e.planned)===date || dateDay(e.due)===date;
}
// Date-only deadlines stay valid through the entire local day.
export function isOverdue(due,now=localNow()){
  return !!due && (due.length===10 ? due<dateDay(now) : due<=now);
}
export function matchesForecast(e,filter,now=localNow()){
  if(!filter)return !!(e.planned||e.due||e.defer);
  if(filter==='overdue')return isOverdue(e.due,now);
  if(filter==='past'){
    const today=dateDay(now);
    return isOverdue(e.due,today) || (!!e.planned && dateDay(e.planned)<today);
  }
  return scheduledOn(e,filter) || dateDay(e.defer)===filter;
}
function isToday(e,date){
  return !e.done && !e.dropped && scheduledOn(e,dateDay(date));
}
export function inToday(db,t,date=day()){return isToday(effective(db,t),date)}
export function sidebarCounts(db,date=day()){
  const projects=new Map(db.projects.map(p=>[p.id,0]));
  let today=0,past=0;
  for(const task of db.tasks){
    const state=effective(db,task);
    if(isToday(state,date))today++;
    if(!state.done&&!state.dropped&&matchesForecast(state,'past',dateDay(date)))past++;
    if(task.project&&!state.done&&!state.dropped)
      projects.set(task.project,projects.get(task.project)+1);
  }
  const folders=new Map(db.folders.map(f=>[f.id,0]));
  const parents=new Map(db.folders.map(f=>[f.id,f.parent]));
  for(const project of db.projects){
    for(let id=project.folder;id;id=parents.get(id))
      folders.set(id,folders.get(id)+projects.get(project.id));
  }
  return {projects,folders,today,past};
}
export function shift(date,n,unit){const time=date.slice(10);const d=new Date(dateDay(date)+'T12:00:00');if(unit==='month'){const original=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);d.setDate(Math.min(original,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))}else if(unit==='weekday'){let left=n;while(left>0){d.setDate(d.getDate()+1);if(d.getDay()!==0&&d.getDay()!==6)left--;}}else d.setDate(d.getDate()+n*(unit==='week'?7:1));return day(d)+time;}
function advanceItem(item,rule,date){const copy=structuredClone(item);copy.done=false;copy.completed='';copy.status='active';delete copy.repeatNext;for(const field of ['due','defer','planned'])if(item[field])copy[field]=shift(rule.from==='completion'?date+item[field].slice(10):item[field],rule.interval,rule.unit);if(!copy.due&&!copy.defer&&!copy.planned)copy.planned=shift(date,rule.interval,rule.unit);return copy;}
export function complete(db,id,done,date=day()){
  const root=db.tasks.find(t=>t.id===id);if(!root)return;const ids=descendants(db,id);for(const t of db.tasks.filter(t=>ids.has(t.id))){t.done=done;t.completed=done?date:'';}
  if(done&&root.repeat&&!root.repeatNext){const group=db.tasks.filter(t=>ids.has(t.id)),map=new Map(group.map(t=>[t.id,uid()])),copies=group.map(t=>{const c=advanceItem(t,root.repeat,date);c.id=map.get(t.id);c.parent=map.get(t.parent)||t.parent;return c});const index=Math.max(...group.map(t=>db.tasks.indexOf(t)))+1;db.tasks.splice(index,0,...copies);root.repeatNext=map.get(root.id);}
  if(done){let parent=db.tasks.find(t=>t.id===root.parent);while(parent){const siblings=children(db,parent.id);if(parent.autoComplete&&siblings.every(t=>{const s=effective(db,t);return s.done||s.dropped})){complete(db,parent.id,true,date);return;}else break;parent=db.tasks.find(t=>t.id===parent.parent)}const project=db.projects.find(p=>p.id===root.project);if(project?.autoComplete&&db.tasks.filter(t=>t.project===project.id).every(t=>{const s=effective(db,t);return s.done||s.dropped}))setProjectStatus(db,project.id,'completed',date);}
}
export function setProjectStatus(db,id,status,date=day()){const p=db.projects.find(p=>p.id===id);if(!p)return;p.status=status;if(status==='completed'){p.completed=date;for(const t of db.tasks.filter(t=>t.project===id&&!t.done)){t.done=true;t.completed=date;}if(p.repeat&&!p.repeatNext){const copy=advanceItem(p,p.repeat,date);copy.id=uid();copy.name=p.name;const tasks=db.tasks.filter(t=>t.project===id),map=new Map(tasks.map(t=>[t.id,uid()]));db.projects.splice(db.projects.indexOf(p)+1,0,copy);for(const t of tasks){const c=advanceItem(t,p.repeat,date);c.id=map.get(t.id);c.project=copy.id;c.parent=map.get(t.parent)||'';db.tasks.push(c)}p.repeatNext=copy.id;}}}
export function moveTasks(db,ids,project,parent='',before='') {if(project&&!db.projects.some(p=>p.id===project))throw Error('目标项目不存在');const all=new Set(ids.flatMap(id=>[...descendants(db,id)]));if(all.has(parent))throw Error('不能将任务移动到自身或子任务下');const par=db.tasks.find(t=>t.id===parent);if(parent&&!par)throw Error('目标父任务不存在');if(par&&(par.project||'')!==(project||''))throw Error('父子任务必须属于同一项目');for(const t of db.tasks)if(all.has(t.id))t.project=project||'';for(const id of ids){const t=db.tasks.find(t=>t.id===id);if(t&&!all.has(t.parent))t.parent=parent;}const moving=db.tasks.filter(t=>all.has(t.id));db.tasks=db.tasks.filter(t=>!all.has(t.id));let index=before?db.tasks.findIndex(t=>t.id===before):-1;if(index<0)index=db.tasks.length;db.tasks.splice(index,0,...moving);}
export function renameTag(db,id,name){name=name.trim();const tag=db.tags.find(t=>t.id===id);if(!tag||!name)throw Error('请输入标签名称');if(db.tags.some(t=>t.id!==id&&t.name===name))throw Error('标签名称已存在');const old=tag.name;tag.name=name;for(const x of [...db.tasks,...db.projects])x.tags=(x.tags||[]).map(n=>n===old?name:n);function visit(r){if(r.tag===old)r.tag=name;for(const k of ['all','any'])r[k]?.forEach(visit);if(r.not)visit(r.not);}for(const p of db.perspectives)visit(p.rules);}
export function removeTag(db,id){const t=db.tags.find(t=>t.id===id);if(!t)return;for(const c of db.tags)if(c.parent===id)c.parent=t.parent||'';for(const x of [...db.tasks,...db.projects])x.tags=(x.tags||[]).filter(n=>n!==t.name);db.tags=db.tags.filter(t=>t.id!==id);}
export function matches(db,t,r,date=localNow()) {const e=effective(db,t),avail=available(db,t,date);if(r.all&&!r.all.every(c=>matches(db,t,c,date)))return false;if(r.any&&!r.any.some(c=>matches(db,t,c,date)))return false;if(r.not&&matches(db,t,r.not,date))return false;const status=r.status||'any';if(status==='done'&&!e.done||status==='dropped'&&!e.dropped||['remaining','available','blocked','first'].includes(status)&&(e.done||e.dropped))return false;if(status==='available'&&!avail||status==='blocked'&&avail||status==='first'&&!firstAvailable(db,t,date))return false;if(r.flagged&&!e.flagged)return false;if(r.project&&t.project!==r.project)return false;if(r.folder){const p=db.projects.find(p=>p.id===t.project);if(!p||!folderIds(db,r.folder).has(p.folder))return false;}if(r.tag){const tag=db.tags.find(x=>x.name===r.tag),names=tag?db.tags.filter(x=>tagIds(db,tag.id).has(x.id)).map(x=>x.name):[r.tag];if(!e.tags.some(n=>names.includes(n)))return false;}if(r.due==='overdue'&&!isOverdue(e.due,date))return false;if(r.due==='today'&&!(e.due&&dateDay(e.due)<=dateDay(date)))return false;if(r.due==='week'&&!(e.due&&dateDay(e.due)<=dateDay(shift(dateDay(date),7,'day'))))return false;if(r.planned==='today'&&!(e.planned&&dateDay(e.planned)<=dateDay(date)))return false;if(r.text&&![t.title,t.note,...e.tags].join(' ').toLowerCase().includes(r.text.toLowerCase()))return false;if(r.maxEstimate&&!(t.estimate>0&&t.estimate<=r.maxEstimate))return false;if(r.hasNote&&!t.note)return false;return true;}
