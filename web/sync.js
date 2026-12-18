// Revision-based sync. A stale client must ask the user before replacing another device's changes.
export class PlanSync {
  constructor({request,cache,onPlan,onStatus,onConflict,onCacheError,canRefresh=()=>true,delay=300}) {
    Object.assign(this,{request,cache,onPlan,onStatus,onConflict,onCacheError,canRefresh,delay});
    this.userId=null;this.revision=null;this.tasks=[];this.dailyNotes={};this.dirty=false;this.inFlight=false;this.ready=false;this.conflict=null;this.sequence=0;this.timer=null;
  }
  saveCache(){try{Promise.resolve(this.cache.write(this.userId,{revision:this.revision,tasks:this.tasks,dailyNotes:this.dailyNotes,dirty:this.dirty})).catch(()=>this.onCacheError?.());}catch{this.onCacheError?.();}}
  schedule(){clearTimeout(this.timer);this.timer=setTimeout(()=>{this.timer=null;void this.flush();},this.delay);}
  async connect(userId){
    this.userId=userId;
    const remote=await this.request('GET');
    const cached=await this.cache.read(userId);
    this.revision=remote.revision;this.ready=true;
    if(cached?.dirty){
      this.tasks=cached.tasks;this.dailyNotes=cached.dailyNotes??remote.dailyNotes??{};this.dirty=true;this.sequence++;
      this.onPlan(this.tasks,this.dailyNotes);
      if(cached.revision!==remote.revision){this.conflict=remote;this.onConflict(remote);this.onStatus('conflict');}
      else{this.saveCache();this.onStatus('pending');this.schedule();}
    }else{this.tasks=remote.tasks;this.dailyNotes=remote.dailyNotes??{};this.dirty=false;this.saveCache();this.onPlan(this.tasks,this.dailyNotes);this.onStatus('saved',remote.updatedAt);}
  }
  change(tasks,dailyNotes=this.dailyNotes){
    if(!this.ready||this.conflict)throw Error('请先打开本地工具并处理窗口间的版本冲突');
    this.tasks=structuredClone(tasks);this.dailyNotes=structuredClone(dailyNotes);this.sequence++;this.dirty=true;this.saveCache();this.onStatus('pending');this.schedule();
  }
  async flush(){
    if(!this.ready||!this.dirty||this.inFlight||this.conflict)return;
    clearTimeout(this.timer);this.timer=null;this.inFlight=true;
    const sequence=this.sequence,body={baseRevision:this.revision,tasks:structuredClone(this.tasks),dailyNotes:structuredClone(this.dailyNotes)};
    this.onStatus('saving');
    try{
      const result=await this.request('PUT',body);
      this.revision=result.revision;this.dirty=sequence!==this.sequence;this.saveCache();
      this.onStatus(this.dirty?'pending':'saved',result.updatedAt);
    }catch(error){
      if(error.status===409&&error.current){this.conflict=error.current;this.onConflict(this.conflict);this.onStatus('conflict');}
      else if(error.status===401){this.ready=false;this.onStatus('auth');}
      else this.onStatus('error',error.message);
      this.saveCache();
    }finally{this.inFlight=false;if(this.dirty&&this.ready&&!this.conflict&&sequence!==this.sequence)this.schedule();}
  }
  async refresh(){
    if(!this.ready||this.dirty||this.inFlight||this.conflict||!this.canRefresh())return;
    const sequence=this.sequence;
    try{
      const remote=await this.request('GET');
      if(sequence!==this.sequence||this.dirty||this.inFlight||this.conflict||!this.canRefresh())return;
      if(remote.revision>this.revision){this.revision=remote.revision;this.tasks=remote.tasks;this.dailyNotes=remote.dailyNotes??{};this.saveCache();this.onPlan(this.tasks,this.dailyNotes);}
      this.onStatus('saved',remote.updatedAt);
    }catch(error){if(error.status===401){this.ready=false;this.onStatus('auth');}else this.onStatus('disconnected');}
  }
  async useRemote(){if(!this.conflict)return;this.tasks=this.conflict.tasks;this.dailyNotes=this.conflict.dailyNotes??{};this.revision=this.conflict.revision;this.sequence++;this.dirty=false;this.conflict=null;this.saveCache();this.onPlan(this.tasks,this.dailyNotes);this.onConflict(null);this.onStatus('saved');await this.refresh();}
  async keepLocal(){if(!this.conflict)return;this.revision=this.conflict.revision;this.conflict=null;this.sequence++;this.dirty=true;this.saveCache();this.onConflict(null);await this.flush();}
}
