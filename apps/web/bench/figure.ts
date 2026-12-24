import {legendColumn,shortNames,type Curve,type Plot} from '../../../packages/chart/multi';
import {viewport} from '../../../packages/chart/viewport';
import {transform} from '../../../packages/chart/settings';
import {defaults} from '../../../packages/model/plot';
import type {DisplaySize} from '../../../packages/model/plot-geometry';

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
type Corner=NonNullable<DisplaySize['corner']>;
/** The first corner whose legend box no curve passes through, or null when every corner is busy. */
export function freeCorner(p:Plot,curves:Curve[],size:DisplaySize):Corner|null{
 const v=viewport(p,curves,size),{width:w,height:h,left:l,right:r,top:t,bottom:b}=v.layout,cfg=p.settings??defaults(),lw=legendColumn(curves,appearanceOf(p)?.fontSize??12)+22,lh=curves.length*20+22;
 const hit:Record<Corner,boolean>={'top-right':false,'bottom-right':false,'bottom-left':false,'top-left':false};
 if(lw>(w-l-r)*.6||lh>(h-t-b)*.5)return null;
 for(const c of curves){const axis=c.axis??'left',[x0,x1]=v.x,[y0,y1]=v[axis];let last:[number,number]|null=null;
  for(const q of c.points){
   const x=(transform(q.x,cfg.x)-x0)/(x1-x0)*(w-l-r),y=(y1-transform(q.y,cfg[axis]))/(y1-y0)*(h-t-b);if(!Number.isFinite(x)||!Number.isFinite(y)){last=null;continue}
   const from:[number,number]=last??[x,y],steps=Math.min(60,Math.max(1,Math.ceil(Math.hypot(x-from[0],y-from[1])/6)));
   for(let i=1;i<=steps;i++){const a=from[0]+(x-from[0])*i/steps,d=from[1]+(y-from[1])*i/steps,row=d<lh?'top':d>h-t-b-lh?'bottom':null,side=a<lw?'left':a>w-l-r-lw?'right':null;if(row&&side)hit[`${row}-${side}`]=true}
   last=[x,y];
  }}
 return (Object.keys(hit) as Corner[]).find(k=>!hit[k])??null;
}
/** How a workbench chart sits in a box: tight margins, and a legend that keeps off the curves. The screen
 * and the exported file both go through here, so they cannot differ. */
export function arrange(p:Plot,drawn:readonly Curve[],box:DisplaySize):DisplaySize{
 const cfg=p.settings;if(!cfg?.tidy||p.aspectRatio!==undefined)return box;
 const size:DisplaySize={width:box.width,height:box.height,tight:true},curves=shortNames(drawn.filter(c=>!c.hidden)),font=appearanceOf(p)?.fontSize??12;
 if(!curves.length||cfg.legendPosition||cfg.legend==='none'&&!cfg.legendAuto)return size;
 if(p.kind!=='xy'){const own=Math.min(175,legendColumn(curves,font));return cfg.legend==='bottom'&&!cfg.legendAuto?size:{...size,beside:!cfg.legendAuto&&cfg.legend.endsWith('right')?-own:own,...(cfg.legendAuto?{corner:'top-left' as const}:{})}}
 if(!cfg.legendAuto||cfg.appearance?.open)return size;
 const corner=freeCorner(p,curves,size);
 return corner?{...size,corner}:{...size,above:Math.ceil(curves.length/Math.max(1,Math.floor((size.width-90)/legendColumn(curves,font))))};
}
const ENGLISH:readonly (readonly [RegExp,string])[]=[[/^頻率/,'Frequency'],[/^(幅度|振幅)/,'Magnitude'],[/^相位/,'Phase'],[/^展開相位/,'Unwrapped phase'],[/^群延遲/,'Group delay'],[/^實部/,'Real part'],[/^虛部/,'Imaginary part'],[/^時間/,'Time'],[/^阻抗/,'Impedance'],[/^距離/,'Distance']];
export const english=(t:string)=>{for(const [r,e] of ENGLISH)if(r.test(t))return t.replace(r,e);return t};
