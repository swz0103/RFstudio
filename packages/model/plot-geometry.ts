import {defaults,type Plot,type Settings} from './plot';
import {marksOutside,roomOf,scaleOf} from './appearance';
import {validateAspectRatio} from './plot-view';
/** Shared intrinsic geometry for render, pointer projection and export. The published width is fixed;
 * custom ratio describes the entire SVG, including the bottom legend.
 * `compact` is display-only and exports never use it: `true` is the narrow phone layout, a size fills
 * that many CSS pixels exactly (a plot with a custom ratio keeps its published shape). */
export interface DisplaySize {readonly width:number;readonly height:number;
 /** Figure for a page: margins just large enough for the text, and optionally so many legend rows above the frame. */
 readonly tight?:boolean;readonly above?:number;
 /** Room the numbers of the left and right axis need, when that is more than usual. */
 readonly sides?:{readonly left:number;readonly right:number};
 /** Place found for an automatic legend. */
 readonly corner?:'top-left'|'top-right'|'bottom-left'|'bottom-right';
 /** Width kept free beside a round chart for its legend; negative keeps it free on the right. */
 readonly beside?:number}
/** Legend rows and columns grow with the letters in them. */
export const legendScale=(p:{kind?:string;settings?:Settings})=>{const a=p.kind&&p.kind!=='xy'?p.settings?.rfAppearance:p.settings?.appearance;return Math.max(.7,scaleOf(a,'legend')*(a?.fontSize??12)/12)};
/** The box of a legend against the size its names ask for. */
export const legendStretch=(p:{settings?:Settings})=>({x:p.settings?.legendStyle?.wide??1,y:p.settings?.legendStyle?.high??1});
export type ChartDisplay=boolean|DisplaySize;
export function chartGeometry(p:Pick<Plot,'settings'|'aspectRatio'>&Partial<Pick<Plot,'traces'|'kind'>>,visibleCount:number,dual:boolean,display:ChartDisplay=false){
  // The colour key takes the room of a right axis.
  const key=p.traces?.some(t=>t.map&&!t.hidden)?16:0;if(key)dual=true;
  validateAspectRatio(p.aspectRatio);
  const open=p.settings?.appearance?.open===true;
  if(typeof display==='object'&&p.aspectRatio===undefined)return filledGeometry(p,visibleCount,dual,display,open,key);
  const compact=display===true;
  const cfg=p.settings??defaults(),k=legendScale(p),look=p.kind&&p.kind!=='xy'?cfg.rfAppearance:cfg.appearance,below=roomOf(look,'ticks')+roomOf(look,'names'),aside=roomOf(look,'names')+roomOf(look,'ticks')*2,w=compact?480:900,base=compact?370:520,side=(compact?68:76)+aside;
  const own=legendStretch(p),style=cfg.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0};
  const cols=style.columns?Math.min(style.columns,compact?2:5,Math.max(1,visibleCount)):cfg.legend==='bottom'?Math.min(compact?2:5,Math.max(1,visibleCount)):Math.min(5,Math.max(1,Math.ceil(visibleCount/18)));
  const rows=Math.ceil(visibleCount/cols),lw=Math.min(w,cols*175*k*own.x+10),lh=rows*20*k*own.y+10;
  const bottomExtra=cfg.legend==='bottom'?(p.aspectRatio===undefined?Math.max(0,lh-30):visibleCount?lh:0):0;
  const H=p.aspectRatio===undefined?(cfg.legend==='bottom'?base+bottomExtra:Math.max(base,lh+60)):Math.round(w/p.aspectRatio);
  const h=p.aspectRatio===undefined?base:H-bottomExtra;
  if(p.aspectRatio!==undefined&&(h<300||(cfg.legend!=='bottom'&&cfg.legend!=='none'&&lh+60>H)))throw Error('曲線圖比例無法容納圖例，請增加高度或調整圖例欄數');
  const head=open?legendHead(cfg,visibleCount,w-side-(dual?side:30),dual):0;
  return {legendY:p.aspectRatio===undefined?h-40:h-8,head,layout:{width:w,height:h,left:side,right:dual?side+key:open?30:22,top:(open?(cfg.appearance?.title?70:45)+head*20:45)+(look?.title?roomOf(look,'title'):0),bottom:65+below},H,cols,lw,lh,style,cx:w/2,cy:h/2-5,radius:Math.min(350,h/2-58)};
}

/** Drawing in which a legend was placed when its size was not kept. */
const PLACED={width:900,height:560};
/** Top left corner of a legend that was put by hand. It keeps its place against the frame of an XY chart, since the margins
 * take a larger share of a small picture: inside the frame in proportion, outside it at the same distance. */
