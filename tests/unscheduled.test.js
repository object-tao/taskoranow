import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,effective,inToday,sidebarCounts,available,complete} from '../public/model.js';

const today='2026-12-18';
function fixture(){
  return normalize({
    schemaVersion:3,
    projects:[{id:'p',name:'工作',planned:today,flagged:true,tags:['办公'],due:today+'T17:30'}],
    tasks:[
      {id:'a',title:'上级事项',project:'p',planned:today+'T10:00'},
      {id:'b',title:'仅记录',project:'p',parent:'a',note:'备忘',unscheduled:true},
      {id:'c',title:'另一项',project:'p',parent:'a'}
    ]
  });
}

test('暂不安排仅移除当前任务的排期，保留上级标记、标签、归属、备注及项目计数',()=>{
  const db=fixture();
  const task=db.tasks[1];
  db.projects[0].defer='2026-12-17';
  const e=effective(db,task);
  assert.deepEqual([e.planned,e.due,e.defer],['','','']);
  assert.equal(e.flagged,true);
  assert.deepEqual(e.tags,['办公']);
  assert.equal(task.note,'备忘');
  assert.equal(task.parent,'a');
  assert.equal(inToday(db,task,today),false);
  assert.equal(sidebarCounts(db,today).projects.get('p'),3);
  assert.equal(sidebarCounts(db,today).today,2);
  assert.equal(effective(db,db.tasks[2]).planned,today+'T10:00');
  assert.equal(db.projects[0].due,today+'T17:30');
});

test('恢复继承或重新排期后恢复日期，后续清空本地日期不会意外保留旧开关',()=>{
  const db=fixture();
  delete db.tasks[1].unscheduled;
  assert.equal(effective(db,db.tasks[1]).planned,today+'T10:00');
  for(const key of ['planned','defer','due']){
    const copy=fixture();
    copy.tasks[1][key]=today;
    const saved=normalize(copy);
    assert.equal(saved.tasks[1].unscheduled,undefined);
    assert.equal(inToday(saved,saved.tasks[1],today),true);
  }
});

test('取消排期不绕过项目推迟日期，也不阻止重复任务创建下一次排期',()=>{
  const db=fixture();
  db.projects[0].defer='2027-01-01';
  const task=db.tasks[1];
  task.parent='';
  assert.equal(available(db,task,today),false);
  task.repeat={unit:'day',interval:1,from:'completion'};
  complete(db,task.id,true,today);
  const saved=normalize(db);
  const next=saved.tasks.find(t=>t.title===task.title&&!t.done);
  assert.equal(next.planned,'2026-12-19');
  assert.equal(next.unscheduled,undefined);
});

test('拒绝非布尔的暂不安排状态',()=>{
  const db=fixture();
  db.tasks[1].unscheduled='false';
  assert.throws(()=>normalize(db),/排期状态/);
});
