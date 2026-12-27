/** Drawings from other programs, put to the rules of this one. Parts keep their form; width and height are rounded a little, alike for
 * equal parts, to whole or half steps; so they and the lines between them come onto the grid both ways, lines meet what they pointed at, and a line from part to part
 * becomes a wire that stays on when a part is moved. */
import {type Connector,type Drawing,type Port,type Shape,type WireStyle,addPolyline,connect,portPosition,setPage,shapeBounds,topGroup,transformPoint} from "./drawing";
import {type P,contoursOf,flat,inside} from "./contours";
import {isOpenLine} from "./line-touch";
import {MM,netOf} from "./page-setup";
/** Reach of a line end: in short lines, as the plates of a small capacitor, a gap is meant. How crooked a level line may be, and the side of a dot. */
const NEAR=2.5,FINE=1,SHORT=4*MM,CROOKED=1.3,DOT=14,MOST=2.2*MM,FAR=8*MM;
type Axis='x'|'y';
interface Unit{readonly shapes:readonly Shape[];readonly at:number;readonly outlines:readonly {readonly shape:Shape;readonly p:readonly P[];readonly open:boolean;readonly dot:boolean;readonly box:readonly [number,number,number,number]}[]}
/** One plain box that stands upright. */
const plainBox=(l:readonly Shape[])=>l.length===1&&!(l[0].rotation??0)&&(l[0].kind==='rectangle'||l[0].kind==='block'&&l[0].glyph?.length===1&&l[0].glyph[0].kind==='rect');
interface Line{readonly shape:Shape;readonly ends:readonly [P,P];readonly way:'x'|'y'|'';readonly at:number;readonly hold:[Hold|undefined,Hold|undefined];readonly slant:[Line|undefined,Line|undefined];busy:boolean}
interface Hold{readonly shape?:Shape;readonly line?:Line;readonly end?:0|1;readonly q:P}
/** Numbers that differ from one another by known amounts. */
class Ties{
 private readonly up:number[]=[];private readonly by:number[]=[];
 add(){this.up.push(this.up.length);this.by.push(0);return this.up.length-1}
 find(i:number):{root:number;by:number}{let by=0;while(this.up[i]!==i){by+=this.by[i];i=this.up[i]}return {root:i,by}}
 /** a = b + c, unless something else holds the two already. */
 tie(a:number,b:number,c=0){const p=this.find(a),q=this.find(b);if(p.root===q.root)return;this.up[p.root]=q.root;this.by[p.root]=q.by+c-p.by}
}
const gap=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y);
function nearest(p:P,a:P,b:P):P{const x=b.x-a.x,y=b.y-a.y,l=x*x+y*y,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/l)):0;return {x:a.x+t*x,y:a.y+t*y}}
const boxOf=(p:readonly P[]):readonly [number,number,number,number]=>[Math.min(...p.map(q=>q.x)),Math.min(...p.map(q=>q.y)),Math.max(...p.map(q=>q.x)),Math.max(...p.map(q=>q.y))];
const within=(p:P,b:readonly [number,number,number,number],by:number)=>p.x>=b[0]-by&&p.x<=b[2]+by&&p.y>=b[1]-by&&p.y<=b[3]+by;
const round=(s:Shape)=>s.kind==='ellipse'||s.glyph?.length===1&&s.glyph[0].kind==='ellipse';
const free=(s:Shape)=>!s.hidden&&!s.locked;
/** One straight line that belongs to nothing. */
function lineOf(s:Shape):readonly [P,P]|undefined{
 if(topGroup(s)!==undefined||s.kind!=='block'||s.ports?.length!==0||s.label||s.params||s.glyph?.length!==1||s.glyph[0].kind!=='line'||s.glyph[0].style||!isOpenLine(s))return undefined;
 const g=s.glyph[0],at=(x:number,y:number)=>transformPoint(s,x*s.width/100,y*s.height/100);return [at(g.x1,g.y1),at(g.x2,g.y2)];
}
/** What the end of a line stands on: the end of a lead before the side of a part. */
function partAt(units:readonly Unit[],p:P,reach=NEAR,not?:Unit):{unit:Unit;shape:Shape;q:P;d:number}|undefined{
 let best:{unit:Unit;shape:Shape;q:P;d:number}|undefined;const take=(unit:Unit,shape:Shape,q:P,d:number)=>{if(!best||d<best.d-1e-6)best={unit,shape,q,d}};
 for(const u of units)if(u!==not)for(const o of u.outlines){if(!within(p,o.box,reach))continue;
  if(o.open)for(const q of [o.p[0],o.p[o.p.length-1]])if(gap(p,q)<reach)take(u,o.shape,q,gap(p,q)*.5);
  for(let i=1;i<o.p.length;i++){const q=nearest(p,o.p[i-1],o.p[i]),d=gap(p,q);if(d<reach)take(u,o.shape,q,d)}
  if(o.dot&&inside(p,o.p))take(u,o.shape,p,0);
 }
 return best;
}
/** The place on the outline of a shape as a port of its own; undefined where a shape cannot have one. */
function portOn(s:Shape,q:P,way:Line['way'],far:P):{shape:Shape;id:string}|undefined{
 if(s.rings||s.bare||!['rectangle','ellipse','block'].includes(s.kind)||(s.rotation??0)%360||s.flipX||s.flipY)return undefined;
 // A line may end in the middle of a dot; its side is as good, as the dot covers the rest.
 if(round(s)&&way&&s.width<DOT&&s.style?.fill!=='none'){const c={x:s.x+s.width/2,y:s.y+s.height/2};if(way==='x'&&Math.abs(q.y-c.y)<.3&&Math.abs(q.x-c.x)<s.width/2)q={x:far.x<c.x?s.x:s.x+s.width,y:c.y};else if(way==='y'&&Math.abs(q.x-c.x)<.3&&Math.abs(q.y-c.y)<s.height/2)q={x:c.x,y:far.y<c.y?s.y:s.y+s.height}}
 const x=(q.x-s.x)/s.width,y=(q.y-s.y)/s.height,hold=(v:number)=>Math.min(1,Math.max(0,v)),side=[{x:0,y:hold(y)},{x:1,y:hold(y)},{x:hold(x),y:0},{x:hold(x),y:1}].map(v=>({...v,d:Math.hypot((v.x-x)*s.width,(v.y-y)*s.height)})).sort((a,b)=>a.d-b.d)[0];if(side.d>.3)return undefined;
 const ports:readonly Port[]=s.ports??[],old=ports.find(v=>Math.hypot((v.x-side.x)*s.width,(v.y-side.y)*s.height)<.05);if(old)return {shape:s,id:old.id};if(ports.length>=32)return undefined;
 let n=ports.length+1;while(ports.some(v=>v.id==='p'+n))n++;const look=s.style&&{stroke:s.style.stroke,strokeWidth:s.style.strokeWidth,lineType:s.style.lineType,fill:s.style.fill,opacity:1};
 // Drawn as the plain figure it was: a block of the library would have round corners.
 const form=s.kind==='block'?{}:look?{kind:'block' as const,glyph:[{kind:s.kind==='ellipse'?'ellipse' as const:'rect' as const,x:0,y:0,width:100,height:100,style:look}]}:undefined;if(!form)return undefined;
 return {shape:{...s,...form,ports:[...ports,{id:'p'+n,x:side.x,y:side.y}]},id:'p'+n};
}
/** How far a number is from a whole one. */
const odd=(v:number)=>Math.abs(v-Math.round(v));
/** By how much a part grows or shrinks, in width and in height by themselves, so that its sides and joints are whole or half steps apart. Round ones stay round; the same parts change alike. */
function growth(units:readonly Unit[],pins:ReadonlyMap<number,readonly P[]>,step:number):(u:Unit)=>P{
 const sorts=new Map<string,Unit[]>(),known=new Map<Unit,P>(),box=(u:Unit)=>{const b=u.shapes.map(shapeBounds),x=Math.min(...b.map(q=>q.x)),y=Math.min(...b.map(q=>q.y));return {x,y,w:Math.max(...b.map(q=>q.x+q.width))-x,h:Math.max(...b.map(q=>q.y+q.height))-y}};
 for(const u of units){if(u.outlines.length&&u.outlines.every(o=>o.dot)){known.set(u,{x:1,y:1});continue}
  const {w,h}=box(u),k=u.shapes.map(s=>s.glyph?.[0]?.kind??s.kind).sort().join()+[w,h].map(v=>(v/step*20).toFixed(0)).sort().join(),l=sorts.get(k);if(l)l.push(u);else sorts.set(k,[u])}
 // A frame round other things only grows; a large one, which often has a neighbour, hardly at all. What is to be a number of steps along one side: a whole one is best, half a one still good.
 const fit=(side:number,aim:readonly number[],frame=false)=>{if(frame&&side>7){return (side>20?Math.round(side*2)/2:Math.ceil(side-.03))/side}let k=1,most=-Infinity;for(const v of [...new Set(aim.map(v=>+v.toFixed(3)))])for(const to of [Math.floor(v),Math.floor(v)+.5,Math.ceil(v)])if(to>0){const c=to/v;if(c<.85||c>1.3||Math.abs(c-1)*side>.55)continue;const n=aim.reduce((n,q)=>n+(odd(q*c)<.01?1:odd(q*c*2)<.02?.7:0),0)/aim.length-Math.abs(c-1)*.4;if(n>most+1e-9){most=n;k=c}}return k};
 for(const l of sorts.values()){
  const plain=plainBox(l[0].shapes),even=l[0].shapes.some(s=>s.kind==='image'||s.rotation&&s.rotation%90||round(s)),
   lies=(u:Unit)=>{const b=box(u);return b.w>=b.h},aims:{long:number[];short:number[]}={long:[],short:[]},b=box(l[0]),long=Math.max(b.w,b.h)/step,short=Math.min(b.w,b.h)/step;
  for(const u of l){const b=box(u),p=pins.get(u.at)??[];for(const k of ['x','y'] as const){const to=aims[(k==='x')===lies(u)?'long':'short'],at=p.map(q=>(q[k]-b[k])/step);
    to.push(...at.flatMap((v,i)=>at.slice(0,i).map(w=>Math.abs(v-w))).filter(v=>v>.4));if(plain||at.length<2||at.every(v=>Math.abs(v-at[0])<.4))to.push((k==='x'?b.w:b.h)/step);if(plain)to.push(...at.filter(v=>v>.4))}}
  const all=even?fit(long,[...aims.long,...aims.short]):0,a=all||fit(long,aims.long,plain&&long>7),c=all||fit(short,aims.short,plain&&long>7);
  for(const u of l)known.set(u,lies(u)?{x:a,y:c}:{x:c,y:a});
 }
 return u=>known.get(u)??{x:1,y:1};
}
/** Straight wires that end on a dot run through its middle. */
function centred(d:Drawing):Drawing{
 const dots=new Map<string,Port[]>(d.shapes.filter(s=>free(s)&&round(s)&&s.ports?.length&&s.width<DOT&&!(s.rotation??0)&&!s.flipX&&!s.flipY&&s.style?.fill!=='none').map(s=>[s.id,[...s.ports!]] as const));if(!dots.size)return d;
 const connectors=d.connectors.map(w=>{if(w.bends?.length)return w;const p=portPosition(d,w.from),q=portPosition(d,w.to),flat=Math.abs(p.y-q.y)<CROOKED&&Math.abs(p.x-q.x)>CROOKED,steep=Math.abs(p.x-q.x)<CROOKED&&Math.abs(p.y-q.y)>CROOKED;if(!flat&&!steep)return w;
  const end=(e:Connector['from'],far:P,own:P)=>{const l=dots.get(e.shapeId);if(!l)return e;const v=flat?{x:far.x<own.x?0:1,y:.5}:{x:.5,y:far.y<own.y?0:1},old=l.find(o=>o.x===v.x&&o.y===v.y);if(old)return {...e,portId:old.id};if(l.length>=32)return e;let n=l.length+1;while(l.some(o=>o.id==='p'+n))n++;l.push({id:'p'+n,...v});return {...e,portId:'p'+n}};
  return {...w,from:end(w.from,q,p),to:end(w.to,p,q)}});
 return {...d,shapes:d.shapes.map(s=>{const l=dots.get(s.id);return l&&l.length!==s.ports!.length?{...s,ports:l}:s}),connectors};
}
export function adopt(source:Drawing,newId:()=>string,step=MM):Drawing{
 const d=centred(source);
 const lines:Line[]=[],groups=new Map<string,Shape[]>(),notes:Shape[]=[],ties={x:new Ties(),y:new Ties()},slot=()=>{ties.x.add();return ties.y.add()};
 for(const s of d.shapes){if(!free(s))continue;const p=lineOf(s);
  if(p){const w=Math.abs(p[0].x-p[1].x),h=Math.abs(p[0].y-p[1].y),at=slot();slot();lines.push({shape:s,ends:p,way:h<CROOKED&&w>2*h?'x':w<CROOKED&&h>2*w?'y':'',at,hold:[undefined,undefined],slant:[undefined,undefined],busy:false})}
  else{const k=topGroup(s);if(k===undefined&&s.kind==='annotation')notes.push(s);else{const id=k===undefined?'s'+s.id:'g'+k,g=groups.get(id);if(g)g.push(s);else groups.set(id,[s])}}}
 const units:Unit[]=[...groups.values()].filter(g=>d.shapes.every(s=>free(s)||topGroup(s)===undefined||topGroup(s)!==topGroup(g[0]))).map(shapes=>({shapes,at:slot(),outlines:shapes.flatMap(shape=>contoursOf(shape).map(c=>{const p=flat(c),box=boxOf(p);return {shape,p,open:!c.closed,dot:c.closed&&box[2]-box[0]<DOT&&box[3]-box[1]<DOT&&round(shape),box}}))}));
 if(!units.length&&!lines.length)return source;
 // What meets exactly is tied first; a gap is closed only as far as that allows.
 const bonds:{a:number;b:number;p:P;q:P;only:Axis|undefined;far:number;keep:boolean|number}[]=[],tie=(a:number,b:number,p:P,q:P,only?:Axis,far=gap(p,q),/** The distance as it is, or the one it shall have. */keep:boolean|number=false)=>{bonds.push({a,b,p,q,only,far,keep})},home=new Map(units.flatMap(u=>u.shapes.map(s=>[s.id,u] as const)));
 // A level line stays level, an upright one upright.
 for(const l of lines)if(l.way==='x')ties.y.tie(l.at,l.at+1,l.ends[1].y-l.ends[0].y);else if(l.way==='y')ties.x.tie(l.at,l.at+1,l.ends[1].x-l.ends[0].x);
 const wired=d.connectors.map(w=>({w,a:home.get(w.from.shapeId),b:home.get(w.to.shapeId)}));
 // Short pieces are whole steps long, so they neither vanish nor double.
 const brief=(a:number,b:number,p:P,q:P,way:Axis)=>{const l=q[way]-p[way],n=Math.abs(l)/step;if(n<.4||n>1.6)return;tie(a,b,p,q,way,60,Math.sign(l)*Math.max(1,Math.round(n))*step)};
 for(const l of lines)if(l.way)brief(l.at,l.at+1,l.ends[0],l.ends[1],l.way);
 // A straight wire may grow longer; one with bends keeps its form.
 const spans:{at:number;ends:readonly [P,P];way:'x'|'y'}[]=[];
 for(const {w,a,b} of wired)if(a&&b){const p=portPosition(d,w.from),q=portPosition(d,w.to),way=w.bends?.length?'':Math.abs(p.y-q.y)<CROOKED?'x':Math.abs(p.x-q.x)<CROOKED?'y':'';if(way){tie(a.at,b.at,p,q,way==='x'?'y':'x',-5);brief(a.at,b.at,p,q,way);spans.push({at:a.at,ends:[p,q],way})}else tie(a.at,b.at,p,q,undefined,-5,true)}
 const dots=new Set(units.flatMap(u=>u.outlines.filter(o=>o.dot).map(o=>o.shape)));
 // Parts whose leads touch one another keep touching, before anything else.
 for(const u of units)for(const o of u.outlines)if(o.open)for(const p of [o.p[0],o.p[o.p.length-1]]){const q=partAt(units,p,FINE+(o.shape.style?.strokeWidth??2)/2,u);if(q&&!dots.has(q.shape))tie(u.at,q.unit.at,p,gap(p,q.q)<FINE?q.q:p,undefined,gap(p,q.q)-FINE)}
 // A dot stays on what runs through it or ends in it; the lines before the leads, whose ends it covers.
 for(const u of units)for(const o of u.outlines)if(o.dot){
  const c={x:(o.box[0]+o.box[2])/2,y:(o.box[1]+o.box[3])/2},r=(o.box[2]-o.box[0])/2+(o.shape.style?.strokeWidth??1)/2;
  for(const v of units)if(v!==u)for(const w of v.outlines)if(w.open&&within(c,w.box,r+FINE)){const [q,a,b]=w.p.slice(1).map((b,i)=>[nearest(c,w.p[i],b),w.p[i],b] as const).sort((a,b)=>gap(a[0],c)-gap(b[0],c))[0];if(gap(q,c)>=r+FINE)continue;
   // Across a lead it is held; along it only where nothing else says so.
   if(Math.abs(a.y-b.y)<.05){tie(u.at,v.at,c,q,'y');tie(u.at,v.at,c,c,'x',r)}else if(Math.abs(a.x-b.x)<.05){tie(u.at,v.at,c,q,'x');tie(u.at,v.at,c,c,'y',r)}else tie(u.at,v.at,c,q)}
  for(const w of spans){const q=nearest(c,w.ends[0],w.ends[1]);if(gap(c,q)<r)tie(u.at,w.at,c,q,w.way==='x'?'y':'x',gap(c,q)/r-3)}
  for(const l of lines){const q=nearest(c,l.ends[0],l.ends[1]);if(gap(c,q)>=r+FINE)continue;const e=gap(c,l.ends[0])<gap(c,l.ends[1])?0:1,ends=gap(c,l.ends[e])<r+FINE;
   // One that stops at its rim goes on to the middle.
   if(ends)tie(l.at+e,u.at,l.ends[e],c,undefined,-2);if(gap(c,q)<r&&l.way)tie(u.at,l.at,c,q,l.way==='x'?'y':'x',gap(c,q)/r-3)}
 }
 // Lines closer to one another than a step keep their distance, like the plates of a capacitor.
 const close=new Set<number>();lines.forEach((l,i)=>{if(!l.way)return;const a=l.way,b:Axis=a==='x'?'y':'x',[s,t]=[l.ends[0][a],l.ends[1][a]].sort((p,q)=>p-q);for(const o of lines.slice(i+1)){const n=Math.abs(o.ends[0][b]-l.ends[0][b]);if(o.way===a&&n>.05&&n<step*.9&&Math.max(o.ends[0][a],o.ends[1][a])>s&&Math.min(o.ends[0][a],o.ends[1][a])<t){tie(l.at,o.at,l.ends[0],o.ends[0],b,70,true);if(n<step*.3)for(const q of [l.at,l.at+1,o.at,o.at+1])close.add(q)}}});
 const reachOf=(l:Line)=>gap(l.ends[0],l.ends[1])<SHORT?FINE:NEAR;
 const spots:Record<Axis,{at:number;v:number}[]>={x:[],y:[]},mark=(at:number,p:P)=>{spots.x.push({at,v:p.x});spots.y.push({at,v:p.y})},touched=new Set<Unit>();
 for(const {w,a,b} of wired)for(const [u,e] of [[a,w.from],[b,w.to]] as const)if(u){mark(u.at,portPosition(d,e));touched.add(u)}
 for(const l of lines)for(const e of [0,1] as const){
  const p=l.ends[e],at=l.at+e,reach=reachOf(l),part=partAt(units,p,reach);
  const ends=lines.flatMap(o=>o===l?[]:([0,1] as const).filter(k=>gap(o.ends[k],p)<Math.min(reach,reachOf(o))&&(gap(o.ends[k],p)<.05||o.way!==l.way)).map(k=>({o,k}))).sort((a,b)=>gap(a.o.ends[a.k],p)-gap(b.o.ends[b.k],p));
  if(part&&!(ends.length&&gap(ends[0].o.ends[ends[0].k],p)<gap(part.q,p)-.05)){tie(at,part.unit.at,p,part.q);l.hold[e]={shape:part.shape,q:part.q};mark(part.unit.at,part.q);touched.add(part.unit);continue}
  if(ends.length){const {o,k}=ends[0];tie(at,o.at+k,p,o.ends[k]);if(ends.length===1)l.hold[e]={line:o,end:k,q:o.ends[k]};else for(const q of ends)q.o.busy=true;continue}
  for(const o of lines){if(o===l||o.way===l.way)continue;const q=nearest(p,o.ends[0],o.ends[1]);if(gap(p,q)>=reach)continue;if(!o.way){l.slant[e]=o;o.busy=true;break}tie(at,o.at,p,q,o.way==='x'?'y':'x');o.busy=true;break}
 }
 // Leads and lines that end on the middle of a wire or a line.
 for(const l of lines)for(const e of [0,1] as const)if(!l.hold[e])for(const w of spans){const p=l.ends[e],q=nearest(p,w.ends[0],w.ends[1]);if(l.way!==w.way&&gap(p,q)<FINE){tie(l.at+e,w.at,p,q,w.way==='x'?'y':'x');break}}
 for(const u of units)for(const o of u.outlines)if(o.open)for(const p of [o.p[0],o.p[o.p.length-1]])for(const w of spans){const q=nearest(p,w.ends[0],w.ends[1]);if(gap(p,q)<FINE&&w.ends.every(v=>gap(v,p)>FINE)){tie(u.at,w.at,p,q,w.way==='x'?'y':'x');touched.add(u);mark(u.at,p)}}
 for(const u of units)for(const o of u.outlines)if(o.open)for(const p of [o.p[0],o.p[o.p.length-1]])for(const l of lines){if(!l.way||l.ends.some(q=>gap(p,q)<NEAR))continue;const q=nearest(p,l.ends[0],l.ends[1]);if(gap(p,q)<FINE){tie(u.at,l.at,p,q,l.way==='x'?'y':'x',gap(p,q)+(units.some(v=>v.outlines.some(o=>o.dot&&inside(p,o.p)))?DOT:0));l.busy=true;touched.add(u);mark(u.at,p)}}
 for(const l of lines){if(l.way!=='y')spots.y.push({at:l.at,v:l.ends[0].y});if(l.way!=='x')spots.x.push({at:l.at,v:l.ends[0].x});if(l.way==='x')for(const e of [0,1] as const)spots.x.push({at:l.at+e,v:l.ends[e].x});if(l.way==='y')for(const e of [0,1] as const)spots.y.push({at:l.at+e,v:l.ends[e].y})}
 // A dot that is held by what it joins has no say.
 const mute=(u:Unit)=>u.outlines.every(o=>o.dot)&&bonds.some(b=>b.a===u.at||b.b===u.at);
 for(const u of units)if(!touched.has(u)&&!mute(u)){const b=u.shapes.map(shapeBounds);mark(u.at,{x:Math.min(...b.map(q=>q.x)),y:Math.max(...b.map(q=>q.y+q.height))})}
 // What only lies on a part goes along with it.
 for(const u of units)if(!bonds.some(b=>b.a===u.at||b.b===u.at)&&u.outlines.some(o=>o.open))for(const p of u.outlines.filter(o=>o.open).flatMap(o=>[o.p[0],o.p[o.p.length-1]])){let on:Unit|undefined,least=Infinity;for(const v of units)if(v!==u)for(const o of v.outlines){const area=(o.box[2]-o.box[0])*(o.box[3]-o.box[1]);if(!o.open&&area<least&&inside(p,o.p)){least=area;on=v}}if(on&&least<4e4){tie(u.at,on.at,p,p,undefined,99);touched.add(u);spots.x=spots.x.filter(q=>q.at!==u.at);spots.y=spots.y.filter(q=>q.at!==u.at);break}}
 const pins=new Map<number,P[]>(),own=new Map(units.map(u=>[u.at,u] as const));for(const {a,b,p,q,far} of bonds)if(far<NEAR)for(const [at,v] of [[a,p],[b,q]] as const)if(own.has(at)){const l=pins.get(at);if(l)l.push(v);else pins.set(at,[v])}
 // Parts grow about their middle.
 const grown=growth(units,pins,step),middle=new Map(units.map(u=>{const b=u.shapes.map(shapeBounds),x=Math.min(...b.map(q=>q.x)),y=Math.min(...b.map(q=>q.y));return [u,{x:(x+Math.max(...b.map(q=>q.x+q.width)))/2,y:(y+Math.max(...b.map(q=>q.y+q.height)))/2}] as const})),
  grow=(at:number,p:P):P=>{const u=own.get(at);if(!u)return p;const c=middle.get(u)!,k=grown(u);return {x:c.x+(p.x-c.x)*k.x,y:c.y+(p.y-c.y)*k.y}};
 for(const k of ['x','y'] as const)for(const q of spots[k])if(own.has(q.at))q.v=grow(q.at,{x:q.v,y:q.v})[k];
 bonds.sort((p,q)=>p.far-q.far);for(const {a,b,p,q,only,keep} of bonds){const u=grow(a,p),v=grow(b,q),by=(k:Axis)=>v[k]-u[k]+(keep===true?p[k]-q[k]:-keep);if(only!=='y')ties.x.tie(a,b,by('x'));if(only!=='x')ties.y.tie(a,b,by('y'))}
 // What hangs together goes to where most of it meets the lines of the grid.
 const led=new Set(wired.flatMap(w=>[w.a,w.b])),net=netOf(d.page),shift=(axis:Axis)=>{
  const t=ties[axis],ways=new Map<number,number[]>();for(const s of spots[axis]){const {root,by}=t.find(s.at),v=s.v+by-net[axis],to=Math.round(v/step)*step-v,list=ways.get(root);if(list)list.push(to);else ways.set(root,[to])}
  const best=new Map([...ways].map(([root,list])=>{list.sort((a,b)=>a-b);let count=0,by=0;for(let i=0,j=0;i<list.length;i++){while(list[i]-list[j]>.1)j++;const n=i-j+1,mid=list[(i+j)>>1];if(n>count||n===count&&Math.abs(mid)<Math.abs(by)){count=n;by=mid}}return [root,by] as const}));
  // Equal parts at equal distances in a row stay so.
  const at=(i:number)=>{const {root,by}=t.find(i);return {root,v:by+(best.get(root)??0)}},off=(u:Unit)=>middle.get(u)![axis],rows:Unit[][]=[],side=axis==='x'?'y':'x';
  for(const u of units){const c=middle.get(u)!,b=boxOf(u.outlines.flatMap(o=>o.p)),row=rows.find(l=>{const e=middle.get(l[0])!,q=boxOf(l[0].outlines.flatMap(o=>o.p));return Math.abs(e[side]-c[side])<CROOKED&&Math.abs(q[2]-q[0]-b[2]+b[0])<.3&&Math.abs(q[3]-q[1]-b[3]+b[1])<.3&&l[0].shapes.length===u.shapes.length});if(row)row.push(u);else rows.push([u])}
  const threes=rows.filter(l=>l.length>2).flatMap(l=>{l.sort((a,b)=>off(a)-off(b));return l.slice(2).flatMap((c,i)=>Math.abs(off(c)-2*off(l[i+1])+off(l[i]))<CROOKED?[[l[i],l[i+1],c] as const]:[])}),
   uneven=()=>threes.filter(([a,b,c])=>Math.abs(off(c)+at(c.at).v-2*(off(b)+at(b.at).v)+off(a)+at(a.at).v)>step/2).length;
  let left=threes.length?uneven():0;for(const three of threes)for(const u of three)for(const by of [-step,step]){if(!left)break;const {root,v}=at(u.at);if(Math.abs(v+by)>step*.85)continue;const had=best.get(root)??0;best.set(root,had+by);const now=uneven();if(now<left)left=now;else best.set(root,had)}
  return (at:number)=>{const {root,by}=t.find(at),v=by+(best.get(root)??0);return Math.abs(v)>FAR?Math.sign(v)*FAR:v}},dx=shift('x'),dy=shift('y'),
  // The rest, a quarter of a step at most, goes to the nearest half step: a line end by itself, a part as a whole by where most of its joints are.
  rest=(v:number,k:Axis)=>{const t=(v-net[k])/step*2;return (Math.round(+t.toFixed(3))-t)*step/2},slight=new Map(units.map(u=>{const b=u.shapes.map(shapeBounds),dot=u.outlines.length>0&&u.outlines.every(o=>o.dot),l=dot?[middle.get(u)!]:pins.has(u.at)&&(led.has(u)||!plainBox(u.shapes))?pins.get(u.at)??[]:[{x:Math.min(...b.map(q=>q.x)),y:Math.max(...b.map(q=>q.y+q.height))}],
   most=(k:Axis)=>{const v=l.map(p=>rest(grow(u.at,p)[k]+(k==='x'?dx:dy)(u.at),k));let best=0,n=0;for(const a of v){const c=v.filter(b=>Math.abs(a-b)<.02).length;if(c>n||c===n&&Math.abs(a)<Math.abs(best)){n=c;best=a}}return best};return [u.at,{x:most('x'),y:most('y')}] as const})),
  go=(at:number,v:P):P=>{const p=grow(at,v),x=p.x+dx(at),y=p.y+dy(at),by=slight.get(at)??(close.has(at)?{x:0,y:0}:{x:rest(x,'x'),y:rest(y,'y')});return {x:+(x+by.x).toFixed(4),y:+(y+by.y).toFixed(4)}};
 const next=new Map<string,Shape>();for(const u of units){const k=grown(u);for(const s of u.shapes){const turned=(s.rotation??0)%180===90,w=s.width*(turned?k.y:k.x),h=s.height*(turned?k.x:k.y),c=go(u.at,{x:s.x+s.width/2,y:s.y+s.height/2});next.set(s.id,{...s,x:c.x-w/2,y:c.y-h/2,width:w,height:h})}}
 // A level or upright line that could not keep its place on a part, or that ends on a slanted line, is drawn as far as its side.
 const place=(l:Line,e:0|1):P=>{
  const p=go(l.at+e,l.ends[e]),h=l.hold[e]?.shape,u=h&&home.get(h.id),o=l.slant[e];if(!l.way||!o&&!u)return p;const a=l.way,b=a==='x'?'y':'x';let best:number|undefined;
  const cut=(m:P,n:P)=>{if(Math.abs(m[b]-n[b])<.01||(m[b]-p[b])*(n[b]-p[b])>0)return;const v=m[a]+(n[a]-m[a])*(p[b]-m[b])/(n[b]-m[b]);if(Math.abs(v-p[a])<MOST&&(best===undefined||Math.abs(v-p[a])<Math.abs(best-p[a])))best=v};
  if(o)cut(go(o.at,o.ends[0]),go(o.at+1,o.ends[1]));else for(const c of u!.outlines)if(c.shape===h&&!c.dot)for(let i=1;i<c.p.length;i++)cut(go(u!.at,c.p[i-1]),go(u!.at,c.p[i]));
  return best===undefined?p:a==='x'?{x:+(best as number).toFixed(4),y:p.y}:{x:p.x,y:+(best as number).toFixed(4)}};
 // Loose words go with what they stand beside.
 for(const s of notes){const b=shapeBounds(s);let best=40,by:P={x:0,y:0};const near=(box:readonly [number,number,number,number],at:number)=>{const x=Math.max(0,box[0]-b.x-b.width,b.x-box[2]),y=Math.max(0,box[1]-b.y-b.height,b.y-box[3]),l=Math.hypot(x,y);if(l<best){best=l;by={x:dx(at),y:dy(at)}}};
  for(const u of units)for(const o of u.outlines)near(o.box,u.at);for(const l of lines)near(boxOf(l.ends),l.at);next.set(s.id,{...s,x:s.x+by.x,y:s.y+by.y})}
 // Wires lie below the parts: a line drawn on top of a filled one has to stay a line.
 const order=new Map(d.shapes.map((s,i)=>[s.id,i] as const)),filled=units.flatMap(u=>u.outlines.filter(o=>!o.open&&!o.dot&&(o.shape.kind==='image'||(o.shape.style?.fill??'none')!=='none'))),covered=(p:readonly P[],ids:readonly string[])=>{const top=Math.max(...ids.map(i=>order.get(i)!)),spots=p.slice(1).flatMap((b,i)=>Array.from({length:Math.max(2,Math.ceil(gap(p[i],b)/3))},(_,k)=>{const n=Math.max(2,Math.ceil(gap(p[i],b)/3)),t=(k+.5)/n;return {x:p[i].x+(b.x-p[i].x)*t,y:p[i].y+(b.y-p[i].y)*t}}));return filled.some(o=>order.get(o.shape.id)!<top&&spots.some(q=>within(q,o.box,-.5)&&inside(q,o.p)))};
 // Runs of lines from one part to another become wires.
 const gone=new Set<Line>(),wires:Connector[]=[],alike=(a:Shape,b:Shape)=>(['stroke','strokeWidth','lineType','opacity'] as const).every(k=>a.style?.[k]===b.style?.[k]);
 for(const l of lines)for(const e of [0,1] as const){
  const start=l.hold[e];if(gone.has(l)||!start?.shape||!l.shape.style)continue;const run:{l:Line;e:0|1}[]=[{l,e}];let stop:Hold|undefined;
  for(;;){const now=run[run.length-1],far=now.e?0:1 as 0|1,h=now.l.hold[far];if(now.l.busy||!h)break;if(h.shape){stop=h;break}const o=h.line!;if(o.hold[h.end!]?.line!==now.l||run.some(r=>r.l===o)||!alike(o.shape,l.shape)||run.length>12)break;run.push({l:o,e:h.end!})}
  if(!stop?.shape||home.get(stop.shape.id)===home.get(start.shape.id)||run.length>1&&run.some(r=>!r.l.way))continue;
  const last=run[run.length-1],lastEnd=last.e?0:1 as 0|1,a=place(l,e),b=place(last.l,lastEnd);
  // Where a level piece meets an upright one, each keeps its own line.
  const bends=run.slice(1).map((r,i)=>{const p=go(r.l.at+r.e,r.l.ends[r.e]),was=run[i],o=was.e?0:1 as 0|1,q=go(was.l.at+o,was.l.ends[o]);return was.l.way==='x'?{x:p.x,y:q.y}:{x:q.x,y:p.y}});
  if(covered([l.ends[e],...run.map(r=>r.l.ends[r.e?0:1])],run.map(r=>r.l.shape.id)))continue;
  const from=portOn(next.get(start.shape.id)!,a,l.way,bends[0]??b),to=portOn(next.get(stop.shape.id)!,b,last.l.way,bends[bends.length-1]??a);if(!from||!to)continue;next.set(from.shape.id,from.shape);next.set(to.shape.id,to.shape);
  // Arrowheads in the middle of a run would be lost.
  const head=(r:{l:Line;e:0|1},near:boolean)=>r.l.shape.style?.[(r.e===0)===near?'startHead':'endHead'];if(run.some((r,i)=>i&&head(r,true)||i<run.length-1&&head(r,false)))continue;
  const s=l.shape.style,style:WireStyle={stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,opacity:s.opacity,startArrow:!!head(run[0],true),endArrow:!!head(last,false),...(head(run[0],true)?{startHead:head(run[0],true)!}:{}),...(head(last,false)?{endHead:head(last,false)!}:{})};
  wires.push({id:newId(),from:{shapeId:from.shape.id,portId:from.id},to:{shapeId:to.shape.id,portId:to.id},style,...(run.length===1&&!l.way?{path:'straight' as const}:{bends})});for(const r of run)gone.add(r.l);
 }
 for(const l of lines)if(!gone.has(l)){const s=l.shape,a=place(l,0),b=place(l,1);if(gap(a,b)<.01){next.set(s.id,s);continue}const {rotation:_r,flipX:_x,flipY:_y,...rest}=s,q=addPolyline({version:1,shapes:[],connectors:[]},s.id,[a,b]).shapes[0];next.set(s.id,{...rest,x:q.x,y:q.y,width:q.width,height:q.height,glyph:q.glyph!})}
 const drop=new Set([...gone].map(l=>l.shape.id)),moved=d.connectors.map(w=>{const u=home.get(w.from.shapeId);if(!u||!w.bends)return w;return {...w,bends:w.bends.map(p=>go(u.at,p))}});
 let out:Drawing={...d,shapes:d.shapes.filter(s=>!drop.has(s.id)).map(s=>next.get(s.id)??s),connectors:moved};for(const w of wires)out=connect(out,w);
 // Things now move by the step they stand on, whatever the ruler shows.
 return out.page?.snap===undefined?setPage(out,{snap:+step.toFixed(4)}):out;
}
