import {test} from 'node:test';import assert from 'node:assert/strict';import {normalize,removeFolder,removeProject} from '../public/model.js';import {mergeState} from '../public/merge.js';
const state=tasks=>normalize({schemaVersion:3,tasks,projects:[]});
test('同步合并不同任务及同一任务的不同字段',()=>{const base=state([{id:'a',title:'a',note:'原备注'}]),local=structuredClone(base),remote=structuredClone(base);local.tasks[0].title='本机标题';remote.tasks[0].note='远程备注';local.tasks.push({id:'b',title:'本机新增'});remote.tasks.push({id:'c',title:'远程新增'});const r=mergeState(base,local,remote);assert.equal(r.conflicts.length,0);assert.equal(r.data.tasks.length,3);assert.equal(r.data.tasks[0].title,'本机标题');assert.equal(r.data.tasks[0].note,'远程备注')});
test('同一字段冲突需明确选择，非冲突字段始终保留',()=>{const base=state([{id:'a',title:'a'}]),l=structuredClone(base),r=structuredClone(base);l.tasks[0].title='左';r.tasks[0].title='右';r.tasks[0].note='备注';assert.equal(mergeState(base,l,r).conflicts.length,1);const picked=mergeState(base,l,r,'remote');assert.equal(picked.data.tasks[0].title,'右');assert.equal(picked.data.tasks[0].note,'备注')});
test('删除传播和删除/修改冲突区分处理',()=>{const base=state([{id:'a',title:'a'}]),l=state([]),r=structuredClone(base);assert.equal(mergeState(base,l,r).data.tasks.length,0);r.tasks[0].title='修改';assert.equal(mergeState(base,l,r).conflicts.length,1);assert.equal(mergeState(base,l,r,'remote').data.tasks[0].title,'修改')});
test('远程重排序保留，两端重排序冲突不丢失任务',()=>{const base=state([{id:'a',title:'a'},{id:'b',title:'b'},{id:'c',title:'c'}]),l=structuredClone(base),r=structuredClone(base);r.tasks.reverse();assert.equal(mergeState(base,l,r).data.tasks[0].id,'c');l.tasks=[l.tasks[1],l.tasks[0],l.tasks[2]];const result=mergeState(base,l,r);assert.ok(result.conflicts.some(c=>c.path==='tasks/order'));assert.equal(new Set(result.data.tasks.map(t=>t.id)).size,3)});

test('删除项目和文件夹同步后不复现，任务与子任务移回收件箱',()=>{
 const base=normalize({
  schemaVersion:3,
  folders:[{id:'f',name:'工作'},{id:'s',name:'文档',parent:'f'}],
  projects:[{id:'p',name:'上线',folder:'f'},{id:'q',name:'计划',folder:'f'}],
  tasks:[{id:'1',title:'开发',project:'p'},{id:'2',title:'联调',parent:'1',project:'p',done:true},{id:'3',title:'安排',project:'q'}]
 });
 const local=structuredClone(base),remote=structuredClone(base);
 removeProject(local,'p');
 removeFolder(local,'f');
 remote.tasks[0].note='其他设备新增的备注';
 const {data,conflicts}=mergeState(base,local,remote);
 assert.deepEqual(conflicts,[]);
 assert.deepEqual(data.projects.map(p=>[p.id,p.folder]),[['q','']]);
 assert.deepEqual(data.folders.map(f=>[f.id,f.parent]),[['s','']]);
 assert.deepEqual(data.tasks.map(t=>[t.id,t.project]),[['1',''],['2',''],['3','q']]);
 assert.equal(data.tasks[1].parent,'1');
 assert.equal(data.tasks[1].done,true);
 assert.equal(data.tasks[0].note,remote.tasks[0].note);
 assert.deepEqual(mergeState(data,data,data).data,data);
});
