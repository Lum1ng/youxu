export const MAX_DAILY_NOTE_LENGTH=20000;
export function validNoteDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const value=new Date(`${date}T12:00:00`);
  return !isNaN(value)&&`${String(value.getFullYear()).padStart(4,'0')}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`===date&&value.getFullYear()>0;
}
export function validateDailyNotes(notes={}){
  if(!notes||typeof notes!=='object'||Array.isArray(notes)||Object.keys(notes).length>20000)throw Error('每日小感想格式无效');
  const result={};
  for(const [date,text] of Object.entries(notes)){
    if(!validNoteDate(date)||typeof text!=='string'||text.length>MAX_DAILY_NOTE_LENGTH)throw Error('小感想需要有效日期，每天最多 20000 字');
    if(text.trim())result[date]=text;
  }
  return result;
}
export function updateDailyNote(notes,date,text){
  const entry=validateDailyNotes({[date]:text}),next={...notes};
  if(entry[date]!==undefined)next[date]=entry[date];else delete next[date];
  return next;
}
