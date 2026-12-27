import type {Plot} from '../../../packages/model/plot';
import type {TracePatch} from '../../../packages/app/plot-commands';
import {FILL_ZERO,type MapColors,type TraceError} from '../../../packages/model/trace-extra';
import {tableChoice} from '../../../packages/app/resolve-plot';
import {choice,el,entry} from '../dom';
import type {BenchHost} from '../host';
import {amount,areaButton,lineButton,opacityRow,row,scaleButton,styleButton} from '../style-buttons';
import {contourLevels,mapRange,MAX_LEVELS,scaleOfMap} from '../../../packages/chart/extras';
import {isBarsTrace,type BarLook,type MapLook,type TraceExtra} from '../../../packages/model/trace-extra';
const narrow=(b:HTMLElement)=>{b.classList.add('short');return b};
/** Error, shading, histogram and colour-map settings of the chosen curve; only what fits it is shown. */
export function curveExtras(host:BenchHost,p:Plot,t:Plot['traces'][number],trace:(patch:TracePatch)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
 if(p.kind!=='xy')return [];
 const table=t.mode.startsWith('table:')&&!t.derivation,d=table?host.parsed(t.sourceId):undefined,sheet=table?tableChoice(t.mode).sheet:0,columns=(d?.sheets?.[sheet]??d?.table)?.columns??[],out:HTMLElement[]=[];
 if(t.map){
  const m=t.map,grid=host.curves(p).find(c=>c.id===t.id)?.map?.grid,live=()=>host.plots().find(q=>q.id===p.id)?.traces.find(q=>q.id===t.id)?.map??m,set=(c:Partial<MapLook>)=>{const next={...live(),...c};for(const k of Object.keys(next) as (keyof typeof next)[])if(next[k]===undefined)delete next[k];trace({map:next})};
  const limit=(k:'min'|'max',again:()=>void)=>{const i=entry(k==='min'?'色階下限':'色階上限',live()[k]===undefined?'':String(live()[k]),v=>{if(!v.trim()){set({[k]:undefined});again();return}const n=number(v),q=live();if(n===undefined)return;if(k==='min'?q.max!==undefined&&n>=q.max:q.min!==undefined&&n<=q.min){refuse('下限要小於上限');again();return}set({[k]:n});again()},true);i.placeholder=grid?String(Number(mapRange(grid,{colors:live().colors,...(live().own?{own:live().own!}:{})})[k==='min'?0:1].toPrecision(4))):'自動';return i};
  const gap=(again:()=>void)=>{const i=entry('等高線間隔',live().step===undefined?'':String(live().step),v=>{if(!v.trim()){set({step:undefined});again();return}const n=number(v);if(n===undefined)return;const [lo,hi]=grid?mapRange(grid,live()):[0,1];if(n<=0||(hi-lo)/n>MAX_LEVELS){refuse(n<=0?'間隔要大於 0':`間隔太小，等高線最多 ${MAX_LEVELS} 條`);again();return}set({step:n});again()},true);i.placeholder='自動';return row('間隔',i,el('span','b-dash',grid?contourLevels(grid,live()).length+' 條':''))};
  return [row('顏色代表',choice('顏色代表',columns.map((c,i)=>[String(i),c] as const),String(m.z),z=>trace({map:{...live(),z:Number(z)}}))),
   row('畫法',choice('畫法',[['heat','色塊'],['contour','等高線'],['both','色塊加等高線']] as const,m.show,show=>trace({map:{...live(),show}})),m.show==='heat'?null:narrow(lineButton('等高線',{color:m.line?.color??'#171c21',width:m.line?.width??(m.show==='both'?.8:1.6),dash:m.line?.dash??''},c=>set({line:{...live().line,...c}}),refuse,again=>[gap(again)]))),
   row('色階',choice('色階',[['viridis','紫到黃'],['blue','深淺藍'],['diverge','藍白紅（中間是 0）'],['gray','黑白'],['rainbow','彩虹'],...(m.colors==='own'?[['own','自訂'] as const]:[])] as [MapColors,string][],m.colors,(colors:MapColors)=>{if(colors!=='own')set({colors,own:undefined})}),scaleButton('色階',scaleOfMap(m),own=>set({colors:'own',own}),again=>[row('範圍',limit('min',again),el('span','b-dash','–'),limit('max',again))]))];
 }
 const bars=()=>{const q=t.bar??p.traces.find(o=>isBarsTrace(o)&&o.bar)?.bar,base={width:t.bins===undefined?.76:1,gap:0,opacity:.85};let now:BarLook={...q};
  // Bars that stand side by side share one width.
  const set=(c:BarLook,again:()=>void)=>{now={...now,...c};const mates=(o:Plot['traces'][number])=>t.bins===undefined?isBarsTrace(o)&&o.bins===undefined:o.id===t.id;host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?{...o,traces:o.traces.map(r=>mates(r)?{...r,bar:now}:r)}:o)});again()};
  return styleButton('長條樣式',()=>[el('span','b-face-note',`寬 ${Math.round((now.width??base.width)*100)}%`)],again=>[row('寬度',amount('長條寬度',(now.width??base.width)*100,5,100,v=>set({width:v/100},again),refuse,'%')),row('間隔',amount('長條間隔',(now.gap??base.gap)*100,0,90,v=>set({gap:v/100},again),refuse,'%')),opacityRow('長條',now.opacity??base.opacity,opacity=>set({opacity},again),refuse)])};
 if(t.bins!==undefined)return [row('分成',entry('分組數',String(t.bins),v=>{const n=number(v);if(n!==undefined)trace({bins:Math.round(n)})},true),el('span','b-dash','組'),bars())];
 const e=t.error,kind=!e?'':e.from==='column'?'c'+e.column:e.from,set=(next:TraceError|undefined)=>trace({error:next}),live=():TraceExtra=>host.plots().find(q=>q.id===p.id)?.traces.find(q=>q.id===t.id)??t,look=(c:Partial<TraceError>)=>{const now=live().error;if(now)set({...now,...c})};
 const from=choice('誤差',[['','無'],...(table?columns.map((c,i)=>['c'+i,c] as const).filter(([k])=>k!=='c'+t.param&&k!=='c'+tableChoice(t.mode).x):[]),['value','固定值'],['percent','百分比']] as [string,string][],kind,k=>{const {from:_,column:__,value:___,show='bars',...kept}=e??{} as Partial<TraceError>;set(!k?undefined:k[0]==='c'?{...kept,from:'column',column:Number(k.slice(1)),show}:{...kept,from:k as 'value'|'percent',value:k==='percent'?5:.1,show})});
 out.push(row('誤差',from,...(e&&e.from!=='column'?[(()=>{const i=entry('誤差大小',String(e.value),v=>{const n=number(v);if(n!==undefined)set({...e,value:Math.abs(n)})},true);i.dataset.narrow='';return i})()]:[])));
 if(e)out.push(row('誤差畫成',choice('誤差畫成',[['bars','誤差棒'],['band','誤差帶']] as const,e.show,show=>set({...e,show})),e.show==='band'?areaButton('誤差帶',{color:e.color??t.color,opacity:e.opacity??.2},look,refuse):narrow(lineButton('誤差棒',{color:e.color??(t.display==='bars'?'#171c21':t.color),width:e.width??1,dash:''},c=>look({...(c.color?{color:c.color}:{}),...(c.width?{width:c.width}:{})}),refuse,again=>[row('端點',amount('誤差棒端點長',live().error?.cap??3,0,20,cap=>{look({cap});again()},refuse)),opacityRow('誤差棒',live().error?.opacity??1,opacity=>{look({opacity});again()},refuse)],true))));
 if(t.display==='bars')out.push(row('長條',bars()));
 if(t.display!=='bars'){const others=p.traces.filter(q=>q.id!==t.id&&!q.map&&q.bins===undefined);out.push(row('填色',choice('填色',[['','無'],[FILL_ZERO,'到 0'],...others.map(q=>[q.id,'到 '+q.name] as const)] as [string,string][],t.fill?.to??'',to=>trace({fill:to?{...t.fill,to}:undefined})),t.fill?areaButton('填色',{color:t.fill.color??t.color,opacity:t.fill.opacity??.16},c=>{const now=live().fill;if(now)trace({fill:{...now,...c}})},refuse):null))}
 return out;
}
