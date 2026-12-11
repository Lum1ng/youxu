import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTasks,moveTodo,toggleTask} from '../web/model.js';
import {MAX_IMAGE_BYTES,validateTodoImages} from '../web/todo-images.js';
import {PlanSync} from '../web/sync.js';
const image={id:'image',data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9u0AAAAASUVORK5CYII='};
const task=()=>({id:'task',title:'图片小步骤',date:'2026-12-07',todos:[{id:'todo',text:'',done:false,images:[image]}],color:'green',order:0});

test('image-only and legacy text todos survive validation, completion, export/import and reorder',()=>{
  const original=task();original.todos.push({id:'text',text:'文字步骤',done:false});
  const [value]=validateTasks([original]);moveTodo(value.todos,'todo','text',true);toggleTask(value);
  const [roundtrip]=validateTasks(JSON.parse(JSON.stringify([value])));
  assert.equal(roundtrip.todos[1].images[0].data,image.data);
  assert.equal(roundtrip.todos[1].text,'');assert.equal(roundtrip.todos[1].done,true);
  assert.equal(roundtrip.todos[0].images,undefined);
});
test('unsafe URLs, SVG, wrong signatures, duplicates, excessive count and size are rejected',()=>{
  for(const data of ['https://example.com/image.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,aGVsbG8=', 'data:image/png;base64,???'])assert.throws(()=>validateTodoImages([{...image,data}]));
  assert.throws(()=>validateTodoImages([image,image]));
  assert.throws(()=>validateTodoImages(Array.from({length:6},(_,i)=>({...image,id:String(i)}))));
  assert.throws(()=>validateTodoImages([{...image,data:'data:image/png;base64,'+Buffer.alloc(MAX_IMAGE_BYTES+1).toString('base64')}]));
  assert.throws(()=>validateTasks([{...task(),todos:[{id:'empty',text:'',images:[]}]}]));
});
test('async pending cache recovers screenshots and a successful disk save clears the pending copy',async()=>{
  let cached={revision:2,tasks:[task()],dirty:true},disk={revision:2,tasks:[]};
  const sync=new PlanSync({delay:100000,cache:{read:async()=>cached,write:async(_,value)=>{cached=structuredClone(value);}},request:async(method,body)=>method==='GET'?disk:(disk={revision:3,tasks:body.tasks}),onPlan:()=>{},onStatus:()=>{},onConflict:()=>{}});
  await sync.connect('local');assert.equal(sync.tasks[0].todos[0].images[0].data,image.data);assert(sync.dirty);
  await sync.flush();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cached.dirty,false);assert.equal(disk.tasks[0].todos[0].images[0].data,image.data);clearTimeout(sync.timer);
});
test('a rejected asynchronous cache write is reported without blocking the disk save',async()=>{
  let errors=0;
  const sync=new PlanSync({delay:100000,cache:{read:async()=>null,write:async()=>{throw Error('quota');}},request:async()=>({revision:1,tasks:[]}),onPlan:()=>{},onStatus:()=>{},onConflict:()=>{},onCacheError:()=>errors++});
  await sync.connect('local');await new Promise(resolve=>setImmediate(resolve));assert.equal(errors,1);assert(sync.ready);
});
