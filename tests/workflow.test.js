import {test} from 'node:test';import assert from 'node:assert/strict';
import {normalize,effective,inToday,sidebarCounts,available,firstAvailable,complete,setProjectStatus,moveTasks,renameTag,removeTag,shift,matches,day} from '../public/model.js';
const data=extra=>normalize({schemaVersion:3,tasks:[],projects:[],...extra});
test('计划日期独立于重要标记，旧数据只迁移一次',()=>{let db=data({tasks:[{id:'a',title:'重要',flagged:true},{id:'b',title:'今天',planned:'2026-12-15'}]});assert.equal(inToday(db,db.tasks[0],'2026-12-15'),false);assert.equal(inToday(db,db.tasks[1],'2026-12-15'),true);const old=normalize({tasks:[{id:'a',title:'旧标记',flagged:true}],projects:[]});assert.equal(old.tasks[0].planned,day());old.tasks[0].planned='';assert.equal(normalize(old).tasks[0].planned,'')});
test('项目和任务组继承标记、标签、最早截止及最晚推迟',()=>{const db=data({projects:[{id:'p',name:'项目',flagged:true,tags:['工作'],due:'2026-12-20',defer:'2026-12-10'}],tasks:[{id:'a',title:'父',project:'p',due:'2026-12-18T18:00',tags:['电脑'],defer:'2026-12-12'},{id:'b',title:'子',project:'p',parent:'a',due:'2026-12-19'}]});const e=effective(db,db.tasks[1]);assert.equal(e.flagged,true);assert.deepEqual(e.tags,['工作','电脑']);assert.equal(e.due,'2026-12-18T18:00');assert.equal(e.defer,'2026-12-12')});
test('同日截止时间比全天截止更早，推迟时间保留',()=>{const db=data({projects:[{id:'p',name:'p',due:'2026-12-15',defer:'2026-12-15'}],tasks:[{id:'a',title:'a',project:'p',due:'2026-12-15T12:00',defer:'2026-12-15T09:00'}]});assert.equal(effective(db,db.tasks[0]).due,'2026-12-15T12:00');assert.equal(available(db,db.tasks[0],'2026-12-15T08:59'),false);assert.equal(available(db,db.tasks[0],'2026-12-15T09:00'),true)});
test('项目完成联动、项目放弃及任务组放弃均正确生效',()=>{const db=data({projects:[{id:'p',name:'p'}],tasks:[{id:'a',title:'a',project:'p'},{id:'b',title:'b',project:'p',parent:'a'}]});db.tasks[0].status='dropped';assert.equal(effective(db,db.tasks[1]).dropped,true);db.tasks[0].status='active';setProjectStatus(db,'p','dropped');assert.equal(effective(db,db.tasks[1]).dropped,true);setProjectStatus(db,'p','active');setProjectStatus(db,'p','completed');assert.ok(db.tasks.every(t=>t.done));assert.equal(db.projects[0].status,'completed')});
test('嵌套标签暂停阻止执行，标签重命名同步任务、项目和高级透视',()=>{const db=data({tags:[{id:'tg',name:'地点',status:'hold'},{id:'tc',name:'电脑',parent:'tg'}],projects:[{id:'p',name:'p',tags:['电脑']}],tasks:[{id:'a',title:'a',project:'p'}],perspectives:[{id:'v',name:'电脑',rules:{all:[{tag:'电脑'}]}}]});assert.equal(available(db,db.tasks[0]),false);db.tags[0].status='active';assert.equal(available(db,db.tasks[0]),true);renameTag(db,'tc','笔记本');assert.equal(db.projects[0].tags[0],'笔记本');assert.equal(db.perspectives[0].rules.all[0].tag,'笔记本');assert.equal(matches(db,db.tasks[0],{tag:'地点'}),true);removeTag(db,'tg');assert.equal(db.tags[0].parent,'')});
test('子标签互斥且任务可覆盖继承的互斥标签',()=>{const db=data({tags:[{id:'g',name:'精力',exclusive:true},{id:'h',name:'高',parent:'g'},{id:'l',name:'低',parent:'g'}],projects:[{id:'p',name:'p',tags:['高']}],tasks:[{id:'a',title:'a',project:'p',tags:['低']}]});assert.deepEqual(effective(db,db.tasks[0]).tags,['低'])});
test('拖拽移动整个子树，禁止循环，排序后保持层级',()=>{const db=data({projects:[{id:'p',name:'p'},{id:'q',name:'q'}],tasks:[{id:'a',title:'a',project:'p'},{id:'b',title:'b',project:'p',parent:'a'},{id:'c',title:'c',project:'q'}]});assert.throws(()=>moveTasks(db,['a'],'p','b'));moveTasks(db,['a'],'q','','c');assert.ok(db.tasks.filter(t=>['a','b'].includes(t.id)).every(t=>t.project==='q'));assert.equal(db.tasks[0].id,'a');assert.equal(db.tasks.find(t=>t.id==='b').parent,'a');normalize(db)});
test('自动完成的重复任务组生成下一组且复制子任务',()=>{const db=data({tasks:[{id:'a',title:'组',autoComplete:true,repeat:{unit:'week',interval:1,from:'completion'},planned:'2026-12-15'},{id:'b',title:'子',parent:'a'}]});complete(db,'b',true,'2026-12-15');assert.equal(db.tasks[0].done,true);assert.equal(db.tasks.length,4);assert.equal(db.tasks.find(t=>t.id===db.tasks[0].repeatNext).planned,'2026-12-22')});
test('重复项目复制任务层级并重置状态',()=>{const db=data({projects:[{id:'p',name:'p',planned:'2026-12-15',repeat:{unit:'month',interval:1,from:'schedule'}}],tasks:[{id:'a',title:'a',project:'p'},{id:'b',title:'b',project:'p',parent:'a'}]});setProjectStatus(db,'p','completed','2026-12-15');assert.equal(db.projects.length,2);const p=db.projects[1];assert.equal(p.planned,'2027-01-15');assert.equal(p.status,'active');const tasks=db.tasks.filter(t=>t.project===p.id);assert.equal(tasks.length,2);assert.equal(tasks[1].parent,tasks[0].id);assert.ok(tasks.every(t=>!t.done))});
test('工作日重复跳过周末，保留具体时间，拒绝不存在日期',()=>{assert.equal(shift('2026-12-18T09:30',1,'weekday'),'2026-12-21T09:30');assert.throws(()=>data({tasks:[{id:'a',title:'a',due:'2026-02-30'}]}));assert.throws(()=>data({tasks:[{id:'a',title:'a',due:'2026-12-15T25:00'}]}))});
test('高级透视支持任一、全部、排除、时长及文件夹',()=>{const db=data({folders:[{id:'f',name:'工作'}],projects:[{id:'p',name:'p',folder:'f'}],tasks:[{id:'a',title:'写代码',project:'p',tags:['电脑'],flagged:true,estimate:25,note:'本周完成'}]});assert.equal(matches(db,db.tasks[0],{all:[{status:'available'},{folder:'f'},{any:[{flagged:true},{planned:'today'}]},{maxEstimate:30},{not:{tag:'电话'}}]}),true);assert.equal(matches(db,db.tasks[0],{not:{text:'代码'}}),false)});
test('第一可执行与并行可执行不同，单动作清单全部为第一动作',()=>{const db=data({projects:[{id:'p',name:'p',mode:'parallel'}],tasks:[{id:'a',title:'a',project:'p'},{id:'b',title:'b',project:'p'}]});assert.equal(available(db,db.tasks[1]),true);assert.equal(firstAvailable(db,db.tasks[1]),false);db.projects[0].mode='single';assert.equal(firstAvailable(db,db.tasks[1]),true)});

