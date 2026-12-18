export const MAX_TODO_IMAGES=5;
export const MAX_IMAGE_BYTES=300*1024;
export const MAX_IMAGE_DATA_LENGTH=4*Math.ceil(MAX_IMAGE_BYTES/3)+40;

export function validateTodoImages(value){
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>MAX_TODO_IMAGES)throw Error('每条小步骤最多添加 5 张图片');
  const ids=new Set();
  return value.map(image=>{
    if(!image||typeof image.id!=='string'||!image.id||image.id.length>128||ids.has(image.id)||typeof image.data!=='string'||image.data.length>MAX_IMAGE_DATA_LENGTH)throw Error('小步骤图片无效或过大');
    const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.data);
    let raw;try{raw=match&&match[2].length%4===0?atob(match[2]):'';}catch{raw='';}
    const valid=match&&((match[1]==='png'&&raw.startsWith('\x89PNG\r\n\x1a\n'))||(match[1]==='jpeg'&&raw.startsWith('\xff\xd8\xff'))||(match[1]==='webp'&&raw.startsWith('RIFF')&&raw.slice(8,12)==='WEBP'));
    if(!valid||raw.length>MAX_IMAGE_BYTES)throw Error('小步骤图片内容无效或过大');
    ids.add(image.id);return {id:image.id,data:image.data};
  });
}

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function todoImagesHTML(todo,editing=false,showAddButton=editing){
  const images=todo.images??[];
  return `${editing&&showAddButton?`<button type="button" class="todo-image-add" data-add-image="${esc(todo.id)}">＋ 添加图片<span>也可在输入框粘贴</span></button>`:''}${images.length?`<div class="todo-images">${images.map((image,i)=>`<div class="todo-image"><button type="button" data-preview-image="${esc(image.id)}" aria-label="放大小步骤图片 ${i+1}"><img src="${esc(image.data)}" alt="小步骤附图 ${i+1}" loading="lazy"></button>${editing?`<button type="button" class="todo-image-remove" data-remove-image="${esc(image.id)}" data-image-todo="${esc(todo.id)}" aria-label="移除小步骤图片 ${i+1}">×</button>`:''}</div>`).join('')}</div>`:''}`;
}

async function prepareImage(file){
  if(!file.type.startsWith('image/')||file.type==='image/svg+xml')throw Error('请粘贴或选择 PNG、JPEG、WebP 等静态图片');
  if(file.size>20*1024*1024)throw Error('原图超过 20 MB，请缩小后再添加');
  const url=URL.createObjectURL(file),image=new Image();
  try{
    image.src=url;await image.decode();
    if(!image.naturalWidth||!image.naturalHeight)throw Error('无法读取这张图片');
    const canvas=document.createElement('canvas');
    let scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    for(let attempt=0;attempt<5;attempt++){
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',attempt?0.76:0.88));
      if(blob&&blob.size<=MAX_IMAGE_BYTES){
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('读取图片失败'));reader.readAsDataURL(blob);});
        return {id:crypto.randomUUID(),data};
      }
      scale*=0.72;
    }
    throw Error('图片压缩后仍然过大，请裁剪后再添加');
  }finally{URL.revokeObjectURL(url);}
}

export function installTodoImages({getDraft,readEditor,renderEditor,notify,onBusy}){
  const editor=document.querySelector('#todoEditor'),picker=document.querySelector('#todoImageFile'),dialog=document.querySelector('#imageDialog'),preview=document.querySelector('#imagePreview');
  let busy=false,pickTodo=null;
  const find=id=>getDraft().find(todo=>todo.id===id);
  async function attach(id,files){
    const todo=find(id);if(!todo||!files.length)return;
    if(busy){notify('图片正在处理，请稍候');return;}
    if((todo.images?.length??0)+files.length>MAX_TODO_IMAGES){notify('每条小步骤最多添加 5 张图片');return;}
    readEditor();busy=true;onBusy(true);
    try{
      const images=[];for(const file of files)images.push(await prepareImage(file));
      if(find(id)!==todo)return;
      readEditor();todo.images=[...(todo.images??[]),...images];renderEditor();
      [...editor.querySelectorAll('.todo-edit-row')].find(row=>row.dataset.id===id)?.querySelector('input[type=text]')?.focus({preventScroll:true});
      notify('图片已添加，保存事项后写入本机备份');
    }catch(error){notify(error.message||'图片无法读取，请换一张图片');}
    finally{busy=false;onBusy(false);}
  }
  editor.addEventListener('paste',event=>{
    const row=event.target.closest('.todo-edit-row');if(!row||!event.target.matches('input[type=text]'))return;
    const files=[...(event.clipboardData?.items??[])].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
    if(!files.length)return;
    event.preventDefault();void attach(row.dataset.id,files);
  });
  editor.addEventListener('click',event=>{
    const add=event.target.closest('[data-add-image]');if(add){if(busy){notify('图片正在处理，请稍候');return;}pickTodo=add.dataset.addImage;picker.click();return;}
    const remove=event.target.closest('[data-remove-image]');if(remove){if(busy)return;readEditor();const todo=find(remove.dataset.imageTodo);if(todo){todo.images=(todo.images??[]).filter(image=>image.id!==remove.dataset.removeImage);renderEditor();}}
  });
  picker.addEventListener('change',()=>{const files=[...picker.files];picker.value='';void attach(pickTodo,files);});
  document.addEventListener('click',event=>{const button=event.target.closest('[data-preview-image]');if(!button)return;preview.src=button.querySelector('img').src;dialog.showModal();});
  document.querySelector('#closeImage').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{preview.removeAttribute('src');});
  return {isBusy:()=>busy};
}
