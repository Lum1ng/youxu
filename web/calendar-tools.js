import {dateKey} from './model.js';
import {overviewDays} from './overview-model.js';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors=['green','blue','orange','purple'];
const names={green:'绿色',blue:'蓝色',orange:'橙色',purple:'紫色'};
export function installCalendarTools({getTasks,getAnchor,getExpandedCount,onCollapse,onChange,onJump,onJumpDate}){
  const selected=new Set(colors),button=document.querySelector('#colorFilterButton'),panel=document.querySelector('#colorFilterPanel');
  const collapse=document.querySelector('#collapseTodos'),grid=document.querySelector('#taskMiniGrid');
  function closePanel(){panel.hidden=true;button.setAttribute('aria-expanded','false');}
  button.addEventListener('click',()=>{const open=panel.hidden;panel.hidden=!open;button.setAttribute('aria-expanded',String(open));});
  document.addEventListener('click',event=>{if(!event.target.closest('.color-filter'))closePanel();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){closePanel();button.focus();}});
  panel.addEventListener('change',event=>{const color=event.target.dataset.filterColor;if(!colors.includes(color))return;if(event.target.checked)selected.add(color);else selected.delete(color);onChange();});
  document.querySelector('#showAllColors').addEventListener('click',()=>{colors.forEach(color=>selected.add(color));onChange();});
  collapse.addEventListener('click',()=>{onCollapse();refresh();});
  let month=new Date(getAnchor().getFullYear(),getAnchor().getMonth(),1,12),anchorMonth='';
  grid.addEventListener('click',event=>{
    const tile=event.target.closest('[data-jump-task]');
    if(tile){onJump(tile.dataset.jumpTask,tile.dataset.overviewDate,tile.dataset.jumpTodo);return;}
    const day=event.target.closest('[data-overview-day]');if(day)onJumpDate(day.dataset.overviewDay);
  });
  document.querySelector('#overviewPrev').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1,12);renderOverview();});
  document.querySelector('#overviewNext').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1,12);renderOverview();});
  document.querySelector('#overviewToday').addEventListener('click',()=>{const now=new Date();month=new Date(now.getFullYear(),now.getMonth(),1,12);renderOverview();});
  const filter=tasks=>tasks.filter(task=>selected.has(task.color));
  const isFiltered=()=>selected.size!==colors.length;
  function refresh(){
    collapse.disabled=getExpandedCount()===0;
    document.querySelector('#colorFilterCount').textContent=isFiltered()?`${selected.size}/4`:'全部';
    button.classList.toggle('filter-active',isFiltered());
    document.querySelectorAll('[data-filter-color]').forEach(input=>input.checked=selected.has(input.dataset.filterColor));
    document.querySelector('#colorSelectionHint').textContent=selected.size===4?'显示全部颜色':selected.size?`已选 ${selected.size} 种颜色`:'尚未选择颜色';
  }
  function renderOverview(){
    const anchor=getAnchor(),nextAnchorMonth=`${anchor.getFullYear()}-${anchor.getMonth()}`;
    if(anchorMonth!==nextAnchorMonth){month=new Date(anchor.getFullYear(),anchor.getMonth(),1,12);anchorMonth=nextAnchorMonth;}
    const days=overviewDays(getTasks(),month),today=dateKey(new Date()),active=dateKey(anchor);
    document.querySelector('#overviewMonth').textContent=`${month.getFullYear()} 年 ${month.getMonth()+1} 月`;
    document.querySelector('#taskMiniHint').textContent=isFiltered()?'标题按颜色筛选；忙闲仍按全部颜色的未完成事项估算。点击日期看当天，点击事项定位。':'点击日期查看当天安排，点击标题定位；小步骤按排期显示，忙闲只统计事项。';
    grid.innerHTML=days.map(day=>{
      const items=filter(day.items);
      const state=day.pending?`${day.pending}项 · ${day.label}`:day.items.length?'已完成':'空闲';
      return `<div class="overview-day ${day.level}${day.outside?' outside':''}${day.key===today?' today':''}${day.key===active?' active-date':''}" data-overview-cell="${day.key}"><button type="button" class="overview-day-heading" data-overview-day="${day.key}" aria-label="查看 ${day.key}，${day.items.filter(task=>!task._todoId).length} 项事项，${day.items.filter(task=>task._todoId).length} 个已排期小步骤，${day.pending} 项未完成，${day.label}"><span class="overview-date">${day.date.getDate()}${day.key===today?'<small>今天</small>':''}</span><span class="overview-load">${state}</span><span class="overview-load-track" aria-hidden="true"><span style="width:${Math.min(100,day.pending*20)}%"></span></span></button><div class="overview-day-tasks">${items.map(task=>`<button type="button" class="overview-task ${task.color}${task._todoId?' is-step':''}${task.done?' is-done':''}" data-jump-task="${esc(task._parentId||task.id)}" ${task._todoId?`data-jump-todo="${esc(task._todoId)}"`:""} data-overview-date="${day.key}" title="${esc(task.title)}" aria-label="定位 ${day.key} 的事项：${esc(task.title)}，${names[task.color]}${task.done?'，已完成':''}">${task._todoId?'<span class="overview-step-marker" aria-hidden="true">↳</span>':`<span class="mini-color-square ${task.color}" aria-hidden="true"></span>`}<span class="overview-task-content"><span class="overview-task-title">${esc(task.title)}</span>${task._todoId?`<small class="overview-step-parent">${esc(task._parentTitle)}</small>`:""}</span></button>`).join('')}${!items.length?`<span class="overview-empty">${day.items.length?'无匹配颜色':'暂无安排'}</span>`:''}</div></div>`;
    }).join('');
    refresh();
  }
  return {filter,isFiltered,refresh,renderOverview};
}
