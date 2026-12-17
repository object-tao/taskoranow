import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completedPage, completionDate} from '../public/completed.js';

const records = Array.from({length:41}, (_, i) => ({
  id:String(i), completed:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)
}));

test('已完成按日期倒序，分页不改动原列表且不漏掉跨页子任务', () => {
  const list = records.map(t=>({...t}));
  list[20].parent = '21';
  const pages = [1,2,3].map(n=>completedPage(list,n));
  assert.deepEqual(pages.map(p=>p.items.length),[20,20,1]);
  assert.deepEqual(pages.flatMap(p=>p.items).map(t=>t.id),records.map(t=>t.id).reverse());
  assert.equal(list[0].id,'0');
  assert.equal(pages[1].items[0].parent,'21');
});

test('最后一页清空自动回到上一页，空列表和整页没有多余页', () => {
  assert.deepEqual(completedPage([]),{items:[],page:1,pages:1,total:0});
  const result=completedPage(records.slice(1),3);
  assert.equal(result.page,2);
  assert.equal(result.pages,2);
  assert.equal(result.items.length,20);
  assert.equal(completedPage(records,0).page,1);
});

test('同日完成保留原始顺序，缺失完成日期的旧记录排在最后', () => {
  const list=[{id:'old'},{id:'a',completed:'2026-11-02'},{id:'b',completed:'2026-11-02'}];
  assert.deepEqual(completedPage(list).items.map(t=>t.id),['a','b','old']);
  assert.equal(completionDate(list[0]),'');
});
