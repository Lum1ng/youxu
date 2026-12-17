import test from 'node:test';
import assert from 'node:assert/strict';
import {reorderTask,moveTask,layoutWeek,tasksOn,taskPeers,validateTasks,toggleTask,daysFor,dateKey,parseDate} from '../web/model.js';
const keys=daysFor('week',parseDate('2026-12-18')).map(dateKey);
const task=(id,from,to=from)=>({id,title:id,date:from,startDate:from,endDate:to,start:'',end:'',color:'blue',order:0,done:false,todos:[{id:id+'step',text:'原始步骤',done:false,startDate:from,endDate:from,start:'',end:''}]});
const plans=()=>[task('range','2026-12-14','2026-12-18'),task('tuesday','2026-12-15','2026-12-16'),task('friday','2026-12-18')];
test('Friday first priority moves a whole Monday–Friday range down, allowing an empty Monday slot',()=>{
 const tasks=plans(),dates=tasks.map(t=>[t.startDate,t.endDate,structuredClone(t.todos)]);
 assert(reorderTask(tasks,'friday','range'));
 assert.deepEqual(tasks.map(t=>[t.startDate,t.endDate,t.todos]),dates);
 const layout=layoutWeek(tasks,keys),bar=layout.find(s=>s.task.id==='range'),friday=layout.find(s=>s.task.id==='friday');
 assert.equal(friday.lane,0);assert.equal(bar.lane,1);assert.equal(bar.start,0);assert.equal(bar.end,4);
 assert(!layout.some(s=>s.lane===0&&s.start===0));
 assert.deepEqual(tasksOn(tasks,'2026-12-18').map(t=>t.id),['friday','range']);
 assert.deepEqual(tasksOn(tasks,'2026-12-14').map(t=>t.id),['range']);
});
test('cross-date order survives JSON reload, day and month segments and can be undone',()=>{
 const tasks=plans();reorderTask(tasks,'friday','range');const loaded=validateTasks(JSON.parse(JSON.stringify(tasks)));
 for(const days of [keys,['2026-12-18'],daysFor('month',parseDate('2026-12-18')).map(dateKey).filter(d=>keys.includes(d))]){
  const layout=layoutWeek(loaded,days);assert(layout.find(s=>s.task.id==='friday').lane<layout.find(s=>s.task.id==='range').lane);
 }
 assert(reorderTask(loaded,'range','friday'));assert.equal(layoutWeek(loaded,keys).find(s=>s.task.id==='range').lane,0);
});
test('up/down peers include ranges that overlap any covered date and exclude unrelated work',()=>{
 const tasks=plans();tasks.push(task('unrelated','2026-12-21'));
 assert.deepEqual(taskPeers(tasks,tasks[2]).map(t=>t.id),['range','friday']);
 assert(reorderTask(tasks,'range','friday',true));assert.equal(layoutWeek(tasks,keys).find(s=>s.task.id==='range').lane,1);
 assert.equal(reorderTask(tasks,'range','unrelated'),false);
});
test('completed cards still sink and undo completion restores cross-date manual order',()=>{
 const tasks=plans();reorderTask(tasks,'friday','range');toggleTask(tasks[2]);
 let layout=layoutWeek(tasks,keys);assert(layout.find(s=>s.task.id==='friday').lane>layout.find(s=>s.task.id==='range').lane);
 assert.equal(reorderTask(tasks,'friday','range'),false);
 const loaded=validateTasks(JSON.parse(JSON.stringify(tasks)));toggleTask(loaded[2]);layout=layoutWeek(loaded,keys);
 assert.equal(layout.find(s=>s.task.id==='friday').lane,0);
});
test('calendar moves still shift full ranges and steps after priority reordering',()=>{
 const tasks=plans();reorderTask(tasks,'friday','range');assert(moveTask(tasks,'range','2026-12-21'));
 assert.equal(tasks[0].endDate,'2026-12-25');assert.equal(tasks[0].todos[0].startDate,'2026-12-21');
 assert.doesNotThrow(()=>validateTasks(tasks));
});
test('cross-week overlapping ranges retain the same relative priority without card collisions',()=>{
 const tasks=[task('wide','2026-12-18','2026-12-23'),task('front','2026-12-19','2026-12-22')];reorderTask(tasks,'front','wide');
 for(const date of ['2026-12-18','2026-12-21']){
  const layout=layoutWeek(tasks,daysFor('week',parseDate(date)).map(dateKey));assert.equal(layout[0].task.id,'front');assert.equal(layout[0].lane,0);assert.equal(layout[1].lane,1);
 }
});
