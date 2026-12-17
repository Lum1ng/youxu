import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {taskPeers,tasksStartingOn,startDateOf,endDateOf,dayDistance,shiftedDate} from '../web/model.js';
import {todoTimeline} from '../web/todo-timeline.js';
import {todoHandle,todoControls} from '../web/todo-sort.js';
import {todoImagesHTML} from '../web/todo-images.js';
const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const rendering=source.slice(source.indexOf('function cardHTML('),source.indexOf('function jumpToTask('));
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const task={id:'parent',title:'固定事项',notes:'背景 <script>alert(1)</script>',startDate:'2026-12-15',endDate:'2026-12-18',start:'',end:'',color:'green',order:0,done:false,todos:[{id:'thu',text:'周四复核步骤',done:false,startDate:'2026-12-17',endDate:'2026-12-17',start:'14:00',end:'16:00',images:[{id:'picture',data:'data:image/png;base64,AA=='}]},{id:'plain',text:'未排期步骤',done:false}]};
function render(open){
 const context=vm.createContext({tasks:[task],expandedTodos:new Set(open?['parent']:[]),cardSequence:0,escape,taskPeers,tasksStartingOn,startDateOf,endDateOf,dayDistance,shiftedDate,todoTimeline,todoHandle,todoControls,todoImagesHTML,task});
 vm.runInContext(rendering,context);
 return vm.runInContext("cardHTML(task,0,1,{start:1,end:4,lane:0,segmentStart:'2026-12-15',segmentEnd:'2026-12-18'})",context);
}
test('collapsed parent hides timeline and steps while keeping its own calendar position and notes',()=>{
 const html=render(false);assert.equal((html.match(/<article /g)||[]).length,1);assert.match(html,/grid-column:2 \/ 6;grid-row:2/);assert.match(html,/aria-expanded="false"/);assert.match(html,/class="todo-list" hidden/);assert(!html.includes('周四复核'));assert(!html.includes('card-top'));assert(!html.includes('12/15 — 12/18'));assert.match(html,/class="check [^"]*"[^>]*>[\s\S]*?<\/button><span class="priority"[^>]*>1<\/span><button class="task-title"/);assert(!html.includes('timeline-step'));assert.match(html,/&lt;script&gt;/);assert(!html.includes('<script>'));
});
test('expanded parent contains scheduled, unscheduled and image content without separate task cards',()=>{
 const html=render(true);assert.equal((html.match(/<article /g)||[]).length,1);assert.match(html,/grid-column:2 \/ 6;grid-row:2/);assert.match(html,/timeline-step/);assert.match(html,/data-todo-id="thu" style="grid-column:3 \/ span 1;grid-row:1"/);assert(!html.includes('todo-schedule-label'));assert(!html.includes('14:00 — 16:00'));assert.match(html,/未排期 · 1 步/);assert.match(html,/未排期步骤/);assert.match(html,/<img /);assert.match(html,/class="todo-label" data-edit-todo="thu"/);assert(!/class="todo-label" data-todo=/.test(html));assert(!html.includes('scheduled-step'));assert(!html.includes(").join('')"));
});

test('an all-unscheduled parent offers date-aligned empty targets without assigning dates',()=>{
 const saved=task.todos;task.todos=[{id:'plain',text:'待拖入排期',done:false}];
 try{const html=render(true);assert.equal((html.match(/class="timeline-empty-cell"/g)||[]).length,4);assert.match(html,/12\/17/);assert.match(html,/拖到此处排期/);assert(!task.todos[0].startDate);}finally{task.todos=saved;}
});
test('step numbers reflect the complete manual order across scheduled and unscheduled sections',()=>{
 const html=render(true);
 assert.match(html,/class="priority todo-priority" aria-label="待办顺序 1">1<\/span><button class="todo-label" data-edit-todo="thu"/);
 assert.match(html,/class="priority todo-priority" aria-label="待办顺序 2">2<\/span><button class="todo-label" data-edit-todo="plain"/);
});
