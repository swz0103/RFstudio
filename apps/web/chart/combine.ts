import type {FigureLayout,Plot} from '../../../packages/model/plot';
import {act,choice,el} from '../dom';
import type {BenchHost} from '../host';
import type {FigureOutput} from '../output';
import {deed,deeds} from '../picture-rows';
import {amount,row} from '../style-buttons';
/** Several charts on one sheet, lettered (a), (b), … The choice is saved with the chart it was made on. */
export function combineRows(host:BenchHost,out:FigureOutput,p:Plot):HTMLElement[]{
 const all=host.plots().filter(q=>q.traces.length);if(all.length<2)return [];
 const now:FigureLayout={...(p.figure??{plotIds:[],columns:2,gap:4})};now.plotIds=now.plotIds.filter(id=>all.some(q=>q.id===id));
 const refuse=(why:string)=>{host.report(why);host.redraw()},set=(next:FigureLayout|undefined)=>host.dispatch({type:'plot-edit',plotId:p.id,patch:{figure:next&&next.plotIds.length?next:undefined}});
 const pick=el('div','b-curves');for(const q of all){const k=now.plotIds.indexOf(q.id),b=act('',()=>{const ids=k<0?[...now.plotIds,q.id]:now.plotIds.filter(id=>id!==q.id);if(ids.length>12){host.report('一張組圖最多 12 張圖');return}set({...now,plotIds:ids,...(now.spans?{spans:now.spans.filter(q=>ids.includes(q[0]))}:{})})},'b-curve'+(k<0?'':' on'));b.setAttribute('aria-pressed',String(k>=0));b.append(el('span','b-letter',k<0?'':`(${String.fromCharCode(97+k)})`),el('span','b-curve-name',q.title||'未命名'));pick.append(b)}
 const list=el('div','b-group',el('p','b-opt-head','多圖合成一張'),pick);if(now.plotIds.length<2)return [list];
 const plots=now.plotIds.map(id=>all.find(q=>q.id===id)!),view=el('div','b-combine');try{view.innerHTML=out.combined(plots,now,'-view')}catch(e){view.textContent=(e as Error).message}
 const big=now.spans?.[0],letter=(id:string)=>`(${String.fromCharCode(97+now.plotIds.indexOf(id))})`,spans=(q:readonly [string,number,number]|undefined)=>{const {spans:_,...rest}=now;set(q?{...rest,spans:[q]}:rest)};
 list.append(row('排成',choice('排成',[1,2,3,4,5,6].map(n=>[String(n),n+' 欄'] as const),String(now.columns),v=>set({...now,columns:Number(v)})),amount('圖的間隔',now.space??3,0,50,space=>set({...now,space}),refuse,'mm')),
  row('加大',choice('加大的圖',[['','無'],...now.plotIds.map(id=>[id,letter(id)] as const)] as [string,string][],big?.[0]??'',id=>spans(id?[id,big?.[1]??Math.min(2,now.columns),big?.[2]??(now.columns>1?2:1)]:undefined)),...(big?[choice('加大成',[['1x2','2 列'],...(now.columns>1?[['2x1','2 欄'],['2x2','2 欄 2 列']]:[]),...(now.columns>2?[['3x2','3 欄 2 列']]:[]),...(['1x2','2x1','2x2','3x2'].includes(big[1]+'x'+big[2])?[]:[[big[1]+'x'+big[2],`${big[1]} 欄 ${big[2]} 列`]])] as [string,string][],big[1]+'x'+big[2],v=>{const [w,h]=v.split('x').map(Number);spans([big[0],w,h])})]:[])),view,deeds(deed('exp','輸出組圖',()=>void out.figure(plots,now,p.title)),deed('x','清除',()=>set(undefined))));return [list];
}
