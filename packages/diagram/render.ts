/** SVG markup for a diagram: used both by the editor canvas and by SVG/PNG export. */
import {SHAPES} from './shapes';
import type {Diagram,DiagramShape,DiagramConnector} from './model';
import {bounds,center,connectorPath,midpoint,type Point} from './geometry';

export const FONT='Segoe UI, Microsoft JhengHei, PingFang TC, Noto Sans CJK TC, sans-serif';
export const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const n=(v:number)=>Number(v.toFixed(2));

function textBlock(text:string,x:number,y:number,size:number,color:string,anchorTop:boolean){
 if(!text)return '';
 const lines=text.split('\n'),lh=size*1.25,start=anchorTop?y+size*.95:y-(lines.length-1)*lh/2+size*.35;
 return `<text x="${n(x)}" y="${n(start)}" font-family="${FONT}" font-size="${size}" fill="${color}" text-anchor="middle">`+
  lines.map((l,i)=>`<tspan x="${n(x)}" dy="${i?n(lh):0}">${esc(l)||' '}</tspan>`).join('')+'</text>';
}
/** Where a shape's label is drawn (page coordinates). Labels stay upright when the shape rotates. */
export function labelBox(s:DiagramShape):{x:number;y:number;w:number;h:number;below:boolean}{
 const b=bounds(s),below=SHAPES[s.type].text==='below';
 return below?{x:b.x-30,y:b.y+b.h+3,w:b.w+60,h:Math.max(s.fontSize*1.5,(s.text.split('\n').length)*s.fontSize*1.25+4),below}:{...b,below};
}
export function shapeSvg(s:DiagramShape){
 const c=center(s),def=SHAPES[s.type];
 const body=def.draw(s.w,s.h,{fill:s.fill,stroke:s.stroke,strokeWidth:s.strokeWidth});
 const rot=s.rotation?` rotate(${s.rotation} ${n(s.w/2)} ${n(s.h/2)})`:'';
 const l=labelBox(s);
 const label=l.below?textBlock(s.text,c.x,l.y,s.fontSize,s.textColor,true):textBlock(s.text,c.x,c.y,s.fontSize,s.textColor,false);
 return `<g data-shape="${esc(s.id)}" data-type="${s.type}"><g transform="translate(${n(s.x)} ${n(s.y)})${rot}">${body}</g>${label}</g>`;
}
function arrowHead(tip:Point,from:Point,size:number,color:string){
 const dx=tip.x-from.x,dy=tip.y-from.y,l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,w=size*.45;
 const bx=tip.x-ux*size,by=tip.y-uy*size;
 return `<path d="M${n(tip.x)} ${n(tip.y)}L${n(bx-uy*w)} ${n(by+ux*w)}L${n(bx+uy*w)} ${n(by-ux*w)}Z" fill="${color}" stroke="none"/>`;
}
export function connectorSvg(d:Diagram,c:DiagramConnector){
 const p=connectorPath(d,c);
 const head=Math.max(7,c.strokeWidth*4);
 // Shorten the line under each arrow head so thick strokes do not poke through the tip.
 const pts=p.map(q=>({...q}));
 const trim=(i:number,j:number)=>{const a=pts[i],b=pts[j],l=Math.hypot(a.x-b.x,a.y-b.y);if(l>head*.6){a.x+=(b.x-a.x)/l*head*.6;a.y+=(b.y-a.y)/l*head*.6}};
 if(c.arrow!=='none')trim(pts.length-1,pts.length-2);
 if(c.arrow==='both')trim(0,1);
 const d0='M'+pts.map(q=>`${n(q.x)} ${n(q.y)}`).join('L');
 let out=`<g data-connector="${esc(c.id)}"><path d="${d0}" fill="none" stroke="${c.stroke}" stroke-width="${c.strokeWidth}" stroke-linejoin="round"${c.dashed?` stroke-dasharray="${n(c.strokeWidth*4)} ${n(c.strokeWidth*3)}"`:''}/>`;
 if(c.arrow!=='none')out+=arrowHead(p[p.length-1],p[p.length-2],head,c.stroke);
 if(c.arrow==='both')out+=arrowHead(p[0],p[1],head,c.stroke);
 if(c.text){
  const m=midpoint(p),size=11,lines=c.text.split('\n'),w=Math.max(...lines.map(l=>l.length))*size*.62+8,h=lines.length*size*1.25+4;
  out+=`<rect x="${n(m.x-w/2)}" y="${n(m.y-h/2)}" width="${n(w)}" height="${n(h)}" fill="#ffffff" fill-opacity=".92" stroke="none"/>`+textBlock(c.text,m.x,m.y,size,c.stroke,false);
 }
 return out+'</g>';
}
/** Shapes in z-order, connectors on top (as in Visio, connectors stay visible over shapes). */
export function contentSvg(d:Diagram){
 return d.shapes.map(shapeSvg).join('')+d.connectors.map(c=>connectorSvg(d,c)).join('');
}
/** Stand-alone SVG document of the page (white background, page-sized, no grid). */
export function diagramSvg(d:Diagram){
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(d.width)} ${n(d.height)}" width="${n(d.width)}" height="${n(d.height)}"><title>${esc(d.name)}</title><rect x="0" y="0" width="${n(d.width)}" height="${n(d.height)}" fill="#ffffff"/>${contentSvg(d)}</svg>`;
}
/** Stencil thumbnail for a shape type, fitted into a square icon. */
export function stencilIcon(type:keyof typeof SHAPES,size=34){
 const def=SHAPES[type],k=Math.min((size-4)/def.w,(size-4)/def.h),w=def.w*k,h=def.h*k;
 const body=def.draw(w,h,{fill:def.fill==='none'?'none':'#ffffff',stroke:type==='text'?'none':'#3a4656',strokeWidth:1.3});
 const extra=type==='text'?`<text x="${n(w/2)}" y="${n(h/2+5)}" font-family="${FONT}" font-size="15" font-weight="600" fill="#3a4656" text-anchor="middle">A</text>`:'';
 return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><g transform="translate(${n((size-w)/2)} ${n((size-h)/2)})">${body}${extra}</g></svg>`;
}