export function placedLegend(p:Parameters<typeof chartGeometry>[0],count:number,dual:boolean,display:ChartDisplay,at:NonNullable<Settings['legendPosition']>,lw:number,lh:number):{x:number;y:number}{
  const now=chartGeometry(p,count,dual,display),W=now.layout.width,plain={x:at.x*(W-lw),y:at.y*Math.max(0,now.H-lh)};
  if(p.kind!=='xy'||typeof display!=='object'||p.aspectRatio!==undefined)return plain;
  const then=chartGeometry(p,count,dual,{...display,width:at.width??PLACED.width,height:at.height??PLACED.height}),a=then.layout,b=now.layout;
  const along=(v:number,size:number,from:readonly [number,number],to:readonly [number,number],end:number)=>{
    const room=from[1]-from[0]-size,q=v<from[0]?to[0]-(from[0]-v):v>from[1]-size?to[1]-size+(v-from[1]+size):room>0?to[0]+(v-from[0])/room*(to[1]-to[0]-size):to[0];
    return Math.max(0,Math.min(Math.max(0,end-size),q))};
  return {x:along(at.x*(a.width-lw),lw,[a.left,a.width-a.right],[b.left,b.width-b.right],W),y:along(at.y*Math.max(0,then.H-lh),lh,[a.top,a.height-a.bottom],[b.top,b.height-b.bottom],now.H)};
}
/** Open charts keep their legend above the plot: beside the axis title when it fits (0), else in this many
 * rows of its own. */
function legendHead(cfg:Pick<Settings,'legend'|'legendPosition'|'legendStyle'>,count:number,room:number,dual:boolean):number{
  if(cfg.legend!=='top-right'||cfg.legendPosition||cfg.legendStyle?.columns||cfg.legendStyle?.wide||cfg.legendStyle?.high||!count)return 0;
  if(count*175+10<=room-(dual?320:160))return 0;
  return Math.min(4,Math.ceil(count/Math.max(1,Math.floor(room/175))));
}
/** The plot takes the whole box; the legend sits inside it, or below when it was asked to. */
function filledGeometry(p:Pick<Plot,'settings'>&Partial<Pick<Plot,'kind'>>,visibleCount:number,dual:boolean,size:DisplaySize,open:boolean,key:number){
  const w=Math.max(320,Math.round(size.width)),H=Math.max(220,Math.round(size.height)),cfg=p.settings??defaults(),k=legendScale(p),look=p.kind&&p.kind!=='xy'?cfg.rfAppearance:cfg.appearance,more=look?.title?roomOf(look,'title'):0,below=roomOf(look,'ticks')+roomOf(look,'names');
  const own=legendStretch(p),style=cfg.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0},most=Math.max(1,Math.floor((w-20)/175/k/own.x));
  const cols=Math.min(most,style.columns||(cfg.legend==='bottom'?most:Math.max(1,Math.ceil(visibleCount*20*k*own.y/Math.max(60,H-140)))),Math.max(1,visibleCount));
  const lw=Math.min(w,cols*175*k*own.x+10),lh=Math.ceil(visibleCount/cols)*20*k*own.y+10,h=cfg.legend==='bottom'&&visibleCount?H-lh:H;
  const limit=w*.3,left=(usual:number)=>Math.max(usual,Math.min(limit,Math.ceil(size.sides?.left??0))),right=(usual:number)=>Math.max(usual,dual?Math.min(limit,Math.ceil(size.sides?.right??0)):0);
  if(size.tight&&!open){
    const out=cfg.appearance&&(['x','left','right'] as const).some(q=>marksOutside(cfg.appearance!,q))?7:0,above=size.above??0,title=cfg.appearance?.title?30+more:0,rf=cfg.rfAppearance?.title?24+more:0,beside=Math.abs(size.beside??0),round=p.kind==='polar'?[46,32]:[12,12],radius=Math.max(60,Math.min((w-beside)/2-round[0],h/2-round[1]-rf/2));
    return {legendY:h-6,head:0,layout:{width:w,height:h,left:left(66+out),right:dual?right(62+out+key):Math.max(18,Math.min(limit,size.sides?.right??0)),top:16+title+(above?above*20*k*own.y+10:0),bottom:52+out+below},H,cols,lw,lh,style,cx:Math.min(w-round[0]-radius,Math.max(round[0]+radius,w/2+(size.beside??0)/2)),cy:h/2+rf/2,radius};
  }
  const small=w<560,side=small?52:70,head=open?legendHead(cfg,visibleCount,w-side-(dual?side:34),dual):0;
  return {legendY:h-6,head,layout:{width:w,height:h,left:left(side),right:right(dual?side+key:open?34:24),top:(open&&cfg.appearance?.title?76:small?42:52)+head*20,bottom:58},H,cols,lw,lh,style,cx:w/2,cy:h/2,radius:Math.max(60,Math.min(w/2-(small?16:56),h/2-(small?16:34)))};
}
