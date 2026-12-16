import {validateTodoImages} from './todo-images.js';
export const dateKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const parseDate = key => new Date(`${key}T12:00:00`);
export const addDays = (date,n) => { const copy = new Date(date); copy.setDate(copy.getDate()+n); return copy; };
export const monday = date => addDays(date,-((date.getDay()+6)%7));
export const startDateOf = task => task.startDate ?? task.date;
export const endDateOf = task => task.endDate ?? startDateOf(task);
export const dayDistance = (from,to) => {
  const civil = key => {const [y,m,d]=key.split('-').map(Number);return Date.UTC(y,m-1,d);};
  return Math.round((civil(to)-civil(from))/86400000);
};
export const shiftedDate = (key,days) => dateKey(addDays(parseDate(key),days));
export const overlaps = (task,from,to=from) => startDateOf(task)<=to && endDateOf(task)>=from;
export function daysFor(view,anchor){
  if(view==='day') return [new Date(anchor)];
  if(view==='week') return Array.from({length:7},(_,i)=>addDays(monday(anchor),i));
  const first = new Date(anchor.getFullYear(),anchor.getMonth(),1,12);
  const last = new Date(anchor.getFullYear(),anchor.getMonth()+1,0,12);
  const count = Math.ceil((((first.getDay()+6)%7)+last.getDate())/7)*7;
  return Array.from({length:count},(_,i)=>addDays(monday(first),i));
}
const ordered = (a,b) => (a.order-b.order)||startDateOf(a).localeCompare(startDateOf(b))||a.id.localeCompare(b.id);
const completionOrder = (a,b) => Number(!!a.done)-Number(!!b.done);
export const tasksOn = (tasks,date) => tasks.filter(t=>overlaps(t,date)).sort((a,b)=>completionOrder(a,b)||ordered(a,b));
export const tasksStartingOn = (tasks,date) => tasks.filter(t=>startDateOf(t)===date).sort((a,b)=>completionOrder(a,b)||ordered(a,b));
export function normalize(tasks){
  for(const task of tasks){task.startDate=startDateOf(task);task.endDate=endDateOf(task);task.date=task.startDate;}
  // Keep manual priority independent of completion, so undo and reload restore it.
  for(const date of new Set(tasks.map(startDateOf))) tasks.filter(t=>startDateOf(t)===date).sort(ordered).forEach((t,i)=>t.order=i);
  return tasks;
}
export function moveTask(tasks,id,date,targetId=null,after=false){
  const item=tasks.find(t=>t.id===id);
  if(!item || targetId===id) return false;
  const oldDate=startDateOf(item),duration=dayDistance(oldDate,endDateOf(item));
  const destination=tasksStartingOn(tasks,date).filter(t=>t.id!==id);
  let index=targetId?destination.findIndex(t=>t.id===targetId):destination.length;
  if(index<0) index=destination.length;
  else if(targetId&&after) index++;
  destination.splice(index,0,item);
  destination.sort(completionOrder);
  Object.assign(item,{date,startDate:date,endDate:shiftedDate(date,duration)});
  const offset=dayDistance(oldDate,date);
  for(const todo of item.todos||[])if(todo.startDate){const end=todo.endDate||todo.startDate;todo.startDate=shiftedDate(todo.startDate,offset);todo.endDate=shiftedDate(end,offset);}
  destination.forEach((t,i)=>t.order=i);
  if(oldDate!==date) tasksStartingOn(tasks,oldDate).forEach((t,i)=>t.order=i);
  return true;
}
// Each event occupies a real range of columns. Overlapping events get separate rows.
// Pending rows keep their manual order; completed ranges sit below every
// pending event they overlap, including events that start on another date.
export function layoutWeek(tasks,keys){
  const first=keys[0],last=keys.at(-1),lanes=[],lastLaneByStart=new Map(),placed=[];
  const items=tasks.filter(t=>overlaps(t,first,last)).sort((a,b)=>completionOrder(a,b)||startDateOf(a).localeCompare(startDateOf(b))||ordered(a,b));
  return items.map(task=>{
    const segmentStart=startDateOf(task)<first?first:startDateOf(task),segmentEnd=endDateOf(task)>last?last:endDateOf(task);
    const start=keys.indexOf(segmentStart),end=keys.indexOf(segmentEnd);
    let lane=(lastLaneByStart.get(startDateOf(task))??-1)+1;
    if(task.done)for(const other of placed)if(!other.task.done&&other.start<=end&&other.end>=start)lane=Math.max(lane,other.lane+1);
    while(lanes[lane]?.some(([a,b])=>a<=end&&b>=start))lane++;
    (lanes[lane]??=[]).push([start,end]);lastLaneByStart.set(startDateOf(task),lane);
    const segment={task,start,end,lane,segmentStart,segmentEnd,continuesBefore:startDateOf(task)<first,continuesAfter:endDateOf(task)>last};
    placed.push(segment);return segment;
  });
}
export function moveTodo(todos,id,targetId,after=false){
  const from=todos.findIndex(todo=>todo.id===id),target=todos.findIndex(todo=>todo.id===targetId);
  if(from<0||target<0||id===targetId)return false;
  const [todo]=todos.splice(from,1),destination=todos.findIndex(item=>item.id===targetId)+(after?1:0);
  todos.splice(destination,0,todo);
  return from!==destination;
}
export function setTodoExecutionDate(todo,date){
  if(date!==''&&!validDate(date))throw Error('请填写有效的小步骤执行日期');
  if(!date){for(const field of ['startDate','endDate','start','end'])delete todo[field];return;}
  Object.assign(todo,{startDate:date,endDate:date,start:'',end:''});
}
export function scheduleTodo(task,id,date){
  const todo=task?.todos.find(item=>item.id===id);if(!todo)return false;
  if(!validDate(date))throw Error('请拖到有效的日历日期');
  const duration=todo.startDate?dayDistance(todo.startDate,todo.endDate||todo.startDate):0;
  const endDate=shiftedDate(date,duration);
  if(date<startDateOf(task)||endDate>endDateOf(task))throw Error('小步骤需排在所属事项日期内，事项日期保持不变');
  if(todo.startDate===date&&(todo.endDate||date)===endDate)return false;
  Object.assign(todo,{startDate:date,endDate,start:todo.start||'',end:todo.end||''});
  return true;
}
export function toggleTask(task){
  if(!task.done){ task.beforeDone=task.todos.map(t=>({id:t.id,done:t.done})); task.todos.forEach(t=>t.done=true); task.done=true; }
  else {task.done=false; const prior=new Map((task.beforeDone||[]).map(t=>[t.id,t.done]));task.todos.forEach(t=>t.done=prior.get(t.id)??false);delete task.beforeDone;}
}
export function toggleTodo(task,id){
  const todo=task.todos.find(t=>t.id===id);if(!todo)return;
  todo.done=!todo.done;
  if(task.done&&!todo.done){task.done=false;delete task.beforeDone;}
}
function validDate(key){return typeof key==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(key)&&!isNaN(parseDate(key))&&dateKey(parseDate(key))===key;}
export function todoSchedule(todo,from,to){
  const startDate=todo.startDate??'',endDate=todo.endDate||startDate,start=todo.start??'',end=todo.end??'';
  if(!startDate&&!endDate&&!start&&!end)return {};
  if(!validDate(startDate)||!validDate(endDate)||endDate<startDate)throw Error('小步骤请填写有效的开始日期和结束日期');
  if(startDate<from||endDate>to)throw Error('小步骤的日期需要在所属事项的开始、结束日期内');
  if([start,end].some(time=>typeof time!=='string'||(time!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))||(startDate===endDate&&start&&end&&end<=start))throw Error('小步骤的结束时间需要晚于开始时间');
  return {startDate,endDate,start,end};
}
// Scheduled steps are derived views of the same todo, never duplicate records.
export function calendarEntries(tasks){
  return tasks.flatMap(task=>[task,...(task.todos||[]).filter(todo=>todo.startDate).map((todo,index)=>({
    id:JSON.stringify([task.id,todo.id]),title:todo.text||'图片步骤',date:todo.startDate,startDate:todo.startDate,endDate:todo.endDate||todo.startDate,
    start:todo.start||'',end:todo.end||'',color:task.color,order:task.order+(index+1)/1000,done:!!(todo.done||task.done),
    _parentId:task.id,_todoId:todo.id,_parentTitle:task.title
  }))]);
}
export function validateTasks(value){
  if(!Array.isArray(value)||value.length>20000)throw Error('备份中的事项列表无效');
  const ids=new Set();
  return normalize(value.map((t,i)=>{
    if(!t||typeof t.id!=='string'||!t.id||ids.has(t.id))throw Error('事项编号重复或无效');
    ids.add(t.id);
    if(typeof t.title!=='string'||!t.title.trim()||t.title.length>1000)throw Error('事项标题无效');
    const notes=t.notes??'';if(typeof notes!=='string'||notes.length>4000)throw Error('事项备注最多 4000 字');
    const startDate=startDateOf(t),endDate=endDateOf(t);
    if(!validDate(startDate)||!validDate(endDate)||endDate<startDate)throw Error('事项开始或结束日期无效');
    const start=t.start??'',end=t.end??'';
    if([start,end].some(time=>typeof time!=='string'||(time!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))||(endDate===startDate&&start&&end&&end<=start))throw Error('已填写的时间需有效，结束时间需要晚于开始时间');
    if(!Array.isArray(t.todos)||t.todos.length>500)throw Error('待办列表无效');
    const todoIds=new Set();
    const todos=t.todos.map(x=>{if(!x||typeof x.id!=='string'||!x.id||todoIds.has(x.id)||typeof x.text!=='string'||x.text.length>2000)throw Error('待办内容无效');const images=validateTodoImages(x.images);if(!x.text.trim()&&!images.length)throw Error('待办内容无效');todoIds.add(x.id);return{id:x.id,text:x.text,done:!!x.done,...(images.length?{images}:{}),...todoSchedule(x,startDate,endDate)};});
    return {id:t.id,title:t.title,...(notes?{notes}:{}),date:startDate,startDate,endDate,start,end,color:['green','blue','orange','purple'].includes(t.color)?t.color:'green',order:Number.isFinite(t.order)?t.order:i,done:!!t.done,todos,...(Array.isArray(t.beforeDone)?{beforeDone:t.beforeDone.filter(x=>x&&typeof x.id==='string').map(x=>({id:x.id,done:!!x.done}))}:{})};
  }));
}
