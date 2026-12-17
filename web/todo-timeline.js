import {dayDistance} from './model.js';

// Use the visible parent segment, so columns match the surrounding calendar,
// even when the parent or a step continues into a different week.
export function todoTimeline(task,from,to){
  const scheduled=[],unscheduled=[],elsewhere=[],lastRowByColumn=[];
  task.todos.forEach((todo,index)=>{
    const item={todo,index};
    if(!todo.startDate){unscheduled.push(item);return;}
    const end=todo.endDate||todo.startDate;
    if(todo.startDate>to||end<from){elsewhere.push(item);return;}
    const startDate=todo.startDate<from?from:todo.startDate,endDate=end>to?to:end;
    const column=dayDistance(from,startDate)+1,span=dayDistance(startDate,endDate)+1;
    // Independent dates share a row. Overlapping ranges retain manual order,
    // including legacy steps spanning more than one date.
    let row=1;
    for(let c=column;c<column+span;c++)row=Math.max(row,(lastRowByColumn[c]||0)+1);
    for(let c=column;c<column+span;c++)lastRowByColumn[c]=row;
    scheduled.push({...item,column,span,row,
      continuesBefore:todo.startDate<from,continuesAfter:end>to});
  });
  return {columns:dayDistance(from,to)+1,rows:Math.max(1,...lastRowByColumn.filter(Boolean)),scheduled,unscheduled,elsewhere};
}
