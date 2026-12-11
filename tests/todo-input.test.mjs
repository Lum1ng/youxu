import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the actual delegated handler without loading the app's file backend.
const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const start=source.indexOf("$('#todoEditor').addEventListener('keydown'");
const handlerSource=source.slice(start,source.indexOf('\nfunction closeDialog()',start));
function editor(){
  let handler,added=0;
  const targets={
    '#todoEditor':{addEventListener(type,listener){assert.equal(type,'keydown');handler=listener;}},
    '#addTodo':{click(){added++;}}
  };
  vm.runInNewContext(handlerSource,{$:selector=>targets[selector]});
  return {
    get added(){return added;},
    key(properties={},textInput=true){
      let prevented=false;
      handler({key:'Enter',keyCode:13,isComposing:false,target:{matches:()=>textInput},preventDefault(){prevented=true;},...properties});
      return prevented;
    }
  };
}

test('IME Enter accepts English candidates without creating a todo; the next Enter creates one',()=>{
  const form=editor();
  assert.equal(form.key({key:'h',keyCode:229,isComposing:true}),false);
  assert.equal(form.key({isComposing:true}),false);
  assert.equal(form.added,0);
  assert.equal(form.key(),true);
  assert.equal(form.added,1);
});
test('the final IME keydown is ignored even if composition has already ended',()=>{
  const form=editor();
  assert.equal(form.key({keyCode:229,isComposing:false}),false);
  assert.equal(form.added,0);
  assert.equal(form.key(),true);
  assert.equal(form.added,1);
});
test('normal Enter stays immediate and non-text controls do not create todos',()=>{
  const form=editor();
  assert.equal(form.key(),true);
  assert.equal(form.key({key:'a',keyCode:65}),false);
  assert.equal(form.key({},false),false);
  assert.equal(form.added,1);
});
