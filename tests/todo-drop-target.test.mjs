import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../web/todo-sort.js',import.meta.url),'utf8');
const targetSource=source.slice(source.indexOf('  function targetAt('),source.indexOf("  document.addEventListener('pointermove'"));
function target({scope='card',from='2026-12-15',to='2026-12-18',y=105,hit=true,shared=true}={}){
 const container={},row={dataset:{todoId:'destination'},getBoundingClientRect:()=>({top:100,height:60}),closest:()=>shared?container:{}};
 const ctx=vm.createContext({drag:{id:'moving',scope,row:{},container,list:[{id:'moving',startDate:from},{id:'destination',startDate:to}]},idOf:row=>row.dataset.todoId,rowSelector:'.todo-row,.todo-edit-row',document:{elementFromPoint:()=>({closest:()=>hit?row:null})},getScheduleTarget:()=>({kind:'schedule',date:to,valid:true,targetTodoId:'destination',row,after:y>130})});
 vm.runInContext(targetSource,ctx);return vm.runInContext(`targetAt(50,${y})`,ctx);
}
test('hovering the top of another date’s step combines scheduling with insertion before it',()=>{
 const drop=target();assert.equal(drop.kind,'schedule');assert.equal(drop.date,'2026-12-18');assert.equal(drop.targetTodoId,'destination');assert.equal(drop.after,false);
 assert.equal(target({y:155}).after,true);
});
test('same-date and editor drags remain order-only while unscheduled steps can gain a date',()=>{
 assert.equal(target({from:'2026-12-18'}).kind,'order');assert.equal(target({scope:'editor',from:'2026-12-18'}).kind,'order');assert.equal(target({scope:'editor'}),null);
 assert.equal(target({from:''}).kind,'schedule');
});
test('blank date targets retain the inferred insertion position and foreign lists are excluded',()=>{
 const drop=target({hit:false});assert.equal(drop.kind,'schedule');assert.equal(drop.targetTodoId,'destination');assert.equal(drop.after,false);
 assert.equal(target({shared:false}),null);
});
