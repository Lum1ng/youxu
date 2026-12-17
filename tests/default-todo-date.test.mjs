import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultTodoDate,setTodoExecutionDate,expandTaskToTodos,validateTasks} from '../web/model.js';

test('new steps default to today for ongoing tasks and to the first day for future tasks',()=>{
 assert.equal(defaultTodoDate('2026-12-14','2026-12-16'),'2026-12-16');
 assert.equal(defaultTodoDate('2026-12-16','2026-12-16'),'2026-12-16');
 assert.equal(defaultTodoDate('2026-12-21','2026-12-16'),'2026-12-21');
});
test('past tasks use today and extend through it without moving existing steps',()=>{
 const original={id:'old',text:'原有待办',done:true,startDate:'2026-12-10',endDate:'2026-12-10',start:'',end:''};
 const task={id:'parent',title:'过去的事项',startDate:'2026-12-10',endDate:'2026-12-11',start:'',end:'',order:0,color:'green',done:false,todos:[structuredClone(original)]};
 const todo={id:'new',text:'新增待办',done:false};setTodoExecutionDate(todo,defaultTodoDate(task.startDate,'2026-12-16'));task.todos.push(todo);
 assert(expandTaskToTodos(task));assert.equal(task.endDate,'2026-12-16');assert.equal(task.startDate,'2026-12-10');assert.deepEqual(task.todos[0],original);assert.equal(todo.startDate,todo.endDate);assert.equal(todo.start,'');assert.equal(todo.end,'');assert.doesNotThrow(()=>validateTasks([task]));
});
test('default dates compare calendar dates correctly across month and year boundaries',()=>{
 assert.equal(defaultTodoDate('2027-01-02','2026-12-31'),'2027-01-02');
 assert.equal(defaultTodoDate('2026-12-31','2027-01-01'),'2027-01-01');
 assert.equal(defaultTodoDate('2028-02-29','2028-02-28'),'2028-02-29');
});
test('an empty or unfinished parent date does not prevent creating a default step',()=>{
 assert.equal(defaultTodoDate('','2026-12-16'),'2026-12-16');assert.equal(defaultTodoDate('invalid','2026-12-16'),'2026-12-16');
 const todo={id:'new',text:'待办',done:false};setTodoExecutionDate(todo,defaultTodoDate('2026-12-21','2026-12-16'));setTodoExecutionDate(todo,'');assert(!todo.startDate);assert(!todo.endDate);
});
