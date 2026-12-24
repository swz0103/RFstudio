import type {Plot} from '../../../../packages/model/plot';
import type {TracePatch} from '../../../../packages/app/plot-commands';
import {FILL_ZERO,type MapColors,type TraceError} from '../../../../packages/model/trace-extra';
import {tableChoice} from '../../../../packages/app/resolve-plot';
import {choice,el,entry} from '../dom';
import type {BenchHost} from '../host';
const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
/** Error, shading, histogram and colour-map settings of the chosen curve; only what fits it is shown. */
export function curveExtras(host:BenchHost,p:Plot,t:Plot['traces'][number],trace:(patch:TracePatch)=>void,number:(text:string)=>number|undefined):HTMLElement[]{
 if(p.kind!=='xy')return [];
 const table=t.mode.startsWith('table:')&&!t.derivation,d=table?host.parsed(t.sourceId):undefined,sheet=table?tableChoice(t.mode).sheet:0,columns=(d?.sheets?.[sheet]??d?.table)?.columns??[],out:HTMLElement[]=[];
 if(t.map){
  const m=t.map;
  return [row('顏色代表',choice('顏色代表',columns.map((c,i)=>[String(i),c] as const),String(m.z),z=>trace({map:{...m,z:Number(z)}}))),row('畫法',choice('畫法',[['heat','色塊'],['contour','等高線'],['both','色塊加等高線']] as const,m.show,show=>trace({map:{...m,show}}))),row('色階',choice('色階',[['viridis','紫到黃'],['blue','深淺藍'],['diverge','藍白紅（中間是 0）']] as const,m.colors,(colors:MapColors)=>trace({map:{...m,colors}})))];
 }
 if(t.bins!==undefined)return [row('分成',entry('分組數',String(t.bins),v=>{const n=number(v);if(n!==undefined)trace({bins:Math.round(n)})},true),el('span','b-dash','組'))];
 const e=t.error,kind=!e?'':e.from==='column'?'c'+e.column:e.from,set=(next:TraceError|undefined)=>trace({error:next});
 const from=choice('誤差',[['','無'],...(table?columns.map((c,i)=>['c'+i,c] as const).filter(([k])=>k!=='c'+t.param&&k!=='c'+tableChoice(t.mode).x):[]),['value','固定值'],['percent','百分比']] as [string,string][],kind,k=>{const show=e?.show??'bars';set(!k?undefined:k[0]==='c'?{from:'column',column:Number(k.slice(1)),show}:{from:k as 'value'|'percent',value:k==='percent'?5:.1,show})});
 out.push(row('誤差',from,...(e&&e.from!=='column'?[(()=>{const i=entry('誤差大小',String(e.value),v=>{const n=number(v);if(n!==undefined)set({...e,value:Math.abs(n)})},true);i.dataset.narrow='';return i})()]:[])));
 if(e)out.push(row('誤差畫成',choice('誤差畫成',[['bars','誤差棒'],['band','誤差帶']] as const,e.show,show=>set({...e,show}))));
 if(t.display!=='bars'){const others=p.traces.filter(q=>q.id!==t.id&&!q.map&&q.bins===undefined);out.push(row('填色',choice('填色',[['','無'],[FILL_ZERO,'到 0'],...others.map(q=>[q.id,'到 '+q.name] as const)] as [string,string][],t.fill?.to??'',to=>trace({fill:to?{to}:undefined}))))}
 return out;
}
