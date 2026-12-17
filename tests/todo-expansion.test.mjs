import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTaskToTodos,scheduleTodo,setTodoExecutionDate,validateTasks,layoutWeek,daysFor,dateKey,parseDate} from '../web/model.js';
import {todoTimeline} from '../web/todo-timeline.js';
import {overviewDays} from '../web/overview-model.js';
const plan=()=>({id:'parent',title:'发布计划',notes:'整体背景',date:'2026-12-14',startDate:'2026-12-14',endDate:'2026-12-16',start:'',end:'',order:0,color:'green',done:false,todos:[{id:'clarify',text:'需求澄清',done:false,startDate:'2026-12-16',endDate:'2026-12-16',start:'',end:''},{id:'review',text:'方案复核',done:true,startDate:'2026-12-15',endDate:'2026-12-15',start:'',end:''}]});
test('Monday–Wednesday task extends through Thursday when one step is dragged to Thursday',()=>{
 const task=plan(),before=structuredClone(task);assert(scheduleTodo(task,'clarify','2026-12-17'));
 assert.equal(task.startDate,'2026-12-14');assert.equal(task.date,'2026-12-14');assert.equal(task.endDate,'2026-12-17');assert.equal(task.order,before.order);assert.deepEqual(task.todos[1],before.todos[1]);assert.equal(task.notes,before.notes);
 const keys=daysFor('week',parseDate(task.startDate)).map(dateKey),[segment]=layoutWeek([task],keys);assert.equal(segment.start,0);assert.equal(segment.end,3);
 const row=todoTimeline(task,segment.segmentStart,segment.segmentEnd).scheduled.find(s=>s.todo.id==='clarify');assert.equal(row.column,4);assert.equal(row.span,1);
 assert.equal(overviewDays([task],parseDate(task.startDate)).find(day=>day.key==='2026-12-17').pending,1);assert.doesNotThrow(()=>validateTasks([task]));
});
test('moving back or clearing the step keeps the extended parent range',()=>{
 const task=plan();scheduleTodo(task,'clarify','2026-12-17');scheduleTodo(task,'clarify','2026-12-15');assert.equal(task.endDate,'2026-12-17');
 setTodoExecutionDate(task.todos[0],'');assert.equal(expandTaskToTodos(task),false);assert.equal(task.endDate,'2026-12-17');
});
test('date editor can extend both sides to fit several steps, without shifting any other step',()=>{
 const task=plan();setTodoExecutionDate(task.todos[0],'2026-12-18');setTodoExecutionDate(task.todos[1],'2026-12-13');assert(expandTaskToTodos(task));
 assert.equal(task.startDate,'2026-12-13');assert.equal(task.date,task.startDate);assert.equal(task.endDate,'2026-12-18');assert.equal(task.todos[0].startDate,'2026-12-18');assert.equal(task.todos[1].startDate,'2026-12-13');assert(task.todos[1].done);assert.doesNotThrow(()=>validateTasks([task]));
});
test('dragging across week/year boundary expands the same task and clips its displayed segments',()=>{
 const task=plan();scheduleTodo(task,'clarify','2027-01-01');assert.equal(task.startDate,'2026-12-14');assert.equal(task.endDate,'2027-01-01');assert.equal(task.todos[1].startDate,'2026-12-15');
 const [last]=layoutWeek([task],daysFor('week',parseDate('2027-01-01')).map(dateKey));assert(last.continuesBefore);assert.equal(last.end,4);assert(!last.continuesAfter);
});
test('bad editor data fails before extending the parent and preview cloning does not mutate real records',()=>{
 const task=plan(),before=structuredClone(task),proposal={...task,todos:[{...task.todos[0]}]};scheduleTodo(proposal,'clarify','2026-12-17');assert.deepEqual(task,before);
 task.todos.push({id:'invalid',text:'无效日期',done:false,startDate:'2026-02-30'});const invalid=structuredClone(task);assert.throws(()=>expandTaskToTodos(task));assert.deepEqual(task,invalid);
});
test('a sole scheduled step moves and shrinks its parent in either direction, including across years',()=>{
 const task=plan();task.todos=task.todos.slice(0,1);const step=structuredClone(task.todos[0]);
 for(const date of ['2026-12-17','2026-12-13','2027-01-01']){
  assert(scheduleTodo(task,step.id,date));assert.equal(task.startDate,date);assert.equal(task.endDate,date);assert.equal(task.date,date);
  assert.equal(task.title,'发布计划');assert.equal(task.notes,'整体背景');assert.equal(task.todos[0].text,step.text);
  assert.doesNotThrow(()=>validateTasks([task]));
 }
 assert.equal(scheduleTodo(task,step.id,'2027-01-01'),false);
});
test('editor saves follow a sole dated step; unscheduled or empty lists retain the parent dates',()=>{
 const task=plan();task.todos=task.todos.slice(0,1);setTodoExecutionDate(task.todos[0],'2026-12-15');
 assert(expandTaskToTodos(task));assert.equal(task.startDate,'2026-12-15');assert.equal(task.endDate,'2026-12-15');
 setTodoExecutionDate(task.todos[0],'');assert.equal(expandTaskToTodos(task),false);assert.equal(task.startDate,'2026-12-15');
 task.todos=[];assert.equal(expandTaskToTodos(task),false);
});
test('one scheduled step plus another unscheduled step retains the parent range',()=>{
 const task=plan();setTodoExecutionDate(task.todos[1],'');assert(scheduleTodo(task,'clarify','2026-12-17'));
 assert.equal(task.startDate,'2026-12-14');assert.equal(task.endDate,'2026-12-17');assert.equal(task.todos.length,2);
});
test('a sole legacy range retains its duration and invalid changes do not move its parent',()=>{
 const task=plan();task.todos=[{...task.todos[0],startDate:'2026-12-15',endDate:'2026-12-16',start:'14:00',end:'16:00'}];
 assert(scheduleTodo(task,'clarify','2026-12-31'));assert.equal(task.startDate,'2026-12-31');assert.equal(task.endDate,'2027-01-01');assert.equal(task.todos[0].start,'14:00');
 const before=structuredClone(task);assert.throws(()=>scheduleTodo(task,'clarify','9999-12-31'));assert.deepEqual(task,before);
});
