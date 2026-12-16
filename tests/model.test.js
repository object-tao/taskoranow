import {test} from 'node:test';import assert from 'node:assert/strict';import {normalize,available,complete,shift,matches,folderIds,folderPath,updateFolder,removeFolder} from '../public/model.js';
const fixture=()=>normalize({projects:[{id:'p',name:'发布',mode:'sequential'}],tasks:[{id:'a',title:'准备',project:'p'},{id:'b',title:'上线',project:'p'}]});
test('顺序项目只有第一项可执行，完成后解锁下一项',()=>{const db=fixture();assert.equal(available(db,db.tasks[0]),true);assert.equal(available(db,db.tasks[1]),false);complete(db,'a',true);assert.equal(available(db,db.tasks[1]),true)});
test('暂停项目、未来推迟日期阻止执行',()=>{const db=fixture();db.projects[0].status='hold';assert.equal(available(db,db.tasks[0]),false);db.projects[0].status='active';db.tasks[0].defer='2099-01-01';assert.equal(available(db,db.tasks[0]),false)});
test('顺序项目中的任务组会阻止后续任务，组内可以并行',()=>{const db=fixture();db.tasks.push({id:'c',title:'子任务',parent:'a',project:'p',tags:[]});assert.equal(available(db,db.tasks[2]),true);complete(db,'c',true);assert.equal(available(db,db.tasks[1]),false);complete(db,'a',true);assert.equal(available(db,db.tasks[1]),true)});
test('重复任务及子任务复制、日期推进，反复完成不重复生成',()=>{const db=fixture();db.tasks[0].due='2026-01-31';db.tasks[0].repeat={unit:'month',interval:1,from:'schedule'};db.tasks.push({id:'c',title:'子任务',parent:'a',project:'p'});complete(db,'a',true,'2026-01-31');const next=db.tasks.find(t=>t.id===db.tasks[0].repeatNext);assert.equal(next.due,'2026-02-28');assert.equal(db.tasks.filter(t=>t.parent===next.id).length,1);assert.equal(db.tasks.length,5);complete(db,'a',false);complete(db,'a',true);assert.equal(db.tasks.length,5)});
test('导入拒绝循环层级、重复标识及跨项目父子关系',()=>{const db=fixture();db.tasks[0].parent='b';db.tasks[1].parent='a';assert.throws(()=>normalize(db));assert.throws(()=>normalize({tasks:[{id:'a',title:'x'},{id:'a',title:'y'}],projects:[]}))});
test('自定义透视组合匹配标签、标记和日期',()=>{const db=fixture(),t=db.tasks[0];t.flagged=true;t.tags=['电脑'];t.due='2026-12-15';assert.equal(matches(db,t,{status:'available',flagged:true,tag:'电脑',due:'today'},'2026-12-15'),true);assert.equal(matches(db,t,{tag:'电话'}),false)});
test('月末、闰年、跨年日期推进',()=>{assert.equal(shift('2024-01-31',1,'month'),'2024-02-29');assert.equal(shift('2026-12-31',1,'day'),'2027-01-01')});

test('旧版数据升级保留任务、项目、标记与截止日',()=>{const db=normalize({tasks:[{id:'a',title:'旧任务',flagged:true,due:'2026-12-15'}],projects:[{id:'p',name:'旧项目'}]});assert.equal(db.tasks[0].flagged,true);assert.equal(db.tasks[0].due,'2026-12-15');assert.deepEqual(db.tasks[0].tags,[]);assert.equal(db.projects[0].status,'active')});
test('导入拒绝无效重复规则、日期及透视',()=>{assert.throws(()=>normalize({tasks:[{id:'a',title:'x',repeat:{unit:'hour',interval:1}}],projects:[]}));assert.throws(()=>normalize({tasks:[{id:'a',title:'x',due:'tomorrow'}],projects:[]}));assert.throws(()=>normalize({tasks:[],projects:[],perspectives:[{id:'p'}]}))});

test('文件夹支持多级嵌套、路径和后代汇总',()=>{const db=normalize({tasks:[],projects:[{id:'p',name:'网站',folder:'b'}],folders:[{id:'a',name:'工作'},{id:'b',name:'产品',parent:'a'},{id:'c',name:'发布',parent:'b'}]});assert.equal(folderPath(db,'c'),'工作 / 产品 / 发布');assert.deepEqual([...folderIds(db,'a')],['a','b','c']);assert.equal(db.folders[0].parent,'')});
test('文件夹拒绝自己包含自己及多级循环',()=>{assert.throws(()=>normalize({tasks:[],projects:[],folders:[{id:'a',name:'a',parent:'a'}]}));assert.throws(()=>normalize({tasks:[],projects:[],folders:[{id:'a',name:'a',parent:'c'},{id:'b',name:'b',parent:'a'},{id:'c',name:'c',parent:'b'}]}))});
test('删除文件夹提升直属内容，保留项目、后代与全部任务',()=>{const db=normalize({tasks:[{id:'t',title:'开发',project:'p'}],projects:[{id:'p',name:'网站',folder:'b'}],folders:[{id:'a',name:'工作'},{id:'b',name:'产品',parent:'a'},{id:'c',name:'发布',parent:'b'}]});removeFolder(db,'b');assert.equal(db.projects[0].folder,'a');assert.equal(db.folders.find(f=>f.id==='c').parent,'a');assert.equal(db.tasks[0].project,'p');removeFolder(db,'a');assert.equal(db.projects[0].folder,'');assert.equal(db.folders[0].parent,'');assert.equal(db.tasks.length,1)});

test('编辑文件夹保留子树、项目、任务及透视引用，支持移回顶层',()=>{
 const db=normalize({
  folders:[{id:'work',name:'工作'},{id:'docs',name:'文件'},{id:'plans',name:'计划',parent:'docs'}],
  projects:[{id:'site',name:'官网',folder:'plans'}],
  tasks:[{id:'a',title:'设计',project:'site'}],
  perspectives:[{id:'focus',name:'筛选',rules:{folder:'docs'}}]
 });
 updateFolder(db,'docs','work','  产品  ');
 const saved=normalize(JSON.parse(JSON.stringify(db)));
 assert.equal(folderPath(saved,'plans'),'工作 / 产品 / 计划');
 assert.equal(saved.projects[0].folder,'plans');
 assert.equal(saved.tasks[0].project,'site');
 assert.ok(matches(saved,saved.tasks[0],saved.perspectives[0].rules));
 updateFolder(saved,'docs','');
 assert.equal(folderPath(saved,'plans'),'产品 / 计划');
});
test('拒绝空白名称、失效的文件夹和循环移动，失败时不改动原数据',()=>{
 const db=normalize({tasks:[],projects:[],folders:[{id:'a',name:'甲'},{id:'b',parent:'a',name:'乙'}]});
 const before=structuredClone(db);
 for(const values of [['a','','   '],['a','a','新名称'],['a','b','新名称'],['a','missing','新名称'],['missing','','新名称']]){
  assert.throws(()=>updateFolder(db,...values));
  assert.deepEqual(db,before);
 }
});
