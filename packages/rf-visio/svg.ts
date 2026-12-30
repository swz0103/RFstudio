import { type Drawing, type Connector, wireCurve, wirePoints, shapeBounds, shapePorts, transformPoint, defaultWireStyle, defaultStyle, drawingFontStack, validateStyle, validateWireStyle, vectorNodes, type GlyphPrimitive, type Shape, type ShapeStyle } from "./drawing";
import {plainText,richText} from "../format/rich-text";
import {type Seg,glyphRuns,pointAt,slopeAt,piece} from "./contours";
import {type ArrowHead,PLAIN_HEAD,dashes,headInset,headMarkup} from "./line-ends";
import {isOpenLine,outlineAt} from "./line-touch";
import {dotRadius,drawnDots,junctions,lineOnNode,middleOf,seenPoints} from "./junction";
import { MM, spec } from "./symbols";
import type {Mark} from "./symbol-art";
import { dressed } from "./symbol-art";
import {partsWidth,textLines} from "./wrap";
import { cableMarkup } from "./cable";
import { paramText } from "./text";
type Straight=Extract<GlyphPrimitive,{kind:"line"|"cubic"}>;
const run=(list:readonly GlyphPrimitive[])=>(list as readonly Straight[]).map((p,i)=>(i?"":`M${p.x1} ${p.y1} `)+(p.kind==="line"?`L${p.x2} ${p.y2}`:`C${p.cx1} ${p.cy1} ${p.cx2} ${p.cy2} ${p.x2} ${p.y2}`)).join(" ");
function customGlyph(glyph:readonly GlyphPrimitive[]):string{
 return glyphRuns(glyph).map(q=>{
  const p=glyph[q.first],a=p.style,attrs=a?` stroke="${a.stroke}" stroke-width="${a.strokeWidth}"${a.lineType==="solid"?' stroke-dasharray="none"':a.lineType==="dash"?' stroke-dasharray="8 5"':a.lineType==="dot"?' stroke-dasharray="2 4"':dashes(a.lineType,a.strokeWidth)} opacity="${a.opacity}"`:"";
  const fill=a?` fill="${a.fill}"`:"";
  return p.kind==="rect"?`<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"${attrs}${fill}/>`:p.kind==="ellipse"?`<ellipse cx="${p.x+p.width/2}" cy="${p.y+p.height/2}" rx="${p.width/2}" ry="${p.height/2}"${attrs}${fill}/>`:`<path d="${run(glyph.slice(q.first,q.first+q.count))}${q.closed?" Z":""}" fill="none"${attrs}/>`;
 }).join("");
}
/** A line without the bit that its arrowheads cover. */
function trimmed(segs:readonly Seg[],start:number,end:number):Seg[]{
 const cut=(list:Seg[],by:number):Seg[]=>{while(by>0&&list.length){const s=list[list.length-1];let t=1,left=by,p=s.b;for(;t>1e-9&&left>1e-9;){const step=s.c?1/32:1,q=pointAt(s,Math.max(0,t-step)),l=Math.hypot(q.x-p.x,q.y-p.y);if(l>=left){t-=step*left/l;left=0}else{t-=step;left-=l;p=q}}if(t>1e-6){list[list.length-1]=piece(s,0,t);return list}list.pop();by=left}return list};
 const flip=(l:readonly Seg[])=>l.map(s=>piece(s,1,0)).reverse();return flip(cut(flip(cut([...segs],end)),start));
}
/** Dots are round whatever the end of the line is, so a dotted line starts half a dot further on. */
const dotReach=(s:{readonly lineType:string;readonly strokeWidth:number})=>/dot/.test(s.lineType)?s.strokeWidth/2:0;
const clear=(segs:readonly Seg[],start:number,end:number)=>start||end?trimmed(segs,start,end):segs;
const pathOf=(segs:readonly Seg[])=>segs.map((s,i)=>(i?"":`M${+s.a.x.toFixed(3)} ${+s.a.y.toFixed(3)}`)+(s.c?`C${[...s.c,s.b].map(p=>+p.x.toFixed(3)+" "+ +p.y.toFixed(3)).join(" ")}`:`L${+s.b.x.toFixed(3)} ${+s.b.y.toFixed(3)}`)).join("");
/** An open run of lines and curves with its two heads. */
function ended(segs:readonly Seg[],startHead:ArrowHead|undefined,endHead:ArrowHead|undefined,colour:string,width:number,attrs:string):string{
 const first=segs[0],last=segs[segs.length-1],from=(q:Seg,t:number,k:number):Point=>{const v=slopeAt(q,t),p=pointAt(q,t),l=Math.hypot(v.x,v.y);if(l<1e-6){const o=pointAt(q,t+k*.1);return o}return {x:p.x+v.x/l*k,y:p.y+v.y/l*k}};
 // The head follows the line where it really meets it, not the slope at its very tip.
 const aim=(q:Seg,t:number,k:number,h:ArrowHead):Point=>{const reach=headInset(h,width);if(!q.c||reach<1)return from(q,t,k);const tip=pointAt(q,t);for(let i=1;i<=20;i++){const p=pointAt(q,t+k*i/20);if(Math.hypot(p.x-tip.x,p.y-tip.y)>=reach)return p}return pointAt(q,1-t)};
 const body=trimmed(segs,startHead?headInset(startHead,width):0,endHead?headInset(endHead,width):0);
 return (body.length?`<path d="${pathOf(body)}" fill="none"${attrs}/>`:"")+(startHead?headMarkup(startHead,first.a,aim(first,0,1,startHead),colour,width):"")+(endHead?headMarkup(endHead,last.b,aim(last,1,-1,endHead),colour,width):"");
}
/** Round tips for the ends of a line that is drawn with straight ones. */
const tips=(ends:readonly (Point|undefined)[])=>ends.map(p=>p?`<path d="M${+p.x.toFixed(3)} ${+p.y.toFixed(3)}h.001" fill="none" stroke-linecap="round" stroke-dasharray="none"/>`:"").join("");
/** An open line with arrowheads, in the size it has on the page. */
function endedLine(s:Shape,a:ShapeStyle,onOutline:(p:Point)=>boolean):string|undefined{
 if(!isOpenLine(s)||!s.glyph)return undefined;const tail=s.glyph[s.glyph.length-1] as Straight,head=s.glyph[0] as Straight,at=(x:number,y:number)=>onOutline(transformPoint(s,x*s.width/100,y*s.height/100));
 // A line without heads stays as it is, round ends included, unless it runs up to a part.
 const flush=a.startHead||a.endHead||s.glyph.some(p=>p.style)||a.cap==="round"?[false,false]:a.cap==="flat"?[true,true]:[at(head.x1,head.y1),at(tail.x2,tail.y2)];if(!a.startHead&&!a.endHead&&!flush[0]&&!flush[1])return undefined;
 const sx=s.width/100,sy=s.height/100,segs=(s.glyph as readonly Straight[]).map((p):Seg=>({a:{x:p.x1*sx,y:p.y1*sy},b:{x:p.x2*sx,y:p.y2*sy},...(p.kind==="cubic"?{c:[{x:p.cx1*sx,y:p.cy1*sy},{x:p.cx2*sx,y:p.cy2*sy}] as const}:{})}));
 if(!a.startHead&&!a.endHead){
  const dots=dotReach(a),round=dots?"":[flush[0]?undefined:segs[0].a,flush[1]?undefined:segs[segs.length-1].b].map(p=>p?`<path d="M${+p.x.toFixed(3)} ${+p.y.toFixed(3)}h.001" fill="none" stroke-dasharray="none"/>`:"").join("");
  return `<path d="${pathOf(clear(segs,flush[0]?dots:0,flush[1]?dots:0))}" fill="none"${dots?"":' stroke-linecap="butt"'}/>${round}`;
 }
 return ended(segs,a.startHead,a.endHead,a.stroke,a.strokeWidth,a.lineType==="solid"||a.cap==="flat"&&!dotReach(a)?' stroke-linecap="butt"':"")+(a.cap==="round"?tips([a.startHead?undefined:segs[0].a,a.endHead?undefined:segs[segs.length-1].b]):"");
}
/** Fill the continuous closed contour once, then draw its original
 * individual strokes unchanged. Never fill separate open Bézier segments. */
