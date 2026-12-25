import type {Section,GeometryRow} from './vsdx-shape';
export interface P{readonly x:number;readonly y:number}
/** One piece of an outline: a straight line, or a curve with its two control points. */
export type Piece={readonly to:P;readonly c?:readonly [P,P]};
export interface Path{readonly from:P;readonly pieces:Piece[]}
const turn=(p:P,a:number):P=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)});
/** Arc of a circle around `o` from angle a over `sweep`, brought back to the page by `back`. */
function arc(o:P,r:number,a:number,sweep:number,back:(p:P)=>P,end:P):Piece[]{
 const n=Math.max(1,Math.ceil(Math.abs(sweep)/(Math.PI/2)-1e-9)),d=sweep/n,k=4/3*Math.tan(d/4)*r,at=(t:number):P=>({x:o.x+r*Math.cos(t),y:o.y+r*Math.sin(t)});
 return Array.from({length:n},(_,i)=>{const u=a+i*d,v=u+d,p=at(u),q=at(v);return {c:[back({x:p.x-k*Math.sin(u),y:p.y+k*Math.cos(u)}),back({x:q.x+k*Math.sin(v),y:q.y-k*Math.cos(v)})] as const,to:i===n-1?end:back(q)}});
}
/** The arc of an ellipse from `a` through `m` to `b`; its long axis is turned by `angle`, `ratio` times the short one. */
function ellipseArc(a:P,m:P,b:P,angle:number,ratio:number):Piece[]{
 const r=ratio>0?ratio:1,to=(p:P)=>{const q=turn(p,-angle);return {x:q.x/r,y:q.y}},back=(p:P)=>turn({x:p.x*r,y:p.y},angle),[p,q,s]=[to(a),to(m),to(b)];
 const d=2*(p.x*(q.y-s.y)+q.x*(s.y-p.y)+s.x*(p.y-q.y)),size=Math.max(Math.hypot(p.x-s.x,p.y-s.y),Math.hypot(p.x-q.x,p.y-q.y));if(!(Math.abs(d)>1e-9*size*size))return [{to:b}];
 const h=(v:P)=>v.x*v.x+v.y*v.y,o={x:(h(p)*(q.y-s.y)+h(q)*(s.y-p.y)+h(s)*(p.y-q.y))/d,y:(h(p)*(s.x-q.x)+h(q)*(p.x-s.x)+h(s)*(q.x-p.x))/d},w=(v:P)=>Math.atan2(v.y-o.y,v.x-o.x),full=2*Math.PI,on=(v:number)=>((v%full)+full)%full;
 const start=w(p),through=on(w(q)-start),stop=on(w(s)-start);return arc(o,Math.hypot(p.x-o.x,p.y-o.y),start,through<=stop?stop:stop-full,back,b);
}
/** Points on a NURBS curve given as knots, weights and control points. */
function nurbs(control:readonly P[],knots:readonly number[],weights:readonly number[],degree:number):P[]{
 const n=control.length,lo=knots[degree],hi=knots[n];if(!(hi>lo)||knots.length<n+degree+1)return control.slice(1);const out:P[]=[],steps=Math.min(64,8*(n-1));
 for(let s=1;s<=steps;s++){const t=s===steps?hi:lo+(hi-lo)*s/steps;let k=degree;while(k<n-1&&t>=knots[k+1])k++;
  const d=Array.from({length:degree+1},(_,j)=>{const i=k-degree+j,w=weights[i]||1;return [control[i].x*w,control[i].y*w,w]});
  for(let r=1;r<=degree;r++)for(let j=degree;j>=r;j--){const i=k-degree+j,g=knots[i+degree-r+1]-knots[i],a=g?(t-knots[i])/g:0;d[j]=d[j].map((v,q)=>(1-a)*d[j-1][q]+a*v)}
  out.push({x:d[degree][0]/d[degree][2],y:d[degree][1]/d[degree][2]})}
 return out;
}
const args=(t:string|undefined,name:string):number[]|undefined=>{const m=new RegExp(`${name}\\(([^)]*)\\)`,'i').exec(t??'');return m?m[1].split(',').map(Number):undefined};
/** Outlines of one geometry section in the coordinates of the shape, w by h. `odd` counts rows that could not be drawn. */
export function outlines(g:Section,w:number,h:number,odd:()=>void):Path[]{
 const out:Path[]=[];let now:P={x:0,y:0},path:Path|undefined;
 const v=(r:GeometryRow,n:string)=>{const x=Number(r.cells.get(n)?.at.V??0);return Number.isFinite(x)?x:0},add=(...p:Piece[])=>{if(!path)out.push(path={from:now,pieces:[]});path.pieces.push(...p);now=p[p.length-1].to};
 for(const r of g.rows){
  const rel=r.type.startsWith('Rel'),kind=rel?r.type.slice(3):r.type,at=(x:string,y:string):P=>({x:v(r,x)*(rel?w:1),y:v(r,y)*(rel?h:1)}),to=at('X','Y');
  switch(kind){
   case 'MoveTo':now=to;path=undefined;break;
   case 'LineTo':add({to});break;
   case 'CubBezTo':add({c:[at('A','B'),at('C','D')],to});break;
   case 'QuadBezTo':{const q=at('A','B'),third=(p:P)=>({x:p.x+(q.x-p.x)*2/3,y:p.y+(q.y-p.y)*2/3});add({c:[third(now),third(to)],to});break}
   case 'ArcTo':{const bow=v(r,'A'),dx=to.x-now.x,dy=to.y-now.y,l=Math.hypot(dx,dy);if(!l||Math.abs(bow)<1e-9*l){if(l)add({to});break}add(...ellipseArc(now,{x:(now.x+to.x)/2+dy/l*bow,y:(now.y+to.y)/2-dx/l*bow},to,0,1));break}
   case 'EllipticalArcTo':add(...ellipseArc(now,at('A','B'),to,v(r,'C'),r.cells.has('D')?v(r,'D'):1));break;
   case 'Ellipse':{const a={x:v(r,'A')-to.x,y:v(r,'B')-to.y},b={x:v(r,'C')-to.x,y:v(r,'D')-to.y},back=(p:P)=>({x:to.x+a.x*p.x+b.x*p.y,y:to.y+a.y*p.x+b.y*p.y}),from=back({x:1,y:0});out.push({from,pieces:arc({x:0,y:0},1,0,2*Math.PI,back,from)});path=undefined;break}
   case 'PolylineTo':{const a=args(r.cells.get('A')?.at.F??r.cells.get('A')?.at.V,'POLYLINE');if(a&&a.slice(2).every(Number.isFinite))for(let i=2;i+1<a.length;i+=2)add({to:{x:a[i]*(a[0]?1:w),y:a[i+1]*(a[1]?1:h)}});add({to});break}
   case 'NURBSTo':{const a=args(r.cells.get('E')?.at.F??'','NURBS')??args(r.cells.get('E')?.at.V,'NURBS');
    if(!a||a.length<4||!a.every(Number.isFinite)){odd();add({to});break}const [last,degree,xt,yt]=a,inner:P[]=[],knots=[v(r,'C')],weights=[v(r,'D')||1];
    for(let i=4;i+3<a.length;i+=4){inner.push({x:a[i]*(xt?1:w),y:a[i+1]*(yt?1:h)});knots.push(a[i+2]);weights.push(a[i+3])}
    knots.push(v(r,'A'));weights.push(v(r,'B')||1);const control=[now,...inner,to];while(knots.length<control.length+degree+1)knots.push(last);
    if(control.length<=degree||degree<1||degree>9){add({to});break}for(const p of nurbs(control,knots,weights,degree))add({to:p});break}
   case 'SplineStart':case 'SplineKnot':odd();add({to});break;
   case '':break;default:odd();
  }
 }
 return out.filter(p=>p.pieces.length);
}
