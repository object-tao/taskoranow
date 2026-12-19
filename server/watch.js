import {complete, effective, normalize, validateDate} from '../public/model.js';

// Only pending actions are cached on the watch. Never round-trip a reduced
// document through /state: doing so could erase fields owned by other clients.
export function watchRows(db,doneByDay=Object.create(null)) {
  const names = new Map(db.projects.map(p=>[p.id,p.name]));
  const rows = [];
  for (const t of db.tasks) {
    const e=effective(db,t);
    if(e.dropped) continue;
    if(e.done){
      for(const key of new Set([e.planned.slice(0,10),e.due.slice(0,10)])){
        if(key)doneByDay[key]=(doneByDay[key]||0)+1;
      }
      continue;
    }
    rows.push({id:t.id, title:t.title, parent:t.parent || '', project:names.get(t.project) || '',
      note:t.note || '', estimate:t.estimate || 0, flagged:!!e.flagged,
      plan:e.planned, due:e.due, start:e.defer, detached:!!t.unscheduled, ownPlan:t.planned || ''});
  }
  return rows;
}

export function watchEdit(db,command) {
  const {op,id,date,title,previous}=command;
  if(typeof id!=='string'||!id||typeof title!=='string'||!title.trim()) throw Error('无效事项');
  const t=db.tasks.find(item=>item.id===id);
  if(op==='add'){
    if(t) return t.title===title?'applied':'conflict';
    if(!/^[a-f0-9-]{36}$/i.test(id)||title.length>1000) throw Error('新事项格式无效');
    db.tasks.push({id,title});
  } else {
    if(!['plan','complete'].includes(op)||typeof date!=='string'||date.length!==10)throw Error('无效操作');
    validateDate(date);
    if(!t) return 'conflict';
    const e=effective(db,t);
    if(op==='complete'&&e.done)return 'applied';
    if(e.dropped||e.done||t.title!==title)return 'conflict';
    if(op==='complete') complete(db,id,true,date);
    else {
      if(t.planned===date)return 'applied';
      if((t.planned||'')!==previous)return 'conflict';
      t.planned=date;
      delete t.unscheduled;
    }
  }
  return 'changed';
}

export async function handleWatch(request,env,owner,json,limit) {
  if(request.headers.get('x-workspace-owner')!==owner)return json({error:'请重新登录'},403);
  if(!['GET','POST'].includes(request.method))return json({error:'操作不支持'},405);
  let command;
  if(request.method==='POST'){
    const raw=await request.text();
    if(raw.length>limit)return json({error:'操作过大'},413);
    try {command=JSON.parse(raw)} catch {return json({error:'无法读取操作'},400)}
    if(!command||typeof command!=='object')return json({error:'无效操作'},400);
  }
  // Apply one explicit action to the freshest version, retrying a concurrent
  // writer. Replaying a lost acknowledgement cannot toggle an action back.
  for(let attempt=0;attempt<3;attempt++){
    const row=await env.DB.prepare('SELECT revision,data FROM workspace WHERE owner=?').bind(owner).first();
    let db=normalize(row?JSON.parse(row.data):{schemaVersion:3,tasks:[],projects:[]});
    let result='read';
    if(command){
      try {
        result=watchEdit(db,command);
        if(result==='changed')db=normalize(db);
      } catch { return json({error:'操作无效'},400) }
      if(result==='changed'){
        const data=JSON.stringify(db);
        if(new TextEncoder().encode(data).length>limit-128)return json({error:'任务数据过大'},413);
        const statement=row
          ?env.DB.prepare("UPDATE workspace SET data=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE owner=? AND revision=?").bind(data,owner,row.revision)
          :env.DB.prepare('INSERT INTO workspace(owner,revision,data) VALUES(?,1,?) ON CONFLICT(owner) DO NOTHING').bind(owner,data);
        if(!(await statement.run()).meta.changes)continue;
      }
    }
    const doneByDay=Object.create(null);
    return json({owner,rows:watchRows(db,doneByDay),doneByDay,conflict:result==='conflict'});
  }
  return json({error:'云端忙，请稍后重试'},409);
}
