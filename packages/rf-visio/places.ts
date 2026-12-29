/** Where a wire can hold on to a thing. Parts have ports. A drawn shape or a picture has the middles of its sides, where its outline is, and an open line its two ends. */
import {type Drawing,type Endpoint,type Port,type Shape,SIDE_PORTS,portPosition,shapePorts} from "./drawing";
import {glyphRuns,pointAt} from "./contours";
type P={x:number;y:number};
const ALL=['side-w','side-e','side-n','side-s'],UP=['side-n','side-s'],OF:Partial<Record<Shape['kind'],readonly string[]>>={rectangle:ALL,ellipse:ALL,roundbox:ALL,rhombus:ALL,hexagon:ALL,image:ALL,triangle:UP,trapezoid:UP,semicircle:UP,blockarrow:['side-w','side-e'],quartercircle:['side-w','side-s'],arc:['side-sw','side-se']};
const near=(a:P,b:P)=>Math.abs(a.x-b.x)<.6&&Math.abs(a.y-b.y)<.6;
/** The lines of a shape made of strokes, in its box of 100 by 100, and the ends of the open ones. */
function strokes(s:Shape):{lines:P[][];ends:P[]}{
 const lines:P[][]=(s.rings??[]).map(r=>[...r,r[0]]),ends:P[]=[];
 for(const g of s.glyph??[]){if(g.kind==='line')lines.push([{x:g.x1,y:g.y1},{x:g.x2,y:g.y2}]);
  else if(g.kind==='cubic')lines.push(Array.from({length:13},(_,i)=>pointAt({a:{x:g.x1,y:g.y1},b:{x:g.x2,y:g.y2},c:[{x:g.cx1,y:g.cy1},{x:g.cx2,y:g.cy2}]},i/12)));
  else if(g.kind==='rect')lines.push([{x:g.x,y:g.y},{x:g.x+g.width,y:g.y},{x:g.x+g.width,y:g.y+g.height},{x:g.x,y:g.y+g.height},{x:g.x,y:g.y}]);
  else lines.push(Array.from({length:41},(_,i)=>({x:g.x+g.width/2*(1+Math.cos(i*Math.PI/20)),y:g.y+g.height/2*(1+Math.sin(i*Math.PI/20))})))}
 if(s.glyph)for(const r of glyphRuns(s.glyph)){const a=s.glyph[r.first],b=s.glyph[r.first+r.count-1];if(!r.closed&&(a.kind==='line'||a.kind==='cubic')&&(b.kind==='line'||b.kind==='cubic'))ends.push({x:a.x1,y:a.y1},{x:b.x2,y:b.y2})}
 return {lines,ends};
}
const off=(p:P,a:P,b:P)=>{const x=b.x-a.x,y=b.y-a.y,l=x*x+y*y,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/l)):0;return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y)};
const known=new WeakMap<Shape,readonly Port[]>();
export function places(s:Shape):readonly Port[]{
 const own=shapePorts(s);if(own.length||s.bare||s.kind==='annotation'||s.kind==='node')return own;let out=known.get(s);if(out)return out;
 if(!s.glyph&&!s.rings){const ids=OF[s.kind]??(s.kind==='block'?ALL:[]);out=SIDE_PORTS.filter(p=>ids.includes(p.id))}
 else{const {lines,ends}=strokes(s);out=SIDE_PORTS.filter(p=>{const q={x:p.x*100,y:p.y*100},corner=p.id.length===7;return ends.some(e=>near(e,q))||!corner&&!ends.length&&lines.some(l=>l.some((b,i)=>i>0&&off(q,l[i-1],b)<1.5))})}
 known.set(s,out);return out;
}
export const isDrawn=(s:Shape)=>!shapePorts(s).length;
/** The nearest place within reach. */
export function nearestPlace(d:Drawing,p:P,reach:number,not?:Endpoint,skip?:(s:Shape)=>boolean):Endpoint|undefined{
 let best:Endpoint|undefined,least=reach;
 for(const s of d.shapes){if(s.hidden||s.locked||skip?.(s))continue;for(const q of places(s)){if(not?.shapeId===s.id&&not.portId===q.id)continue;const e={shapeId:s.id,portId:q.id},c=portPosition(d,e),far=Math.hypot(c.x-p.x,c.y-p.y);if(far<=least){least=far;best=e}}}
 return best;
}
