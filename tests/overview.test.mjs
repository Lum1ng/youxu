import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewDays,workload} from '../web/overview-model.js';
import {parseDate} from '../web/model.js';
const task=(id,startDate,endDate=startDate,done=false)=>({id,title:id,startDate,endDate,done,order:0,color:'green'});

test('month overview includes multi-day items across year boundaries on both endpoints',()=>{
  const item=task('cross-year','2026-12-30','2027-01-02');
  const days=overviewDays([item],parseDate('2027-01-01'));
  assert.equal(days.length%7,0);
  assert.equal(days[0].date.getDay(),1);
  for(const key of ['2026-12-30','2026-12-31','2027-01-01','2027-01-02'])assert.deepEqual(days.find(d=>d.key===key).items,[item]);
  assert.equal(days.find(d=>d.key==='2027-01-03').items.length,0);
  assert.equal(days.find(d=>d.key==='2026-12-31').outside,true);
  assert.equal(days.find(d=>d.key==='2027-01-01').outside,false);
});
test('completed items stay visible without inflating workload and sort below pending items',()=>{
  const items=[task('done','2026-12-02','2026-12-02',true),...Array.from({length:5},(_,i)=>task(String(i),'2026-12-02'))];
  const day=overviewDays(items,parseDate('2026-12-01')).find(d=>d.key==='2026-12-02');
  assert.equal(day.pending,5);assert.equal(day.items.length,6);assert.equal(day.level,'full');assert.equal(day.items.at(-1).id,'done');
  assert.equal(items[0].id,'done');
});
test('workload has clear thresholds and legacy date-only records remain visible',()=>{
  assert.deepEqual([0,1,2,3,4,5,20].map(n=>workload(n).level),['free','light','light','busy','busy','full','full']);
  const day=overviewDays([{id:'legacy',date:'2026-12-02',done:false,order:0}],parseDate('2026-12-02')).find(d=>d.key==='2026-12-02');
  assert.equal(day.pending,1);assert.equal(day.items[0].id,'legacy');
});

test('compact month summaries contain only parent themes and ignore step counts for workload',()=>{
  const parent={...task('theme','2026-12-15','2026-12-17'),todos:Array.from({length:12},(_,i)=>({id:'step-'+i,text:'详细待办 '+i,done:i%2===0,startDate:'2026-12-16',endDate:'2026-12-16'}))};
  const finished={...task('done-theme','2026-12-16','2026-12-16',true),todos:[]},snapshot=structuredClone(parent);
  const day=overviewDays([parent,finished],parseDate('2026-12-16')).find(day=>day.key==='2026-12-16');
  assert.deepEqual(day.items.map(item=>item.title),['theme','done-theme']);assert.equal(day.pending,1);assert.equal(day.level,'light');assert(!day.items.some(item=>item._todoId));assert.deepEqual(parent,snapshot);
});
