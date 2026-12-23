import { Drawing, SymbolKind, wirePoints, connectorPath, defaultStyle, drawingFontStack, validateStyle, validateWireStyle, validateGlyph, vectorNodes, type Shape } from "./drawing";
const glyphs: Record<SymbolKind,string> = {
 amplifier:'<path d="M0 50H15V10L85 50L15 90V50 M85 50H100"/>',
 attenuator:'<rect x="10" y="10" width="80" height="80"/><path d="M0 50H10 M90 50H100 M25 75L75 25 M55 25H75V45"/>',
 filter:'<rect x="10" y="10" width="80" height="80"/><path d="M0 50H10 M90 50H100 M20 50Q30 15 40 50T60 50T80 50"/>',
 coupler:'<rect x="10" y="5" width="80" height="90"/><path d="M0 25H100 M0 75H100 M35 25L65 75" stroke-dasharray="4 3"/>',
 splitter:'<path d="M0 50H35L75 25H100 M35 50L75 75H100"/>',
 mixer:'<circle cx="50" cy="50" r="35"/><path d="M0 50H15 M85 50H100 M50 85V100 M30 30L70 70 M70 30L30 70"/>',
 switch:'<path d="M0 50H25L75 25H100 M75 75H100"/><circle cx="25" cy="50" r="3"/>',
 vna:'<rect x="5" y="5" width="90" height="80" rx="3"/><rect x="12" y="15" width="55" height="45"/><path d="M20 50L30 30L45 45L60 25 M25 85V100 M75 85V100"/><circle cx="80" cy="30" r="5"/>',
 source:'<circle cx="50" cy="50" r="35"/><path d="M85 50H100 M25 50Q37.5 15 50 50T75 50"/>',
 load:'<path d="M0 50H20L30 30L40 70L50 30L60 70L70 30L80 50H90 M90 30V70"/>',
 block:'<rect x="10" y="5" width="80" height="90"/><path d="M0 50H10 M90 50H100"/>',
 rectangle:'<rect x="0" y="0" width="100" height="100"/>',
 ellipse:'<ellipse cx="50" cy="50" rx="50" ry="50"/>',
 annotation:''
};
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
 const shapes=d.shapes.filter(s=>!s.hidden).map(s=>{const a=validateStyle(s.style??defaultStyle);const dash=a.lineType==="dash"?"8 5":a.lineType==="dot"?"2 4":"none";return `<g transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><g transform="translate(${s.width/2} ${s.height/2}) rotate(${s.rotation??0}) scale(${s.flipX?-1:1} ${s.flipY?-1:1}) translate(${-s.width/2} ${-s.height/2})"><svg stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-dasharray="${dash}" fill="${a.fill}" width="${s.width}" height="${s.height}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${(s.rings?'<path data-compound-polygon="" fill-rule="evenodd" d="'+s.rings.map(r=>'M'+r.map(p=>p.x+' '+p.y).join(' L')+' Z').join(' ')+'"/>':s.glyph===undefined?glyphs[s.kind]:closedVectorFill(s,a.fill)+customGlyph(s.glyph)).replace(/<(path|rect|circle|ellipse) /g,'<$1 vector-effect="non-scaling-stroke" ')}</svg></g><text x="${a.textAlign==="left"?0:a.textAlign==="right"?s.width:s.width/2}" y="${s.kind==="annotation"||s.kind==="block"||s.kind==="rectangle"||s.kind==="ellipse"?s.height/2:s.height+16}"${["annotation","block","rectangle","ellipse"].includes(s.kind)?' dominant-baseline="central"':""} text-anchor="${a.textAlign==="left"?"start":a.textAlign==="right"?"end":"middle"}" font-family="${drawingFontStack(a.fontFamily??"sans-serif")}" fill="${a.textColor}" font-size="${a.fontSize}" stroke="none">${escapeXml(s.label)}</text></g>`;}).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="none" stroke="#243247" stroke-width="2" font-family="sans-serif" font-size="12">${wires}${shapes}</g></svg>`;
}
