import { Drawing, SymbolKind, portPosition, defaultStyle, validateStyle, validateWireStyle } from "./drawing";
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
 load:'<path d="M0 50H20L30 30L40 70L50 30L60 70L70 30L80 50H90 M90 30V70"/>'
};
function escapeXml(s:string):string {return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c] ?? c));}
export function renderSvg(d:Drawing,width=1000,height=700):string {
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0) throw new Error("Invalid canvas");
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 const wires=d.connectors.filter(c=>visible.has(c.from.shapeId)&&visible.has(c.to.shapeId)).map(c=>{
  const a=portPosition(d,c.from),b=portPosition(d,c.to),mid=(a.x+b.x)/2;
  if(!c.style)return `<path d="M${a.x} ${a.y} H${mid} V${b.y} H${b.x}"/>`;
  const s=validateWireStyle(c.style),dash=s.lineType==="dash"?"8 5":s.lineType==="dot"?"2 4":"none";
  const points=[a,{x:mid,y:a.y},{x:mid,y:b.y},b].filter((p,i,all)=>i===0||p.x!==all[i-1].x||p.y!==all[i-1].y);
  const arrow=(p:typeof a,q:typeof a)=>{const angle=Math.atan2(p.y-q.y,p.x-q.x)*180/Math.PI;return `<path transform="translate(${p.x} ${p.y}) rotate(${angle})" d="M0 0 L-8 -4 L-8 4 Z" fill="${s.stroke}" stroke="none"/>`;};
  return `<g opacity="${s.opacity}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"><path stroke-dasharray="${dash}" d="M${a.x} ${a.y} H${mid} V${b.y} H${b.x}"/>${points.length>1&&s.startArrow?arrow(points[0],points[1]):""}${points.length>1&&s.endArrow?arrow(points[points.length-1],points[points.length-2]):""}</g>`;
 }).join("");
 const shapes=d.shapes.filter(s=>!s.hidden).map(s=>{const a=validateStyle(s.style??defaultStyle);const dash=a.lineType==="dash"?"8 5":a.lineType==="dot"?"2 4":"none";return `<g transform="translate(${s.x} ${s.y})" opacity="${a.opacity}"><g transform="translate(${s.width/2} ${s.height/2}) rotate(${s.rotation??0}) scale(${s.flipX?-1:1} ${s.flipY?-1:1}) translate(${-s.width/2} ${-s.height/2})"><svg stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-dasharray="${dash}" fill="${a.fill}" width="${s.width}" height="${s.height}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${glyphs[s.kind].replace(/<(path|rect|circle) /g,'<$1 vector-effect="non-scaling-stroke" ')}</svg></g><text x="${a.textAlign==="left"?0:a.textAlign==="right"?s.width:s.width/2}" y="${s.height+16}" text-anchor="${a.textAlign==="left"?"start":a.textAlign==="right"?"end":"middle"}" font-family="${a.fontFamily??"sans-serif"}" fill="${a.textColor}" font-size="${a.fontSize}" stroke="none">${escapeXml(s.label)}</text></g>`;}).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="none" stroke="#243247" stroke-width="2" font-family="sans-serif" font-size="12">${wires}${shapes}</g></svg>`;
}
