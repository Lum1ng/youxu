import {dayDistance} from './model.js';

// Use the visible parent segment, so columns match the surrounding calendar,
// even when the parent or a step continues into a different week.
export function todoTimeline(task,from,to){
  const scheduled=[],unscheduled=[],elsewhere=[];
  task.todos.forEach((todo,index)=>{
    const item={todo,index};
    if(!todo.startDate){unscheduled.push(item);return;}
    const end=todo.endDate||todo.startDate;
    if(todo.startDate>to||end<from){elsewhere.push(item);return;}
    const startDate=todo.startDate<from?from:todo.startDate,endDate=end>to?to:end;
    scheduled.push({...item,column:dayDistance(from,startDate)+1,span:dayDistance(startDate,endDate)+1,
      continuesBefore:todo.startDate<from,continuesAfter:end>to});
  });
  return {columns:dayDistance(from,to)+1,scheduled,unscheduled,elsewhere};
}
