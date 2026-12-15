import {daysFor,dateKey,tasksOn,calendarEntries} from './model.js';

export function workload(pending){
  if(!pending)return {level:'free',label:'空闲'};
  if(pending<=2)return {level:'light',label:'较轻'};
  if(pending<=4)return {level:'busy',label:'较忙'};
  return {level:'full',label:'较满'};
}

// Count a multi-day item on every inclusive date; completed items stay visible.
export function overviewDays(tasks,month){
  const events=calendarEntries(tasks);
  return daysFor('month',month).map(date=>{
    const key=dateKey(date),items=tasksOn(events,key).sort((a,b)=>Number(a.done)-Number(b.done)||(a.order-b.order)||a.id.localeCompare(b.id));
    // A scheduled step belongs to an already-counted parent, not extra workload.
    const pending=items.filter(task=>!task._todoId&&!task.done).length;
    return {date,key,items,pending,outside:date.getMonth()!==month.getMonth(),...workload(pending)};
  });
}
