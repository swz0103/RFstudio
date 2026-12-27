import type {FigureLayout,Plot} from '../../../packages/model/plot';
import {act,choice,el} from '../dom';
import type {BenchHost} from '../host';
import type {FigureOutput} from '../output';
import {row} from '../style-buttons';
/** Several charts on one sheet, lettered (a), (b), … The choice is saved with the chart it was made on. */
export function combineRows(host:BenchHost,out:FigureOutput,p:Plot):HTMLElement[]{
 const all=host.plots().filter(q=>q.traces.length);if(all.length<2)return [];
 const now:FigureLayout={...(p.figure??{plotIds:[],columns:2,gap:4})};now.plotIds=now.plotIds.filter(id=>all.some(q=>q.id===id));
 const set=(next:FigureLayout|undefined)=>host.dispatch({type:'plot-edit',plotId:p.id,patch:{figure:next&&next.plotIds.length?next:undefined}});
 const pick=el('div','b-curves');for(const q of all){const k=now.plotIds.indexOf(q.id),b=act('',()=>{const ids=k<0?[...now.plotIds,q.id]:now.plotIds.filter(id=>id!==q.id);if(ids.length>12){host.report('一張組圖最多 12 張圖');return}set({...now,plotIds:ids})},'b-curve'+(k<0?'':' on'));b.setAttribute('aria-pressed',String(k>=0));b.append(el('span','b-letter',k<0?'':`(${String.fromCharCode(97+k)})`),el('span','b-curve-name',q.title||'未命名'));pick.append(b)}
 const list=el('div','b-group',el('p','b-opt-head','多圖合成一張'),pick);if(now.plotIds.length<2)return [list];
 const plots=now.plotIds.map(id=>all.find(q=>q.id===id)!),view=el('div','b-combine');try{view.innerHTML=out.combined(plots,now.columns,'-view')}catch(e){view.textContent=(e as Error).message}
 list.append(row('排成',choice('排成',[['1','1 欄'],['2','2 欄'],['3','3 欄']] as const,String(now.columns),v=>set({...now,columns:Number(v) as 1|2|3}))),view,el('div','b-actions',act('輸出組圖',()=>void out.figure(plots,now.columns,p.title)),act('清除',()=>set(undefined))));return [list];
}
