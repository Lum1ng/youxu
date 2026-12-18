import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {setTodoExecutionDate,sortTodosByDate} from '../web/model.js';
import {todoHandle,todoControls} from '../web/todo-sort.js';
import {todoImagesHTML} from '../web/todo-images.js';
const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const source=app.slice(app.indexOf('function readTodoEditor()'),app.indexOf("$('#todoEditor').addEventListener('change'"));
function editor(todo,date=todo.startDate||''){
 const input={value:date,validity:{valid:true}},host={innerHTML:''};
 const row={dataset:{id:todo.id},querySelector(selector){return selector==='input[type=text]'?{value:todo.text}:selector==='input[type=checkbox]'?{checked:todo.done}:input;}};
 const context=vm.createContext({$:()=>host,$$:()=>[row],draftTodos:[todo],defaultTodoDates:new Set(),setTodoExecutionDate,sortTodosByDate,escape:String,todoHandle,todoControls,todoImagesHTML});
 vm.runInContext(source,context);return {read:()=>vm.runInContext('readTodoEditor()',context),render:()=>{vm.runInContext('renderTodoEditor()',context);return host.innerHTML;},input};
}
const legacy=()=>({id:'one',text:'步骤',done:true,startDate:'2026-12-16',endDate:'2026-12-17',start:'14:00',end:'16:00',images:[{id:'img',data:'data:image/png;base64,AA=='}]});
test('date editor offers one optional execution date and no date range, time controls or disclosure',()=>{
 const html=editor(legacy()).render();assert.equal((html.match(/type="date"/g)||[]).length,1);assert(!html.includes('type="time"'));assert(!html.includes('<details'));assert.match(html,/执行日期（可选）/);assert(!html.includes('结束日期'));assert(!html.includes('开始时间'));
});
test('choosing a date creates a one-day date-only step while keeping text, images and completion',()=>{
 const todo=legacy(),before=structuredClone(todo);editor(todo,'2026-12-18').read();
 assert.deepEqual(todo,{...before,startDate:'2026-12-18',endDate:'2026-12-18',start:'',end:''});
 const fresh={id:'new',text:'新待办',done:false};editor(fresh,'2026-12-15').read();assert.equal(fresh.startDate,fresh.endDate);assert.equal(fresh.start,'');assert.equal(fresh.end,'');
});
test('clearing a date returns the step to unscheduled without deleting content or images',()=>{
 const todo=legacy(),before=structuredClone(todo);editor(todo,'').read();for(const key of ['startDate','endDate','start','end'])delete before[key];assert.deepEqual(todo,before);
});
test('editing other content does not silently rewrite earlier ranges or clocks; invalid dates are rejected without changes',()=>{
 const todo=legacy(),before=structuredClone(todo);editor(todo).read();assert.deepEqual(todo,before);
 assert.throws(()=>setTodoExecutionDate(todo,'2026-02-30'));assert.deepEqual(todo,before);
 const form=editor(todo,'12026-01-01');form.input.validity.valid=false;form.read();assert.deepEqual(todo,before);
});
