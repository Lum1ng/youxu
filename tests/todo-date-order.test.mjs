import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {sortTodosByDate,moveTodo} from '../web/model.js';
import {todoHandle,todoControls} from '../web/todo-sort.js';
import {todoImagesHTML} from '../web/todo-images.js';
const todos=()=>[
 {id:'day16',text:'已完成的早日期',done:true,startDate:'2026-12-16'},
 {id:'day18a',text:'十八日第一条',done:false,startDate:'2026-12-18'},
 {id:'day18b',text:'十八日第二条',done:false,startDate:'2026-12-18',images:[{id:'picture',data:'data:image/png;base64,AA=='}]},
 {id:'day17',text:'后创建的十七日',done:true,startDate:'2026-12-17',endDate:'2026-12-19',start:'14:00',end:'16:00'},
 {id:'plain',text:'尚未排期',done:false}
];
test('editor order follows execution dates rather than creation order, with undated steps last',()=>{
 const steps=todos(),before=new Map(steps.map(s=>[s.id,structuredClone(s)]));
 sortTodosByDate(steps);assert.deepEqual(steps.map(s=>s.id),['day16','day17','day18a','day18b','plain']);
 for(const step of steps)assert.deepEqual(step,before.get(step.id));
});
test('same-date manual order stays stable after sorting and date changes move the correct step',()=>{
 const steps=todos();moveTodo(steps,'day18b','day18a');sortTodosByDate(steps);
 assert.deepEqual(steps.map(s=>s.id),['day16','day17','day18b','day18a','plain']);
 steps.find(s=>s.id==='day18a').startDate='2026-12-15';sortTodosByDate(steps);
 assert.equal(steps[0].id,'day18a');assert.equal(steps.at(-1).id,'plain');
});
test('date order crosses month and year boundaries and keeps even the last valid day before undated steps',()=>{
 const steps=[{id:'none'},{id:'max',startDate:'9999-12-31'},{id:'year',startDate:'2027-01-01'},{id:'old',startDate:'2026-12-31'},{id:'blank',startDate:''}];
 sortTodosByDate(steps);assert.deepEqual(steps.map(s=>s.id),['old','year','max','none','blank']);
});
test('actual editor renders date groups and disables up/down at date boundaries without mutating saved records',()=>{
 const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 const render=source.slice(source.indexOf('function renderTodoEditor()'),source.indexOf("$('#todoEditor').addEventListener('change'"));
 const saved=todos(),before=structuredClone(saved),host={innerHTML:''};
 const context=vm.createContext({$:()=>host,draftTodos:structuredClone(saved),sortTodosByDate,escape:String,todoHandle,todoControls,todoImagesHTML});
 vm.runInContext(render,context);vm.runInContext('renderTodoEditor()',context);
 const rows=host.innerHTML.split('<div class="todo-edit-row"').slice(1);
 assert.deepEqual(rows.map(r=>r.match(/data-id="([^"]+)"/)[1]),['day16','day17','day18a','day18b','plain']);
 assert.match(rows[1],/data-sort-todo="up"[^>]*disabled/);assert.match(rows[1],/data-sort-todo="down"[^>]*disabled/);
 assert.match(rows[2],/data-sort-todo="up"[^>]*disabled/);assert(!/data-sort-todo="down"[^>]*disabled/.test(rows[2]));
 assert(!/data-sort-todo="up"[^>]*disabled/.test(rows[3]));assert.match(rows[3],/data-sort-todo="down"[^>]*disabled/);
 assert.deepEqual(saved,before);
});
