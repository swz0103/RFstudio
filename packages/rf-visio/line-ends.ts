/** How a line is drawn and how it ends: dash patterns and arrowheads, shared by wires and free lines. */
export const LINE_TYPES=['solid','dash','longdash','dot','dashdot','dashdotdot'] as const;
export type LineType=typeof LINE_TYPES[number];
export const isLineType=(v:unknown):v is LineType=>LINE_TYPES.includes(v as LineType);
export const HEADS=['triangle','hollow','open','stealth','diamond','hollowdiamond','dot','circle','square','bar','slash'] as const;
export type HeadKind=typeof HEADS[number];
/** `size` multiplies the size that suits the line width. */
export interface ArrowHead{readonly kind:HeadKind;readonly size:number}
export const PLAIN_HEAD:ArrowHead=Object.freeze({kind:'triangle',size:1});
export function validateHead(value:unknown):ArrowHead{
 const v=value as ArrowHead;if(!v||typeof v!=='object'||!HEADS.includes(v.kind)||typeof v.size!=='number'||!Number.isFinite(v.size)||v.size<.25||v.size>6)throw Error('箭頭的樣式或大小不正確');return {kind:v.kind,size:v.size};
}
export function dashes(t:LineType,w:number):string{
 const n=(...v:number[])=>v.map(q=>+(q*w).toFixed(3)).join(' ');
 return t==='solid'?'':t==='dash'?` stroke-dasharray="${n(4,3)}"`:t==='longdash'?` stroke-dasharray="${n(9,4)}"`:t==='dot'?` stroke-dasharray="${n(0,3)}" stroke-linecap="round"`:t==='dashdot'?` stroke-dasharray="${n(7,3,.01,3)}" stroke-linecap="round"`:` stroke-dasharray="${n(7,3,.01,3,.01,3)}" stroke-linecap="round"`;
}
export const headLength=(h:ArrowHead,width:number)=>(4+width*2)*h.size;
const outlineWidth=(s:number,width:number)=>Math.min(width,s*.35);
/** How far the corner of a drawn outline stays back, so that its sharp outer point is exactly where the line ends. */
function pointBack(width:number,long:number,half:number):number{let k=0;for(let i=0;i<4;i++)k=width/2/Math.sin(Math.atan2(half,Math.max(long-k,half*.2)));return Math.min(k,long*.8)}
/** How far the line itself stops before the tip. It runs on under a filled head, so that no seam shows between the two,
 * but only to where the head is still wider than the line, so that a thick line does not stick out in front. */
export const headInset=(h:ArrowHead,width:number):number=>{
 const s=headLength(h,width),under=(back:number,front:number)=>Math.min(back,Math.max(back-s*.5,front*1.1));
 return h.kind==='triangle'?under(s*1.3,width*1.3):h.kind==='stealth'?under(s,width*1.25):h.kind==='diamond'?under(s*1.3,width*.75):h.kind==='hollow'?s*1.3:h.kind==='hollowdiamond'?s*1.5-pointBack(outlineWidth(s,width),.75*s,s*.5):h.kind==='circle'?s*.5:h.kind==='open'?width*1.1:0;
};
/** The head with its tip at `at`, pointing away from `from`. */
export function headMarkup(h:ArrowHead,at:{x:number;y:number},from:{x:number;y:number},colour:string,width:number):string{
 const s=headLength(h,width),edge=outlineWidth(s,width),tip=pointBack(edge,.75*s,s*.5),n=(v:number)=>String(+v.toFixed(2)),turn=+(Math.atan2(at.y-from.y,at.x-from.x)*180/Math.PI).toFixed(3),full=`fill="${colour}" stroke="none"`,thin=`fill="none" stroke="${colour}" stroke-width="${n(edge)}" stroke-dasharray="none" stroke-linejoin="miter"`;
 const body:Record<HeadKind,()=>string>={
  triangle:()=>`<path d="M0 0L${n(-s*1.3)} ${n(-s/2)}L${n(-s*1.3)} ${n(s/2)}Z" ${full}/>`,
  hollow:()=>`<path d="M${n(-pointBack(edge,s*1.3,s/2))} 0L${n(-s*1.3)} ${n(-s/2)}L${n(-s*1.3)} ${n(s/2)}Z" ${thin}/>`,
  open:()=>`<path d="M${n(-s*1.2)} ${n(-s*.62)}L${n(-pointBack(width,s*1.2,s*.62))} 0L${n(-s*1.2)} ${n(s*.62)}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-dasharray="none" stroke-linejoin="miter"/>`,
  stealth:()=>`<path d="M0 0L${n(-s*1.5)} ${n(-s*.6)}L${n(-s)} 0L${n(-s*1.5)} ${n(s*.6)}Z" ${full}/>`,
  diamond:()=>`<path d="M0 0L${n(-s*.75)} ${n(-s*.5)}L${n(-s*1.5)} 0L${n(-s*.75)} ${n(s*.5)}Z" ${full}/>`,
  hollowdiamond:()=>`<path d="M${n(-tip)} 0L${n(-s*.75)} ${n(-s*.5)}L${n(-s*1.5+tip)} 0L${n(-s*.75)} ${n(s*.5)}Z" ${thin}/>`,
  dot:()=>`<circle r="${n(s*.45)}" ${full}/>`,
  circle:()=>`<circle r="${n(s*.5)}" ${thin}/>`,
  square:()=>`<path d="M${n(-s*.42)} ${n(-s*.42)}H${n(s*.42)}V${n(s*.42)}H${n(-s*.42)}Z" ${full}/>`,
  bar:()=>`<path d="M0 ${n(-s*.65)}V${n(s*.65)}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-dasharray="none"/>`,
  slash:()=>`<path d="M${n(-s*.45)} ${n(s*.6)}L${n(s*.45)} ${n(-s*.6)}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-dasharray="none"/>`,
 };
 return `<g transform="translate(${n(at.x)} ${n(at.y)}) rotate(${turn})">${body[h.kind]()}</g>`;
}
