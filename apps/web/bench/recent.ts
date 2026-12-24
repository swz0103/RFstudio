import {renderPlot,type Curve,type Plot} from '../../../packages/chart/multi';
import {viewport} from '../../../packages/chart/viewport';
import {lookAppearance} from '../../../packages/model/origin-style';
import {chartGeometry} from '../../../packages/model/plot-geometry';
import {defaults} from '../../../packages/model/plot';
import type {DrawingBook} from '../../../packages/rf-visio/book';
import {drawingBox,exportSvg} from '../../../packages/rf-visio/svg';
import {arrange} from './figure';

/** Small picture of a project: the curves of its current chart, cropped to the plot area. At this size
 * numbers could not be read, so there are none. */
export function projectPicture(plot:Plot|undefined,curves:Curve[]):string{
 if(!plot||!curves.length)return '';
 const cfg=plot.settings??defaults(),p:Plot={...plot,id:'recent',aspectRatio:undefined,markers:[],inset:undefined,insets:undefined,settings:{...cfg,appearance:{...lookAppearance('open'),gridColor:'#dde7f4',axisColor:'#dde7f4'},rfAppearance:{...lookAppearance('paper'),grid:true},tidy:true,legend:'none',legendAuto:false,legendPosition:undefined,axisTitles:{},notes:[],references:[]}};
 try{
  const size=arrange(p,curves,{width:400,height:250}),svg=renderPlot(p,curves,false,size).replace(/<text\b[^>]*>[\s\S]*?<\/text>/g,'').replace(/(<rect width="\d+" height="\d+" fill=")#[0-9a-f]{6}/i,'$1none');
  if(plot.kind!=='xy'){const g=chartGeometry(p,curves.length,false,size),r=g.radius+2;return svg.replace(/viewBox="[^"]*"/,`viewBox="${g.cx-r} ${g.cy-r} ${2*r} ${2*r}"`)}
  const {width:w,height:h,left,right,top,bottom}=viewport(p,curves,size).layout;
  return svg.replace(/viewBox="[^"]*"/,`viewBox="${left} ${top} ${w-left-right} ${h-top-bottom}" preserveAspectRatio="none"`);
 }catch{return ''}
}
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
