import {moveTodo} from './model.js';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attrs=(todo,scope,owner)=>`data-sort-scope="${scope}" data-sort-owner="${esc(owner)}" data-todo-ref="${esc(todo.id)}"`;
export const todoHandle=(todo,scope,owner='')=>`<button type="button" class="todo-grip" data-todo-drag="${esc(todo.id)}" ${attrs(todo,scope,owner)} aria-label="拖动待办：${esc(todo.text||'未填写待办')}" title="${scope==='card'?'拖到目标日期的待办前后，可同时调整日期与顺序；同日拖动仅排序':'拖动调整待办顺序'}">⠿</button>`;
export const todoControls=(todo,index,count,scope,owner='')=>`<div class="todo-row-actions"><button type="button" data-sort-todo="up" ${attrs(todo,scope,owner)} aria-label="上移待办：${esc(todo.text||'未填写待办')}" ${index===0?'disabled':''}>上移</button><button type="button" data-sort-todo="down" ${attrs(todo,scope,owner)} aria-label="下移待办：${esc(todo.text||'未填写待办')}" ${index===count-1?'disabled':''}>下移</button></div>`;

export function installTodoSorting({getList,readEditor,canEdit,onReorder,getScheduleTarget,onSchedulePreview,onSchedule}){
  let drag=null;
  const rowSelector='.todo-row,.todo-edit-row';
  const idOf=row=>row.dataset.todoId??row.dataset.id;
  const context=button=>({scope:button.dataset.sortScope,owner:button.dataset.sortOwner,id:button.dataset.todoRef,week:button.closest('.calendar-week')?.dataset.weekDays});
  const prepare=ctx=>{if(!canEdit())return null;if(ctx.scope==='editor')readEditor();return getList(ctx);};
  function focusHandle(ctx){
    const handles=[...document.querySelectorAll('[data-todo-drag]')];
    handles.find(el=>el.dataset.todoDrag===ctx.id&&el.dataset.sortScope===ctx.scope&&el.dataset.sortOwner===ctx.owner&&(ctx.scope==='editor'||el.closest('.calendar-week')?.dataset.weekDays===ctx.week))?.focus({preventScroll:true});
  }
  function apply(ctx,list,targetId,after){if(moveTodo(list,ctx.id,targetId,after)){onReorder(ctx);focusHandle(ctx);}}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-sort-todo]');if(!button||button.disabled)return;
    const ctx=context(button),list=prepare(ctx);if(!list)return;
    const index=list.findIndex(todo=>todo.id===ctx.id),target=list[index+(button.dataset.sortTodo==='up'?-1:1)];
    if(target)apply(ctx,list,target.id,button.dataset.sortTodo==='down');
  });
  document.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-todo-drag]');if(!handle||event.button!==0||drag)return;
    const ctx=context(handle),list=prepare(ctx);if(!list)return;
    drag={...ctx,list,handle,row:handle.closest(rowSelector),container:handle.closest('#todoEditor,.todo-list'),pointerId:event.pointerId,x:event.clientX,y:event.clientY,active:false};
    handle.setPointerCapture(event.pointerId);
  });
  const clearTargets=()=>document.querySelectorAll('.todo-drop-before,.todo-drop-after').forEach(row=>row.classList.remove('todo-drop-before','todo-drop-after'));
  function targetAt(x,y){
    const row=document.elementFromPoint(x,y)?.closest(rowSelector);
    if(row&&row!==drag?.row&&row.closest('#todoEditor,.todo-list')===drag?.container){
      if(drag.scope==='editor'){
        const source=drag.list.find(item=>item.id===drag.id),destination=drag.list.find(item=>item.id===idOf(row));
        if((source?.startDate||'')!==(destination?.startDate||''))return null;
      }
      const rect=row.getBoundingClientRect(),order={kind:'order',row,id:idOf(row),after:y>rect.top+rect.height/2};
      if(drag.scope==='card'){
        const schedule=getScheduleTarget?.(drag,x,y),todo=drag.list.find(item=>item.id===drag.id);
        if(schedule&&schedule.date!==todo?.startDate)return {...schedule,row,targetTodoId:order.id,after:order.after};
      }
      return order;
    }
    if(row||drag?.scope!=='card')return null;
    return getScheduleTarget?.(drag,x,y)||null;
  }
  document.addEventListener('pointermove',event=>{
    if(!drag||drag.pointerId!==event.pointerId)return;
    if(!drag.active&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>6){
      drag.active=true;drag.ghost=drag.row.cloneNode(true);drag.ghost.classList.add('todo-drag-ghost');drag.ghost.setAttribute('aria-hidden','true');drag.ghost.style.width=`${drag.scope==='card'?Math.min(260,drag.row.getBoundingClientRect().width):drag.row.getBoundingClientRect().width}px`;document.body.append(drag.ghost);drag.row.classList.add('todo-dragging');document.body.classList.add('is-dragging');
    }
    if(!drag.active)return;event.preventDefault();
    drag.ghost.style.left=`${event.clientX-12}px`;drag.ghost.style.top=`${event.clientY+12}px`;
    clearTargets();const target=targetAt(event.clientX,event.clientY);
    if(target?.row)target.row.classList.add(target.after?'todo-drop-after':'todo-drop-before');
    onSchedulePreview?.(drag,target?.kind==='schedule'?target:null);
    let badge=drag.ghost.querySelector('.todo-drag-date');
    if(target?.kind==='schedule'){
      if(!badge){badge=document.createElement('span');badge.className='todo-drag-date';drag.ghost.append(badge);}
      badge.textContent=target.valid?`安排到 ${target.date}${target.targetTodoId?(target.after?' · 放在此待办后':' · 放在此待办前'):''}${target.expanded?(target.follows?' · 事项日期跟随':' · 自动扩展事项'):''}`:target.message;badge.classList.toggle('invalid',!target.valid);
    }else badge?.remove();
    const dialog=drag.handle.closest('dialog');
    if(dialog){const rect=dialog.getBoundingClientRect();if(event.clientY>rect.bottom-60)dialog.scrollTop+=16;else if(event.clientY<rect.top+55)dialog.scrollTop-=16;}
    else if(event.clientY>innerHeight-55)window.scrollBy(0,16);else if(event.clientY<55)window.scrollBy(0,-16);
    if(drag.scope==='card'){
      const scroller=document.querySelector('#boardScroll'),rect=scroller?.getBoundingClientRect();
      if(!target?.row&&rect&&event.clientY>rect.top&&event.clientY<rect.bottom){if(event.clientX>rect.right-45&&event.clientX>drag.x+6)scroller.scrollLeft+=18;else if(event.clientX<rect.left+45&&event.clientX<drag.x-6)scroller.scrollLeft-=18;}
    }
  },{passive:false});
  function finish(target){
    if(!drag)return;const current=drag;drag=null;
    current.ghost?.remove();current.row.classList.remove('todo-dragging');clearTargets();onSchedulePreview?.(current,null);document.body.classList.remove('is-dragging');
    if(current.handle.hasPointerCapture(current.pointerId))current.handle.releasePointerCapture(current.pointerId);
    if(current.active&&target){if(target.kind==='schedule')onSchedule?.(current,target);else apply(current,current.list,target.id,target.after);}
  }
  document.addEventListener('pointerup',event=>{if(drag?.pointerId===event.pointerId)finish(drag.active?targetAt(event.clientX,event.clientY):null);});
  document.addEventListener('pointercancel',()=>finish(null));
  document.addEventListener('keydown',event=>{if(event.key==='Escape')finish(null);});
  return {isDragging:()=>!!drag};
}
