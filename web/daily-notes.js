import {dateKey,parseDate,addDays} from './model.js';
import {validNoteDate,updateDailyNote,MAX_DAILY_NOTE_LENGTH} from './daily-notes-model.js';

export function installDailyNotes({getNotes,onChange,onDateChange,canEdit}){
  const input=document.querySelector('#dailyNoteText'),picker=document.querySelector('#dailyNoteDate'),count=document.querySelector('#dailyNoteCount'),status=document.querySelector('#dailyNoteStatus');
  let date=dateKey(new Date());
  const render=()=>{
    picker.value=date;
    const text=getNotes()[date]||'';
    if(input.value!==text)input.value=text;
    count.textContent=`${input.value.length} / ${MAX_DAILY_NOTE_LENGTH}`;
  };
  function selectDate(next){
    if(!validNoteDate(next)){picker.value=date;return;}
    date=next;render();onDateChange?.(date);
  }
  picker.addEventListener('change',()=>selectDate(picker.value));
  document.querySelector('#dailyNotePrev').onclick=()=>selectDate(dateKey(addDays(parseDate(date),-1)));
  document.querySelector('#dailyNoteNext').onclick=()=>selectDate(dateKey(addDays(parseDate(date),1)));
  document.querySelector('#dailyNoteToday').onclick=()=>selectDate(dateKey(new Date()));
  input.addEventListener('input',()=>{
    if(!canEdit()){render();return;}
    onChange(updateDailyNote(getNotes(),date,input.value));
    count.textContent=`${input.value.length} / ${MAX_DAILY_NOTE_LENGTH}`;
  });
  function setStatus(state,enabled){
    input.disabled=!enabled;
    status.textContent=({saved:'已保存到本机 · 最新备份已更新',pending:'正在等待自动保存…',saving:'正在保存…',conflict:'请先处理上方的窗口冲突',disconnected:'暂存于此窗口，连接恢复后继续保存',error:'保存未完成，内容已暂存于此窗口'})[state]||'正在读取…';
  }
  render();return {render,selectDate,getDate:()=>date,setStatus};
}
