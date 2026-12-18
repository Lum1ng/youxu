import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleTodo,validateTasks} from '../web/model.js';
const image={id:'img',data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9u0AAAAASUVORK5CYII='};
const task=()=>({id:'parent',title:'保持原位',notes:'背景',startDate:'2026-12-15',endDate:'2026-12-23',start:'',end:'',color:'blue',order:3,done:false,todos:[{id:'plain',text:'未排期',done:true,images:[image]},{id:'timed',text:'跨两天',done:false,startDate:'2026-12-16',endDate:'2026-12-17',start:'14:00',end:'16:00'}]});
test('dropping an unscheduled step assigns only its dates, preserving parent, order, images and completion',()=>{
 const t=task(),before=structuredClone(t);assert(scheduleTodo(t,'plain','2026-12-17'));
 assert.deepEqual(t,{...before,todos:[{...before.todos[0],startDate:'2026-12-17',endDate:'2026-12-17',start:'',end:''},before.todos[1]]});
 const restored=validateTasks(JSON.parse(JSON.stringify([t])))[0];assert.equal(restored.todos[0].startDate,'2026-12-17');assert.deepEqual(restored.todos[0].images,[image]);
});
test('rescheduling preserves step duration and exact optional clocks across week boundary',()=>{
 const t=task();assert(scheduleTodo(t,'timed','2026-12-20'));assert.equal(t.todos[1].startDate,'2026-12-20');assert.equal(t.todos[1].endDate,'2026-12-21');assert.equal(t.todos[1].start,'14:00');assert.equal(t.todos[1].end,'16:00');assert.equal(t.startDate,'2026-12-15');assert.equal(t.endDate,'2026-12-23');
});
test('outside-parent targets expand the parent, including the full duration of a moved step',()=>{
 for(const [id,date,end] of [['plain','2026-12-14','2026-12-23'],['plain','2026-12-24','2026-12-24'],['timed','2026-12-23','2026-12-24']]){
  const t=task(),other=structuredClone(t.todos.find(todo=>todo.id!==id));assert(scheduleTodo(t,id,date));assert.equal(t.startDate,date<'2026-12-15'?date:'2026-12-15');assert.equal(t.date,t.startDate);assert.equal(t.endDate,end);assert.deepEqual(t.todos.find(todo=>todo.id!==id),other);assert.doesNotThrow(()=>validateTasks([t]));
 }
});
test('invalid targets fail before any task or step mutation',()=>{
 for(const date of ['2026-02-30','not-a-date','0000-12-31']){const t=task(),before=structuredClone(t);assert.throws(()=>scheduleTodo(t,'plain',date));assert.deepEqual(t,before);}
 const t=task(),before=structuredClone(t);assert.throws(()=>scheduleTodo(t,'timed','9999-12-31'));assert.deepEqual(t,before);
});
test('missing steps and unchanged dates do not trigger a save or change other records',()=>{
 const t=task(),before=structuredClone(t);assert.equal(scheduleTodo(t,'missing','2026-12-17'),false);assert.equal(scheduleTodo(t,'timed','2026-12-16'),false);assert.deepEqual(t,before);
 for(const date of [t.startDate,t.endDate]){const plain=task();assert(scheduleTodo(plain,'plain',date));assert.equal(plain.todos[0].endDate,date);}
});
test('dropping across dates before a sibling updates date and inserts first without changing other content',()=>{
 const t=task(),before=structuredClone(t),original=t.todos[1];
 assert(scheduleTodo(t,'timed','2026-12-17','plain',false));
 assert.deepEqual(t.todos.map(s=>s.id),['timed','plain']);assert.equal(t.todos[0].startDate,'2026-12-17');assert.equal(t.todos[0].endDate,'2026-12-18');
 assert.equal(t.todos[0],original);assert.equal(t.todos[0].start,'14:00');assert.equal(t.todos[0].done,false);
 assert.deepEqual(t.todos[1],before.todos[0]);assert.equal(t.startDate,before.startDate);assert.equal(t.endDate,before.endDate);
 assert.deepEqual(validateTasks(JSON.parse(JSON.stringify([t])))[0].todos,t.todos);
});
test('an unscheduled step can be placed after a dated sibling and repeated drops are no-ops',()=>{
 const t=task();assert(scheduleTodo(t,'plain','2026-12-18','timed',true));
 assert.deepEqual(t.todos.map(s=>s.id),['timed','plain']);assert.equal(t.todos[1].startDate,'2026-12-18');assert.equal(t.todos[1].endDate,'2026-12-18');
 assert(t.todos[1].done);assert.deepEqual(t.todos[1].images,[image]);assert.equal(scheduleTodo(t,'plain','2026-12-18','timed',true),false);
 assert(scheduleTodo(t,'plain','2026-12-18','timed',false));assert.deepEqual(t.todos.map(s=>s.id),['plain','timed']);
});
test('invalid placement targets and dates leave both order and schedules unchanged',()=>{
 const t=task(),before=structuredClone(t);
 assert.equal(scheduleTodo(t,'plain','2026-12-17','missing'),false);assert.equal(scheduleTodo(t,'plain','2026-12-17','plain'),false);
 assert.throws(()=>scheduleTodo(t,'plain','2026-02-30','timed',true));assert.deepEqual(t,before);
});