test('侧栏显示各项目待办数，文件夹逐层汇总，完成和移动后更新',()=>{
 const db=data({
  folders:[{id:'a',name:'工作'},{id:'b',name:'本月',parent:'a'}],
  projects:[{id:'p',name:'甲',folder:'b'},{id:'q',name:'乙',folder:'a'},{id:'r',name:'独立项目'},{id:'s',name:'已放弃项目',status:'dropped'}],
  tasks:[
   {id:'1',title:'准备',project:'p',planned:'2026-12-16'},
   {id:'2',title:'检查',project:'p',parent:'1'},
   {id:'3',title:'已完成',project:'p',done:true},
   {id:'4',title:'已放弃',project:'p',status:'dropped'},
   {id:'5',title:'已放弃的子项',project:'p',parent:'4'},
   {id:'6',title:'交付',project:'q'},
   {id:'7',title:'收件箱'},
   {id:'8',title:'已放弃项目的任务',project:'s'}
  ]
 });
 const before=sidebarCounts(db,'2026-12-16');
 assert.deepEqual(Object.fromEntries(before.projects),{p:2,q:1,r:0,s:0});
 assert.deepEqual(Object.fromEntries(before.folders),{a:3,b:2});
 assert.equal(before.today,2);
 complete(db,'2',true);
 moveTasks(db,['6'],'r','');
 const after=sidebarCounts(db);
 assert.deepEqual(Object.fromEntries(after.projects),{p:1,q:0,r:1,s:0});
 assert.deepEqual(Object.fromEntries(after.folders),{a:1,b:1});
});