function closedVectorFill(s:Shape,fill:string):string{
 if(fill==='none')return '';
 const v=vectorNodes(s);if(!v){const g=s.ports?.length===0?s.glyph:undefined,runs=g&&glyphRuns(g);return g&&runs&&runs.length>1&&runs.every(r=>r.closed&&(g[r.first].kind==='line'||g[r.first].kind==='cubic')&&!g[r.first].style)?`<path data-vector-fill="" d="${runs.map(r=>run(g.slice(r.first,r.first+r.count))+' Z').join(' ')}" fill="${fill}" fill-rule="evenodd" stroke="none"/>`:''}if(!v.closed||!v.points.length)return '';
 const p=v.points;let d='M'+p[0].x+' '+p[0].y;
 if(v.cubic){for(let i=1;i<p.length;i+=3)d+=' C'+p.slice(i,i+3).map(q=>q.x+' '+q.y).join(' ');}
 else for(const q of p.slice(1))d+=' L'+q.x+' '+q.y;
 return `<path data-vector-fill="" d="${d} Z" fill="${fill}" fill-rule="evenodd" stroke="none"/>`;
}
function escapeXml(s:string):string {return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c] ?? c));}

type Point={x:number;y:number};
export interface Box{x:number;y:number;width:number;height:number}
/** Numbers of a glyph written in its 100×100 box, stretched to the size of the part. Doing this in the numbers
 * instead of a nested viewport keeps line widths true at every zoom and in every program that opens the file. */
