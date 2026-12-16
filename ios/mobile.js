// Only expose a projection to the UI. The full workspace stays intact for sync.
import {normalize,uid,day,complete,sidebarCounts,available,inToday,effective,folderPath,tagPath,tagIds,matches,moveTasks,updateFolder,removeProject,removeFolder,descendants} from '../public/model.js';
import {mergeState} from '../public/merge.js';

function projectView(db) {
  const counts=sidebarCounts(db);
  const group=(type,x,path,count)=>({type,id:x.id,name:x.name,path,count,parent:x.parent||x.folder||'',mode:x.mode||'parallel',status:x.status||'active',raw:JSON.stringify(x)});
  const folders=db.folders.map(f=>group('folder',f,folderPath(db,f.id),counts.folders.get(f.id)));
  const projects=db.projects.map(p=>group('project',p,[folderPath(db,p.folder),p.name].filter(Boolean).join(' / '),counts.projects.get(p.id)));
  const tasks=db.tasks.map(t=>{
    const e=effective(db,t);
    let depth=0,parent=t.parent;
    while(parent){depth++;parent=db.tasks.find(x=>x.id===parent)?.parent}
    return {
      id:t.id,title:t.title,note:t.note||'',project:t.project,parent:t.parent,depth,
      tags:t.tags,labels:e.tags,planned:t.planned||'',due:t.due||'',start:t.defer||'',
      deadline:e.due,plan:e.planned,earliest:e.defer,estimate:t.estimate||0,
      marked:!!t.flagged,flagged:e.flagged,done:e.done,dropped:e.dropped,
      today:inToday(db,t),available:available(db,t),raw:JSON.stringify(t),
      unit:t.repeat?.unit||'',interval:t.repeat?.interval||1,from:t.repeat?.from||'schedule',
      completed:t.completed||''
    };
  });
  const tags=db.tags.map(tag=>{
    const children=tagIds(db,tag.id);
    const names=new Set(db.tags.filter(x=>children.has(x.id)).map(x=>x.name));
    const ids=tasks.filter(t=>!t.done&&!t.dropped&&t.labels.some(n=>names.has(n))).map(t=>t.id);
    return {id:tag.id,name:tagPath(db,tag.id),ids};
  });
  const perspectives=db.perspectives.map(p=>{
    const rows=db.tasks.filter(t=>matches(db,t,p.rules));
    if(p.sort==='due')rows.sort((a,b)=>(effective(db,a).due||'9999').localeCompare(effective(db,b).due||'9999'));
    return {id:p.id,name:p.name,ids:rows.map(t=>t.id)};
  });
  return {tasks,folders,projects,tags,perspectives};
}

function mutate(db,a){
  const list=db[{task:'tasks',project:'projects',folder:'folders'}[a.type]];
  if(!list)throw Error('未知类型');
  let item=list.find(t=>t.id===a.id);
  if(a.id&&!item)throw Error('此项已被删除');
  if(a.raw&&!same(item,JSON.parse(a.raw)))throw Error('内容已在其他设备更新，请关闭后重新编辑');
  if(a.op==='delete'){
    if(!item)throw Error('请选择要删除的内容');
    if(a.type==='folder')removeFolder(db,item.id);
    else if(a.type==='project')removeProject(db,item.id);
    else {const ids=descendants(db,item.id);db.tasks=db.tasks.filter(t=>!ids.has(t.id))}
  }else if(a.op==='toggle')complete(db,item.id,!item.done);
  else if(a.op==='flag')item.flagged=!item.flagged;
  else if(a.op==='plan')item.planned=a.date;
  else if(a.op==='save'){
    if(!item){item={id:uid()};list.push(item)}
    if(a.type==='task'){
      if(a.start&&a.due&&a.start.slice(0,10)>a.due.slice(0,10))throw Error('截止不能早于推迟日期');
      // Do not replace absent web fields with empty editor defaults.
      // Otherwise a phone title edit can conflict with a new web note.
      const edits={title:a.title.trim(),note:a.note,tags:a.tags,planned:a.planned,due:a.due,
        defer:a.start,flagged:a.marked,estimate:a.estimate,
        repeat:a.unit?{unit:a.unit,interval:a.interval,from:a.from}:null};
      for(const [key,value] of Object.entries(edits)){
        if(value || item[key]!==undefined)item[key]=value;
      }
      if(item.project!==a.project||item.parent!==a.parent)moveTasks(db,[item.id],a.project,a.parent);
    }else if(a.type==='project'){
      if(a.parent&&!db.folders.some(f=>f.id===a.parent))throw Error('文件夹已不存在');
      Object.assign(item,{name:a.name.trim(),folder:a.parent,mode:a.mode});
    }else updateFolder(db,item.id,a.parent,a.name);
  }else throw Error('未知操作');
  return JSON.stringify(normalize(db));
}
export function mobile(a){
  const db=normalize(JSON.parse(a.local));
  if(a.op==='view')return projectView(db);
  if(a.op==='same')return same(db,JSON.parse(a.other));
  if(a.op==='merge'){
    const remote=normalize(JSON.parse(a.remote));
    const {data,conflicts}=mergeState(normalize(JSON.parse(a.base)),db,remote,a.prefer||'');
    return {local:JSON.stringify(data),upload:!same(data,remote),conflicts:conflicts.map(c=>{
      const [key,id,field]=c.path.split('/');
      const x=db[key]?.find(x=>x.id===id)||remote[key]?.find(x=>x.id===id);
      return (x?.title||x?.name||'排列顺序')+(field?' · '+field:'');
    })};
  }
  return mutate(db,a);
}
