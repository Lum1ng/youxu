import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDailyNotes,updateDailyNote} from '../web/daily-notes-model.js';
import {PlanSync} from '../web/sync.js';

test('daily notes retain multiline text, whitespace and literal markup; blank days are omitted',()=>{
 const text='  今天的小发现 👑\n<script>只是文字</script>\n';
 assert.deepEqual(validateDailyNotes({'2026-12-18':text,'2026-12-19':' \n'}),{'2026-12-18':text});
 for(const notes of [null,[],{'2026-02-30':'x'},{'0000-01-01':'x'},{'2026-12-18':1},{'2026-12-18':'x'.repeat(20001)}])assert.throws(()=>validateDailyNotes(notes));
});
test('editing or clearing one day preserves other dates and the original snapshot',()=>{
 const original={'2026-12-18':'第一天','2026-12-19':'第二天'},next=updateDailyNote(original,'2026-12-18','新感想');
 assert.equal(original['2026-12-18'],'第一天');assert.deepEqual(next,{'2026-12-18':'新感想','2026-12-19':'第二天'});
 assert.deepEqual(updateDailyNote(next,'2026-12-18',''),{'2026-12-19':'第二天'});
});
function backend(){
 let disk={revision:0,tasks:[],dailyNotes:{'2026-12-18':'已经保存的感想'}},offline=false;
 return {get disk(){return disk;},set offline(value){offline=value;},async request(method,body){
  if(offline)throw Error('offline');if(method==='GET')return structuredClone(disk);
  if(body.baseRevision!==disk.revision){const error=Error('conflict');error.status=409;error.current=structuredClone(disk);throw error;}
  disk={revision:disk.revision+1,tasks:structuredClone(body.tasks),dailyNotes:structuredClone(body.dailyNotes)};return {revision:disk.revision};
 }};
}
function client(server,cached=null){
 let cache=cached;
 const sync=new PlanSync({request:server.request,delay:100000,cache:{read:async()=>cache,write:async(_,value)=>{cache=structuredClone(value);}},onPlan:()=>{},onStatus:()=>{},onConflict:()=>{}});
 return {sync,get cached(){return cache;},stop:()=>clearTimeout(sync.timer)};
}
test('saving tasks retains daily notes and note edits save with the same revision and pending cache',async()=>{
 const server=backend(),c=client(server);try{
  await c.sync.connect('local');c.sync.change([{id:'task'}]);await c.sync.flush();assert.equal(server.disk.dailyNotes['2026-12-18'],'已经保存的感想');
  c.sync.change(c.sync.tasks,{'2026-12-18':'更新后的感想'});await c.sync.flush();assert.equal(server.disk.dailyNotes['2026-12-18'],'更新后的感想');assert.equal(server.disk.tasks[0].id,'task');assert.equal(c.cached.dirty,false);
 }finally{c.stop();}
});
test('legacy unsaved task caches preserve current notes when upgraded',async()=>{
 const server=backend(),c=client(server,{revision:0,tasks:[{id:'old-draft'}],dirty:true});try{
  await c.sync.connect('local');await c.sync.flush();assert.equal(server.disk.dailyNotes['2026-12-18'],'已经保存的感想');assert.equal(server.disk.tasks[0].id,'old-draft');
 }finally{c.stop();}
});
test('offline note drafts recover after reconnecting and remain separate by day',async()=>{
 const server=backend(),c=client(server);let recovered;
 try{
  await c.sync.connect('local');server.offline=true;c.sync.change([],{'2026-12-18':'未保存的感想','2026-12-19':'另一日'});await c.sync.flush();assert(c.cached.dirty);assert.equal(c.cached.dailyNotes['2026-12-19'],'另一日');
  server.offline=false;recovered=client(server,c.cached);await recovered.sync.connect('local');await recovered.sync.flush();assert.equal(server.disk.dailyNotes['2026-12-18'],'未保存的感想');assert.equal(server.disk.dailyNotes['2026-12-19'],'另一日');
 }finally{c.stop();recovered?.stop();}
});
test('a stale window cannot erase another window’s notes; using disk replaces both tasks and notes',async()=>{
 const server=backend(),a=client(server),b=client(server);try{
  await a.sync.connect('local');await b.sync.connect('local');a.sync.change([],{'2026-12-18':'窗口 A'});await a.sync.flush();
  b.sync.change([],{'2026-12-19':'窗口 B'});await b.sync.flush();assert(b.sync.conflict);assert.equal(server.disk.dailyNotes['2026-12-18'],'窗口 A');assert.equal(b.sync.dailyNotes['2026-12-19'],'窗口 B');
  await b.sync.useRemote();assert.deepEqual(b.sync.dailyNotes,{'2026-12-18':'窗口 A'});
 }finally{a.stop();b.stop();}
});
test('typing while a save is in flight keeps the newer note pending and saves it next',async()=>{
 const server=backend();let release;
 const c=client({request:async(method,body)=>{if(method==='PUT'&&body.dailyNotes['2026-12-18']==='first')await new Promise(resolve=>release=resolve);return server.request(method,body);}});
 try{
  await c.sync.connect('local');c.sync.change([],{'2026-12-18':'first'});const saving=c.sync.flush();c.sync.change([],{'2026-12-18':'latest'});release();await saving;
  assert(c.sync.dirty);assert.equal(c.cached.dailyNotes['2026-12-18'],'latest');await c.sync.flush();assert.equal(server.disk.dailyNotes['2026-12-18'],'latest');assert.equal(c.sync.dirty,false);
 }finally{c.stop();}
});
