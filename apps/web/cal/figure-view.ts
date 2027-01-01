import {describePlot} from '../../../packages/chart/describe';
import {renderPlot,type Curve,type Plot} from '../../../packages/chart/multi';
import {changeView,viewport} from '../../../packages/chart/viewport';
import {benchPlotSettings} from '../../../packages/model/origin-style';
import type {Settings} from '../../../packages/model/plot';
import {attachView} from '../chart/view';
import {act,el,glyph,iconAct,onResize,picture,refill} from '../dom';
import {arrange} from '../figure';
import {attachReadout} from '../readout';
import {attachReach,type Plane,type Reach} from './reach';
import {applyRanges,attachAxes,focusRange,limitsOver,limitsWithin,rangeButton,runsThrough,type Limits,type Ranges,type Side} from './figure-range';
import type {BenchHost} from '../host';
/** A band without a colour is the ordinary case. Colours are for what asks for attention. */
export interface Band{readonly from:number;readonly to:number;readonly color?:string;readonly text:string}
/** Lower end of a dB axis: a port that is isolated to the last digit must not flatten everything else. */
export function dbFloor(curves:readonly Curve[]):readonly [number|undefined,undefined]{
 const y=curves.flatMap(c=>c.points.map(p=>p.y).filter(Number.isFinite)),real=y.filter(v=>v>-150);return [y.length>real.length?Math.floor(Math.min(-20,real.reduce((a,b)=>Math.min(a,b),0))/10)*10:undefined,undefined];
}
/** A chart that is not part of the project: calibration results, line design, extraction and analyses. It is looked at closely as a chart of the project is, and can fill the window. */
let made=0;
export class FigureView {
 readonly root=el('div','b-figure');private readonly canvas=el('div','b-canvas');private readonly strip=el('div','b-strip');
 private curves:Curve[]=[];private bands:readonly Band[]=[];private range:readonly [number|undefined,number|undefined]=[undefined,undefined];private drawn='';private lines:readonly number[]=[];private kind:Plot['kind']='xy';
 /** What a point of a curve belongs to, and what a press on it does. */reads:{name(curve:string,index:number):string;pick(curve:string,index:number):void}|undefined;
 /** The stretch of X in use, when it can be chosen on the picture. */reach:Reach|undefined;
 /** Ranges on screen after zooming, by axis; none is the whole curve. */private zoomed:{x?:Settings['x'];left?:Settings['left']}={};private readonly tools=el('div','b-figure-tools');private readonly whole=act('回到放大前',()=>{this.zoomed={};this.draw()},'b-whole');
 /** Ranges the user chose, by what the axis stands for: they stay for the next result, and dB keeps its own when the picture shows ohms for a while. */private typed=new Map<string,Limits>();private readonly ranges:HTMLButtonElement;
 /** The view this picture belongs to fills the window. */private large=false;private leave:(()=>void)|undefined;private readonly larger=iconAct('full','放大到整個視窗',()=>this.enlarge(!this.large));
 constructor(private readonly host:BenchHost){
  this.root.append(this.canvas,this.strip,this.tools);this.tools.hidden=true;onResize(this.canvas,()=>{if(this.large&&!this.canvas.clientWidth)this.enlarge(false);if(this.size!==this.drawn)this.draw()});
  this.tools.setAttribute('role','group');this.tools.setAttribute('aria-label','圖的大小');this.ranges=rangeButton({key:`figure${++made}`,label:s=>(s==='x'?this.axes.x:this.axes.y)??'',now:s=>this.zoomed[s]??this.own[s]??{},seen:s=>viewport(this.now(),this.curves)[s],set:(s,lo,hi)=>this.limit(s,lo,hi),clear:()=>{this.forget();this.zoomed={};this.draw()},say:t=>host.report(t)});this.tools.append(this.whole,this.ranges,...this.steps,this.larger);
 }
 private readonly steps=[iconAct('minus','縮小',()=>this.step(1.25)),iconAct('plus','放大',()=>this.step(.8))];
 /** Around the middle of the picture, for those without a wheel. */
 private step(factor:number){const p=this.now();this.look(()=>changeView(p,this.curves,([a,b])=>{const m=(a+b)/2,h=(b-a)/2*factor;return [m-h,m+h]}))}
 private look(to:()=>Settings):boolean{try{const {x,left}=to();this.zoomed={...(x.typed?{x}:{}),...(left.typed?{left}:{})};this.draw();return true}catch(e){this.host.report((e as Error).message);return false}}
 /** The view with its choices takes the window down to the line of messages, and the rest of the program waits behind it. */
 private enlarge(on:boolean){
  const view=this.root.closest<HTMLElement>('.b-cal-result,.b-cal-design');if(!view||on===this.large)return;this.large=on;view.classList.toggle('b-large',on);this.leave?.();this.leave=undefined;
  const name=on?'回到原本大小':'放大到整個視窗';this.larger.setAttribute('aria-label',name);this.larger.title=name;this.larger.replaceChildren(glyph(on?'small':'full'));if(!on)return;
  const still:HTMLElement[]=[];for(let e:HTMLElement=view;e.id!=='bench'&&e.parentElement;e=e.parentElement)for(const s of Array.from(e.parentElement.children))if(s!==e&&s instanceof HTMLElement&&!s.inert&&!s.classList.contains('w-stat')){s.inert=true;still.push(s)}
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();this.enlarge(false);this.larger.focus()}};document.addEventListener('keydown',key);this.leave=()=>{for(const s of still)s.inert=false;document.removeEventListener('keydown',key)};
 }
 /** What the axes of the last curves stood for. */private axes:{x?:string|undefined;y?:string|undefined}={};
 private keyOf(s:Side){return s+' '+(s==='x'?this.axes.x:this.axes.y)}
 private get kept():Ranges{const x=this.typed.get(this.keyOf('x')),left=this.typed.get(this.keyOf('left'));return {...(x?{x}:{}),...(left?{left}:{})}}
 /** Chosen ranges of this picture. Where no curve runs through them they wait, and the whole picture is shown. */
 get own():Ranges{const r=this.kept;return runsThrough(this.curves,r)?r:{}}
 private forget(){this.typed.delete(this.keyOf('x'));this.typed.delete(this.keyOf('left'))}
 /** A range typed by the user. It takes the place of a zoom on that axis. */
 private limit(s:Side,lo:number|undefined,hi:number|undefined):boolean{
  const typed=new Map(this.typed),zoomed=this.zoomed,back=(why:string)=>{this.typed=typed;this.zoomed=zoomed;this.host.report(why);return false};
  if(!runsThrough(this.curves,this.kept))this.forget();if(lo===undefined&&hi===undefined)this.typed.delete(this.keyOf(s));else this.typed.set(this.keyOf(s),{...(lo===undefined?{}:{min:lo}),...(hi===undefined?{}:{max:hi})});
  this.zoomed={...zoomed};delete this.zoomed[s];if(!runsThrough(this.curves,{...this.kept,...this.zoomed}))return back('這個範圍裡沒有曲線，沒有套用');
  try{this.draw();return true}catch(e){back((e as Error).message);this.draw();return false}
 }
 private get size(){return this.canvas.clientWidth+'x'+this.canvas.clientHeight}
 show(curves:Curve[],bands:readonly Band[]=[],range:readonly [number|undefined,number|undefined]=[undefined,undefined],lines:readonly number[]=[],kind:Plot['kind']='xy'){
  const was=this.axes,now=curves[0];if(!now)this.enlarge(false);else{if(was.x!==now.xLabel)this.zoomed={};else if(was.y!==now.yLabel)delete this.zoomed.left;this.axes={x:now.xLabel,y:now.yLabel}}
  this.lines=lines;this.kind=kind;this.curves=curves;if(now&&!runsThrough(curves,{...this.own,...this.zoomed}))this.zoomed={};this.bands=bands;this.range=range;this.strip.hidden=!bands.length;this.draw();
 }
 /** The picture on screen. */private now():Plot{return this.plot('cal-figure',this.curves,this.range,this.lines)}
 private plot(id:string,curves:readonly Curve[],range:readonly [number|undefined,number|undefined],lines:readonly number[]):Plot{
  const set=benchPlotSettings(),settings:Settings={...set,references:lines.map(value=>({axis:'left' as const,value})),left:{...set.left,...limitsOver(range)} as Settings['left']},p:Plot={id,title:'',kind:this.kind,grid:'z',traces:curves.map(c=>({id:c.id,sourceId:'',param:'0,0',mode:'db',...(/\((dB|°)\)$/.test(c.yLabel??'')?{projectionVersion:2 as const}:{}),name:c.name,color:c.color})),markers:[],settings};
  if(id!=='cal-figure'||this.kind!=='xy')return p;const {x,left}=this.own;if(x||left){const v=viewport(p,[...curves]);p.settings=applyRanges(settings,{x:limitsWithin(x,v.x),left:left?limitsWithin(left,v.left):settings.left})}
  return {...p,settings:{...p.settings!,...this.zoomed}};
 }
 /** The same picture for paper. The name keeps several of them apart in one document. */
 picture(id:string,curves:Curve[],range:readonly [number|undefined,number|undefined],box:{width:number;height:number}):string{const p=this.plot(id,curves,range,[]);return renderPlot(p,curves,false,arrange(p,curves,box))}
 private draw(){
  this.tools.hidden=!this.curves.length;this.whole.hidden=!this.zoomed.x&&!this.zoomed.left;for(const b of [this.ranges,...this.steps])b.hidden=this.kind!=='xy';this.ranges.classList.toggle('on',!!(this.own.x||this.own.left));const w=this.canvas.clientWidth,h=this.canvas.clientHeight;this.drawn=this.size;if(w<80||h<80||!this.curves.length){refill(this.canvas);return}
  const p=this.now(),size=arrange(p,this.curves,{width:w,height:h});picture(this.canvas,renderPlot(p,this.curves,false,size,Math.max(1,devicePixelRatio)),describePlot(p,this.curves));
  attachReadout(this.host,this.canvas,p,this.curves,size,{pick:()=>{},values:()=>{},menu:()=>{},...(this.reads?{name:this.reads.name,point:hit=>this.reads?.pick(hit.traceId,hit.index)}:{})});
  attachView({report:t=>this.host.report(t),dispatch:a=>a.type==='plot-edit'&&!!a.patch.settings&&this.look(()=>a.patch.settings!)},this.canvas,p,this.curves,size,()=>false,/* A pull with the left button already chooses the stretch in use. */()=>!!this.reach,()=>this.draw());
  if(this.kind!=='xy')return;const v=viewport(p,this.curves,size),[x0,x1]=v.x,{left,right,top,bottom,width,height}=v.layout,plane:Plane={x:v.x,left:left/width,right:1-right/width,top:top/height,bottom:1-bottom/height};if(this.reach)attachReach(this.canvas,plane,this.reach);attachAxes(this.canvas,plane,s=>{this.ranges.click();focusRange(s)});if(!this.bands.length)return;this.strip.style.margin=`0 ${right/width*w}px 0 ${left/width*w}px`;
  refill(this.strip,...this.bands.filter(b=>b.to>=x0&&b.from<=x1).map(b=>{const a=Math.max(0,(b.from-x0)/(x1-x0)),z=Math.min(1,(b.to-x0)/(x1-x0)),n=el('span','',(z-a)*w>13*b.text.length+8?b.text:'');n.style.left=a*100+'%';n.style.width=Math.max(.3,(z-a)*100)+'%';if(b.color){n.style.background=b.color;n.style.color='#fff'}n.title=b.text;return n}));
 }
}
