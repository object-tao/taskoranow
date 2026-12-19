import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize, effective, inToday, sidebarCounts, scheduledOn, matchesForecast, matches, isOverdue} from '../public/model.js';

const yesterday='2026-12-18',today='2026-12-19',tomorrow='2026-12-20';
const fixture=()=>normalize({schemaVersion:3,projects:[{id:'p',name:'项目',planned:yesterday}],
  tasks:Object.entries({
    plan:{planned:yesterday+'T23:59'}, late:{due:yesterday}, defer:{defer:yesterday},
    start:{defer:today}, both:{planned:today+'T00:00',due:today+'T22:00'},
    later:{planned:tomorrow}, mixed:{planned:yesterday,due:today},
    inherited:{project:'p'}, record:{project:'p',unscheduled:true},
    done:{planned:today,done:true}, dropped:{due:today,status:'dropped'},
    empty:{}, pastBoth:{planned:yesterday,due:yesterday+'T19:00'}
  }).map(([id,fields])=>({id,title:id,...fields}))});
const ids=(db,filter)=>db.tasks.filter(filter).map(t=>t.id);

test('跨日只保留当日计划或截止的待办，进度可统计已完成任务，原始日期不变',()=>{
  const db=fixture(),original=structuredClone(db);
  assert.deepEqual(ids(db,t=>inToday(db,t,yesterday)),['plan','late','mixed','inherited','pastBoth']);
  assert.deepEqual(ids(db,t=>inToday(db,t,today)),['both','mixed']);
  assert.equal(sidebarCounts(db,today).today,2);
  assert.equal(sidebarCounts(db,yesterday).past,0);
  assert.equal(sidebarCounts(db,today).past,5);
  assert.equal(sidebarCounts(db,tomorrow).past,6);
  assert.equal(sidebarCounts(db,tomorrow).today,1);
  assert.equal(scheduledOn(effective(db,db.tasks.find(t=>t.id==='done')),today),true);
  assert.deepEqual(db,original);
});

test('过去包含继承的计划和逾期，推迟日期只在相应日历日期显示',()=>{
  const db=fixture();
  const filter=key=>ids(db,t=>{
    const e=effective(db,t);
    return !e.done&&!e.dropped&&matchesForecast(e,key,today);
  });
  assert.deepEqual(filter('past'),['plan','late','mixed','inherited','pastBoth']);
  assert.deepEqual(filter('overdue'),['late','pastBoth']);
  assert.deepEqual(filter(today),['start','both','mixed']);
  assert.deepEqual(filter(yesterday),['plan','late','defer','mixed','inherited','pastBoth']);
  assert.deepEqual(filter(''),['plan','late','defer','start','both','later','mixed','inherited','pastBoth']);
  db.tasks.find(t=>t.id==='plan').planned=today;
  db.tasks.find(t=>t.id==='late').planned=today;
  assert.deepEqual(filter('past'),['late','mixed','inherited','pastBoth']);
  assert.deepEqual(filter('overdue'),['late','pastBoth']);
  assert.equal(sidebarCounts(db,today).today,4);
  assert.equal(sidebarCounts(db,today).past,4);
  db.tasks.find(t=>t.id==='late').done=true;
  assert.equal(sidebarCounts(db,today).past,3);
});

test('到点才标为逾期，全天截止持续到当天结束，缺少截止日期时不会误报',()=>{
  const now=today+'T15:30';
  assert.equal(isOverdue('',now),false);
  assert.equal(isOverdue(undefined,now),false);
  assert.equal(isOverdue(yesterday,now),true);
  assert.equal(isOverdue(today,today+'T23:59'),false);
  assert.equal(isOverdue(today,tomorrow+'T00:00'),true);
  assert.equal(isOverdue(now,today+'T15:29'),false);
  assert.equal(isOverdue(now,now),true);
  assert.equal(isOverdue(now,today+'T15:31'),true);
});

test('继承的当天截止时间在预测和透视中同步逾期，「过去」仍按日期筛选',()=>{
  const db=fixture();
  db.projects[0].planned='';
  db.projects[0].due=today+'T09:30';
  const task=db.tasks.find(t=>t.id==='inherited');
  task.due=tomorrow;
  const e=effective(db,task);
  for(const [time,late] of [['09:29',false],['09:30',true],['10:00',true]]){
    const now=today+'T'+time;
    assert.equal(matchesForecast(e,'overdue',now),late);
    assert.equal(matches(db,task,{due:'overdue'},now),late);
    assert.equal(matchesForecast(e,'past',now),false);
    assert.equal(inToday(db,task,now),true);
  }
  assert.equal(matchesForecast(e,'past',tomorrow),true);
});
