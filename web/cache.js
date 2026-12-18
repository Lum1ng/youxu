import {validateDailyNotes} from './daily-notes-model.js';
// Pending copies live in IndexedDB so compressed screenshots do not exhaust
// localStorage's small string quota. Each browser tab keeps its own record.
export function createPlanCache({clientId,validate,storage=localStorage,indexed=indexedDB}){
  let database,queue=Promise.resolve(),recovered=null;
  const prefix=id=>'youxu-file-cache-v1:'+id+':';
  const ownKey=id=>prefix(id)+clientId;
  function parse(value){try{const data=typeof value==='string'?JSON.parse(value):value;if(!data||!Number.isSafeInteger(data.revision)||data.revision<0)return null;return {...data,tasks:validate(data.tasks),...(data.dailyNotes!==undefined?{dailyNotes:validateDailyNotes(data.dailyNotes)}:{})};}catch{return null;}}
  function open(){
    if(!database)database=new Promise((resolve,reject)=>{
      const request=indexed.open('youxu-pending-plans',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('plans');
      request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
      request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('浏览器暂存数据库被占用'));
    });
    return database;
  }
  async function transaction(mode,action){
    const db=await open();return new Promise((resolve,reject)=>{
      const tx=db.transaction('plans',mode),store=tx.objectStore('plans');
      let result;tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||Error('浏览器暂存失败'));
      action(store,value=>{result=value;});
    });
  }
  function oldRecords(id){
    const records=[];
    try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key.startsWith(prefix(id))||key==='youxu-file-cache-v1:'+id){const raw=storage.getItem(key),value=parse(raw);if(value?.dirty)records.push({key,value,raw,legacy:true});}}}catch{}
    return records;
  }
  async function read(id){
    recovered=null;
    const records=oldRecords(id);
    try{
      const stored=await transaction('readonly',(store,done)=>{const rows=[];store.openCursor().onsuccess=event=>{const cursor=event.target.result;if(!cursor){done(rows);return;}if(String(cursor.key).startsWith(prefix(id))){const value=parse(cursor.value);if(value?.dirty)rows.push({key:cursor.key,value,raw:cursor.value});}cursor.continue();};});
      records.push(...stored);
    }catch{if(!records.length)return null;}
    const own=records.filter(row=>row.key===ownKey(id)).sort((a,b)=>(b.value.cachedAt??0)-(a.value.cachedAt??0))[0];
    const chosen=own??records.sort((a,b)=>(b.value.cachedAt??0)-(a.value.cachedAt??0))[0];
    if(chosen)recovered={...chosen,id};
    return chosen?.value??null;
  }
  function write(id,value){
    const snapshot=structuredClone({...value,cachedAt:Date.now()});
    const operation=queue.catch(()=>{}).then(async()=>{
      await transaction('readwrite',store=>{
        if(snapshot.dirty)store.put(snapshot,ownKey(id));else store.delete(ownKey(id));
        if(!snapshot.dirty&&recovered?.id===id&&!recovered.legacy&&recovered.key!==ownKey(id)){
          const candidate=recovered;store.get(candidate.key).onsuccess=event=>{if(JSON.stringify(event.target.result)===JSON.stringify(candidate.raw))store.delete(candidate.key);};
        }
      });
      try{storage.removeItem(ownKey(id));if(!snapshot.dirty&&recovered?.id===id&&recovered.legacy&&storage.getItem(recovered.key)===recovered.raw)storage.removeItem(recovered.key);}catch{}
      if(!snapshot.dirty)recovered=null;
    });
    queue=operation;return operation;
  }
  return {read,write};
}