export function stretchGlyph(markup:string,sx:number,sy:number):string{
 const n=(v:number)=>String(+v.toFixed(3));
 const path=(d:string)=>{let out="";for(const m of d.matchAll(/([MLHVCSQTAZa])([^MLHVCSQTAZa]*)/g)){const c=m[1],v=(m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi)??[]).map(Number);
  out+=c+v.map((q,i)=>n(c==="H"?q*sx:c==="V"?q*sy:c==="A"||c==="a"?[q*sx,q*sy,q,q,q,q*sx,q*sy][i%7]:q*(i%2?sy:sx))).join(" ")}return out};
 return markup.replace(/<(path|rect|circle|ellipse)\b([^>]*?)\/>/g,(_,tag:string,attrs:string)=>{
  const oval=tag==="circle"||tag==="ellipse",at=(name:string,k:number)=>{attrs=attrs.replace(new RegExp(`(\\s${name}=")([^"]*)"`),(_,a:string,v:string)=>a+n(Number(v)*k)+'"')};
  if(tag==="path")attrs=attrs.replace(/(\sd=")([^"]*)"/,(_,a:string,v:string)=>a+path(v)+'"');
  else if(oval){const r=attrs.match(/\sr="([^"]*)"/);at("cx",sx);at("cy",sy);if(r){const k=n(Number(r[1])*Math.min(sx,sy));attrs=attrs.replace(r[0],` rx="${k}" ry="${k}"`)}else{at("rx",sx);at("ry",sy)}}
  else {at("x",sx);at("y",sy);at("width",sx);at("height",sy);at("rx",Math.min(sx,sy))}
  return `<${oval?"ellipse":tag}${attrs}/>`;
 });
}
/** Two numbers to a line, so that what stands under a part is not wider than the space it has. */
const pairs=(t:string)=>{const p=t.split(" · ").filter(Boolean),out:string[]=[];for(let i=0;i<p.length;i+=2)out.push(p.slice(i,i+2).join(" · "));return out};
const INSIDE=new Set(["annotation","block","rectangle","ellipse"]);
export interface Caption{readonly lines:readonly {readonly text:string;readonly x:number;readonly y:number;readonly size:number;readonly soft:boolean}[];readonly anchor:"start"|"middle"|"end";readonly box:Box}
/** Where the name and the numbers of a part are written: below it, above when a wire can leave downwards, beside it
 * when wires can leave both ways. */
