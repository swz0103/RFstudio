import type {Plot} from '../model/plot';
import {movePlot} from '../model/plot-view';

/** Explicit synchronous plot lifecycle commands. No DOM, cache or history effects. */
export type PlotCommand =
 | {type:'add';plot:Plot}
 | {type:'duplicate';id:string;newId:string}
 | {type:'remove';id:string}
 | {type:'move';id:string;direction:-1|1}
 | {type:'replace';plots:readonly Plot[]};

/** Construct a detached candidate. Replace is reserved for a staged source
 * rebind and may not alter plot identity, membership or order. */
export function applyPlotCommand(current:readonly Plot[],command:PlotCommand):Plot[]{
 const plots=structuredClone([...current]);
 const locate=(id:string)=>{const index=plots.findIndex(p=>p.id===id);if(index<0)throw Error('圖表不存在');return index;};
 const ensureNew=(id:string)=>{if(plots.some(p=>p.id===id))throw Error('圖表識別重複');};
 switch(command.type){
  case 'add':ensureNew(command.plot.id);plots.push(structuredClone(command.plot));return plots;
  case 'duplicate':{
   const i=locate(command.id);ensureNew(command.newId);
   const p=structuredClone(plots[i]);p.id=command.newId;p.title+=' 副本';plots.push(p);return plots;
  }
  case 'remove':plots.splice(locate(command.id),1);return plots;
  case 'move':
   locate(command.id);if(command.direction!==-1&&command.direction!==1)throw Error('圖表排序方向錯誤');
   return movePlot(plots,command.id,command.direction);
  case 'replace':
   if(command.plots.length!==plots.length||command.plots.some((p,i)=>p.id!==plots[i].id))throw Error('替換不得改變圖表識別或順序');
   return structuredClone([...command.plots]);
 }
}
