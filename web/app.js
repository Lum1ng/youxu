import {dateKey,parseDate,addDays,monday,daysFor,tasksOn,moveTask,reorderTask,taskPeers,toggleTask,toggleTodo,validateTasks,startDateOf,endDateOf,tasksStartingOn,overlaps,layoutWeek,dayDistance,shiftedDate,calendarEntries,scheduleTodo,setTodoExecutionDate,expandTaskToTodos,normalize,defaultTodoDate,sortTodosByDate} from './model.js';
import {installDailyNotes} from './daily-notes.js';
import {validateDailyNotes} from './daily-notes-model.js';
import {overviewDays} from './overview-model.js';
import {todoTimeline} from './todo-timeline.js';
import { PlanSync } from './sync.js';
import {createPlanCache} from './cache.js';
import {installTodoImages,todoImagesHTML} from './todo-images.js';
import {installCalendarTools} from './calendar-tools.js';
import {installTodoSorting,todoHandle,todoControls} from './todo-sort.js';
let todoSorting,todoImages,calendarTools,dailyNotesUI,jumpTimer;
let activePage='calendar',dailyNotes={};
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID();
const KEY='youxu-planner-v1';
const defaultTodoDates=new Set();
const expandedTodos=new Set();let cardSequence=0,lastFormStart='';
const today=new Date();today.setHours(12,0,0,0);
let anchor=new Date(today), miniMonth=new Date(today.getFullYear(),today.getMonth(),1,12),view='week',tasks=[],editingId=null,draftTodos=[],toastTimer,drag=null,currentUser=null,connecting=false;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3400);}
function commit(message){
  try{sync.change(tasks,dailyNotes);render();if(message)toast(message);}
  catch(error){toast(error.message);}
}
let clientId=uid();
try{const previous=sessionStorage.getItem('youxu-file-client-id');if(previous)clientId=previous;else sessionStorage.setItem('youxu-file-client-id',clientId);}catch{}
const planCache=createPlanCache({clientId,validate:validateTasks});
async function request(method,body){
  const response=await fetch('/api/plan',{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000),...(body?{headers:{'Content-Type':'application/json','X-Youxu-Client':'7'},body:JSON.stringify(body)}:{})});
  let data;try{data=await response.json();}catch{throw Error('本机文件暂时无法访问，请稍后重试');}
  if(data.backupWarning)toast(data.backupWarning);
  if(!response.ok){const error=new Error(data.error||'本机文件连接失败');error.status=response.status;error.current=data.current;throw error;}
  return data;
}
function showConnection(title,detail,signin=false,retry=false){$('#connectionPanel').hidden=false;$('#connectionTitle').textContent=title;$('#connectionDetail').textContent=detail;$('#signIn').hidden=!signin;$('#retryConnection').hidden=!retry;}
function showStatus(state,detail){
  const texts={pending:'此窗口有待同步修改',saving:'正在保存到本机文件…',saved:'已保存到电脑 · 最新备份已更新',error:'保存未完成，正在等待重试',conflict:'请处理多窗口版本冲突',auth:'登录已失效，修改暂存此窗口',disconnected:'本机文件连接中断，稍后自动重试'};
  $('#saveStatus').textContent=texts[state]||state;
  dailyNotesUI?.setStatus(state,sync.ready&&!sync.conflict);
  $('.save-indicator').style.background=state==='saved'?'#6d9070':'#c49a59';
  const pending=['pending','saving','error','disconnected'].includes(state);
  $('#syncBar').hidden=!pending;
  $('#syncMessage').textContent=state==='saving'?'正在保存最新修改…':state==='pending'?'最新修改正在等待同步。':state==='disconnected'?'暂时无法连接本机文件，将自动重试。':'本机文件保存未完成，此窗口保留待同步修改。'+(detail?' '+detail:'');
  $('#retrySync').hidden=state==='saving';
  if(state==='auth'){document.body.classList.remove('cloud-ready');showConnection('需要重新登录','待同步修改已留在此窗口。请使用同一账号重新登录。',true);}
}
const sync=new PlanSync({request,canRefresh:()=>!$('#taskDialog').open&&!$('#backupDialog').open&&!drag&&!todoSorting?.isDragging(),cache:planCache,onPlan:(plan,notes)=>{tasks=structuredClone(plan);dailyNotes=structuredClone(notes||{});$('#migrationHint').hidden=tasks.length>0||Object.keys(dailyNotes).length>0;render();},onStatus:showStatus,onConflict:remote=>{
  $('#conflictPanel').hidden=!remote;document.body.classList.toggle('has-conflict',!!remote);
  if(remote){$('#conflictDetail').textContent=`此窗口有 ${tasks.length} 条事项、${Object.keys(dailyNotes).length} 篇小感想，本机文件有 ${remote.tasks.length} 条事项、${Object.keys(remote.dailyNotes||{}).length} 篇小感想。此窗口修改已保留，请先备份，再选择要继续使用的版本。`;}
},onCacheError:()=>toast('浏览器暂存失败，请保持页面打开并导出备份，等待本机文件保存成功')});
async function connect(){
  if(connecting)return;connecting=true;document.body.classList.add('cloud-loading');$('#retryConnection').hidden=true;
  try{
    const health=await fetch('/api/health',{cache:'no-store'});if(!health.ok||(await health.json()).version<7)throw Error('请重新双击启动入口以更新本地服务');
    const response=await fetch('/api/session',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('本地服务暂不可用');const {user}=await response.json();
    if(!user){document.body.classList.remove('cloud-ready');currentUser=null;tasks=[];render();showConnection('打开工具后，电脑和手机使用同一份计划','使用同一个 ChatGPT 账号登录；事项会自动保存到你的本机文件空间。',true);$('#accountName').textContent='尚未登录';$('#saveStatus').textContent='打开工具后启用自动保存';return;}
    currentUser=user;$('#accountName').textContent='仅保存在本机';$('#signOut').hidden=true;
    await sync.connect(user.id);
    document.body.classList.add('cloud-ready');$('#connectionPanel').hidden=true;
    try{const legacy=JSON.parse(localStorage.getItem(KEY)||'null');$('#legacyBanner').hidden=!(legacy?.tasks?.length&&!localStorage.getItem('youxu-legacy-imported:'+user.id));}catch{}
  }catch(error){document.body.classList.remove('cloud-ready');showConnection('暂时无法读取电脑上的计划','请重新双击桌面「启动有序.command」。未保存的修改会暂存在浏览器中。',false,true);$('#saveStatus').textContent='本机文件连接失败';}
  finally{connecting=false;document.body.classList.remove('cloud-loading');}
}
function canEdit(){if(!sync.ready||sync.conflict){toast(sync.conflict?'请先选择要使用的计划版本':'请先启动本地工具并读取计划');return false;}return true;}
function visibleTasks(){return calendarTools?calendarTools.filter(tasks):tasks;}
function scopedTasks(){const dates=daysFor(view,anchor).filter(d=>view!=='month'||d.getMonth()===anchor.getMonth());return visibleTasks().filter(t=>overlaps(t,dateKey(dates[0]),dateKey(dates.at(-1))));}
function render(){$('#migrationHint').hidden=tasks.length>0||Object.keys(dailyNotes).length>0;renderMini();renderBoard();renderStats();calendarTools?.renderOverview();dailyNotesUI?.render();}
function renderMini(){
  $('#miniTitle').textContent=`${miniMonth.getFullYear()} 年 ${miniMonth.getMonth()+1} 月`;
  const selected=activePage==='notes'?dailyNotesUI.getDate():dateKey(anchor),range=new Set(activePage==='notes'?[selected]:daysFor(view,anchor).map(dateKey));
  $('#miniCalendar').innerHTML=overviewDays(tasks,miniMonth).map(day=>{const hasNote=!!dailyNotes[day.key]?.trim(),hint=`${day.key} · ${day.pending} 项未完成 · ${day.label}${hasNote?' · 灵感爆发':''}`;return `<button class="load-${day.level} ${day.outside?'outside ':''}${range.has(day.key)?'in-range ':''}${day.key===selected?'selected-day ':''}${day.key===dateKey(today)?'is-today':''}" data-mini="${day.key}" data-load="${day.level}" title="${hint}" aria-label="${hint}" ${day.key===selected?'aria-pressed="true"':'aria-pressed="false"'}>${day.date.getDate()}${hasNote?'<span class="mini-note-dot" aria-hidden="true"></span>':''}</button>`;}).join('');
}
function renderStats(){const items=scopedTasks(),done=items.filter(t=>t.done).length,ratio=items.length?Math.round(done/items.length*100):0;
  $('#totalLabel').textContent={day:'当日事项',week:'本周事项',month:'本月事项'}[view]+(calendarTools?.isFiltered()?'（筛选）':'');
  $('#totalStat').innerHTML=`${items.length}<small>项</small>`;$('#doneStat').innerHTML=`${done}<small>项</small>`;
  $('#todoStat').innerHTML=`${items.reduce((n,t)=>n+t.todos.filter(x=>!x.done).length,0)}<small>个</small>`;
  $('#progressStat').innerHTML=`${ratio}<small>%</small>`;$('#progressBar').style.width=`${ratio}%`;
  $('#footerCount').textContent=`${items.length} 项计划 · ${done} 项完成${calendarTools?.isFiltered()?' · 已筛选':''}`;
}
function renderBoard(){
  const days=daysFor(view,anchor),weekdays=['周日','周一','周二','周三','周四','周五','周六'];
  const first=days[0],last=days.at(-1);
  $('#periodTitle').textContent=view==='month'?`${anchor.getFullYear()} 年 ${anchor.getMonth()+1} 月`:view==='day'?`${anchor.getMonth()+1} 月 ${anchor.getDate()} 日`:`${first.getFullYear()} 年 ${first.getMonth()+1} 月 ${first.getDate()} 日 — ${last.getMonth()!==first.getMonth()?`${last.getMonth()+1} 月 `:''}${last.getDate()} 日`;
  $$('.view-switch button').forEach(b=>{b.classList.toggle('selected',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view));});
  $('#calendar').className=`calendar ${view}`;cardSequence=0;
  const chunks=[];for(let i=0;i<days.length;i+=view==='day'?1:7)chunks.push(days.slice(i,i+(view==='day'?1:7)));
  $('#calendar').innerHTML=chunks.map(week=>{
    const keys=week.map(dateKey),segments=layoutWeek(visibleTasks(),keys),laneCount=Math.max(1,...segments.map(s=>s.lane+1)),addRow=laneCount+2;
    const headers=week.map((d,i)=>{const key=dateKey(d),items=tasksOn(calendarEntries(visibleTasks()),key),isToday=key===dateKey(today),classes=`${isToday?'today-column ':''}${[0,6].includes(d.getDay())?'weekend ':''}${view==='month'&&d.getMonth()!==anchor.getMonth()?'outside':''}`;
      return `<div class="day-bg ${classes}" data-date="${key}" style="grid-column:${i+1};grid-row:2 / ${addRow+1}" aria-hidden="true"></div><div class="day-header ${classes}" data-date="${key}" style="grid-column:${i+1};grid-row:1"><div><strong>${String(d.getDate()).padStart(2,'0')}</strong><span class="weekday">${weekdays[d.getDay()]}</span></div>${isToday?'<span class="today-label">今天</span>':`<span>${items.length?[items.filter(x=>!x._todoId).length+' 项',items.some(x=>x._todoId)?items.filter(x=>x._todoId).length+' 步':''].filter(Boolean).join(' · '):''}</span>`}</div>${items.length?'':`<div class="empty-day" style="grid-column:${i+1};grid-row:2 / ${addRow}"><span>◌</span>留一点空白，也很好</div>`}<div class="week-add-cell" data-date="${key}" style="grid-column:${i+1};grid-row:${addRow}"><button class="day-add" data-add="${key}">＋ 添加事项</button></div>`;
    }).join('');
    const cards=segments.map(segment=>cardHTML(segment.task,segment.lane,segments.length,segment)).join('');
    return `<section class="calendar-week" aria-label="${keys[0]} 至 ${keys.at(-1)}" data-week-days="${keys.join(',')}" style="--day-count:${week.length};grid-template-rows:auto repeat(${laneCount},auto) minmax(66px,1fr)">${headers}${cards}</section>`;
  }).join('');
  calendarTools?.refresh();
}
function cardHTML(t,index,count,segment){
  const peers=taskPeers(tasks,t),peerIndex=peers.findIndex(task=>task.id===t.id);
  const completed=t.todos.filter(x=>x.done).length,opened=expandedTodos.has(t.id),panelId=`todo-panel-${++cardSequence}`,multi=startDateOf(t)!==endDateOf(t);
  const clock=t.start&&t.end?`${t.start} – ${t.end}`:t.start?`${t.start} 开始`:t.end?`${t.end} 截止`:'';
  const style=`grid-column:${segment.start+1} / ${segment.end+2};grid-row:${segment.lane+2}`;
  return `<article class="task-card week-event ${t.color} ${t.done?'completed ':''}${multi?'multi-day ':''}${segment.continuesBefore?'continues-before ':''}${segment.continuesAfter?'continues-after':''}" data-id="${escape(t.id)}" data-start-date="${startDateOf(t)}" data-end-date="${endDateOf(t)}" style="${style}"><div class="task-title-row"><button class="check ${t.done?'checked':''}" data-toggle="${escape(t.id)}" aria-label="${t.done?'取消完成':'完成事项'}：${escape(t.title)}" role="checkbox" aria-checked="${t.done}">${t.done?'✓':''}</button><span class="priority" aria-label="优先级 ${index+1}">${index+1}</span><button class="task-title" data-edit="${escape(t.id)}" title="编辑事项">${escape(t.title)}</button><button class="grip" data-drag="${escape(t.id)}" aria-label="拖动排序：${escape(t.title)}" title="拖到事项卡片上排序；拖到日期或空白处移动日期，保持原有天数">⠿</button></div>${clock||segment.continuesBefore||segment.continuesAfter?`<div class="task-meta">${clock?`<span class="task-clock">${clock}</span>`:''}${segment.continuesBefore?'<span class="continuation">前页延续</span>':''}${segment.continuesAfter?'<span class="continuation">下页继续</span>':''}</div>`:''}${t.notes?`<p class="task-notes">${escape(t.notes)}</p>`:''}${t.todos.length?`<button class="todo-disclosure" data-fold="${escape(t.id)}" aria-expanded="${opened}" aria-controls="${panelId}">${opened?'收起':'展开'}待办（${t.todos.length}）<span>${completed}/${t.todos.length} 已完成</span></button><div id="${panelId}" class="todo-list" ${opened?'':'hidden'}>${opened?timelineHTML(t,segment):''}</div>`:''}<div class="card-bottom"><span>${t.done?'✓ 已完成':multi?`${dayDistance(startDateOf(t),endDateOf(t))+1} 天事项`:'专注完成这件事'}</span><div class="reorder-actions"><button data-move="up" data-task="${escape(t.id)}" aria-label="提高优先级：${escape(t.title)}" ${peerIndex===0?'disabled':''}>上移</button><button data-move="down" data-task="${escape(t.id)}" aria-label="降低优先级：${escape(t.title)}" ${peerIndex===peers.length-1?'disabled':''}>下移</button></div></div></article>`;
}
function scheduleLabel(item){
  const short=key=>`${Number(key.slice(5,7))}/${Number(key.slice(8,10))}`;
  if(item.startDate!==item.endDate)return `${short(item.startDate)}${item.start?' '+item.start:''} — ${short(item.endDate||item.startDate)}${item.end?' '+item.end:''}`;
  return `${short(item.startDate)}${item.start?' '+item.start:''}${item.end?' — '+item.end:''}`;
}
function todoRowHTML(task,todo,index,extraClass='',style=''){
  return `<div class="todo-row ${extraClass} ${todo.done?'is-done':''}" data-todo-id="${escape(todo.id)}" ${style?`style="${style}"`:''}>${todoHandle(todo,'card',task.id)}<button class="check ${todo.done?'checked':''}" data-todo="${escape(todo.id)}" data-task="${escape(task.id)}" aria-label="${todo.done?'取消完成':'完成待办'}：${escape(todo.text||'图片步骤')}" role="checkbox" aria-checked="${todo.done}">${todo.done?'✓':''}</button><span class="priority todo-priority" aria-label="待办顺序 ${index+1}">${index+1}</span><button class="todo-label" data-edit-todo="${escape(todo.id)}" data-task="${escape(task.id)}" title="编辑这条待办" aria-label="编辑待办：${escape(todo.text||'图片步骤')}">${escape(todo.text||'图片步骤')}</button>${todoControls(todo,index,task.todos.length,'card',task.id)}${todo.images?.length?`<div class="todo-card-images">${todoImagesHTML(todo)}</div>`:''}</div>`;
}
function timelineHTML(task,segment){
  const layout=todoTimeline(task,segment.segmentStart,segment.segmentEnd);
  const rowCount=layout.rows;
  const timeline=layout.scheduled.length||layout.unscheduled.length?`<div class="todo-timeline ${layout.columns>1?'multi-date':''}" style="--timeline-days:${layout.columns};--timeline-rows:${rowCount}" aria-label="事项内的小步骤时间轴">${Array.from({length:layout.columns-1},(_,i)=>`<span class="timeline-guide" aria-hidden="true" style="grid-column:${i+1};grid-row:1 / ${rowCount+1}"></span>`).join('')}${!layout.scheduled.length?Array.from({length:layout.columns},(_,i)=>`<span class="timeline-empty-cell" style="grid-column:${i+1};grid-row:1">${escape(shiftedDate(segment.segmentStart,i).slice(5).replace('-','/'))}<small>拖到此处排期</small></span>`).join(''):''}${layout.scheduled.map(item=>todoRowHTML(task,item.todo,item.index,`timeline-step${item.continuesBefore?' continues-before':''}${item.continuesAfter?' continues-after':''}`,`grid-column:${item.column} / span ${item.span};grid-row:${item.row}`)).join('')}</div>`:'';
  const unscheduled=layout.unscheduled.length?`<div class="unscheduled-todos">${task.todos.some(todo=>todo.startDate)?`<div class="unscheduled-heading">未排期 · ${layout.unscheduled.length} 步</div>`:''}<p class="todo-drag-hint">拖动手柄到日期标题或时间轴空白处排期</p>${layout.unscheduled.map(item=>todoRowHTML(task,item.todo,item.index)).join('')}</div>`:'';
  const elsewhere=layout.elsewhere.length?`<div class="steps-elsewhere"><span>其他日期的步骤</span>${layout.elsewhere.map(({todo})=>`<button type="button" data-step-date="${todo.startDate}" data-step-jump="${escape(todo.id)}" data-task="${escape(task.id)}">${escape(scheduleLabel(todo))} · ${escape(todo.text||'图片步骤')} ↗</button>`).join('')}</div>`:'';
  return timeline+unscheduled+elsewhere;
}
function jumpToTask(id,date,todoId){
  const task=tasks.find(item=>item.id===id);if(!task)return;
  if(todoId)expandedTodos.add(id);
  if(date){anchor=parseDate(date);syncMonth();}
  render();
  requestAnimationFrame(()=>{
    const cards=[...document.querySelectorAll('#calendar .task-card')].filter(card=>card.dataset.id===id);
    const card=cards.find(card=>card.closest('.calendar-week').dataset.weekDays.split(',').includes(date||dateKey(anchor)))||cards[0];
    if(!card)return;
    const target=todoId?[...card.querySelectorAll('.todo-row')].find(row=>row.dataset.todoId===todoId)||card:card;
    clearTimeout(jumpTimer);document.querySelectorAll('.jump-highlight').forEach(el=>el.classList.remove('jump-highlight'));target.classList.add('jump-highlight');
    target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center',inline:'center'});
    target.querySelector('.todo-label,.task-title')?.focus({preventScroll:true});jumpTimer=setTimeout(()=>target.classList.remove('jump-highlight'),2200);
  });
}
function syncMonth(){miniMonth=new Date(anchor.getFullYear(),anchor.getMonth(),1,12);}
function navigate(direction){if(view==='month')anchor=new Date(anchor.getFullYear(),anchor.getMonth()+direction,1,12);else anchor=addDays(anchor,direction*(view==='week'?7:1));syncMonth();render();$('#boardScroll').scrollLeft=0;}
$('#headerDate').innerHTML=`<strong>${String(today.getMonth()+1).padStart(2,'0')} / ${String(today.getDate()).padStart(2,'0')}</strong><br>${today.getFullYear()} · ${['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][today.getDay()]}`;
$('#prev').onclick=()=>navigate(-1);$('#next').onclick=()=>navigate(1);
$('#today').onclick=()=>{anchor=new Date(today);syncMonth();render();};
function showPage(page){
  activePage=page;$('#calendarPage').hidden=page!=='calendar';$('#dailyNotesPage').hidden=page!=='notes';
  for(const [id,value] of [['calendarNav','calendar'],['dailyNotesNav','notes']]){const button=$('#'+id);button.classList.toggle('active',page===value);button.querySelector('.nav-dot').hidden=page!==value;if(page===value)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}
  renderMini();dailyNotesUI.render();
}
$('#calendarNav').onclick=()=>{showPage('calendar');view='week';anchor=new Date(today);syncMonth();render();};
$('#dailyNotesNav').onclick=()=>{showPage('notes');anchor=parseDate(dailyNotesUI.getDate());syncMonth();renderMini();};
$('#miniPrev').onclick=()=>{miniMonth=new Date(miniMonth.getFullYear(),miniMonth.getMonth()-1,1,12);renderMini();};
$('#miniNext').onclick=()=>{miniMonth=new Date(miniMonth.getFullYear(),miniMonth.getMonth()+1,1,12);renderMini();};
$('#miniCalendar').onclick=e=>{const b=e.target.closest('[data-mini]');if(b){if(activePage==='notes'){dailyNotesUI.selectDate(b.dataset.mini);return;}anchor=parseDate(b.dataset.mini);syncMonth();render();}};
$$('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render();$('#boardScroll').scrollLeft=0;});
$('#newTask').onclick=()=>openTask(dateKey(anchor));
$('#calendar').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.fold){const week=b.closest('.calendar-week').dataset.weekDays;if(expandedTodos.has(b.dataset.fold))expandedTodos.delete(b.dataset.fold);else expandedTodos.add(b.dataset.fold);renderBoard();const button=[...document.querySelectorAll('[data-fold]')].find(el=>el.dataset.fold===b.dataset.fold&&el.closest('.calendar-week').dataset.weekDays===week);button?.focus({preventScroll:true});return;}
  if(b.dataset.stepJump){jumpToTask(b.dataset.task,b.dataset.stepDate,b.dataset.stepJump);return;}
  if(!canEdit())return;
  if(b.dataset.add)openTask(b.dataset.add);
  else if(b.dataset.edit)openTask(null,b.dataset.edit);
  else if(b.dataset.editTodo)openTask(null,b.dataset.task,b.dataset.editTodo);
  else if(b.dataset.toggle){const t=tasks.find(t=>t.id===b.dataset.toggle);toggleTask(t);commit(t.done?'事项已完成，继续保留展示':'已恢复为未完成');}
  else if(b.dataset.todo){const t=tasks.find(t=>t.id===b.dataset.task);toggleTodo(t,b.dataset.todo);commit();}
  else if(b.dataset.move){const t=tasks.find(t=>t.id===b.dataset.task),list=taskPeers(tasks,t),index=list.indexOf(t),target=list[index+(b.dataset.move==='up'?-1:1)];if(target){reorderTask(tasks,t.id,target.id,b.dataset.move==='down');commit('优先级已更新');}}
});
function newDraftTodo(){
  const todo={id:uid(),text:'',done:false};setTodoExecutionDate(todo,defaultTodoDate($('#taskStartDate').value));defaultTodoDates.add(todo.id);return todo;
}
function refreshDefaultTodoDates(){
  const date=defaultTodoDate($('#taskStartDate').value);
  for(const todo of draftTodos)if(defaultTodoDates.has(todo.id))setTodoExecutionDate(todo,date);
}
function openTask(date,id=null,todoId=null){
  if(!canEdit())return;
  editingId=id;const task=tasks.find(t=>t.id===id);defaultTodoDates.clear();
  $('#taskForm').reset();$('#taskTitle').value=task?.title||'';$('#taskNotes').value=task?.notes||'';$('#taskStartDate').value=task?startDateOf(task):date;$('#taskEndDate').value=task?endDateOf(task):date;lastFormStart=$('#taskStartDate').value;$('#taskEndDate').min=lastFormStart;$('#taskStart').value=task?.start??'';$('#taskEnd').value=task?.end??'';
  draftTodos=task?structuredClone(task.todos):[newDraftTodo()];
  $(`input[name=color][value=${task?.color||'green'}]`).checked=true;
  $('#dialogTitle').textContent=task?'编辑事项':'新建事项';$('#deleteTask').hidden=!task;$('#formError').textContent='';renderTodoEditor();$('#taskDialog').showModal();const input=todoId?[...document.querySelectorAll('#todoEditor .todo-edit-row')].find(row=>row.dataset.id===todoId)?.querySelector('input[type=text]'):null;(input||$('#taskTitle')).focus();
}
function readTodoEditor(){$$('#todoEditor .todo-edit-row').forEach(row=>{
  const todo=draftTodos.find(t=>t.id===row.dataset.id);todo.text=row.querySelector('input[type=text]').value;todo.done=row.querySelector('input[type=checkbox]').checked;
  const input=row.querySelector('[data-step-date]'),date=input.value;
  if(input.validity.valid&&date!==(todo.startDate||'')){setTodoExecutionDate(todo,date);defaultTodoDates.delete(todo.id);}
});}
function renderTodoEditor(){sortTodosByDate(draftTodos);$('#todoEditor').innerHTML=draftTodos.map(x=>{const peers=draftTodos.filter(todo=>(todo.startDate||'')===(x.startDate||''));return `<div class="todo-edit-row" data-id="${escape(x.id)}">${todoHandle(x,'editor')}<input type="checkbox" aria-label="完成这条待办" ${x.done?'checked':''}><input type="text" maxlength="2000" aria-label="待办内容" placeholder="写下一个具体的小步骤" value="${escape(x.text)}"><button type="button" class="todo-remove" data-remove-todo="${escape(x.id)}" aria-label="移除这条待办">×</button><div class="todo-edit-toolbar">${todoControls(x,peers.indexOf(x),peers.length,'editor')}<button type="button" class="todo-image-add" data-add-image="${escape(x.id)}">＋ 添加图片<span>也可在输入框粘贴</span></button></div><div class="todo-schedule"><label class="step-date-field"><span>执行日期（可选）</span><input type="date" data-step-date min="0001-01-01" max="9999-12-31" aria-label="小步骤执行日期" value="${escape(x.startDate||'')}"></label><button type="button" class="text-button clear-step-schedule" data-clear-schedule="${escape(x.id)}" aria-label="清除小步骤执行日期" ${x.startDate?'':'disabled'}>清除</button></div>${x.images?.length?`<div class="todo-image-editor">${todoImagesHTML(x,true,false)}</div>`:''}</div>`;}).join('');}
$('#todoEditor').addEventListener('change',e=>{
  if(!e.target.matches('[data-step-date]')||!e.target.validity.valid)return;
  const id=e.target.closest('.todo-edit-row').dataset.id;readTodoEditor();renderTodoEditor();
  $$('#todoEditor .todo-edit-row').find(row=>row.dataset.id===id)?.querySelector('[data-step-date]').focus();
});
$('#addTodo').onclick=()=>{readTodoEditor();const todo=newDraftTodo();draftTodos.push(todo);renderTodoEditor();$$('#todoEditor .todo-edit-row').find(row=>row.dataset.id===todo.id)?.querySelector('input[type=text]').focus();};
$('#todoEditor').onclick=e=>{const clear=e.target.closest('[data-clear-schedule]');if(clear){readTodoEditor();const todo=draftTodos.find(x=>x.id===clear.dataset.clearSchedule);setTodoExecutionDate(todo,'');defaultTodoDates.delete(todo.id);renderTodoEditor();return;}const b=e.target.closest('[data-remove-todo]');if(b){readTodoEditor();draftTodos=draftTodos.filter(x=>x.id!==b.dataset.removeTodo);defaultTodoDates.delete(b.dataset.removeTodo);renderTodoEditor();}};
$('#todoEditor').addEventListener('keydown',e=>{
  // Let the IME confirm its text. Some browsers end composition before this
  // keydown, so also check 229 rather than relying on isComposing alone.
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='Enter'&&e.target.matches('input[type=text]')){e.preventDefault();$('#addTodo').click();}
});
function closeDialog(){$('#taskDialog').close();}
$('#closeDialog').onclick=closeDialog;$('#cancelDialog').onclick=closeDialog;
$('#taskForm').onsubmit=e=>{
  e.preventDefault();if(!canEdit())return;if(todoImages?.isBusy()){toast('图片正在处理，请稍候保存');return;}const title=$('#taskTitle').value.trim(),notes=$('#taskNotes').value.trim(),date=$('#taskStartDate').value,endDate=$('#taskEndDate').value,start=$('#taskStart').value,end=$('#taskEnd').value;
  if(!title){$('#formError').textContent='请填写事项标题';return;}
  if(endDate<date||(endDate===date&&start&&end&&end<=start)){$('#formError').textContent='结束日期和时间需要晚于开始日期和时间。';return;}
  readTodoEditor();sortTodosByDate(draftTodos);const todos=draftTodos.filter(t=>t.text.trim()||t.images?.length).map(t=>({...t,text:t.text.trim()})),color=$('input[name=color]:checked').value,candidate=structuredClone(tasks),old=candidate.find(t=>t.id===editingId);
  if(old){const dateChanged=startDateOf(old)!==date;Object.assign(old,{title,notes,date,startDate:date,endDate,start,end,color,todos,order:dateChanged?tasksStartingOn(tasks,date).length:old.order});if(old.done&&todos.some(t=>!t.done)){old.done=false;delete old.beforeDone;}}
  else candidate.push({id:uid(),title,notes,date,startDate:date,endDate,start,end,color,todos,done:false,order:tasksStartingOn(tasks,date).length});
  const savedTask=old||candidate.at(-1);
  try{expandTaskToTodos(savedTask);const original=tasks.find(task=>task.id===editingId);if(startDateOf(savedTask)!==(original?startDateOf(original):date))savedTask.order=tasksStartingOn(tasks,startDateOf(savedTask)).filter(task=>task.id!==savedTask.id).length;if(new Blob([JSON.stringify({tasks:candidate,dailyNotes})]).size>28*1024*1024)throw Error('计划和图片总量较大，请导出备份并精简后再保存');tasks=validateTasks(candidate);}catch(error){$('#formError').textContent=error.message;return;}
  anchor=parseDate(startDateOf(savedTask));syncMonth();closeDialog();commit(old?'事项已更新':'事项已加入计划');
};
$('#taskStartDate').onchange=()=>{const value=$('#taskStartDate').value;if($('#taskEndDate').value===lastFormStart||$('#taskEndDate').value<value)$('#taskEndDate').value=value;$('#taskEndDate').min=value;lastFormStart=value;readTodoEditor();refreshDefaultTodoDates();renderTodoEditor();};
$('#deleteTask').onclick=()=>{if(confirm('删除这条事项及其待办？')){tasks=tasks.filter(t=>t.id!==editingId);closeDialog();commit('事项已删除');}};
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='n'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!$('#taskDialog').open&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&!e.target.isContentEditable){e.preventDefault();openTask(dateKey(anchor));}if(e.key==='Escape'&&drag)finishDrag(null);});
// Pointer-based dragging works with a mouse, pen or touch. The handle leaves card content selectable.
$('#calendar').addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-drag]');if(!handle||e.button!==0||!canEdit())return;drag={id:handle.dataset.drag,x:e.clientX,y:e.clientY,active:false,pointerId:e.pointerId,handle,original:handle.closest('.task-card'),grabbedDate:dateAtPoint(e.clientX,e.clientY)?.date};handle.setPointerCapture(e.pointerId);});
function clearDrop(){$$('.drop-before,.drop-after,.drop-day').forEach(el=>el.classList.remove('drop-before','drop-after','drop-day'));}
function dateAtPoint(x,y){
  const hit=document.elementFromPoint(x,y),week=hit?.closest('.calendar-week');if(!week)return null;
  const keys=week.dataset.weekDays.split(','),rect=week.getBoundingClientRect();
  const index=Math.min(keys.length-1,Math.max(0,Math.floor((x-rect.left)/(rect.width/keys.length))));
  return {date:keys[index],week,hit};
}
function stepScheduleTarget(ctx,x,y){
  const point=dateAtPoint(x,y),task=tasks.find(task=>task.id===ctx.owner),todo=task?.todos.find(todo=>todo.id===ctx.id);
  if(!point||!todo||point.hit.closest('.unscheduled-todos'))return null;
  const hitCard=point.hit.closest('.task-card');if(hitCard&&hitCard.dataset.id!==ctx.owner)return null;
  let valid=true,message='',expanded=false;
  try{const proposal=structuredClone(task);scheduleTodo(proposal,todo.id,point.date);expanded=startDateOf(proposal)!==startDateOf(task)||endDateOf(proposal)!==endDateOf(task);}catch(error){valid=false;message=error.message;}
  // Include an insertion position even in the gap above a date's first row.
  // A date header means first; the blank area below the last row means last.
  const card=[...point.week.querySelectorAll('.task-card')].find(card=>card.dataset.id===ctx.owner);
  const rows=[...(card?.querySelectorAll('.timeline-step')||[])].filter(row=>{
    const item=task.todos.find(todo=>todo.id===row.dataset.todoId);
    return item&&item.id!==ctx.id&&item.startDate<=point.date&&(item.endDate||item.startDate)>=point.date;
  }).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);
  const before=rows.find(row=>{const rect=row.getBoundingClientRect();return y<rect.top+rect.height/2;}),row=before||rows.at(-1);
  return {kind:'schedule',date:point.date,valid,message,expanded,follows:task.todos.length===1,...(row?{row,targetTodoId:row.dataset.todoId,after:!before}:{}),week:point.week,header:[...point.week.querySelectorAll('.day-header')].find(header=>header.dataset.date===point.date)};
}
function showStepScheduleTarget(ctx,target){
  document.querySelectorAll('.step-drop-date,.step-drop-invalid').forEach(el=>el.classList.remove('step-drop-date','step-drop-invalid'));
  document.querySelectorAll('.step-date-drop-marker').forEach(el=>el.remove());
  if(!target)return;
  target.header?.classList.add(target.valid?'step-drop-date':'step-drop-invalid');
  if(!target.valid)return;
  const card=[...target.week.querySelectorAll('.task-card')].find(card=>card.dataset.id===ctx.owner);
  const weekRect=target.week.getBoundingClientRect(),cardRect=card?.getBoundingClientRect(),keys=target.week.dataset.weekDays.split(','),width=weekRect.width/keys.length;
  const marker=document.createElement('div');marker.className='step-date-drop-marker';marker.setAttribute('aria-hidden','true');
  Object.assign(marker.style,{left:`${keys.indexOf(target.date)*width+4}px`,width:`${width-8}px`,top:`${cardRect?cardRect.top-weekRect.top:target.header.getBoundingClientRect().bottom-weekRect.top+10}px`,height:`${cardRect?.height||120}px`,bottom:'auto'});target.week.append(marker);
}
function dropTarget(x,y){const point=dateAtPoint(x,y);if(!point)return null;let card=point.hit.closest('.task-card[data-id]');if(card?.dataset.id===drag?.id)card=null;const column=[...point.week.querySelectorAll('.day-bg')].find(el=>el.dataset.date===point.date);const item=tasks.find(t=>t.id===drag?.id),other=tasks.find(t=>t.id===card?.dataset.id),ordering=item&&other&&overlaps(item,startDateOf(other),endDateOf(other));return {ordering,date:point.date,id:card?.dataset.id||null,after:card?y>card.getBoundingClientRect().top+card.getBoundingClientRect().height/2:false,card,column};}
document.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pointerId)return;
  if(!drag.active&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6){drag.active=true;const original=drag.original;drag.ghost=original.cloneNode(true);drag.ghost.classList.add('drag-ghost');drag.ghost.setAttribute('aria-hidden','true');drag.ghost.style.width=`${original.getBoundingClientRect().width}px`;document.body.append(drag.ghost);original.classList.add('dragging');document.body.classList.add('is-dragging');}
  if(!drag.active)return;e.preventDefault();drag.ghost.style.left=`${e.clientX-35}px`;drag.ghost.style.top=`${e.clientY+14}px`;clearDrop();const target=dropTarget(e.clientX,e.clientY);if(target){if(target.card)target.card.classList.add(target.after?'drop-after':'drop-before');else target.column.classList.add('drop-day');}
  const scroller=$('#boardScroll'),r=scroller.getBoundingClientRect();if(!target?.ordering&&e.clientY>r.top&&e.clientY<r.bottom){if(e.clientX>r.right-45&&e.clientX>drag.x+6)scroller.scrollLeft+=18;else if(e.clientX<r.left+45&&e.clientX<drag.x-6)scroller.scrollLeft-=18;}
  if(e.clientY>innerHeight-55)window.scrollBy(0,16);else if(e.clientY<60)window.scrollBy(0,-16);
},{passive:false});
function finishDrag(target){if(!drag)return;const current=drag;drag=null;current.ghost?.remove();current.original?.classList.remove('dragging');clearDrop();document.body.classList.remove('is-dragging');if(current.handle.hasPointerCapture(current.pointerId))current.handle.releasePointerCapture(current.pointerId);if(current.active&&target){const task=tasks.find(t=>t.id===current.id),newStart=current.grabbedDate?shiftedDate(startDateOf(task),dayDistance(current.grabbedDate,target.date)):target.date;if(target.ordering){if(reorderTask(tasks,current.id,target.id,target.after))commit('事项顺序已更新，日期保持不变');}else{moveTask(tasks,current.id,newStart,target.id,target.after);commit('已调整事项日期与顺序');}}}
document.addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pointerId)finishDrag(drag.active?dropTarget(e.clientX,e.clientY):null);});
document.addEventListener('pointercancel',()=>finishDrag(null));
function exportBackup(){
  const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),tasks,dailyNotes},null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`有序备份-${dateKey(today)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('备份已导出');
}
$('#exportData').onclick=exportBackup;
$('#importData').onclick=()=>{if(canEdit())$('#importFile').click();};
$('#importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>32*1024*1024)throw Error('文件过大');const payload=JSON.parse((await file.text()).replace(/^\uFEFF/,''));if(payload.version!==1)throw Error('不支持的备份版本');const incoming=validateTasks(payload.tasks),incomingNotes=payload.dailyNotes===undefined?dailyNotes:validateDailyNotes(payload.dailyNotes);if(!confirm(`导入 ${incoming.length} 条事项、${Object.keys(incomingNotes).length} 篇小感想将替换本机计划，并同步到其他窗口。${payload.dailyNotes===undefined?'旧备份未包含小感想，现有小感想会保留。':''}建议先导出当前备份，继续吗？`))return;if(!canEdit())return;tasks=incoming;dailyNotes=incomingNotes;commit('备份已导入，正在同步');}catch(error){toast(`导入失败：${error.message}`);}finally{e.target.value='';}};
dailyNotesUI=installDailyNotes({getNotes:()=>dailyNotes,canEdit,onChange:notes=>{dailyNotes=notes;sync.change(tasks,dailyNotes);renderMini();},onDateChange:date=>{anchor=parseDate(date);syncMonth();renderMini();}});
calendarTools=installCalendarTools({getTasks:()=>tasks,getAnchor:()=>anchor,getExpandedCount:()=>expandedTodos.size,onCollapse:()=>{expandedTodos.clear();renderBoard();},onChange:()=>render(),onJump:jumpToTask,onJumpDate:date=>{anchor=parseDate(date);view='day';syncMonth();render();$('#periodTitle').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});$('#boardScroll').scrollLeft=0;}});
render();
$('#retryConnection').onclick=connect;
$('#retrySync').onclick=()=>{if(!sync.ready)void connect();else if(sync.dirty)void sync.flush();else void sync.refresh();};
$('#exportConflict').onclick=exportBackup;
$('#useRemote').onclick=()=>{if(confirm('此窗口尚未同步的修改将被本机文件版本替换。请先备份，继续吗？'))void sync.useRemote();};
$('#keepLocal').onclick=()=>{if(confirm('将用此窗口的全部计划覆盖本机文件，另一设备的修改可能被替换。请确认已备份，继续吗？'))void sync.keepLocal();};
$('#migrateLegacy').onclick=()=>{
  if(!canEdit())return;
  try{const legacy=JSON.parse(localStorage.getItem(KEY)||'null');if(legacy?.version!==1)throw Error('旧版数据格式无法识别');const incoming=validateTasks(legacy.tasks);
    if(!confirm(`将 ${incoming.length} 条旧版事项追加到本机，并同步到其他窗口，继续吗？`))return;
    incoming.forEach(t=>{t.id=uid();t.todos.forEach(x=>x.id=uid());delete t.beforeDone;t.order=tasksStartingOn(tasks,startDateOf(t)).length;tasks.push(t);});
    commit('旧版计划已追加，正在同步');localStorage.setItem('youxu-legacy-imported:'+currentUser.id,'1');$('#legacyBanner').hidden=true;
  }catch(error){toast(error.message);}
};
function backgroundSync(){if(!sync.ready)return;if(sync.dirty){void sync.flush();return;}if(!$('#taskDialog').open&&!$('#backupDialog').open&&!drag&&!todoSorting?.isDragging())void sync.refresh();}
setInterval(()=>{if(document.visibilityState==='visible')backgroundSync();},12000);
window.addEventListener('online',()=>{if(sync.ready)backgroundSync();else void connect();});
window.addEventListener('focus',backgroundSync);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')backgroundSync();else if(sync.dirty)void sync.flush();});
window.addEventListener('beforeunload',e=>{if(sync.dirty){e.preventDefault();e.returnValue='';}});
$('#signOut').addEventListener('click',e=>{if(sync.dirty&&!confirm('还有修改未同步到本机文件。现在退出后，需在此窗口用同一账号登录才能继续同步。仍要退出吗？'))e.preventDefault();});
todoImages=installTodoImages({getDraft:()=>draftTodos,readEditor:readTodoEditor,renderEditor:renderTodoEditor,notify:toast,onBusy:busy=>{$('#taskForm button[type=submit]').disabled=busy;}});
todoSorting=installTodoSorting({
  getList:ctx=>ctx.scope==='editor'?draftTodos:tasks.find(task=>task.id===ctx.owner)?.todos,
  readEditor:readTodoEditor,canEdit,
  getScheduleTarget:stepScheduleTarget,onSchedulePreview:showStepScheduleTarget,
  onSchedule:(ctx,target)=>{
    if(!canEdit())return;
    if(!target.valid){toast(target.message);return;}
    const task=tasks.find(task=>task.id===ctx.owner);
    try{const previousStart=startDateOf(task),previousEnd=endDateOf(task);if(scheduleTodo(task,ctx.id,target.date,target.targetTodoId,target.after)){if(startDateOf(task)!==previousStart)task.order=tasksStartingOn(tasks,startDateOf(task)).filter(item=>item.id!==task.id).length;normalize(tasks);const expanded=startDateOf(task)!==previousStart||endDateOf(task)!==previousEnd;commit(`小步骤已安排到 ${target.date}${expanded?(task.todos.length===1?'，事项日期已跟随待办':'，事项日期已自动扩展'):''}`);jumpToTask(task.id,target.date,ctx.id);}}catch(error){toast(error.message);}
  },
  onReorder:ctx=>{if(ctx.scope==='editor')renderTodoEditor();else commit('已调整待办顺序');}
});
void connect();

let diskInfo=null;
async function showBackupInfo(){
  $('#backupDialog').showModal();$('#backupDetails').textContent='正在检查备份…';
  try{const response=await fetch('/api/backup-info',{cache:'no-store'});if(!response.ok)throw Error('读取备份信息失败');diskInfo=await response.json();$('#dataPath').textContent=diskInfo.dataPath;$('#backupPath').textContent=diskInfo.backupPath;$('#backupDetails').textContent=diskInfo.backup?`最新版备份：${new Date(diskInfo.backup.updatedAt).toLocaleString()} · ${diskInfo.backup.taskCount} 条事项、${diskInfo.backup.noteCount||0} 篇小感想 · ${Math.max(1,Math.ceil(diskInfo.backup.bytes/1024))} KB`:'暂未生成备份；首次成功保存后会生成。';$('#restoreDiskBackup').disabled=!diskInfo.backup;$('#downloadDiskBackup').disabled=!diskInfo.backup;}
  catch(error){$('#backupDetails').textContent=error.message;}
}
$('#backupInfo').onclick=showBackupInfo;
$('#closeBackup').onclick=()=>$('#backupDialog').close();
$('#downloadDiskBackup').onclick=()=>{const a=document.createElement('a');a.href='/api/backup-download';a.download='有序-最新备份.json';a.click();};
$('#restoreDiskBackup').onclick=async()=>{
  if(!diskInfo?.backup)return;
  if(sync.dirty){toast('当前有未保存修改，请先导出备份或等待保存成功');return;}
  if(!confirm('用最新版备份恢复主文件？这会替换当前计划。最新版备份不包含更早历史。'))return;
  try{const response=await fetch('/api/restore',{method:'POST',headers:{'Content-Type':'application/json','X-Youxu-Client':'7'},body:JSON.stringify({baseRevision:sync.ready?sync.revision:null,backupDigest:diskInfo.backup.digest})});const data=await response.json();if(!response.ok)throw Error(data.error||'恢复失败');$('#backupDialog').close();location.reload();}
  catch(error){toast(error.message);}
};
