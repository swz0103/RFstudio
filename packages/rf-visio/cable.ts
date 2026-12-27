/** Cables: connectors that look like the thing itself, with a plug at both ends. They hold on to any port, or lie in the open. */
import {type CableKind,type Connector,type Drawing,type WireStyle,defaultWireStyle,validateWireStyle} from './drawing';
import {blend} from './symbol-art';
type P={x:number;y:number};
export const CABLE_NAMES:Readonly<Record<CableKind,string>>={coax:'同軸纜線',power:'電源線'};
/** Words the library finds them by. */
export const CABLE_WORDS:Readonly<Record<CableKind,string>>={coax:'cable coax sma 纜線 同軸 射頻線 rf',power:'cable power dc banana 纜線 電源線 直流 偏壓'};
export const CABLE_STYLE:Readonly<Record<CableKind,Readonly<WireStyle>>>={coax:{...defaultWireStyle,stroke:'#2b3440',strokeWidth:6,cornerRadius:16},power:{...defaultWireStyle,stroke:'#171c21',strokeWidth:3,cornerRadius:10}};
/** The connector as this cable, or as an ordinary line again. */
export function asCable(w:Connector,kind:CableKind|'',plain:WireStyle):Connector{
 const {cable:old,bends,path,autoRouteClearance:_c,autoRouteAvoidWires:_a,...rest}=w;if(!kind)return {...rest,...(path?{path}:{}),...(bends?{bends}:{}),style:{...plain}};
 return {...rest,...(old?{...(path?{path}:{}),...(bends?{bends}:{})}:{path:'curved' as const}),cable:kind,style:{...CABLE_STYLE[kind]}};
}
const f=(v:number)=>String(+v.toFixed(2));
/** A plug whose tip is at `at`; `way` points along the cable, away from the tip. */
function plug(kind:CableKind,at:P,way:P,s:WireStyle,k:number):string{
 const to=(u:number,v:number)=>f(at.x+way.x*u*k-way.y*v*k)+' '+f(at.y+way.y*u*k+way.x*v*k),box=(a:number,b:number,h:number,fill:string,thin=1)=>`<path d="M${to(a,-h)}L${to(b,-h)}L${to(b,h)}L${to(a,h)}Z" fill="${fill}" stroke-width="${f(thin)}"/>`,light=blend('#ffffff',s.stroke,.1),grey=blend('#ffffff',s.stroke,.3);
 return kind==='coax'?box(9,16,3.8,grey)+box(0,9,5.6,light)+`<path fill="none" d="M${to(0,-1.9)}L${to(9,-1.9)}M${to(0,1.9)}L${to(9,1.9)}" stroke-width=".8"/>`:box(0,4,1.7,light)+box(4,15,3.2,s.stroke)+`<path fill="none" stroke="${grey}" d="M${to(7,-2)}L${to(7,2)}M${to(10,-2)}L${to(10,2)}" stroke-width=".8"/>`;
}
/** The drawn cable; `ends` are its two ends with the place the line goes to from there. */
export function cableMarkup(kind:CableKind,style:WireStyle,d:string,ends:readonly (readonly [P,P])[]):string{
 const s=validateWireStyle(style),length=Math.hypot(ends[0]![0].x-ends[1]![0].x,ends[0]![0].y-ends[1]![0].y),k=Math.max(.2,Math.min(s.strokeWidth/CABLE_STYLE[kind].strokeWidth,length/40));
 const plugs=ends.map(([a,b])=>{const n=Math.hypot(b.x-a.x,b.y-a.y);return n>.01?plug(kind,a,{x:(b.x-a.x)/n,y:(b.y-a.y)/n},s,k):''}).join('');
 return `<path fill="none" d="${d}"/>`+(s.strokeWidth>=2?`<path fill="none" stroke="${blend(s.stroke,'#ffffff',.3)}" stroke-width="${f(s.strokeWidth*.22)}" d="${d}"/>`:'')+plugs;
}
/** Is this cable held by nothing at either end? Then it can be taken as a whole. */
export const looseEnds=(d:Drawing,w:Connector):string[]|undefined=>{const ids=[w.from.shapeId,w.to.shapeId];return ids.every(id=>{const s=d.shapes.find(q=>q.id===id);return !!s&&s.kind==='node'&&!!s.bare&&d.connectors.filter(q=>q.from.shapeId===id||q.to.shapeId===id).length===1})?ids:undefined};
/** The whole cable somewhere else. */
export function moveCable(d:Drawing,w:Connector,by:P):Drawing{const ids=looseEnds(d,w);if(!ids)return d;return {...d,shapes:d.shapes.map(s=>ids.includes(s.id)?{...s,x:s.x+by.x,y:s.y+by.y}:s),connectors:d.connectors.map(q=>q.id===w.id&&q.bends?{...q,bends:q.bends.map(b=>({x:b.x+by.x,y:b.y+by.y}))}:q)}}
