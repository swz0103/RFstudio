import {legendColumn,shortNames,type Curve,type Plot} from '../../packages/chart/multi';
import {axisGutter} from '../../packages/chart/gutter';
import {viewport} from '../../packages/chart/viewport';
import {transform} from '../../packages/chart/settings';
import {axisMap} from '../../packages/chart/axis-map';
import {thin,type Point} from '../../packages/chart/xy';
import {appearancePreset} from '../../packages/model/appearance';
import {defaults} from '../../packages/model/plot';
import {legendScale,legendStretch,type DisplaySize} from '../../packages/model/plot-geometry';

export const USES={single:['論文單欄',85,64,8],double:['論文雙欄',170,100,9],slide:['簡報',254,143,16]} as const;
export const DPI=[150,300,600,1200] as const;
/** The paper a figure is made for. Remembered in this browser and used for every chart. */
export interface Page {widthMm:number;heightMm:number;pt:number;format:'png'|'svg'|'pdf';dpi:number;clear:boolean}
export const LIMITS={widthMm:[30,400],heightMm:[30,400],pt:[5,28]} as const;
export const defaultPage=():Page=>({widthMm:85,heightMm:64,pt:8,format:'png',dpi:600,clear:false});
/** Settings read back from this browser; anything unknown falls back to the default. */
export function restorePage(raw:unknown):Page{
 const d=defaultPage();if(!raw||typeof raw!=='object')return d;const r=raw as Record<string,unknown>;
 const n=(k:keyof typeof LIMITS)=>{const v=r[k],[lo,hi]=LIMITS[k];return typeof v==='number'&&v>=lo&&v<=hi?v:d[k]};
 return {widthMm:n('widthMm'),heightMm:n('heightMm'),pt:n('pt'),format:r.format==='svg'||r.format==='pdf'?r.format:'png',dpi:DPI.find(v=>v===r.dpi)??d.dpi,clear:r.clear===true};
}
const appearanceOf=(p:Plot)=>p.kind==='xy'?p.settings?.appearance:p.settings?.rfAppearance;
/** Drawing size that makes the chart's own font come out at `pt` on a page `widthMm` wide. */
export function pageSize(p:Plot,page:Page):DisplaySize{
 const k=(appearanceOf(p)?.fontSize??12)/(page.pt*96/72),px=(mm:number)=>Math.round(mm/25.4*96*k);return {width:px(page.widthMm),height:px(page.heightMm)};
}
/** A long curve as far as finding room needs it, kept with its points: only a small part of it has to be looked at point by point. */
const sketches=new WeakMap<readonly Point[],{readonly points:readonly Point[];readonly wide:number}>();
function sketch(points:readonly Point[],wide:number):readonly Point[]{
 if(points.length<=20_000)return points;let s=sketches.get(points);
 if(!s){let lo=Infinity,hi=-Infinity;for(const q of points){if(q.x<lo)lo=q.x;if(q.x>hi)hi=q.x}s={points:hi>lo?thin(points,x=>x,q=>Number.isFinite(q.y),lo,hi,(hi-lo)/4000):points,wide:hi-lo};sketches.set(points,s)}
 return wide*5>=s.wide?s.points:points;
}
type Corner=NonNullable<DisplaySize['corner']>;
/** How many steps along the curves fall in a box of that size in each corner. */
function crowding(p:Plot,curves:readonly Curve[],size:DisplaySize,box:(w:number,h:number)=>[number,number]):Record<Corner,number>{
 const v=viewport(p,[...curves],size),{width:w,height:h,left:l,right:r,top:t,bottom:b}=v.layout,cfg=p.settings??defaults(),[lw,lh]=box(w-l-r,h-t-b);
 const hit:Record<Corner,number>={'top-right':0,'bottom-right':0,'bottom-left':0,'top-left':0};
 for(const c of curves){const axis=c.axis??'left',mx=axisMap(v.x,cfg.x),my=axisMap(v[axis],cfg[axis]);let last:[number,number]|null=null;
  const X=(x:number)=>mx.at(transform(x,cfg.x))*(w-l-r),Y=(q:Point)=>(1-my.at(transform(q.y,cfg[axis])))*(h-t-b);
  for(const q of thin(cfg.x.scale==='linear'?sketch(c.points,v.x[1]-v.x[0]):c.points,X,q=>Number.isFinite(Y(q)),0,w-l-r,2)){
   const x=X(q.x),y=Y(q);if(!Number.isFinite(x)||!Number.isFinite(y)){last=null;continue}
   const from:[number,number]=last??[x,y],steps=Math.min(60,Math.max(1,Math.ceil(Math.hypot(x-from[0],y-from[1])/6)));
   for(let i=1;i<=steps;i++){const a=from[0]+(x-from[0])*i/steps,d=from[1]+(y-from[1])*i/steps,row=d<lh?'top':d>h-t-b-lh?'bottom':null,side=a<lw?'left':a>w-l-r-lw?'right':null;if(row&&side)hit[`${row}-${side}`]++}
   last=[x,y];
  }}
 // A line at a value is as much in the way as a curve.
 const wide=w-l-r;for(const r of cfg.references){const at=axisMap(v[r.axis],cfg[r.axis]).at(transform(r.value,cfg[r.axis]));if(r.axis==='x'){const x=at*wide;const side=x>=0&&x<lw?'left':x>wide-lw&&x<=wide?'right':null;if(side){hit[`top-${side}`]++;hit[`bottom-${side}`]++}}else{const y=(1-at)*(h-t-b),row=y>=0&&y<lh?'top':y>h-t-b-lh&&y<=h-t-b?'bottom':null;if(row){hit[`${row}-left`]++;hit[`${row}-right`]++}}}
 return hit;
}
/** The first corner whose legend box no curve passes through in any of the sizes, or null when every corner is busy. */
export function freeCorner(p:Plot,curves:Curve[],sizes:readonly DisplaySize[]):Corner|null{
 const cols=Math.max(1,Math.min(p.settings?.legendStyle?.columns||1,curves.length)),k=legendScale(p),own=legendStretch(p),lw=cols*legendColumn(curves,k)*own.x+22,lh=Math.ceil(curves.length/cols)*20*k*own.y+22;let fits=true;
 const hits=sizes.map(size=>crowding(p,curves,size,(w,h)=>{fits&&=lw<=w*.6&&lh<=h*.5;return [lw,lh]})),taken=new Set((p.insets??(p.inset?[p.inset]:[])).map(i=>i.position));
 return fits?(Object.keys(hits[0]) as Corner[]).find(k=>hits.every(q=>!q[k])&&!taken.has(k))??null:null;
}
/** Of the given corners, the one where a magnified part hides least of the curves. */
export function roomyCorner(p:Plot,curves:readonly Curve[],free:readonly Corner[]):Corner{
 const hit=crowding(p,curves.filter(c=>!c.hidden&&!c.map),{width:900,height:600,tight:true},(w,h)=>[w*.5,h*.5]);return [...free].sort((a,b)=>hit[a]-hit[b])[0];
}
/** Size a chart usually has on the screen. */
const SCREEN={width:900,height:560};
/** How a workbench chart sits in a box: tight margins, and a legend that keeps off the curves. The screen
 * and the exported file both go through here. The corner of the legend is free on the `paper` as well as on a screen,
 * whichever of the two is drawn, so the file has it where the screen shows it. */
