import {describePlot} from '../../../packages/chart/describe';
import {renderPlot,type Curve,type Plot} from '../../../packages/chart/multi';
import {viewport} from '../../../packages/chart/viewport';
import {benchPlotSettings} from '../../../packages/model/origin-style';
import {el,onResize,picture,refill} from '../dom';
import {arrange} from '../figure';
import {attachReadout} from '../readout';
import {attachReach,type Reach} from './reach';
import type {BenchHost} from '../host';
/** A band without a colour is the ordinary case. Colours are for what asks for attention. */
export interface Band{readonly from:number;readonly to:number;readonly color?:string;readonly text:string}
/** Lower end of a dB axis: a port that is isolated to the last digit must not flatten everything else. */
export function dbFloor(curves:readonly Curve[]):readonly [number|undefined,undefined]{
 const y=curves.flatMap(c=>c.points.map(p=>p.y).filter(Number.isFinite)),real=y.filter(v=>v>-150);return [y.length>real.length?Math.floor(Math.min(-20,real.reduce((a,b)=>Math.min(a,b),0))/10)*10:undefined,undefined];
}
/** A chart that is not part of the project: calibration results, line design and extraction. */
export class FigureView {
 readonly root=el('div','b-figure');private readonly canvas=el('div','b-canvas');private readonly strip=el('div','b-strip');
 private curves:Curve[]=[];private bands:readonly Band[]=[];private range:readonly [number|undefined,number|undefined]=[undefined,undefined];private drawn='';private lines:readonly number[]=[];private kind:Plot['kind']='xy';
 /** What a point of a curve belongs to, and what a press on it does. */reads:{name(curve:string,index:number):string;pick(curve:string,index:number):void}|undefined;
 /** The stretch of X in use, when it can be chosen on the picture. */reach:Reach|undefined;
 constructor(private readonly host:BenchHost){this.root.append(this.canvas,this.strip);onResize(this.canvas,()=>{if(this.size!==this.drawn)this.draw()})}
 private get size(){return this.canvas.clientWidth+'x'+this.canvas.clientHeight}
 show(curves:Curve[],bands:readonly Band[]=[],range:readonly [number|undefined,number|undefined]=[undefined,undefined],lines:readonly number[]=[],kind:Plot['kind']='xy'){this.lines=lines;this.kind=kind;this.curves=curves;this.bands=bands;this.range=range;this.strip.hidden=!bands.length;this.draw()}
 private plot(id:string,curves:readonly Curve[],range:readonly [number|undefined,number|undefined],lines:readonly number[]):Plot{
  const set=benchPlotSettings();return {id,title:'',kind:this.kind,grid:'z',traces:curves.map(c=>({id:c.id,sourceId:'',param:'0,0',mode:'db',...(/\((dB|°)\)$/.test(c.yLabel??'')?{projectionVersion:2 as const}:{}),name:c.name,color:c.color})),markers:[],settings:{...set,references:lines.map(value=>({axis:'left' as const,value})),left:{...set.left,...(range[0]!==undefined?{min:range[0]}:{}),...(range[1]!==undefined?{max:range[1]}:{})}}};
 }
 /** The same picture for paper. The name keeps several of them apart in one document. */
 picture(id:string,curves:Curve[],range:readonly [number|undefined,number|undefined],box:{width:number;height:number}):string{const p=this.plot(id,curves,range,[]);return renderPlot(p,curves,false,arrange(p,curves,box))}
 private draw(){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;this.drawn=this.size;if(w<80||h<80||!this.curves.length){refill(this.canvas);return}
  const p=this.plot('cal-figure',this.curves,this.range,this.lines),size=arrange(p,this.curves,{width:w,height:h});picture(this.canvas,renderPlot(p,this.curves,false,size),describePlot(p,this.curves));
  attachReadout(this.host,this.canvas,p,this.curves,size,{pick:()=>{},values:()=>{},menu:()=>{},...(this.reads?{name:this.reads.name,point:hit=>this.reads?.pick(hit.traceId,hit.index)}:{})});
  if(!this.bands.length&&!this.reach)return;const v=viewport(p,this.curves,size),[x0,x1]=v.x,{left,right,top,bottom,width,height}=v.layout;if(this.reach)attachReach(this.canvas,{x:v.x,left:left/width,right:1-right/width,top:top/height,bottom:1-bottom/height},this.reach);if(!this.bands.length)return;this.strip.style.margin=`0 ${right/width*w}px 0 ${left/width*w}px`;
  refill(this.strip,...this.bands.map(b=>{const a=Math.max(0,(b.from-x0)/(x1-x0)),z=Math.min(1,(b.to-x0)/(x1-x0)),n=el('span','',(z-a)*w>13*b.text.length+8?b.text:'');n.style.left=a*100+'%';n.style.width=Math.max(.3,(z-a)*100)+'%';if(b.color){n.style.background=b.color;n.style.color='#fff'}n.title=b.text;return n}));
 }
}
