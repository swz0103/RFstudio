import { type Drawing, type Connector, wirePoints, shapeBounds, shapePorts, transformPoint, defaultWireStyle, connectorPath, defaultStyle, drawingFontStack, validateStyle, validateWireStyle, validateGlyph, vectorNodes, type Shape } from "./drawing";
import { spec } from "./symbols";
import { paramText } from "./text";
function customGlyph(value:unknown):string{
 return validateGlyph(value).map(p=>{
  const a=p.style,attrs=a?` stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-dasharray="${a.lineType==="dash"?"8 5":a.lineType==="dot"?"2 4":"none"}" opacity="${a.opacity}"`:"";
  const fill=a?` fill="${a.fill}"`:"";
  return p.kind==="line"?`<path d="M${p.x1} ${p.y1} L${p.x2} ${p.y2}" fill="none"${attrs}/>`:p.kind==="cubic"?`<path d="M${p.x1} ${p.y1} C${p.cx1} ${p.cy1} ${p.cx2} ${p.cy2} ${p.x2} ${p.y2}" fill="none"${attrs}/>`:p.kind==="rect"?`<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"${attrs}${fill}/>`:`<ellipse cx="${p.x+p.width/2}" cy="${p.y+p.height/2}" rx="${p.width/2}" ry="${p.height/2}"${attrs}${fill}/>`;
 }).join("");
}
/** Fill the continuous closed contour once, then draw its original
 * individual strokes unchanged. Never fill separate open Bézier segments. */
