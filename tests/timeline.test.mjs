import test from 'node:test';
import assert from 'node:assert/strict';
import {todoTimeline} from '../web/todo-timeline.js';
import {layoutWeek,daysFor,dateKey,parseDate,moveTodo} from '../web/model.js';
const task=()=>({id:'parent',title:'产品发布计划',startDate:'2026-12-15',endDate:'2026-12-18',order:0,done:false,todos:[{id:'tue',text:'周二推全',startDate:'2026-12-15',endDate:'2026-12-15'},{id:'plain',text:'群里说一声'},{id:'thu',text:'周四复核步骤',startDate:'2026-12-17',endDate:'2026-12-18',start:'14:00',end:'16:00'}]});
test('Thursday step starts at Thursday inside a fixed Tuesday–Friday parent',()=>{
 const t=task(),days=daysFor('week',parseDate('2026-12-15')).map(dateKey);
 const [parent]=layoutWeek([t],days),snapshot=structuredClone(parent);
 const layout=todoTimeline(t,parent.segmentStart,parent.segmentEnd);
 assert.equal(layout.columns,4);assert.deepEqual(layout.scheduled.map(x=>[x.todo.id,x.column,x.span]),[['tue',1,1],['thu',3,2]]);
 assert.deepEqual(layout.unscheduled.map(x=>x.todo.id),['plain']);assert.deepEqual(parent,snapshot);assert.equal(layoutWeek([t],days).length,1);
});
test('cross-week step ranges clip to each parent segment without duplicating stored todos',()=>{
 const t=task();t.startDate='2026-12-18';t.endDate='2026-12-23';t.todos=[{id:'cross',text:'跨周',startDate:'2026-12-19',endDate:'2026-12-22'}, {id:'later',text:'下周',startDate:'2026-12-23'}];
 const first=todoTimeline(t,'2026-12-18','2026-12-20'),last=todoTimeline(t,'2026-12-21','2026-12-23');
 assert.deepEqual([first.scheduled[0].column,first.scheduled[0].span,first.scheduled[0].continuesAfter],[2,2,true]);
 assert.equal(first.elsewhere[0].todo.id,'later');assert.deepEqual([last.scheduled[0].column,last.scheduled[0].span,last.scheduled[0].continuesBefore],[1,2,true]);
 assert.equal(t.todos.length,2);
});
test('day view displays only steps overlapping that day and preserves unscheduled rows',()=>{
 const layout=todoTimeline(task(),'2026-12-17','2026-12-17');assert.equal(layout.columns,1);
 assert.deepEqual(layout.scheduled.map(x=>[x.todo.id,x.column,x.span]),[['thu',1,1]]);assert.equal(layout.elsewhere[0].todo.id,'tue');assert.equal(layout.unscheduled.length,1);
});
test('manual reorder changes timeline row order without changing step dates or images',()=>{
 const t=task();t.todos[2].images=[{id:'img',data:'preserved'}];const before=structuredClone(t.todos[2]);
 moveTodo(t.todos,'thu','tue');const layout=todoTimeline(t,t.startDate,t.endDate);
 assert.deepEqual(layout.scheduled.map(x=>x.todo.id),['thu','tue']);assert.equal(layout.scheduled[0].column,3);assert.deepEqual(t.todos[0],before);
});
test('steps on separate dates share rows while each date retains the manual order',()=>{
 const t=task();t.todos=[
  {id:'a',startDate:'2026-12-15'},{id:'b',startDate:'2026-12-15'},
  {id:'c',startDate:'2026-12-16'},{id:'d',startDate:'2026-12-17'},
  {id:'e',startDate:'2026-12-16'},{id:'f',startDate:'2026-12-17'}
 ];
 const before=structuredClone(t),layout=todoTimeline(t,t.startDate,t.endDate);
 assert.equal(layout.rows,2);assert.deepEqual(layout.scheduled.map(s=>[s.todo.id,s.column,s.row,s.index+1]),[
  ['a',1,1,1],['b',1,2,2],['c',2,1,3],['d',3,1,4],['e',2,2,5],['f',3,2,6]
 ]);assert.deepEqual(t,before);
 moveTodo(t.todos,'f','d');const reordered=todoTimeline(t,t.startDate,t.endDate);
 assert.equal(reordered.rows,2);assert.deepEqual(reordered.scheduled.filter(s=>s.column===3).map(s=>[s.todo.id,s.row,s.index+1]),[['f',1,4],['d',2,5]]);
});
test('packed legacy ranges never overlap and preserve priority on shared dates',()=>{
 const t=task();t.todos=[{id:'a',startDate:'2026-12-15',endDate:'2026-12-16'},
  {id:'b',startDate:'2026-12-17'},{id:'c',startDate:'2026-12-16',endDate:'2026-12-18'},
  {id:'d',startDate:'2026-12-15'},{id:'e',startDate:'2026-12-18'}];
 const layout=todoTimeline(t,t.startDate,t.endDate);
 assert.equal(layout.rows,3);
 for(let i=0;i<layout.scheduled.length;i++)for(let j=i+1;j<layout.scheduled.length;j++){
  const a=layout.scheduled[i],b=layout.scheduled[j];
  if(a.column<b.column+b.span&&b.column<a.column+a.span)assert(a.row<b.row);
 }
});
