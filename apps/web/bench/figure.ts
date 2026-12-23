import {legendColumn,type Curve,type Plot} from '../../../packages/chart/multi';
import {niceStep} from '../../../packages/chart/axes';
import {viewport} from '../../../packages/chart/viewport';
import {transform} from '../../../packages/chart/settings';
import {appearancePreset,type Appearance} from '../../../packages/model/appearance';
import {isFontFamily,type FontFamily} from '../../../packages/model/fonts';
import {originPalette} from '../../../packages/model/origin-style';
import {defaults} from '../../../packages/model/plot';
import type {DisplaySize} from '../../../packages/model/plot-geometry';

export const LOOKS=[['paper','論文'],['grid','加格線'],['half','半框'],['open','簡潔']] as const;
export const INKS=[['own','原本顏色'],['origin','Origin 色'],['mono','黑白']] as const;
export const LEGENDS=[['auto','自動避開'],['above','圖上方'],['top-left','左上'],['top-right','右上'],['bottom-left','左下'],['bottom-right','右下'],['none','不顯示']] as const;
type Of<T extends readonly (readonly [string,string])[]>=T[number][0];
/** How a figure is drawn on paper. It never changes the chart on screen. */
export interface FigureStyle {
 look:Of<typeof LOOKS>;ink:Of<typeof INKS>;legend:Of<typeof LEGENDS>;font:FontFamily;english:boolean;title:boolean;clear:boolean;
 widthMm:number;heightMm:number;pt:number;linePt:number;
}
/** Titles and ranges belong to one chart, so they are not remembered as a style. */
export interface FigureAxes {x?:string;y?:string;xMin?:number;xMax?:number;yMin?:number;yMax?:number}
export const USES={single:['論文單欄',85,64,8,.8],double:['論文雙欄',170,100,9,1],slide:['簡報',254,143,16,2.25]} as const;
export const defaultFigure=():FigureStyle=>({look:'paper',ink:'own',legend:'auto',font:'arial',english:false,title:false,clear:false,widthMm:85,heightMm:64,pt:8,linePt:.8});
export const LIMITS={widthMm:[30,400],heightMm:[30,400],pt:[5,28],linePt:[.25,5]} as const;
/** Settings read back from this browser; anything unknown falls back to the default. */
export function restoreFigure(raw:unknown):FigureStyle{
 const d=defaultFigure();if(!raw||typeof raw!=='object')return d;const r=raw as Record<string,unknown>;
 const one=<T extends string>(list:readonly (readonly [T,string])[],v:unknown,or:T)=>list.find(([k])=>k===v)?.[0]??or;
 const n=(k:keyof typeof LIMITS)=>{const v=r[k],[lo,hi]=LIMITS[k];return typeof v==='number'&&v>=lo&&v<=hi?v:d[k]};
 return {look:one(LOOKS,r.look,d.look),ink:one(INKS,r.ink,d.ink),legend:one(LEGENDS,r.legend,d.legend),font:isFontFamily(r.font)?r.font:d.font,english:r.english===true,title:r.title===true,clear:r.clear===true,widthMm:n('widthMm'),heightMm:n('heightMm'),pt:n('pt'),linePt:n('linePt')};
}
const FONT_PX=14;
/** Drawing size that makes the chart's text come out at `pt` on a page `widthMm` wide. */
export function drawingSize(s:Pick<FigureStyle,'widthMm'|'heightMm'|'pt'>):DisplaySize{
 const k=FONT_PX/(s.pt*96/72),px=(mm:number)=>Math.round(mm/25.4*96*k);return {width:px(s.widthMm),height:px(s.heightMm),tight:true};
}
function look(s:FigureStyle):Appearance{
 const a:Appearance=s.look==='open'?{...appearancePreset('bench'),textColor:'#222222',gridColor:'#dfe3e7',axisColor:'#444444'}:{...appearancePreset('origin'),gridColor:'#dcdcdc',titleBold:false,frame:s.look!=='half',tickDirection:s.look==='half'?'out':'in',grid:s.look==='grid'};
 return {...a,font:s.font,fontSize:FONT_PX,title:s.title};
}
const ENGLISH:readonly (readonly [RegExp,string])[]=[[/^頻率/,'Frequency'],[/^(幅度|振幅)/,'Magnitude'],[/^相位/,'Phase'],[/^展開相位/,'Unwrapped phase'],[/^群延遲/,'Group delay'],[/^實部/,'Real part'],[/^虛部/,'Imaginary part'],[/^時間/,'Time'],[/^阻抗/,'Impedance'],[/^距離/,'Distance']];
const english=(t:string)=>{for(const [r,e] of ENGLISH)if(r.test(t))return t.replace(r,e);return t};
const DASHES=['','5 3','1 3','8 3 1 3'];
/** With a single file the file name in every legend entry says nothing, so only the parameter stays. */
function names(curves:readonly Curve[]):string[]{
 const split=curves.map(c=>/^(S\d+(?:,\d+)?)\s+(.+)$/.exec(c.name));
 return curves.length>0&&split.every(m=>m&&m[2]===split[0]![2])&&new Set(split.map(m=>m![1])).size===curves.length?split.map(m=>m![1]):curves.map(c=>c.name);
}
type Corner='top-left'|'top-right'|'bottom-left'|'bottom-right';
/** The first corner whose legend box no curve passes through, or null when every corner is busy. */
export function freeCorner(p:Plot,curves:Curve[],size:DisplaySize):Corner|null{
 const v=viewport(p,curves,size),{width:w,height:h,left:l,right:r,top:t,bottom:b}=v.layout,cfg=p.settings??defaults(),lw=legendColumn(curves,FONT_PX)+22,lh=curves.length*20+22;
 const hit:Record<Corner,boolean>={'top-right':false,'bottom-right':false,'bottom-left':false,'top-left':false};
 if(lw>(w-l-r)*.6||lh>(h-t-b)*.5)return null;
 for(const c of curves){const axis=c.axis??'left',[x0,x1]=v.x,[y0,y1]=v[axis];let last:[number,number]|null=null;
  for(const q of c.points){
   const x=(transform(q.x,cfg.x)-x0)/(x1-x0)*(w-l-r),y=(y1-transform(q.y,cfg[axis]))/(y1-y0)*(h-t-b);if(!Number.isFinite(x)||!Number.isFinite(y)){last=null;continue}
   const from:[number,number]=last??[x,y],steps=Math.min(60,Math.max(1,Math.ceil(Math.hypot(x-from[0],y-from[1])/6)));
   for(let i=1;i<=steps;i++){const a=from[0]+(x-from[0])*i/steps,d=from[1]+(y-from[1])*i/steps;const row=d<lh?'top':d>h-t-b-lh?'bottom':null,side=a<lw?'left':a>w-l-r-lw?'right':null;if(row&&side)hit[`${row}-${side}`]=true}
   last=[x,y];
  }}
 return (Object.keys(hit) as Corner[]).find(k=>!hit[k])??null;
}
/** An automatic X axis ends at the data, or at the round value just outside it. */
function snug(curves:readonly Curve[],axis:{scale:string;min?:number;max?:number}){
 if(axis.scale!=='linear'||axis.min!==undefined||axis.max!==undefined)return axis;
 let lo=Infinity,hi=-Infinity;for(const c of curves)for(const q of c.points)if(Number.isFinite(q.x)&&Number.isFinite(q.y)){lo=Math.min(lo,q.x);hi=Math.max(hi,q.x)}
 if(!(hi>lo))return axis;const step=niceStep(hi-lo,5),near=(v:number,round:number)=>Math.abs(v-round)<=(hi-lo)*.04?round:v;
 return {...axis,min:Number(near(lo,Math.floor(lo/step+1e-9)*step).toPrecision(12)),max:Number(near(hi,Math.ceil(hi/step-1e-9)*step).toPrecision(12))};
}
export interface Figure {plot:Plot;curves:Curve[];size:DisplaySize}
/** The chart redrawn for a page: same data, same curves, its own look. */
export function composeFigure(source:Plot,drawn:readonly Curve[],s:FigureStyle,axes:FigureAxes={}):Figure{
 const base=drawingSize(s),shown=drawn.filter(c=>!c.hidden),label=names(shown),k=FONT_PX/(s.pt*96/72),width=Math.max(.2,Math.min(10,s.linePt*96/72*k));
 const curves=shown.map((c,i)=>({...c,name:label[i],width,xLabel:s.english&&c.xLabel?english(c.xLabel):c.xLabel,yLabel:s.english&&c.yLabel?english(c.yLabel):c.yLabel,...(s.ink==='mono'?{color:i<4?'#000000':'#808080',dash:DASHES[i%4]}:s.ink==='origin'?{color:originPalette[i%originPalette.length]}:{})}));
 const a=look(s),old=source.settings??defaults(),titles={...old.axisTitles};if(axes.x)titles.x=axes.x;if(axes.y)titles.left=axes.y;
 const range=(axis:typeof old.x,min?:number,max?:number)=>({...axis,...(min===undefined?{}:{min}),...(max===undefined?{}:{max})});
 const settings:NonNullable<Plot['settings']>={...old,appearance:a,rfAppearance:a,x:range(source.kind==='xy'?snug(curves,old.x) as typeof old.x:old.x,axes.xMin,axes.xMax),left:range(old.left,axes.yMin,axes.yMax),axisTitles:titles,legendPosition:undefined,legendStyle:{background:'#ffffff',opacity:s.clear?0:.9,border:false,columns:0}};
 if(source.kind!=='xy'){
  settings.smithAppearance={density:'basic',labels:true,labelSize:11,labelColor:'#444444',gridColor:'#c4c9ce',zColor:'#b4bac0',yColor:'#c9ced3',lineWidth:.8};
  settings.rfAppearance={...a,grid:true};settings.legend=s.legend==='none'||!curves.length?'none':s.legend==='auto'||s.legend==='above'?'top-left':s.legend;
  if(settings.legend!=='none'){
   // The legend stands beside the circle, never on it.
   const own=Math.min(175,legendColumn(curves,FONT_PX)),right=settings.legend.endsWith('right'),box=Math.min(base.width,185);settings.legendStyle={...settings.legendStyle!,opacity:0,columns:1};
   settings.legendPosition={x:right?(base.width-own-6)/Math.max(1,base.width-box):0,y:settings.legend.startsWith('bottom')?1:0};return {plot:{...source,settings,aspectRatio:undefined},curves,size:{...base,beside:right?-own:own}};
  }
 }else settings.legend='top-right';
 const plot:Plot={...source,settings,aspectRatio:undefined};let size=base;
 if(source.kind==='xy'){
  if(s.legend==='none'||!curves.length)settings.legend='none';
  else{
   const corner=s.legend==='auto'?freeCorner(plot,curves,base):s.legend==='above'?null:s.legend;
   if(corner)settings.legend=corner;
   else if(s.look!=='open')size={...base,above:Math.ceil(curves.length/Math.max(1,Math.floor((base.width-90)/legendColumn(curves,FONT_PX))))};
  }
 }
 return {plot,curves,size};
}