export function arrange(p:Plot,drawn:readonly Curve[],box:DisplaySize,paper:DisplaySize=box):DisplaySize{
 const cfg=p.settings;if(!cfg?.tidy||p.aspectRatio!==undefined)return box;
 const curves=shortNames(drawn.filter(c=>!c.hidden)),fit=(q:DisplaySize):DisplaySize=>{const s:DisplaySize={width:q.width,height:q.height,tight:true};return curves.length&&p.kind==='xy'?{...s,sides:axisGutter(p,curves,s,cfg.appearance??appearancePreset('standard'))}:s},size=fit(box);
 if(!curves.length||cfg.legendPosition||cfg.legend==='none'&&!cfg.legendAuto)return size;
 if(p.kind!=='xy'){const own=legendColumn(curves,legendScale(p))*legendStretch(p).x;return cfg.legend==='bottom'&&!cfg.legendAuto?size:{...size,beside:!cfg.legendAuto&&cfg.legend.endsWith('right')?-own:own,...(cfg.legendAuto?{corner:'top-left' as const}:{})}}
 if(!cfg.legendAuto||cfg.appearance?.open)return size;
 const corner=freeCorner(p,curves,[fit(paper),fit(SCREEN)]);
 return corner?{...size,corner}:{...size,above:Math.ceil(curves.length/Math.max(1,Math.min(cfg.legendStyle?.columns||Infinity,Math.floor((size.width-90)/legendColumn(curves,legendScale(p))/legendStretch(p).x))))};
}
const ENGLISH:readonly (readonly [RegExp,string])[]=[[/^頻率/,'Frequency'],[/^(幅度|振幅)/,'Magnitude'],[/^相位/,'Phase'],[/^展開相位/,'Unwrapped phase'],[/^群延遲/,'Group delay'],[/^駐波比/,'VSWR'],[/^實部/,'Real part'],[/^虛部/,'Imaginary part'],[/^時間/,'Time'],[/^阻抗/,'Impedance'],[/^距離/,'Distance']];
export const english=(t:string)=>{for(const [r,e] of ENGLISH)if(r.test(t))return t.replace(r,e);return t};
