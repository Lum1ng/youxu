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
