/** Where free lines meet the outline of a part: there they end flush, instead of a round end reaching into the part. */
import {type Drawing,type Shape,shapePorts,transformPoint} from "./drawing";
import {glyphRuns,pointAt} from "./contours";
type Point={x:number;y:number};
interface Outline{readonly id:string;readonly lines:readonly (readonly Point[])[];readonly left:number;readonly right:number;readonly top:number;readonly bottom:number}
const NEAR=.75,BOXES=new Set(["block","rectangle","image"]);
const box=(x:number,y:number,w:number,h:number):Point[]=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h},{x,y}];
const oval=(x:number,y:number,w:number,h:number):Point[]=>Array.from({length:49},(_,i)=>{const t=i*Math.PI/24;return {x:x+w/2*(1+Math.cos(t)),y:y+h/2*(1+Math.sin(t))}});
/** True for a drawn line that starts and ends somewhere. */
export function isOpenLine(s:Shape):boolean{if(!s.glyph||s.rings||s.bare)return false;const r=glyphRuns(s.glyph),k=s.glyph[0].kind;return r.length===1&&!r[0].closed&&(k==="line"||k==="cubic")}
/** Outline of a part in its own box of 100 by 100. Of a symbol only the ports count, since wires meet it there. */
function outline(s:Shape):Point[][]{
 const out:Point[][]=shapePorts(s).map(p=>[{x:p.x*100,y:p.y*100}]);
 if(s.rings)return [...out,...s.rings.map(r=>[...r,r[0]])];if(s.bare)return out;
 if(!s.glyph)return s.kind==="ellipse"?[...out,oval(0,0,100,100)]:BOXES.has(s.kind)?[...out,box(0,0,100,100)]:out;
 for(const r of glyphRuns(s.glyph)){
  const part=s.glyph.slice(r.first,r.first+r.count),p=part[0];
  if(p.kind==="rect")out.push(box(p.x,p.y,p.width,p.height));else if(p.kind==="ellipse")out.push(oval(p.x,p.y,p.width,p.height));
  else if(r.closed)out.push(part.flatMap((q,i)=>{if(q.kind!=="line"&&q.kind!=="cubic")return [];const a={x:q.x1,y:q.y1},b={x:q.x2,y:q.y2},first=i?[]:[a];if(q.kind==="line")return [...first,b];const seg={a,b,c:[{x:q.cx1,y:q.cy1},{x:q.cx2,y:q.cy2}] as const};return [...first,...Array.from({length:12},(_,k)=>pointAt(seg,(k+1)/12))]}));
 }return out;
}
/** Tells whether a place on the page lies on the outline of a visible part. */
export function outlineAt(d:Drawing):(p:Point)=>boolean{
 let all:Outline[]|undefined;
 const make=()=>d.shapes.filter(s=>!s.hidden&&s.kind!=="annotation"&&!isOpenLine(s)).map((s):Outline=>{
  const lines=outline(s).map(l=>l.map(p=>transformPoint(s,p.x*s.width/100,p.y*s.height/100)));let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const l of lines)for(const p of l){left=Math.min(left,p.x);right=Math.max(right,p.x);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)}
  return {id:s.id,lines,left:left-NEAR,right:right+NEAR,top:top-NEAR,bottom:bottom+NEAR};
 });
 const off=(p:Point,a:Point,b:Point)=>{const x=b.x-a.x,y=b.y-a.y,l=x*x+y*y,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/l)):0;return Math.hypot(p.x-a.x-x*t,p.y-a.y-y*t)};
 return p=>(all??=make()).some(o=>p.x>=o.left&&p.x<=o.right&&p.y>=o.top&&p.y<=o.bottom&&o.lines.some(l=>l.length===1?off(p,l[0],l[0])<NEAR:l.some((q,i)=>i>0&&off(p,l[i-1],q)<NEAR)));
}
