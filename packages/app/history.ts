/** Bounded history; default copies JSON-compatible state, optional policy for shared raw references. */
export class History<T>{
  private past:T[]=[];private future:T[]=[];private present:T;
  constructor(initial:T,private readonly limit=50,private readonly copy:(v:T)=>T=structuredClone,private readonly equal:(a:T,b:T)=>boolean=(a,b)=>JSON.stringify(a)===JSON.stringify(b)){if(!Number.isSafeInteger(limit)||limit<1)throw Error('歷史紀錄上限錯誤');this.present=this.copy(initial);}
  get depth(){return {past:this.past.length,future:this.future.length};}
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
  /** The present state itself, for reading. */
  get now():Readonly<T>{return this.present;}
  get current(){return this.copy(this.present);}
  /** Inspect retained snapshots, including redo. Predicates must not mutate state. */
  some(predicate:(value:Readonly<T>)=>boolean):boolean{if(predicate(this.present))return true;for(let i=this.past.length-1;i>=0;i--)if(predicate(this.past[i]))return true;for(let i=this.future.length-1;i>=0;i--)if(predicate(this.future[i]))return true;return false;}
  reset(value:T){const next=this.copy(value);this.past=[];this.future=[];this.present=next;}
  commit(value:T){if(this.equal(value,this.present))return false;const next=this.copy(value);this.past.push(this.present);if(this.past.length>this.limit)this.past.shift();this.present=next;this.future=[];return true;}
  /** Replace the present state without a step. */
  amend(value:T){this.present=this.copy(value);}
  undo():T{if(this.canUndo){this.future.push(this.present);this.present=this.past.pop()!;}return this.current;}
  redo():T{if(this.canRedo){this.past.push(this.present);this.present=this.future.pop()!;}return this.current;}
}