export function caption(s:Shape):Caption{
 const a=s.style??defaultStyle,b=shapeBounds(s),size=a.fontSize,small=Math.max(6,size-2),text=textLines(s),side=s.caption?.side,info=s.params?.hidden?[]:pairs(paramText(s.params)),step=size*1.3,inside=side?side==="inside":INSIDE.has(s.kind)&&!s.glyph&&!s.rings&&!s.bare;
 const ends=shapePorts(s).map(p=>transformPoint(s,p.x*s.width,p.y*s.height)),middle=(v:number,from:number,size:number)=>v>from+1&&v<from+size-1,down=side?side==="above":!s.ports&&shapePorts(s).some(inFront)||ends.some(c=>Math.abs(c.y-b.y-b.height)<1e-6&&middle(c.x,b.x,b.width)),up=ends.some(c=>Math.abs(c.y-b.y)<1e-6&&middle(c.x,b.x,b.width)),beside=side?side==="left"||side==="right":!inside&&down&&up&&!ends.some(c=>Math.abs(c.x-b.x-b.width)<1e-6);
 const anchor=side==="left"?"end" as const:beside||a.textAlign==="left"?"start" as const:a.textAlign==="right"?"end" as const:"middle" as const;
 const x=(s.caption?.dx??0)+(side==="left"?b.x-8:beside?b.x+b.width+8:anchor==="start"?b.x:anchor==="end"?b.x+b.width:b.x+b.width/2),tall=text.length*step+info.length*small*1.35;
 let y=(s.caption?.dy??0)+(inside||beside?b.y+(b.height-tall)/2:down?b.y-6-tall:b.y+b.height+4);const top=y;
 const lines:{text:string;x:number;y:number;size:number;soft:boolean}[]=[],pad=inside&&anchor!=="middle"?anchor==="start"?8:-8:0;for(const t of text){lines.push({text:t,x:x+pad,y:y+size,size,soft:false});y+=step}
 for(const t of info){lines.push({text:t,x:x+pad,y:y+small,size:small,soft:true});y+=small*1.3}
 const wide=Math.max(24,...lines.map(l=>textWidth(l.text,l.size)*(a.bold?1.06:1)));
 return {lines,anchor,box:{x:anchor==="start"?x+pad:anchor==="end"?x+pad-wide:x-wide/2,y:top,width:wide,height:Math.max(tall,step)}};
}
/** Letters inside a symbol as they are drawn: its own, or what was typed there, small enough to stay inside. */
export function marksOf(s:Shape):readonly Mark[]{
 if(s.glyph||s.rings||s.bare)return [];const own=spec(s.kind).marks??[];if(s.mark===undefined||!own.length)return own;const lines=s.mark.split("\n"),level=own.every(m=>m.x===own[0].x);
 if(lines.length===1&&own.length>1&&level)return lines[0]?[fit({...own[0],y:own.reduce((n,m)=>n+m.y,0)/own.length},lines[0],s)]:[];
 return own.flatMap((m,i)=>{const t=i<own.length-1?lines[i]??"":lines.slice(i).join(" ");return t?[fit(m,t,level?s:undefined)]:[]});
}
/** The letters inside a symbol as one text, or nothing when it has no room for any. */
export function innerText(s:Shape):string|undefined{const own=s.glyph||s.rings||s.bare?[]:spec(s.kind).marks??[];return own.length?s.mark??own.map(m=>m.text).join("\n"):undefined}
/** Letters keep their size while there is room across the middle of the part, and are smaller only then; in a symbol that narrows to the right they grow that way. */
const fit=(m:Mark,text:string,s?:Shape):Mark=>{const own=textWidth(m.text,1),now=textWidth(text,1),free=s&&Math.abs(m.x-50)<5&&Math.abs(m.y-50)<12?76*s.width/Math.min(s.width,s.height)/m.size:0,size=m.size*Math.min(1,Math.max(.35,Math.max(own*(m.x<45?1.4:1.15),1.9,free)/now)),wider=now*size-own*m.size;return {...m,text,size,x:m.x<45&&wider>0?m.x+wider*.45:m.x}};
export const textWidth=(t:string,size:number)=>partsWidth([{text:plainText(t),level:0}],size);
/** Where the text of this wire goes, and how large: the middle of a curve, else of its longest piece. Between two parts that
 * leave less room than the text needs it stands above them, small enough not to reach the text of the next wire. */
