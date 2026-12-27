import {renderPlot,type Curve,type Plot} from '../../packages/chart/multi';
import {viewport} from '../../packages/chart/viewport';
import {lookAppearance} from '../../packages/model/origin-style';
import {chartGeometry} from '../../packages/model/plot-geometry';
import {defaults} from '../../packages/model/plot';
import type {Appearance} from '../../packages/model/appearance';
import type {DrawingBook} from '../../packages/rf-visio/book';
import {drawingBox,exportSvg} from '../../packages/rf-visio/svg';
import {arrange} from './figure';

/** Small picture of a project: its current chart on a small sheet, with its axes and legend. Lines and points are kept fine,
 * so that a chart with many of them can still be read. */
export function projectPicture(plot:Plot|undefined,curves:Curve[]):string{
 if(!plot||!curves.length)return '';
 const cfg=plot.settings??defaults(),thin=curves.map((c):Curve=>({...c,width:Math.min(1.3,Math.max(1,c.width??1.3)),pointSize:Math.min(2,c.pointSize??2),...(c.display==='both'?{display:'line' as const}:{})})),look=(a:Appearance|undefined):Appearance=>({...lookAppearance('paper'),...(a?.open?lookAppearance('open'):{}),grid:a?.grid??false,title:false});
 const p:Plot={...plot,id:'recent',aspectRatio:undefined,markers:[],inset:undefined,insets:undefined,settings:{...cfg,appearance:look(cfg.appearance),rfAppearance:{...look(cfg.rfAppearance),grid:true},tidy:true,legendPosition:undefined,notes:[],...(curves.length>4?{legend:'none' as const,legendAuto:false}:{})}};
 try{
  const size=arrange(p,thin,{width:460,height:300}),svg=renderPlot(p,thin,false,size);let part:string;
  if(plot.kind!=='xy'){const g=chartGeometry(p,thin.length,false,size),r=g.radius+4;part=`${g.cx-r} ${g.cy-r} ${2*r} ${2*r}`}
  else{const {width:w,height:h,left,right,top,bottom}=viewport(p,thin,size).layout;part=`${left-5} ${top-5} ${w-left-right+10} ${h-top-bottom+10}`}
  return svg.replace('<svg ',`<svg data-plot="${part}" `);
 }catch{return ''}
}
/** The same picture where it is too small for letters: only the plot, without numbers, names and legend. */
export const thumbnail=(svg:string)=>{const part=/data-plot="([^"]+)"/.exec(svg)?.[1];return part?svg.replace(/viewBox="[^"]*"/,`viewBox="${part}"`).replace(/(<svg[^>]*>)/,'$1<style>text,[data-legend]{display:none}</style>'):svg};
/** 今天 14:20, 昨天, or a date. */
export function when(at:number,now=Date.now()):string{
 const d=new Date(at),day=(t:number)=>{const x=new Date(t);x.setHours(0,0,0,0);return x.getTime()},gap=Math.round((day(now)-day(at))/864e5);
 return gap===0?'今天 '+d.toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false}):gap===1?'昨天':`${d.getFullYear()===new Date(now).getFullYear()?'':d.getFullYear()+'/'}${d.getMonth()+1}/${d.getDate()}`;
}
export const hasDrawing=(book:DrawingBook|undefined):book is DrawingBook=>!!book?.pages.some(p=>p.drawing.shapes.length);
/** Small picture of a project that only has diagrams; photos are left out to keep the list light. */
export function diagramPicture(book:DrawingBook|undefined):string{
 const page=book?.pages.find(p=>p.drawing.shapes.length);if(!page)return '';
 try{const d={...page.drawing,shapes:page.drawing.shapes.map(s=>{const n={...s,label:s.kind==='annotation'?s.label:''};delete n.params;delete n.image;return n}),connectors:page.drawing.connectors.map(w=>{const n={...w};delete n.label;return n})},box=drawingBox(d,16);return box?exportSvg(d,box):''}catch{return ''}
}
