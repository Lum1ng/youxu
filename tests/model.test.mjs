import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTasks,tasksOn,tasksStartingOn,moveTask,daysFor,dateKey,parseDate,layoutWeek,overlaps,dayDistance,toggleTask,toggleTodo} from '../web/model.js';
const task=(id,startDate='2026-12-02',endDate=startDate,order=0)=>({id,title:id,date:startDate,startDate,endDate,start:'09:00',end:'10:00',todos:[{id:id+'todo',text:'内容',done:false}],color:'green',done:false,order});
const keys=daysFor('week',parseDate('2026-12-02')).map(dateKey);
test('legacy single-day data stays compatible',()=>{const old=task('old');delete old.startDate;delete old.endDate;const [upgraded]=validateTasks([old]);assert.equal(upgraded.startDate,old.date);assert.equal(upgraded.endDate,old.date);});
test('ranges include both endpoint days and count as one logical item',()=>{const t=task('range','2026-12-02','2026-12-04');assert.equal(tasksOn([t],'2026-12-02').length,1);assert.equal(tasksOn([t],'2026-12-04').length,1);assert.equal(tasksOn([t],'2026-12-05').length,0);assert.equal([t].filter(t=>overlaps(t,keys[0],keys.at(-1))).length,1);});
test('December 2–4 occupies exactly three date columns',()=>{const [segment]=layoutWeek([task('range','2026-12-02','2026-12-04')],keys);assert.equal(segment.start,2);assert.equal(segment.end,4);assert.equal(segment.end-segment.start+1,3);});
test('cross-week and cross-year bars clip with continuation flags',()=>{const t=task('range','2026-12-04','2026-12-09');const first=layoutWeek([t],keys)[0];assert(first.continuesAfter);assert(!first.continuesBefore);const nextKeys=daysFor('week',parseDate('2026-12-07')).map(dateKey);const last=layoutWeek([t],nextKeys)[0];assert.equal(last.start,0);assert.equal(last.end,2);assert(last.continuesBefore);assert(!last.continuesAfter);assert.equal(layoutWeek([task('year','2026-12-30','2027-01-02')],daysFor('week',parseDate('2026-12-30')).map(dateKey))[0].end,5);});
test('overlapping cards have different lanes and same-day manual order stays stable',()=>{const items=[task('a','2026-12-02','2026-12-04',0),task('b','2026-12-02','2026-12-02',1),task('c','2026-12-03','2026-12-05',0),task('d','2026-12-01','2026-12-01',0)];const segments=layoutWeek(items,keys);for(const a of segments)for(const b of segments)if(a!==b&&a.lane===b.lane)assert(a.end<b.start||b.end<a.start);assert(segments.find(t=>t.task.id==='a').lane<segments.find(t=>t.task.id==='b').lane);});
test('dragging preserves duration across month/year boundaries and normalizes priorities',()=>{const items=[task('a','2026-12-30','2027-01-02',0),task('b','2026-12-30','2026-12-30',1),task('c','2027-01-02','2027-01-02',0)];moveTask(items,'a','2027-01-02','c');assert.equal(items[0].startDate,'2027-01-02');assert.equal(items[0].endDate,'2027-01-05');assert.equal(items[0].date,items[0].startDate);assert.equal(tasksStartingOn(items,'2026-12-30')[0].order,0);assert.deepEqual(tasksStartingOn(items,'2027-01-02').map(t=>t.id),['a','c']);assert.equal(dayDistance(items[0].startDate,items[0].endDate),3);});
test('multi-day clock times and invalid ranges are validated',()=>{assert.equal(validateTasks([{...task('x','2026-12-02','2026-12-03'),start:'18:00',end:'08:00'}])[0].end,'08:00');assert.throws(()=>validateTasks([task('x','2026-12-04','2026-12-02')]));assert.throws(()=>validateTasks([{...task('x'),end:'08:00'}]));});
test('completion applies once to all displayed segments and can be undone',()=>{const t=task('x','2026-12-02','2026-12-09');toggleTask(t);assert(t.done&&t.todos[0].done);toggleTodo(t,t.todos[0].id);assert(!t.done&&!t.todos[0].done);});
test('date-only and partially timed tasks keep exactly the times entered',()=>{for(const [start,end] of [['',''],['09:30',''],['','18:00']]){const [result]=validateTasks([{...task('optional'),start,end}]);assert.equal(result.start,start);assert.equal(result.end,end);}const missing=task('missing');delete missing.start;delete missing.end;assert.equal(validateTasks([missing])[0].start,'');assert.throws(()=>validateTasks([{...task('invalid'),start:'25:00',end:''}]));});

test('completion sinks below pending items while undo restores manual priority after reload',()=>{
  const items=[task('first','2026-12-02','2026-12-02',0),task('second','2026-12-02','2026-12-02',1),task('third','2026-12-02','2026-12-02',2)];
  toggleTask(items[0]);
  assert.deepEqual(tasksStartingOn(items,'2026-12-02').map(t=>t.id),['second','third','first']);
  const restored=validateTasks(JSON.parse(JSON.stringify(items)));
  assert.deepEqual(tasksOn(restored,'2026-12-02').map(t=>t.id),['second','third','first']);
  toggleTask(restored.find(t=>t.id==='first'));
  assert.deepEqual(tasksOn(restored,'2026-12-02').map(t=>t.id),['first','second','third']);
});
test('completed ranges stay below pending cards on every overlapping day regardless of start date',()=>{
  const items=[task('done-early','2026-11-30','2026-12-04',0),task('pending-later','2026-12-02','2026-12-02',0),task('pending-priority','2026-12-02','2026-12-03',1),task('done-later','2026-12-03','2026-12-05',0)];
  items[0].done=true;items[3].done=true;
  for(const days of [keys,['2026-12-02'],daysFor('week',parseDate('2026-12-03')).map(dateKey)]){
    const segments=layoutWeek(items,days);
    for(const finished of segments.filter(s=>s.task.done))for(const pending of segments.filter(s=>!s.task.done))if(finished.start<=pending.end&&finished.end>=pending.start)assert(finished.lane>pending.lane);
    for(const a of segments)for(const b of segments)if(a!==b&&a.lane===b.lane)assert(a.end<b.start||b.end<a.start);
  }
});
test('completed cards remain below pending cards on both sides of a week boundary',()=>{
  const done=task('done','2026-12-04','2026-12-09');done.done=true;
  const pending=task('pending','2026-12-05','2026-12-08');
  for(const anchor of ['2026-12-04','2026-12-07']){
    const segments=layoutWeek([done,pending],daysFor('week',parseDate(anchor)).map(dateKey));
    assert(segments.find(s=>s.task.id==='done').lane>segments.find(s=>s.task.id==='pending').lane);
  }
});
test('manual reorder cannot lift a completed card over pending work',()=>{
  const items=[task('pending','2026-12-02','2026-12-02',0),task('done','2026-12-02','2026-12-02',1)];
  toggleTask(items[1]);moveTask(items,'done','2026-12-02','pending',false);
  assert.deepEqual(tasksStartingOn(items,'2026-12-02').map(t=>t.id),['pending','done']);
});