export function wireTextPlace(d:Drawing,w:Connector):{x:number;y:number;level:boolean;size:number}{
 const p=wirePoints(d,w),size=wireText(w);if(w.path==="curved"){const i=p.length>>1,a=p[i-1],b=p[i+1];return {...p[i],level:Math.abs(b.x-a.x)>=Math.abs(b.y-a.y),size}}
 const at=wireLabelPlace(p),wide=textWidth(w.label??"",size),free=Math.abs(p[0].x-p[p.length-1].x);if(p.length!==2||!at.level||wide+4<=free)return {...at,size};
 const ends=[w.from,w.to].map(e=>d.shapes.find(s=>s.id===e.shapeId)!).map(shapeBounds).filter(b=>b.height<=20*MM),top=Math.min(at.y,...ends.map(b=>b.y+4)),room=free+ends.reduce((n,b)=>n+b.width/2,0)-5;
 const small=room>0&&wide>room?Math.max(9,size*room/wide):size,half=textWidth(w.label??"",small)/2;let y=top;
 // A name that stands above one of the parts keeps its place.
 for(const e of [w.from,w.to]){const s=d.shapes.find(s=>s.id===e.shapeId)!,c=caption(s),b=c.box;if(c.lines.length&&b.y<y-7&&b.y+b.height>y-7-small&&b.x<at.x+half&&b.x+b.width>at.x-half)y=b.y+4}
 return {...at,y,size:small};
}
/** Middle of the longest straight piece of a wire, where its text goes. */
export function wireLabelPlace(points:readonly Point[]):{x:number;y:number;level:boolean}{
 let at={x:points[0].x,y:points[0].y,level:true},most=-1;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],n=Math.hypot(b.x-a.x,b.y-a.y),level=Math.abs(b.x-a.x)>=Math.abs(b.y-a.y);if(n*(level?1:.7)>most){most=n*(level?1:.7);at={x:(a.x+b.x)/2,y:(a.y+b.y)/2,level}}}
 return at;
}
export const HOP=5;
const joined=(a:Connector,b:Connector)=>[a.from,a.to].some(p=>[b.from,b.to].some(q=>p.shapeId===q.shapeId&&p.portId===q.portId));
/** Places where each level piece of a wire passes over an upright piece of a wire it is not connected to. */
export function wireHops(d:Drawing):Map<string,{segment:number;x:number}[]>{
 const seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id)),wires=d.connectors.filter(w=>seen.has(w.from.shapeId)&&seen.has(w.to.shapeId)&&(w.style?.opacity??1)>0&&!w.cable),out=new Map<string,{segment:number;x:number}[]>();
 const paths=wires.map(w=>w.path==="curved"?[]:wirePoints(d,w)),upright=paths.flatMap((p,wire)=>p.slice(1).flatMap((b,i)=>b.x===p[i].x&&b.y!==p[i].y?[{wire,x:b.x,top:Math.min(b.y,p[i].y),bottom:Math.max(b.y,p[i].y)}]:[])).sort((a,b)=>a.x-b.x);
 if(!upright.length)return out;
 // Where a dot joins them nothing passes over anything.
 const dots=drawnDots(d),dotted=(x:number,y:number)=>dots.some(s=>Math.hypot(s.x+s.width/2-x,s.y+s.height/2-y)<=s.width/2);
 wires.forEach((w,k)=>{const hits:{segment:number;x:number}[]=[];
  for(let i=1;i<paths[k].length;i++){const a=paths[k][i-1],b=paths[k][i];if(a.y!==b.y||a.x===b.x)continue;const lo=Math.min(a.x,b.x)+HOP+1,hi=Math.max(a.x,b.x)-HOP-1;let last=-Infinity;
   for(const v of upright){if(v.x<lo||v.x>hi||v.wire===k||a.y<=v.top+1||a.y>=v.bottom-1||v.x-last<HOP*2+1||joined(w,wires[v.wire])||dotted(v.x,a.y))continue;hits.push({segment:i,x:v.x});last=v.x}}
  if(hits.length)out.set(w.id,hits)});
 return out;
}
/** Path of a wire with rounded corners and a small bridge over every wire it crosses. */
export function wireOutline(points:readonly Point[],radius:number,hops:readonly {segment:number;x:number}[]=[]):string{
 const p=points.filter((q,i)=>!i||q.x!==points[i-1].x||q.y!==points[i-1].y),shift=new Map<number,number>();let k=0;for(let i=1;i<points.length;i++){if(points[i].x!==points[i-1].x||points[i].y!==points[i-1].y)k++;shift.set(i,k)}
 if(!p.length)return "";let out=`M${p[0].x} ${p[0].y}`;
 for(let i=1;i<p.length;i++){
  const a=p[i-1],b=p[i],dir=Math.sign(b.x-a.x),over=hops.filter(h=>shift.get(h.segment)===i).map(h=>h.x).sort((u,v)=>(u-v)*dir);
  for(const x of over)out+=`H${x-HOP*dir}A${HOP} ${HOP} 0 0 ${dir>0?1:0} ${x+HOP*dir} ${a.y}`;
  const c=p[i+1];
  if(c&&radius>0){const u=Math.hypot(b.x-a.x,b.y-a.y),v=Math.hypot(c.x-b.x,c.y-b.y),free=over.length?Math.abs(b.x-over[over.length-1])-HOP:u/2,t=Math.max(0,Math.min(radius,u/2,v/2,free));out+=`L${b.x+(a.x-b.x)*t/u} ${b.y+(a.y-b.y)*t/u}Q${b.x} ${b.y} ${b.x+(c.x-b.x)*t/v} ${b.y+(c.y-b.y)*t/v}`}
  else out+=`L${b.x} ${b.y}`;
 }return out;
}
export const wireRadius=(w:Connector)=>w.style?.cornerRadius??0;
/** Everything the drawing shows, with its frame. Used for text and thin lines at the edge as well. */
export function drawingBox(d:Drawing,margin=0):Box|undefined{
 const seen=d.shapes.filter(s=>!s.hidden),ids=new Set(seen.map(s=>s.id)),boxes:Box[]=seen.flatMap(s=>{const c=caption(s);return [shapeBounds(s),...(c.lines.length?[c.box]:[])]});
 for(const w of d.connectors)if(ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)){const p=wirePoints(d,w);boxes.push(...p.map(q=>({...q,width:0,height:0})));if(w.label){const at=wireTextPlace(d,w),size=at.size,n=textWidth(w.label,size);boxes.push(at.level?{x:at.x-n/2,y:at.y-size-7,width:n,height:size}:{x:at.x+8,y:at.y-size/2,width:n,height:size})}}
 if(!boxes.length)return undefined;
 const x=Math.min(...boxes.map(b=>b.x))-margin,y=Math.min(...boxes.map(b=>b.y))-margin;return {x,y,width:Math.max(1,Math.max(...boxes.map(b=>b.x+b.width))+margin-x),height:Math.max(1,Math.max(...boxes.map(b=>b.y+b.height))+margin-y)};
}
export const wireText=(w:Connector)=>Math.max(10,Math.min(18,11+(w.style?.strokeWidth??2)/2));
/** A socket on the face of an instrument, not on its edge. */
const inFront=(p:{readonly x:number;readonly y:number})=>p.x>0&&p.x<1&&p.y>0&&p.y<1;
/** Cables, and lines that end in a socket on a face, lie over the parts; other lines run behind them. */
export const overParts=(d:Drawing,w:Connector)=>!!w.cable||[w.from,w.to].some(e=>{const s=d.shapes.find(q=>q.id===e.shapeId);return !!s&&!s.ports&&shapePorts(s).some(p=>p.id===e.portId&&inFront(p))});
/** Frames and pictures behind parts: they must not cover the wires between those. */
export const backParts=(seen:readonly Shape[]):Set<string>=>new Set(seen.filter((s,i)=>!shapePorts(s).length&&seen.some((o,j)=>j>i&&shapePorts(o).length&&o.x<s.x+s.width&&s.x<o.x+o.width&&o.y<s.y+s.height&&s.y<o.y+o.height)).map(s=>s.id));
/** The inside of the drawing, without its outer element: parts drawn at their true size, ready for any view. */
export function drawingMarkup(d:Drawing,hops=true,picture:(data:string)=>string=v=>v):string{
 const seen=d.shapes.filter(s=>!s.hidden),ids=new Set(seen.map(s=>s.id)),over=hops&&!d.page?.flat?wireHops(d):undefined,onOutline=outlineAt(d),knots=junctions(d);
 const wire=(w:Connector)=>{
  const s=validateWireStyle(w.style??defaultWireStyle),route=seenPoints(d,w),p=route.filter((q,i)=>!i||q.x!==route[i-1].x||q.y!==route[i-1].y),start=s.startArrow?s.startHead??PLAIN_HEAD:undefined,end=s.endArrow?s.endHead??PLAIN_HEAD:undefined,body=route.map(q=>({...q})),round=s.cap==="round"&&!dotReach(s)?tips([start?undefined:route[0],end?undefined:route[route.length-1]]):"";
  if(w.cable&&p.length>1){const curve=w.path==="curved"?wireCurve(d,w):undefined,far=(a:Point,b:Point,c:Point)=>Math.hypot(b.x-a.x,b.y-a.y)>.5?b:c,z=p.length-1;return `<g data-wire="${escapeXml(w.id)}" data-cable="${w.cable}" opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linecap="butt">${cableMarkup(w.cable,s,curve?`M${curve.a.x} ${curve.a.y}C${curve.c[0].x} ${curve.c[0].y} ${curve.c[1].x} ${curve.c[1].y} ${curve.b.x} ${curve.b.y}`:wireOutline(p,wireRadius(w)),[[p[0],curve?far(curve.a,curve.c[0],curve.c[1]):p[1]],[p[z],curve?far(curve.b,curve.c[1],curve.c[0]):p[z-1]]])}</g>`}
  if(w.path==="curved"){const {c}=wireCurve(d,w),a=route[0],b=route[route.length-1];return `<g data-wire="${escapeXml(w.id)}" opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linecap="butt">${ended(clear([{a,b,c}],start?0:dotReach(s),end?0:dotReach(s)),start,end,s.stroke,s.strokeWidth,dashes(s.lineType,s.strokeWidth))}${round}</g>`}
  const back=(reach:number,way:readonly Point[],put:(q:Point)=>void)=>{const [a,b]=way,l=Math.hypot(a.x-b.x,a.y-b.y),by=Math.min(reach,l*.9);if(by>0)put({x:a.x+(b.x-a.x)*by/l,y:a.y+(b.y-a.y)*by/l})},move=(from:Point,to:Point)=>{for(const q of body)if(q.x===from.x&&q.y===from.y){q.x=to.x;q.y=to.y}};
  if(p.length>1){if(start)back(headInset(start,s.strokeWidth),p,q=>move(p[0],q));else back(dotReach(s),p,q=>move(p[0],q));const away=[...p].reverse();if(end)back(headInset(end,s.strokeWidth),away,q=>move(away[0],q));else back(dotReach(s),away,q=>move(away[0],q))}
  return `<g data-wire="${escapeXml(w.id)}" opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linecap="butt"><path fill="none"${dashes(s.lineType,s.strokeWidth)} d="${wireOutline(body,wireRadius(w),over?.get(w.id))}"/>${p.length>1&&start?headMarkup(start,p[0],p[1],s.stroke,s.strokeWidth):""}${p.length>1&&end?headMarkup(end,p[p.length-1],p[p.length-2],s.stroke,s.strokeWidth):""}${round}</g>`;
 };
 const written=(w:Connector)=>{const s=validateWireStyle(w.style??defaultWireStyle);const at=wireTextPlace(d,w),n=+at.size.toFixed(2);return `<text data-wire-text="${escapeXml(w.id)}" x="${at.level?at.x:at.x+8}" y="${at.level?at.y-7:at.y+n*.35}" text-anchor="${at.level?"middle":"start"}" font-family="${drawingFontStack("inter")}" font-size="${n}" fill="${s.stroke}" stroke="#ffffff" stroke-width="4" paint-order="stroke" stroke-linejoin="round" opacity="${s.opacity}">${richText(w.label??"")}</text>`};
 const part=(s:Shape)=>{
  const a=validateStyle(s.style??defaultStyle),c=spec(s.kind),sx=s.width/100,sy=s.height/100,mid=`${s.width/2} ${s.height/2}`,font=drawingFontStack(a.fontFamily??"sans-serif");
  const body=s.kind==="image"?(s.image?`<image width="${s.width}" height="${s.height}" preserveAspectRatio="none" href="${picture(s.image)}"/>`:`<rect width="${s.width}" height="${s.height}"/>`):(endedLine(s,a,onOutline)??stretchGlyph(s.bare?"":s.rings?`<path fill-rule="evenodd" d="${s.rings.map(r=>"M"+r.map(p=>p.x+" "+p.y).join("L")+"Z").join("")}"/>`:s.glyph?closedVectorFill(s,a.fill)+customGlyph(s.glyph):dressed(c.glyph,a),sx,sy));
  // A joint is as thick as the wires that meet in it.
  if(s.kind==='node'&&!s.glyph&&!s.bare){const line=lineOnNode(d,s.id);if(line!==undefined){const c=middleOf(s);return `<g data-shape="${escapeXml(s.id)}" transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><circle cx="${+(c.x-s.x).toFixed(3)}" cy="${+(c.y-s.y).toFixed(3)}" r="${dotRadius(line)}" fill="${a.stroke}" stroke="none"/></g>`}}
  const turn=s.rotation||s.flipX||s.flipY?` transform="translate(${mid}) rotate(${s.rotation??0}) scale(${s.flipX?-1:1} ${s.flipY?-1:1}) translate(${-s.width/2} ${-s.height/2})"`:"";
  const marks=marksOf(s).map(m=>{const q=transformPoint(s,m.x*sx,m.y*sy),n=m.size*Math.min(sx,sy)*(m.size>28?.9:1);return `<text x="${+(q.x-s.x).toFixed(2)}" y="${+(q.y-s.y+n*.36).toFixed(2)}" text-anchor="middle" font-family="${drawingFontStack("inter")}" font-weight="600" font-size="${+n.toFixed(2)}" fill="${a.stroke}" stroke="none">${escapeXml(m.text)}</text>`}).join("");
  const words=caption(s),text=words.lines.map(l=>`<text x="${+(l.x-s.x).toFixed(2)}" y="${+(l.y-s.y).toFixed(2)}" text-anchor="${words.anchor}" font-family="${font}"${a.bold?' font-weight="700"':""}${a.italic?' font-style="italic"':""} font-size="${l.size}" fill="${a.textColor}"${l.soft?' fill-opacity=".72"':""} stroke="none">${l.soft?escapeXml(l.text):richText(l.text)}</text>`).join("");
  return `<g data-shape="${escapeXml(s.id)}" transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><g color="${a.stroke}" stroke="${a.stroke}" stroke-width="${a.strokeWidth}"${dashes(a.lineType,a.strokeWidth)} fill="${a.fill}"${turn}>${body}</g>${marks}${text}</g>`;
 };
 const behind=backParts(seen),lines=d.connectors.filter(w=>ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)),upper=new Set(lines.filter(w=>overParts(d,w))),under=lines.filter(w=>!upper.has(w));
 return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${seen.filter(s=>behind.has(s.id)).map(part).join("")}${under.map(wire).join("")}${knots.filter(j=>!j.node).map(j=>`<circle data-joint="" cx="${+j.x.toFixed(3)}" cy="${+j.y.toFixed(3)}" r="${j.r}" fill="${j.color}" stroke="none" opacity="${j.opacity}"/>`).join("")}${seen.filter(s=>!behind.has(s.id)).map(part).join("")}${[...upper].map(wire).join("")}${d.connectors.filter(w=>w.label&&ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)).map(written).join("")}</g>`;
}
/** A finished picture: the given area, or everything with a small margin. */
export function exportSvg(d:Drawing,area:Box,background?:string,widthMm?:number,behind?:Drawing):string{
 const {x,y,width:w,height:h}=area;if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)throw Error("Invalid canvas");const r=(v:number)=>+v.toFixed(2);
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(x)} ${r(y)} ${r(w)} ${r(h)}" ${widthMm?`width="${widthMm}mm" height="${+(widthMm*h/w).toFixed(3)}mm"`:`width="${r(w)}" height="${r(h)}"`}>${background?`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${background}"/>`:""}${behind?drawingMarkup(behind):""}${drawingMarkup(d)}</svg>`;
}
