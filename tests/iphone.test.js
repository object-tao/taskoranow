import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {bundle} from '../ios/build-engine.mjs';
import {normalize,day,shift} from '../public/model.js';

function bridge(){
  const env=vm.createContext({nativeUUID:()=>crypto.randomUUID()});
  vm.runInContext(bundle(),env);
  return args=>{
    const reply=JSON.parse(env.runJSON(JSON.stringify(args)));
    if(reply.error)throw Error(reply.error);
    return reply.result;
  };
}
function fixture(){
  return JSON.stringify(normalize({schemaVersion:3,
    folders:[{id:'work',name:'工作'}],
    projects:[{id:'desk',name:'办公',folder:'work',flagged:true}],
    tasks:[{id:'t',title:'准备',project:'desk',planned:day(),tags:['服务'],extra:{web:true},repeat:{unit:'day',interval:1,from:'schedule'}},
      {id:'c',title:'整理',parent:'t',project:'desk'}],
    perspectives:[{id:'v',name:'关注',rules:{all:[{folder:'work'},{flagged:true},{status:'remaining'}]}}]}));
}
test('iPhone 使用网页端的透视、项目及分组重复规则',()=>{
  const run=bridge(),local=fixture();
  const board=run({op:'view',local});
  assert.deepEqual(board.perspectives[0].ids,['t','c']);
  assert.equal(board.projects[0].count,2);
  assert.equal(board.tasks[1].today,true);
  const next=JSON.parse(run({op:'toggle',type:'task',id:'t',local}));
  assert.equal(next.tasks.length,4);
  assert.equal(next.tasks[1].done,true);
  assert.equal(next.tasks[2].planned,shift(day(),1,'day'));
  assert.equal(next.tasks[3].parent,next.tasks[2].id);
  assert.ok(next.tasks[2].extra.web);
});
test('iPhone 离线修改与网页合并，冲突需明确选择，保留未编辑字段',()=>{
  const run=bridge(),base=fixture();
  const task=run({op:'view',local:base}).tasks[0];
  const local=run({...task,op:'save',type:'task',local:base,title:'手机修改'});
  const remote=JSON.parse(base);
  remote.tasks[0].note='网页备注';
  const merge=prefer=>run({op:'merge',local,base,remote:JSON.stringify(remote),prefer});
  const independent=merge();
  assert.equal(independent.conflicts.length,0);
  assert.ok(independent.upload);
  const merged=JSON.parse(independent.local).tasks[0];
  assert.equal(merged.note,'网页备注');
  assert.equal(merged.title,'手机修改');
  assert.ok(merged.extra.web);
  remote.tasks[0].title='网页修改';
  assert.equal(merge().conflicts.length,1);
  assert.equal(JSON.parse(merge('local').local).tasks[0].title,'手机修改');
  assert.equal(JSON.parse(merge('remote').local).tasks[0].title,'网页修改');
  assert.throws(()=>run({...task,op:'save',type:'task',local}),/重新编辑/);
});
test('iPhone 新建、移动和删除目录不会删除事项',()=>{
  const run=bridge();
  let local=fixture();
  local=run({op:'save',type:'folder',name:'目录',parent:'work',local});
  const folder=JSON.parse(local).folders.at(-1);
  local=run({op:'save',type:'project',name:'办公',id:'desk',parent:folder.id,mode:'sequential',local});
  assert.equal(run({op:'view',local}).projects[0].path,'工作 / 目录 / 办公');
  local=run({op:'delete',type:'folder',id:folder.id,local});
  local=run({op:'delete',type:'project',id:'desk',local});
  assert.equal(JSON.parse(local).tasks.length,2);
  assert.equal(JSON.parse(local).tasks[1].project,'');
});
