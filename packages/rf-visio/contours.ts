import {type GlyphPrimitive,type GlyphStyle,type Shape,defaultStyle,transformPoint} from './drawing';
import {spec} from './symbols';
import {painted} from './symbol-art';
/** Every drawn part as lines and curves, whatever it is stored as. Used to pick, take apart and cut shapes. */
export interface P{readonly x:number;readonly y:number}
export interface Seg{readonly a:P;readonly b:P;/** Control points; a straight line has none. */readonly c?:readonly [P,P]}
export interface Contour{readonly segs:readonly Seg[];readonly closed:boolean;/** `part` takes the fill of the shape, `ink` its line colour. */readonly fill:'part'|'ink'|'none';readonly line:boolean;readonly style?:GlyphStyle|undefined}
const same=(a:P,b:P,e=1e-9)=>Math.abs(a.x-b.x)<=e&&Math.abs(a.y-b.y)<=e;
export const between=(a:P,b:P,t:number):P=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
export function pointAt(s:Seg,t:number):P{if(!s.c)return between(s.a,s.b,t);const u=1-t,[c,d]=s.c;return {x:u*u*u*s.a.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*s.b.x,y:u*u*u*s.a.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*s.b.y}}
export function slopeAt(s:Seg,t:number):P{if(!s.c)return {x:s.b.x-s.a.x,y:s.b.y-s.a.y};const u=1-t,[c,d]=s.c,f=(a:number,b:number,e:number,g:number)=>3*(u*u*(b-a)+2*u*t*(e-b)+t*t*(g-e));return {x:f(s.a.x,c.x,d.x,s.b.x),y:f(s.a.y,c.y,d.y,s.b.y)}}
/** The piece of a line or curve between two of its places. */
export function piece(s:Seg,from:number,to:number):Seg{
 if(!s.c)return {a:between(s.a,s.b,from),b:between(s.a,s.b,to)};const a=pointAt(s,from),b=pointAt(s,to),k=(to-from)/3,u=slopeAt(s,from),v=slopeAt(s,to);
 return {a,b,c:[{x:a.x+u.x*k,y:a.y+u.y*k},{x:b.x-v.x*k,y:b.y-v.y*k}]};
}
export const reversed=(s:Seg):Seg=>({a:s.b,b:s.a,...(s.c?{c:[s.c[1],s.c[0]] as const}:{})});
export function ellipse(cx:number,cy:number,rx:number,ry:number):Seg[]{
 const k=.5522847498,p=(x:number,y:number):P=>({x:cx+x*rx,y:cy+y*ry}),q=(a:P,c:P,d:P,b:P):Seg=>({a,b,c:[c,d]});
 return [q(p(1,0),p(1,k),p(k,1),p(0,1)),q(p(0,1),p(-k,1),p(-1,k),p(-1,0)),q(p(-1,0),p(-1,-k),p(-k,-1),p(0,-1)),q(p(0,-1),p(k,-1),p(1,-k),p(1,0))];
}
/** An arc written the way SVG does, as curves of at most a quarter turn. */
function arc(a:P,rx:number,ry:number,turn:number,large:boolean,sweep:boolean,b:P):Seg[]{
 if(same(a,b))return [];rx=Math.abs(rx);ry=Math.abs(ry);if(!rx||!ry)return [{a,b}];
 const f=turn*Math.PI/180,c=Math.cos(f),s=Math.sin(f),dx=(a.x-b.x)/2,dy=(a.y-b.y)/2,x=c*dx+s*dy,y=-s*dx+c*dy,grow=Math.sqrt(Math.max(1,x*x/rx/rx+y*y/ry/ry));rx*=grow;ry*=grow;
 const k=(large===sweep?-1:1)*Math.sqrt(Math.max(0,(rx*rx*ry*ry-rx*rx*y*y-ry*ry*x*x)/(rx*rx*y*y+ry*ry*x*x))),u=k*rx*y/ry,v=-k*ry*x/rx,mx=c*u-s*v+(a.x+b.x)/2,my=s*u+c*v+(a.y+b.y)/2;
 const from=Math.atan2((y-v)/ry,(x-u)/rx);let by=Math.atan2((-y-v)/ry,(-x-u)/rx)-from;if(sweep&&by<0)by+=2*Math.PI;if(!sweep&&by>0)by-=2*Math.PI;
 const n=Math.max(1,Math.ceil(Math.abs(by)/(Math.PI/2)-1e-9)),d=by/n,h=4/3*Math.tan(d/4),at=(p:number,q:number):P=>({x:mx+rx*p*c-ry*q*s,y:my+rx*p*s+ry*q*c}),out:Seg[]=[];
 for(let i=0;i<n;i++){const t=from+i*d,w=t+d,p=[Math.cos(t),Math.sin(t)],q=[Math.cos(w),Math.sin(w)];out.push({a:i?out[i-1].b:a,b:i===n-1?b:at(q[0],q[1]),c:[at(p[0]-h*p[1],p[1]+h*p[0]),at(q[0]+h*q[1],q[1]-h*q[0])]})}
 return out;
}
/** Lines and curves of an SVG path, one list for every start. */
export function readPath(d:string):{segs:Seg[];closed:boolean}[]{
 const out:{segs:Seg[];closed:boolean}[]=[];let now:P={x:0,y:0},start=now,last:P|undefined,kind='',list:{segs:Seg[];closed:boolean}|undefined;
 const add=(...s:Seg[])=>{if(!list)out.push(list={segs:[],closed:false});for(const q of s){if(!same(q.a,q.b)||q.c)list.segs.push(q);now=q.b}};
 for(const m of d.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)){
  const c=m[1],up=c.toUpperCase(),rel=c!==up,v=(m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi)??[]).map(Number),n=({M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0} as Record<string,number>)[up];
  if(up==='Z'){if(list){if(!same(now,start))list.segs.push({a:now,b:start});list.closed=true}now=start;list=undefined;last=undefined;kind='Z';continue}
  for(let i=0;i+n<=v.length;i+=n){
   const o=now,p=(k:number):P=>({x:v[i+k]+(rel?o.x:0),y:v[i+k+1]+(rel?o.y:0)});let handle:P|undefined;
   if(up==='M'&&!i){now=start=p(0);list=undefined}
   else if(up==='M'||up==='L')add({a:o,b:p(0)});
   else if(up==='H')add({a:o,b:{x:v[i]+(rel?o.x:0),y:o.y}});else if(up==='V')add({a:o,b:{x:o.x,y:v[i]+(rel?o.y:0)}});
   else if(up==='C'){handle=p(2);add({a:o,b:p(4),c:[p(0),handle]})}
   else if(up==='S'){handle=p(0);add({a:o,b:p(2),c:[last&&/[CS]/.test(kind)?{x:2*o.x-last.x,y:2*o.y-last.y}:o,handle]})}
   else if(up==='Q'||up==='T'){handle=up==='Q'?p(0):last&&/[QT]/.test(kind)?{x:2*o.x-last.x,y:2*o.y-last.y}:o;const b=p(up==='Q'?2:0);add({a:o,b,c:[between(o,handle,2/3),between(b,handle,2/3)]})}
   else if(up==='A')add(...arc(o,v[i],v[i+1],v[i+2],!!v[i+3],!!v[i+4],p(5)));
   last=handle;kind=up;
  }
 }
 return out.filter(q=>q.segs.length);
}
/** Lines and curves of a glyph that follow each other, as the runs they form. */
export function glyphRuns(glyph:readonly GlyphPrimitive[]):{first:number;count:number;closed:boolean}[]{
 const out:{first:number;count:number;closed:boolean}[]=[];
 const styled=(p:GlyphPrimitive)=>p.style?JSON.stringify(p.style):'';
 glyph.forEach((p,i)=>{const r=out[out.length-1],q=glyph[i-1];if(p.kind!=='line'&&p.kind!=='cubic'){out.push({first:i,count:1,closed:true});return}
  if(r&&!(r.closed)&&q&&(q.kind==='line'||q.kind==='cubic')&&q.x2===p.x1&&q.y2===p.y1&&styled(p)===styled(q))r.count++;else out.push({first:i,count:1,closed:false});
  const now=out[out.length-1],s=glyph[now.first];if((s.kind==='line'||s.kind==='cubic')&&now.count>1&&s.x1===p.x2&&s.y1===p.y2)now.closed=true});
 return out;
}
const segOf=(p:GlyphPrimitive):Seg=>p.kind==='line'?{a:{x:p.x1,y:p.y1},b:{x:p.x2,y:p.y2}}:p.kind==='cubic'?{a:{x:p.x1,y:p.y1},b:{x:p.x2,y:p.y2},c:[{x:p.cx1,y:p.cy1},{x:p.cx2,y:p.cy2}]}:{a:{x:0,y:0},b:{x:0,y:0}};
const box=(x:number,y:number,w:number,h:number):Seg[]=>{const p=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];return p.map((a,i)=>({a,b:p[(i+1)%4]}))};
/** The parts of a drawing in its own 100×100 box. */
function local(s:Shape):Contour[]{
 const ratio=Math.min(s.width,s.height);
 if(s.bare)return [];
 if(s.rings)return s.rings.map(r=>({segs:r.map((a,i)=>({a,b:r[(i+1)%r.length]})),closed:true,fill:'part',line:true}));
 if(s.glyph){const g=s.glyph;return glyphRuns(g).map(r=>{const p=g[r.first],style=p.style;return p.kind==='rect'?{segs:box(p.x,p.y,p.width,p.height),closed:true,fill:'part' as const,line:true,style}:p.kind==='ellipse'?{segs:ellipse(p.x+p.width/2,p.y+p.height/2,p.width/2,p.height/2),closed:true,fill:'part' as const,line:true,style}:{segs:g.slice(r.first,r.first+r.count).map(segOf),closed:r.closed,fill:r.closed?'part' as const:'none' as const,line:true,style}})}
 if(s.kind==='annotation')return [];if(s.kind==='image')return [{segs:box(0,0,100,100),closed:true,fill:'part',line:false}];
 const out:Contour[]=[],a=s.style??defaultStyle,mix=painted(a);
 for(const m of spec(s.kind).glyph.matchAll(/<(path|rect|circle|ellipse)\b([^>]*?)\/>/g)){
  const at=(n:string)=>new RegExp(`\\s${n}="([^"]*)"`).exec(' '+m[2])?.[1],n=(k:string)=>Number(at(k)??0),fill=at('fill')==='none'?'none' as const:at('fill')==='currentColor'?'ink' as const:'part' as const,pen=at('stroke'),line=pen!=='none',tone=at('fill'),fine=pen==='fine'||pen==='hair',style:GlyphStyle|undefined=fine||tone==='tone'||tone==='shade'?{stroke:pen==='hair'?mix.pale:a.stroke,strokeWidth:pen==='hair'?mix.hair:fine?mix.fine:a.strokeWidth,lineType:a.lineType,fill:tone==='tone'?mix.tone:tone==='shade'?mix.shade:a.fill,opacity:1}:undefined,look=style?{style}:{};
  if(m[1]==='path')for(const q of readPath(at('d')??''))out.push({...q,fill:q.closed||fill!=='part'?fill:'none',line,...look});
  else if(m[1]==='rect'){const x=n('x'),y=n('y'),w=n('width'),h=n('height'),r=Math.min(n('rx')*ratio/100,w*s.width/200,h*s.height/200),u=r/s.width*100,v=r/s.height*100;
   out.push({segs:r>0?readPath(`M${x+u} ${y}H${x+w-u}A${u} ${v} 0 0 1 ${x+w} ${y+v}V${y+h-v}A${u} ${v} 0 0 1 ${x+w-u} ${y+h}H${x+u}A${u} ${v} 0 0 1 ${x} ${y+h-v}V${y+v}A${u} ${v} 0 0 1 ${x+u} ${y}Z`)[0].segs:box(x,y,w,h),closed:true,fill,line,...look})}
  else {const r=n('r');out.push({segs:ellipse(n('cx'),n('cy'),r?r*ratio/s.width:n('rx'),r?r*ratio/s.height:n('ry')),closed:true,fill,line,...look})}
 }
 return out;
}
const known=new WeakMap<Shape,readonly Contour[]>();
/** Lines and curves of a part where it stands on the page. */
export function contoursOf(s:Shape):readonly Contour[]{
 let v=known.get(s);if(!v){const to=(p:P):P=>transformPoint(s,p.x*s.width/100,p.y*s.height/100);v=local(s).map(c=>({...c,segs:c.segs.map(q=>({a:to(q.a),b:to(q.b),...(q.c?{c:[to(q.c[0]),to(q.c[1])] as const}:{})}))}));known.set(s,v)}return v;
}
export function flat(c:Pick<Contour,'segs'>,steps=16):P[]{const out:P[]=[];for(const s of c.segs){if(!out.length)out.push(s.a);if(!s.c)out.push(s.b);else for(let i=1;i<=steps;i++)out.push(pointAt(s,i/steps))}return out}
export function inside(p:P,ring:readonly P[]):boolean{let v=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)v=!v}return v}
const away=(p:P,a:P,b:P)=>{const x=b.x-a.x,y=b.y-a.y,l=x*x+y*y,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/l)):0;return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y)};
const flats=new WeakMap<Shape,readonly {c:Contour;p:readonly P[]}[]>();
/** Is this place on a line of the shape, or in something it fills? */
export function touches(s:Shape,p:P,near:number):boolean{
 let list=flats.get(s);if(!list)flats.set(s,list=contoursOf(s).map(c=>({c,p:flat(c)})));const reach=near+(s.style?.strokeWidth??2)/2,fill=s.style?.fill??'none';
 return list.some(({c,p:q})=>c.line&&q.some((b,i)=>i>0&&away(p,q[i-1],b)<=reach)||c.closed&&(c.fill==='ink'||c.fill==='part'&&(c.style?.fill??fill)!=='none')&&inside(p,q));
}
/** Smallest box around lines and curves. */
export function boundsOf(list:readonly Pick<Contour,'segs'>[]):{x:number;y:number;width:number;height:number}{
 let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;const see=(p:P)=>{a=Math.min(a,p.x);b=Math.min(b,p.y);c=Math.max(c,p.x);d=Math.max(d,p.y)};
 for(const k of list)for(const s of k.segs){see(s.a);see(s.b);if(!s.c)continue;for(const f of ['x','y'] as const){const [p,q,r,t]=[s.a[f],s.c[0][f],s.c[1][f],s.b[f]],A=-p+3*q-3*r+t,B=2*(p-2*q+r),C=q-p,roots=Math.abs(A)<1e-12?(Math.abs(B)<1e-12?[]:[-C/B]):(e=>e<0?[]:[(-B+Math.sqrt(e))/2/A,(-B-Math.sqrt(e))/2/A])(B*B-4*A*C);for(const v of roots)if(v>0&&v<1)see(pointAt(s,v))}}
 return {x:a,y:b,width:c-a,height:d-b};
}