function closedVectorFill(s:Shape,fill:string):string{
 if(fill==='none')return '';
 const v=vectorNodes(s);if(!v?.closed||!v.points.length)return '';
 const p=v.points;let d='M'+p[0].x+' '+p[0].y;
 if(v.cubic){for(let i=1;i<p.length;i+=3)d+=' C'+p.slice(i,i+3).map(q=>q.x+' '+q.y).join(' ');}
 else for(const q of p.slice(1))d+=' L'+q.x+' '+q.y;
 return `<path data-vector-fill="" d="${d} Z" fill="${fill}" fill-rule="evenodd" stroke="none"/>`;
}
function escapeXml(s:string):string {return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c] ?? c));}
export function renderSvg(d:Drawing,width=1000,height=700):string {
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0) throw new Error("Invalid canvas");
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 const wires=d.connectors.filter(c=>visible.has(c.from.shapeId)&&visible.has(c.to.shapeId)).map(c=>{
  const route=wirePoints(d,c),path=connectorPath(d,c);
  if(!c.style)return `<path d="${path}"/>`;
  const s=validateWireStyle(c.style),dash=s.lineType==="dash"?"8 5":s.lineType==="dot"?"2 4":"none";
  const points=route.filter((p,i,all)=>i===0||p.x!==all[i-1].x||p.y!==all[i-1].y);
  const arrow=(p:typeof route[number],q:typeof route[number])=>{const angle=Math.atan2(p.y-q.y,p.x-q.x)*180/Math.PI;return `<path transform="translate(${p.x} ${p.y}) rotate(${angle})" d="M0 0 L-8 -4 L-8 4 Z" fill="${s.stroke}" stroke="none"/>`;};
  return `<g opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"><path stroke-dasharray="${dash}" d="${path}"/>${points.length>1&&s.startArrow?arrow(points[0],points[1]):""}${points.length>1&&s.endArrow?arrow(points[points.length-1],points[points.length-2]):""}</g>`;
 }).join("");
 const shapes=d.shapes.filter(s=>!s.hidden).map(s=>{const a=validateStyle(s.style??defaultStyle);const dash=a.lineType==="dash"?"8 5":a.lineType==="dot"?"2 4":"none";return `<g transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><g transform="translate(${s.width/2} ${s.height/2}) rotate(${s.rotation??0}) scale(${s.flipX?-1:1} ${s.flipY?-1:1}) translate(${-s.width/2} ${-s.height/2})"><svg stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-dasharray="${dash}" fill="${a.fill}" width="${s.width}" height="${s.height}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${(s.rings?'<path data-compound-polygon="" fill-rule="evenodd" d="'+s.rings.map(r=>'M'+r.map(p=>p.x+' '+p.y).join(' L')+' Z').join(' ')+'"/>':s.glyph===undefined?spec(s.kind).glyph:closedVectorFill(s,a.fill)+customGlyph(s.glyph)).replace(/<(path|rect|circle|ellipse) /g,'<$1 vector-effect="non-scaling-stroke" ')}</svg></g><text x="${a.textAlign==="left"?0:a.textAlign==="right"?s.width:s.width/2}" y="${s.kind==="annotation"||s.kind==="block"||s.kind==="rectangle"||s.kind==="ellipse"?s.height/2:s.height+16}"${["annotation","block","rectangle","ellipse"].includes(s.kind)?' dominant-baseline="central"':""} text-anchor="${a.textAlign==="left"?"start":a.textAlign==="right"?"end":"middle"}" font-family="${drawingFontStack(a.fontFamily??"sans-serif")}" fill="${a.textColor}" font-size="${a.fontSize}" stroke="none">${escapeXml(s.label)}</text></g>`;}).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="none" stroke="#243247" stroke-width="2" font-family="sans-serif" font-size="12">${wires}${shapes}</g></svg>`;
}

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
 const a=s.style??defaultStyle,b=shapeBounds(s),size=a.fontSize,small=Math.max(6,size-2),text=s.label?s.label.split("\n"):[],info=s.params?.hidden?[]:pairs(paramText(s.params)),step=size*1.3,inside=INSIDE.has(s.kind)&&!s.glyph&&!s.rings;
 const ends=shapePorts(s).map(p=>transformPoint(s,p.x*s.width,p.y*s.height)),middle=(v:number,from:number,size:number)=>v>from+1&&v<from+size-1,down=ends.some(c=>Math.abs(c.y-b.y-b.height)<1e-6&&middle(c.x,b.x,b.width)),up=ends.some(c=>Math.abs(c.y-b.y)<1e-6&&middle(c.x,b.x,b.width)),beside=!inside&&down&&up&&!ends.some(c=>Math.abs(c.x-b.x-b.width)<1e-6);
 const anchor=beside||a.textAlign==="left"?"start" as const:a.textAlign==="right"?"end" as const:"middle" as const;
 const x=beside?b.x+b.width+8:anchor==="start"?b.x:anchor==="end"?b.x+b.width:b.x+b.width/2,tall=text.length*step+info.length*small*1.35;
 let y=inside||beside?b.y+(b.height-tall)/2:down?b.y-6-tall:b.y+b.height+4;const top=y;
 const lines:{text:string;x:number;y:number;size:number;soft:boolean}[]=[],pad=inside&&anchor!=="middle"?anchor==="start"?8:-8:0;for(const t of text){lines.push({text:t,x:x+pad,y:y+size,size,soft:false});y+=step}
 for(const t of info){lines.push({text:t,x:x+pad,y:y+small,size:small,soft:true});y+=small*1.3}
 const wide=Math.max(24,...lines.map(l=>textWidth(l.text,l.size)));
 return {lines,anchor,box:{x:anchor==="start"?x+pad:anchor==="end"?x+pad-wide:x-wide/2,y:top,width:wide,height:Math.max(tall,step)}};
}
/** Close enough to place and pick text without a browser: full-width characters are one em, others about half. */
export const textWidth=(t:string,size:number)=>[...t].reduce((n,c)=>n+(/[\u2e80-\uffef]/.test(c)?1:/[A-Z0-9mwMW@%]/.test(c)?.64:.52),0)*size;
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
 const seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id)),wires=d.connectors.filter(w=>seen.has(w.from.shapeId)&&seen.has(w.to.shapeId)&&(w.style?.opacity??1)>0),out=new Map<string,{segment:number;x:number}[]>();
 const paths=wires.map(w=>wirePoints(d,w)),upright=paths.flatMap((p,wire)=>p.slice(1).flatMap((b,i)=>b.x===p[i].x&&b.y!==p[i].y?[{wire,x:b.x,top:Math.min(b.y,p[i].y),bottom:Math.max(b.y,p[i].y)}]:[])).sort((a,b)=>a.x-b.x);
 if(!upright.length)return out;
 wires.forEach((w,k)=>{const hits:{segment:number;x:number}[]=[];
  for(let i=1;i<paths[k].length;i++){const a=paths[k][i-1],b=paths[k][i];if(a.y!==b.y||a.x===b.x)continue;const lo=Math.min(a.x,b.x)+HOP+1,hi=Math.max(a.x,b.x)-HOP-1;let last=-Infinity;
   for(const v of upright){if(v.x<lo||v.x>hi||v.wire===k||a.y<=v.top+1||a.y>=v.bottom-1||v.x-last<HOP*2+1||joined(w,wires[v.wire]))continue;hits.push({segment:i,x:v.x});last=v.x}}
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
const dash=(t:string,w:number)=>t==="dash"?` stroke-dasharray="${w*4} ${w*3}"`:t==="dot"?` stroke-dasharray="0 ${w*3}" stroke-linecap="round"`:"";
export const wireRadius=(w:Connector)=>w.style?.cornerRadius??0;
/** Everything the drawing shows, with its frame. Used for text and thin lines at the edge as well. */
export function drawingBox(d:Drawing,margin=0):Box|undefined{
 const seen=d.shapes.filter(s=>!s.hidden),ids=new Set(seen.map(s=>s.id)),boxes:Box[]=seen.flatMap(s=>{const c=caption(s);return [shapeBounds(s),...(c.lines.length?[c.box]:[])]});
 for(const w of d.connectors)if(ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)){const p=wirePoints(d,w);boxes.push(...p.map(q=>({...q,width:0,height:0})));if(w.label){const at=wireLabelPlace(p),size=wireText(w),n=textWidth(w.label,size);boxes.push(at.level?{x:at.x-n/2,y:at.y-size-7,width:n,height:size}:{x:at.x+8,y:at.y-size/2,width:n,height:size})}}
 if(!boxes.length)return undefined;
 const x=Math.min(...boxes.map(b=>b.x))-margin,y=Math.min(...boxes.map(b=>b.y))-margin;return {x,y,width:Math.max(1,Math.max(...boxes.map(b=>b.x+b.width))+margin-x),height:Math.max(1,Math.max(...boxes.map(b=>b.y+b.height))+margin-y)};
}
export const wireText=(w:Connector)=>Math.max(10,Math.min(18,11+(w.style?.strokeWidth??2)/2));
/** The inside of the drawing, without its outer element: parts drawn at their true size, ready for any view. */
export function drawingMarkup(d:Drawing,hops=true,picture:(data:string)=>string=v=>v):string{
 const seen=d.shapes.filter(s=>!s.hidden),ids=new Set(seen.map(s=>s.id)),over=hops?wireHops(d):undefined;
 const wire=(w:Connector)=>{
  const s=validateWireStyle(w.style??defaultWireStyle),route=wirePoints(d,w),p=route.filter((q,i)=>!i||q.x!==route[i-1].x||q.y!==route[i-1].y),size=4+s.strokeWidth*2;
  const head=(a:Point,b:Point)=>{const t=Math.atan2(a.y-b.y,a.x-b.x)*180/Math.PI;return `<path transform="translate(${a.x} ${a.y}) rotate(${+t.toFixed(3)})" d="M0 0L${-size*1.3} ${-size/2}L${-size*1.3} ${size/2}Z" fill="${s.stroke}" stroke="none"/>`};
  return `<g data-wire="${escapeXml(w.id)}" opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"><path fill="none"${dash(s.lineType,s.strokeWidth)} d="${wireOutline(route,wireRadius(w),over?.get(w.id))}"/>${p.length>1&&s.startArrow?head(p[0],p[1]):""}${p.length>1&&s.endArrow?head(p[p.length-1],p[p.length-2]):""}</g>`;
 };
 const written=(w:Connector)=>{const s=validateWireStyle(w.style??defaultWireStyle),route=wirePoints(d,w);const at=wireLabelPlace(route),n=wireText(w);return `<text data-wire-text="${escapeXml(w.id)}" x="${at.level?at.x:at.x+8}" y="${at.level?at.y-7:at.y+n*.35}" text-anchor="${at.level?"middle":"start"}" font-family="${drawingFontStack("inter")}" font-size="${n}" fill="${s.stroke}" stroke="#ffffff" stroke-width="4" paint-order="stroke" stroke-linejoin="round" opacity="${s.opacity}">${escapeXml(w.label??"")}</text>`};
 const part=(s:Shape)=>{
  const a=validateStyle(s.style??defaultStyle),c=spec(s.kind),sx=s.width/100,sy=s.height/100,mid=`${s.width/2} ${s.height/2}`,font=drawingFontStack(a.fontFamily??"sans-serif");
  const body=s.kind==="image"?(s.image?`<image width="${s.width}" height="${s.height}" preserveAspectRatio="none" href="${picture(s.image)}"/>`:`<rect width="${s.width}" height="${s.height}"/>`):stretchGlyph(s.rings?`<path fill-rule="evenodd" d="${s.rings.map(r=>"M"+r.map(p=>p.x+" "+p.y).join("L")+"Z").join("")}"/>`:s.glyph?closedVectorFill(s,a.fill)+customGlyph(s.glyph):c.glyph,sx,sy);
  const turn=s.rotation||s.flipX||s.flipY?` transform="translate(${mid}) rotate(${s.rotation??0}) scale(${s.flipX?-1:1} ${s.flipY?-1:1}) translate(${-s.width/2} ${-s.height/2})"`:"";
  const marks=s.glyph||s.rings?"":(c.marks??[]).map(m=>{const q=transformPoint(s,m.x*sx,m.y*sy),n=m.size*Math.min(sx,sy)*(m.size>28?.9:1);return `<text x="${+(q.x-s.x).toFixed(2)}" y="${+(q.y-s.y+n*.36).toFixed(2)}" text-anchor="middle" font-family="${drawingFontStack("inter")}" font-weight="600" font-size="${+n.toFixed(2)}" fill="${a.stroke}" stroke="none">${escapeXml(m.text)}</text>`}).join("");
  const words=caption(s),text=words.lines.map(l=>`<text x="${+(l.x-s.x).toFixed(2)}" y="${+(l.y-s.y).toFixed(2)}" text-anchor="${words.anchor}" font-family="${font}" font-size="${l.size}" fill="${a.textColor}"${l.soft?' fill-opacity=".72"':""} stroke="none">${escapeXml(l.text)}</text>`).join("");
  return `<g data-shape="${escapeXml(s.id)}" transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><g color="${a.stroke}" stroke="${a.stroke}" stroke-width="${a.strokeWidth}"${dash(a.lineType,a.strokeWidth)} fill="${a.fill}"${turn}>${body}</g>${marks}${text}</g>`;
 };
 // A filled frame or picture behind parts must not cover the wires between them.
 const behind=new Set(seen.filter((s,i)=>!shapePorts(s).length&&seen.some((o,j)=>j>i&&shapePorts(o).length&&o.x<s.x+s.width&&s.x<o.x+o.width&&o.y<s.y+s.height&&s.y<o.y+o.height)).map(s=>s.id));
 return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${seen.filter(s=>behind.has(s.id)).map(part).join("")}${d.connectors.filter(w=>ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)).map(wire).join("")}${seen.filter(s=>!behind.has(s.id)).map(part).join("")}${d.connectors.filter(w=>w.label&&ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)).map(written).join("")}</g>`;
}
/** A finished picture: the given area, or everything with a small margin. */
export function exportSvg(d:Drawing,area:Box,background?:string,widthMm?:number):string{
 const {x,y,width:w,height:h}=area;if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)throw Error("Invalid canvas");const r=(v:number)=>+v.toFixed(2);
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(x)} ${r(y)} ${r(w)} ${r(h)}" ${widthMm?`width="${widthMm}mm" height="${+(widthMm*h/w).toFixed(3)}mm"`:`width="${r(w)}" height="${r(h)}"`}>${background?`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${background}"/>`:""}${drawingMarkup(d)}</svg>`;
}
