import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTasks,calendarEntries,layoutWeek,daysFor,parseDate,dateKey,moveTask,toggleTodo,toggleTask} from '../web/model.js';
import {overviewDays} from '../web/overview-model.js';
const plan=()=>({id:'parent',title:'周计划',notes:'背景说明\n保留换行',startDate:'2026-12-15',endDate:'2026-12-18',start:'',end:'',color:'purple',order:0,done:false,todos:[{id:'scheduled',text:'周三处理',done:false,startDate:'2026-12-16',start:'10:00',end:'11:30'},{id:'plain',text:'随时处理',done:false}]});
test('notes and optional step schedules survive JSON roundtrip; old records stay unscheduled',()=>{
 const [t]=validateTasks(JSON.parse(JSON.stringify([plan()])));
 assert.equal(t.notes,'背景说明\n保留换行');assert.equal(t.todos[0].endDate,'2026-12-16');assert.equal(t.todos[0].end,'11:30');assert(!('startDate' in t.todos[1]));
 assert.deepEqual(validateTasks(JSON.parse(JSON.stringify([t]))),[t]);
 const old=plan();delete old.notes;old.todos=[old.todos[1]];assert.equal(calendarEntries(validateTasks([old])).length,1);
 assert.throws(()=>validateTasks([{...plan(),notes:'x'.repeat(4001)}]));
});
test('step dates stay inside parent and times require dates and ordered same-day clocks',()=>{
 for(const change of [{startDate:'2026-12-14'},{endDate:'2026-12-19'},{endDate:'2026-12-15'},{startDate:'2026-02-30'},{startDate:'',start:'10:00'},{end:'09:00'},{start:'24:00'}]){
  const t=plan();Object.assign(t.todos[0],change);assert.throws(()=>validateTasks([t]));
 }
 const t=plan();Object.assign(t.todos[0],{endDate:'2026-12-17',start:'18:00',end:'08:00'});assert.equal(validateTasks([t])[0].todos[0].end,'08:00');
});
test('only scheduled steps render at their own dates and inherit parent color without inflating workload',()=>{
 const [t]=validateTasks([plan()]),events=calendarEntries([t]);assert.equal(events.length,2);
 const step=events.find(x=>x._todoId);assert.equal(step.color,'purple');assert.equal(step._parentId,t.id);
 const keys=daysFor('week',parseDate(t.startDate)).map(dateKey),segment=layoutWeek(events,keys).find(s=>s.task._todoId);
 assert.equal(segment.start,2);assert.equal(segment.end,2);
 const day=overviewDays([t],parseDate(t.startDate)).find(d=>d.key==='2026-12-16');assert.equal(day.items.length,1);assert.equal(day.items[0].id,t.id);assert.equal(day.pending,1);
 assert.equal(overviewDays([t],parseDate(t.startDate)).find(d=>d.key==='2026-12-17').items.length,1);
});
test('moving parent shifts scheduled steps across year boundary, retaining times and completion behavior',()=>{
 const [t]=validateTasks([plan()]);moveTask([t],t.id,'2026-12-31');
 assert.equal(t.endDate,'2027-01-03');assert.equal(t.todos[0].startDate,'2027-01-01');assert.equal(t.todos[0].endDate,'2027-01-01');assert.equal(t.todos[0].start,'10:00');
 toggleTodo(t,'scheduled');assert(calendarEntries([t]).find(x=>x._todoId).done);toggleTask(t);toggleTask(t);assert(t.todos[0].done);assert(!t.todos[1].done);
 assert.doesNotThrow(()=>validateTasks([t]));
});
