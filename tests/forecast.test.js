import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize, effective, inToday, sidebarCounts, scheduledOn, matchesForecast} from '../public/model.js';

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
