import {type Drawing,type GlyphPrimitive,type Shape,type ShapeStyle,MAX_GLYPH,addShape,defaultStyle,shapePorts,expandGroups,selectionBounds,transformPoint} from './drawing';
import {spec} from './symbols';
import {type Contour,type P,type Seg,boundsOf,contoursOf,flat,inside,piece,pointAt,reversed,slopeAt} from './contours';
/** Shapes made from shapes, like the developer tools of drawing programs: merge, cut apart, trim and join. */
export type ShapeOperation='union'|'combine'|'fragment'|'intersect'|'subtract'|'trim'|'join';
const NEAR=.02,gap=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y);
/** One object from runs of lines and curves that stand on the page. */
export function shapeOf(id:string,runs:readonly Pick<Contour,'segs'|'closed'>[],style:ShapeStyle):Shape{
 const b=boundsOf(runs),curved=runs.some(r=>r.segs.some(s=>s.c)),clamp=(v:number)=>Math.max(0,Math.min(100,v));
 const all=runs.flatMap(r=>r.segs.flatMap(s=>[s.a,...(s.c??[]),s.b])),x=Math.min(...all.map(p=>p.x)),y=Math.min(...all.map(p=>p.y)),w=Math.max(...all.map(p=>p.x))-x,h=Math.max(...all.map(p=>p.y))-y;
 // Handles of a curve may lie outside it, and everything has to fit into the box.
 const box={x:w<1?b.x-(1-w)/2:x,y:h<1?b.y-(1-h)/2:y,width:Math.max(1,w),height:Math.max(1,h)},to=(p:P):P=>({x:clamp((p.x-box.x)/box.width*100),y:clamp((p.y-box.y)/box.height*100)}),glyph:GlyphPrimitive[]=[];
 for(const r of runs){const start=to(r.segs[0].a);let last=start;r.segs.forEach((s,i)=>{const e=r.closed&&i===r.segs.length-1?start:to(s.b),[c,d]=s.c?[to(s.c[0]),to(s.c[1])]:[{x:last.x+(e.x-last.x)/3,y:last.y+(e.y-last.y)/3},{x:e.x-(e.x-last.x)/3,y:e.y-(e.y-last.y)/3}];
  if(curved)glyph.push({kind:'cubic',x1:last.x,y1:last.y,cx1:c.x,cy1:c.y,cx2:d.x,cy2:d.y,x2:e.x,y2:e.y});else if(last.x!==e.x||last.y!==e.y)glyph.push({kind:'line',x1:last.x,y1:last.y,x2:e.x,y2:e.y});last=e})}
 if(!glyph.length||glyph.length>MAX_GLYPH)throw Error('這個圖形太複雜');return {id,kind:'block',...box,label:'',ports:[],glyph,style};
}
/** The drawing of a part as separate objects. The part itself stays with its ports, name and numbers, so wires hold. */
export function takeApart(d:Drawing,id:string,newId:()=>string):{drawing:Drawing;ids:string[]}{
 const s=d.shapes.find(q=>q.id===id);if(!s||s.locked||s.kind==='annotation'||s.kind==='image'||s.bare)throw Error('這個物件不能拆開');
 const a={...defaultStyle,...s.style},group=newId(),keep=!!s.label||shapePorts(s).length>0||s.params!==undefined,alone=!keep&&contoursOf(s).length===1&&!spec(s.kind).marks?.length,path=alone?s.groupId:s.groupId?s.groupId+'/'+group:group,made:Shape[]=[],put=(q:Shape)=>made.push({...q,...(path?{groupId:path}:{}),...(s.layer?{layer:s.layer}:{})}),list=contoursOf(s);
 if(s.rings||s.glyph&&list.length>1&&list.every(c=>c.closed&&!c.style))put(shapeOf(newId(),list,a));
 else for(const c of list){const own={...a,...c.style};delete own.startHead;delete own.endHead;const style:ShapeStyle={...own,fill:c.fill==='ink'?a.stroke:c.fill==='none'?'none':own.fill,...(c.line?{}:{strokeWidth:.25,stroke:c.fill==='ink'?a.stroke:own.fill==='none'?a.stroke:own.fill})};put(shapeOf(newId(),[c],style))}
 if(!s.glyph&&!s.rings)for(const m of spec(s.kind).marks??[]){const q=transformPoint(s,m.x*s.width/100,m.y*s.height/100),n=m.size*Math.min(s.width,s.height)/100*(m.size>28?.9:1),size=Math.max(6,Math.min(96,n)),w=Math.max(8,m.text.length*size*.7);put({id:newId(),kind:'annotation',label:m.text,x:q.x-w/2,y:q.y-size*.65,width:w,height:size*1.3,style:{...a,fontSize:size,textColor:a.stroke,textAlign:'center',bold:true}})}
 if(!made.length)throw Error('這個物件沒有可以編輯的線條');
 const shell:Shape[]=[];if(keep){const q:Shape={...s,bare:true,...(path?{groupId:path}:{})};delete q.glyph;delete q.rings;shell.push(q)}
 let next:Drawing={...d,shapes:[]};for(const q of d.shapes)if(q.id===id)for(const n of [...shell,...made])next=addShape(next,n);else next={...next,shapes:[...next.shapes,q]};
 return {drawing:next,ids:made.map(q=>q.id)};
}
interface Edge{readonly seg:Seg;readonly from:number;readonly to:number;/** Which line it was cut from, and where on it. */readonly of:number;readonly at:readonly [number,number]}
interface Net{readonly nodes:P[];readonly edges:Edge[];readonly crossing:ReadonlySet<number>}
/** Where two lines or curves meet, as places on both. */
function meet(a:Seg,b:Seg):[number,number][]{
 const out:[number,number][]=[],keep=(t:number,u:number)=>{if(t<-1e-6||t>1+1e-6||u<-1e-6||u>1+1e-6)return;t=Math.max(0,Math.min(1,t));u=Math.max(0,Math.min(1,u));if(gap(pointAt(a,t),pointAt(b,u))<NEAR&&!out.some(([v])=>gap(pointAt(a,v),pointAt(a,t))<NEAR))out.push([t,u])};
 const n=a.c?24:1,m=b.c?24:1,p=Array.from({length:n+1},(_,i)=>pointAt(a,i/n)),q=Array.from({length:m+1},(_,i)=>pointAt(b,i/m));
 for(let i=0;i<n;i++)for(let j=0;j<m;j++){
  const ax=p[i+1].x-p[i].x,ay=p[i+1].y-p[i].y,bx=q[j+1].x-q[j].x,by=q[j+1].y-q[j].y,k=ax*by-ay*bx,ox=q[j].x-p[i].x,oy=q[j].y-p[i].y;if(Math.abs(k)<1e-12)continue;
  let t=(ox*by-oy*bx)/k,u=(ox*ay-oy*ax)/k;if(t<-.2||t>1.2||u<-.2||u>1.2)continue;t=(i+t)/n;u=(j+u)/m;
  for(let r=0;r<12&&(a.c||b.c);r++){const f=pointAt(a,t),g=pointAt(b,u),v=slopeAt(a,t),w=slopeAt(b,u),e=v.x*-w.y+v.y*w.x;if(Math.abs(e)<1e-12)break;const x=g.x-f.x,y=g.y-f.y,dt=(x*-w.y+y*w.x)/e,du=(v.x*y-v.y*x)/e;t+=dt;u+=du;if(Math.abs(dt)+Math.abs(du)<1e-12)break}
  keep(t,u);
 }
 // Ends that lie on the other line, also where both run along each other.
 const on=(s:Seg,e:P):number|undefined=>{const k=s.c?48:1;let best=0,least=Infinity;for(let i=0;i<=k;i++){const l=gap(pointAt(s,i/k),e);if(l<least){least=l;best=i/k}}for(let r=0;r<12;r++){const f=pointAt(s,best),v=slopeAt(s,best),l=v.x*v.x+v.y*v.y;if(!l)break;best=Math.max(0,Math.min(1,best+((e.x-f.x)*v.x+(e.y-f.y)*v.y)/l))}return gap(pointAt(s,best),e)<NEAR?best:undefined};
 for(const u of [0,1]){const t=on(a,pointAt(b,u));if(t!==undefined)keep(t,u);const v=on(b,pointAt(a,u));if(v!==undefined)keep(u,v)}
 return out;
}
/** Everything cut at every meeting point, with ends that touch made one. */
function network(segs:readonly Seg[]):Net{
 if(segs.length>600)throw Error('選取的線條太多，請分次做');const cuts=segs.map(()=>[0,1]),boxes=segs.map(s=>boundsOf([{segs:[s]}])),crossing=new Set<number>(),points:P[]=[];
 for(let i=0;i<segs.length;i++)for(let j=i+1;j<segs.length;j++){const a=boxes[i],b=boxes[j];if(a.x>b.x+b.width+NEAR||b.x>a.x+a.width+NEAR||a.y>b.y+b.height+NEAR||b.y>a.y+a.height+NEAR)continue;for(const [t,u] of meet(segs[i],segs[j])){cuts[i].push(t);cuts[j].push(u);if(!(t<1e-6||t>1-1e-6)||!(u<1e-6||u>1-1e-6))points.push(pointAt(segs[i],t))}}
 const nodes:P[]=[],grid=new Map<string,number[]>(),cell=(v:number)=>Math.floor(v/(NEAR*4));
 const node=(p:P):number=>{const x=cell(p.x),y=cell(p.y);for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(const k of grid.get(i+' '+j)??[])if(gap(nodes[k],p)<NEAR*2)return k;const k=nodes.push(p)-1,key=x+' '+y;grid.set(key,[...(grid.get(key)??[]),k]);return k};
 const edges:Edge[]=[];segs.forEach((s,of)=>{const at=[...new Set(cuts[of])].sort((a,b)=>a-b);let last=0;for(let i=1;i<at.length;i++){const q=piece(s,at[last],at[i]);if(gap(q.a,q.b)<NEAR*2&&gap(q.a,pointAt(q,.5))<NEAR*2){if(i<at.length-1)continue;const e=edges[edges.length-1];if(e&&e.of===of){const p=piece(s,e.at[0],1);edges[edges.length-1]={...e,seg:p,to:node(p.b),at:[e.at[0],1]}}continue}
  const from=node(q.a),to=node(q.b),mid=pointAt(q,.5);if(!edges.some(e=>(e.from===from&&e.to===to||e.from===to&&e.to===from)&&gap(pointAt(e.seg,.5),mid)<NEAR*2))edges.push({seg:{...q,a:nodes[from],b:nodes[to]},from,to,of,at:[at[last],at[i]]});last=i}});
 for(const p of points)crossing.add(node(p));return {nodes,edges,crossing};
}
interface Half{readonly edge:number;readonly back:boolean;readonly from:number;readonly to:number;readonly angle:number;readonly later:number}
/** Walk around every area with its inside on the same hand. */
function walks(net:Net,use:(h:Half)=>boolean):Half[][]{
 const key=(h:Half)=>h.edge*2+(h.back?1:0),leave=(edge:number,back:boolean):Half=>{const e=net.edges[edge],s=back?reversed(e.seg):e.seg,v=slopeAt(s,0),dir=(t:number)=>{const p=pointAt(s,t);return Math.atan2(p.y-s.a.y,p.x-s.a.x)},angle=Math.hypot(v.x,v.y)>1e-9?Math.atan2(v.y,v.x):dir(.01);return {edge,back,from:back?e.to:e.from,to:back?e.from:e.to,angle,later:s.c?dir(.12):angle}};
 const half=net.edges.flatMap((_,i)=>[leave(i,false),leave(i,true)]).filter(use);
 const wrap=(v:number)=>{while(v>Math.PI)v-=2*Math.PI;while(v<=-Math.PI)v+=2*Math.PI;return v},at=new Map<number,Half[]>();for(const h of half)at.set(h.from,[...(at.get(h.from)??[]),h]);
 // How far to turn from the way back to the next line; lines that leave together are told apart a little later.
 const turn=(from:Half,h:Half)=>{let v=wrap(from.angle-h.angle);if(Math.abs(v)<2e-3)v=wrap(from.later-h.later);return v<=0?v+2*Math.PI:v};
 const done=new Set<number>(),out:Half[][]=[];
 for(const h of half){if(done.has(key(h)))continue;const list:Half[]=[];let now:Half|undefined=h;
  while(now&&!done.has(key(now))){done.add(key(now));list.push(now);const back:Half=leave(now.edge,!now.back),next:Half[]=at.get(now.to)??[];let best:Half|undefined=next.find(q=>key(q)===key(back)),least=Infinity;for(const q of next){const v=q===best&&key(q)===key(back)?2*Math.PI:turn(back,q);if(v<least){least=v;best=q}}now=best}
  if(list.length&&list[0].from===list[list.length-1].to)out.push(list)}
 return out;
}
const segAt=(net:Net,h:Half)=>h.back?reversed(net.edges[h.edge].seg):net.edges[h.edge].seg;
const area=(p:readonly P[])=>p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a.x*b.y-b.x*a.y},0)/2;
/** Pieces of the same line that follow each other are one again. */
function mend(net:Net,list:readonly Half[],closed=true):Seg[]{
 const cut=(h:Half)=>{const e=net.edges[h.edge];return h.back?{of:e.of,a:e.at[1],b:e.at[0]}:{of:e.of,a:e.at[0],b:e.at[1]}};let from=0;
 if(closed)for(let i=0;i<list.length;i++){const p=cut(list[(i+list.length-1)%list.length]),q=cut(list[i]);if(p.of!==q.of||Math.abs(p.b-q.a)>1e-6){from=i;break}}
 const out:Seg[]=[],turned=[...list.slice(from),...list.slice(0,from)];let last:{of:number;a:number;b:number}|undefined;
 for(const h of turned){const s=segAt(net,h),c=cut(h),old=out[out.length-1];
  if(old&&!old.c&&!s.c){const x=old.b.x-old.a.x,y=old.b.y-old.a.y,u=s.b.x-s.a.x,v=s.b.y-s.a.y;if(Math.abs(x*v-y*u)<=1e-4*Math.hypot(x,y)*Math.hypot(u,v)&&x*u+y*v>0){out[out.length-1]={a:old.a,b:s.b};last=undefined;continue}}
  if(old?.c&&last&&last.of===c.of&&Math.abs(last.b-c.a)<1e-6){// Curves are joined by the lengths they were cut to.
   const k=(c.b-last.a)/(last.b-last.a),e=(c.b-last.a)/(c.b-c.a),p=old.c[0],q=s.c![1];out[out.length-1]={a:old.a,b:s.b,c:[{x:old.a.x+(p.x-old.a.x)*k,y:old.a.y+(p.y-old.a.y)*k},{x:s.b.x+(q.x-s.b.x)*e,y:s.b.y+(q.y-s.b.y)*e}]};last={...last,b:c.b};continue}
  out.push(s);last=c}
 return out;
}
/** A place just beside the longest piece of a walk, on its inside. */
function beside(net:Net,list:readonly Half[]):P{
 let best=list[0],most=-1;for(const h of list){const s=segAt(net,h),l=gap(s.a,pointAt(s,.5))+gap(pointAt(s,.5),s.b);if(l>most){most=l;best=h}}
 const s=segAt(net,best),p=pointAt(s,.5),v=slopeAt(s,.5),l=Math.hypot(v.x,v.y)||1,by=Math.min(.05,most/20);return {x:p.x-v.y/l*by,y:p.y+v.x/l*by};
}
type Run={segs:Seg[];closed:boolean};
/** Holes go to the smallest outline around them. */
function withHoles(list:readonly {segs:Seg[]}[]):Run[][]{
 const rings=list.map(r=>{const p=flat(r);return {r,p,a:area(p)}}).filter(r=>Math.abs(r.a)>.01),outer=rings.filter(r=>r.a>0).sort((a,b)=>a.a-b.a),out=outer.map(r=>[{segs:r.r.segs,closed:true}]);
 for(const h of rings.filter(r=>r.a<0)){const q=pointAt(h.r.segs[0],.5),i=outer.findIndex(o=>o.a>-h.a+.01&&inside(q,o.p));if(i>=0)out[i].push({segs:h.r.segs,closed:true})}
 return out;
}
const isLine=(c:Contour)=>!c.closed;
/** New outlines of the chosen shapes. `owner` says whose look a piece keeps. */
export function operate(shapes:readonly (readonly Contour[])[],what:ShapeOperation):{runs:Run[];owner:number}[]{
 if(what==='join')return joined(shapes);
 const rings=shapes.map(s=>s.filter(c=>c.closed).map(c=>flat(c,48))),has=(p:P)=>rings.map(list=>list.reduce((n,r)=>n+(inside(p,r)?1:0),0)%2===1);
 const source:Seg[]=[];if(what==='trim'||what==='fragment')shapes.forEach(s=>s.forEach(c=>source.push(...c.segs)));else shapes.forEach(s=>s.filter(c=>c.closed).forEach(c=>source.push(...c.segs)));
 const areas=rings.map((r,i)=>r.length?i:-1).filter(i=>i>=0);if(what!=='trim'&&!areas.length)throw Error('要有封閉的圖形才能做');if((what==='intersect'||what==='subtract'||what==='combine'||what==='union')&&areas.length<2)throw Error('請選兩個以上封閉的圖形；用線切開請選「分割」');
 const net=network(source.filter(s=>gap(s.a,s.b)>NEAR||s.c));
 if(what==='trim'){
  // Every stretch between two meeting points becomes a line of its own.
  const at=net.nodes.map(():number[]=>[]);net.edges.forEach((e,i)=>{at[e.from].push(i);if(e.to!==e.from)at[e.to].push(i)});const stop=(n:number)=>at[n].length!==2||net.crossing.has(n),used=new Set<number>(),out:{runs:Run[];owner:number}[]=[],ownerOf:number[]=[];shapes.forEach((s,i)=>s.forEach(c=>c.segs.forEach(q=>{if(gap(q.a,q.b)>NEAR||q.c)ownerOf.push(i)})));
  const follow=(i:number,from:number)=>{const list:Half[]=[];let e=i,n=from;for(;;){used.add(e);const back=net.edges[e].from!==n;list.push({edge:e,back,from:n,to:back?net.edges[e].from:net.edges[e].to,angle:0,later:0});n=list[list.length-1].to;if(stop(n))break;const go=at[n].find(q=>!used.has(q));if(go===undefined)break;e=go}out.push({runs:[{segs:mend(net,list,false),closed:list[0].from===n&&list.length>0}],owner:ownerOf[net.edges[i].of]})};
  net.nodes.forEach((_,n)=>{if(stop(n))for(const e of at[n])if(!used.has(e))follow(e,n)});net.edges.forEach((e,i)=>{if(!used.has(i))follow(i,e.from)});return out;
 }
 // Lines that end in the open cut nothing.
 const live=new Set(net.edges.map((_,i)=>i));for(let again=true;again;){again=false;const n=new Map<number,number>();for(const i of live){const e=net.edges[i];n.set(e.from,(n.get(e.from)??0)+1);n.set(e.to,(n.get(e.to)??0)+1)}for(const i of live){const e=net.edges[i];if(e.from!==e.to&&(n.get(e.from)===1||n.get(e.to)===1)){live.delete(i);again=true}}}
 const cells=walks(net,h=>live.has(h.edge)).map(list=>{const v=has(beside(net,list));return {list,v}}),count=(v:readonly boolean[])=>v.filter(Boolean).length;
 if(what==='fragment'){
  const kept=cells.filter(c=>count(c.v)),done=withHoles(kept.map(c=>({segs:mend(net,c.list)})));return done.map(runs=>{const p=flat(runs[0]),c=kept.find(k=>gap(segAt(net,k.list[0]).a,p[0])<NEAR*2&&Math.abs(area(k.list.flatMap(h=>flat({segs:[segAt(net,h)]}).slice(1)))-area(p))<1)??kept.find(k=>area(k.list.flatMap(h=>flat({segs:[segAt(net,h)]}).slice(1)))>0);return {runs,owner:c?c.v.lastIndexOf(true):areas[0]}});
 }
 const first=areas[0],wanted=(v:readonly boolean[])=>what==='union'?count(v)>0:what==='intersect'?count(v)===areas.length:what==='combine'?count(v)%2===1:v[first]&&count(v)===1,on=new Map<number,boolean>();for(const c of cells)for(const h of c.list)on.set(h.edge*2+(h.back?1:0),wanted(c.v));
 const edge=(h:Half)=>!!on.get(h.edge*2+(h.back?1:0))&&!on.get(h.edge*2+(h.back?0:1)),done=withHoles(walks(net,edge).map(list=>({segs:mend(net,list)})));
 if(!done.length)throw Error(what==='intersect'?'這些圖形沒有重疊的地方':'結果沒有剩下圖形');return done.map(runs=>({runs,owner:first}));
}
/** Open lines put end to end, the nearest ends first. */
function joined(shapes:readonly (readonly Contour[])[]):{runs:Run[];owner:number}[]{
 const open=shapes.flatMap((s,owner)=>s.filter(isLine).map(c=>({segs:[...c.segs],owner})));if(open.length<2&&!(open.length===1&&open[0].segs.length>1))throw Error('請選兩條以上沒有封閉的線');
 const end=(l:{segs:Seg[]},tail:boolean)=>tail?l.segs[l.segs.length-1].b:l.segs[0].a,list=[...open];
 while(list.length>1){let best={i:0,j:1,a:true,b:false},least=Infinity;for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)for(const a of [true,false])for(const b of [true,false]){const l=gap(end(list[i],a),end(list[j],b));if(l<least){least=l;best={i,j,a,b}}}
  const p=list[best.i],q=list[best.j],turned=(s:Seg[])=>[...s].reverse().map(reversed),left=best.a?p.segs:turned(p.segs),right=best.b?turned(q.segs):q.segs,from=left[left.length-1].b,to=right[0].a;list.splice(best.j,1);list[best.i]={owner:p.owner,segs:[...left,...(least>NEAR?[{a:from,b:to}]:[]),...(least>NEAR?right:[{...right[0],a:from},...right.slice(1)])]}}
 const segs=list[0].segs,a=segs[0].a,b=segs[segs.length-1].b,closed=segs.length>1&&gap(a,b)<.5;if(closed)segs[segs.length-1]={...segs[segs.length-1],b:a};return [{runs:[{segs,closed}],owner:list[0].owner}];
}
/** While a part is edited, its ports go with the outline: the shell keeps the size of what filled it before. */
export function fitShell(before:Drawing,after:Drawing,ids:readonly string[]):Drawing{
 const set=new Set(ids),groups=new Set(before.shapes.filter(s=>set.has(s.id)).map(s=>s.groupId)),shell=before.shapes.find(s=>s.bare&&s.kind!=='node'&&!s.locked&&!s.rotation&&!set.has(s.id)&&groups.has(s.groupId));if(!shell||!ids.length)return after;
 const a=selectionBounds(before,ids),b=selectionBounds(after,ids),same=(['x','y','width','height'] as const).every(k=>Math.abs(a[k]-shell[k])<1);return same?{...after,shapes:after.shapes.map(s=>s.id===shell.id?{...s,x:b.x,y:b.y,width:b.width,height:b.height}:s)}:after;
}
/** The chosen shapes replaced by what the operation makes of them. Parts with ports are refused, as wires would hang loose. */
export function shapeOperation(d:Drawing,ids:readonly string[],what:ShapeOperation,newId:()=>string):{drawing:Drawing;ids:string[]}{
 const set=new Set(expandGroups(d,ids)),list=d.shapes.filter(s=>set.has(s.id));if(list.some(s=>s.locked||s.hidden))throw Error('有元件鎖定了；先解除鎖定');
 const wired=new Set(d.connectors.flatMap(w=>[w.from.shapeId,w.to.shapeId])),use=list.filter(s=>!s.bare&&s.kind!=='annotation'&&s.kind!=='image');if(use.some(s=>wired.has(s.id)))throw Error('接了線的元件不能切割；先把線移開');
 if(!use.length||use.length<2&&what!=='trim'&&what!=='join'&&!(what==='fragment'&&contoursOf(use[0]).length>1))throw Error('請選兩個以上的圖形');
 const made=operate(use.map(contoursOf),what);if(made.length>400)throw Error('切出來的塊數太多，請分次做');
 const last=d.shapes.lastIndexOf(use[use.length-1]),layer=use[0].layer,out=made.map(m=>{const a={...defaultStyle,...use[m.owner].style};if(m.runs.some(r=>r.closed)&&what!=='trim'){delete a.startHead;delete a.endHead}return {...shapeOf(newId(),m.runs,what==='trim'?{...a,fill:'none'}:a),...(layer?{layer}:{})}});
 const gone=new Set(use.map(s=>s.id));let next:Drawing={...d,shapes:[]};d.shapes.forEach((s,i)=>{if(!gone.has(s.id))next={...next,shapes:[...next.shapes,s]};if(i===last)for(const q of out)next=addShape(next,q)});
 return {drawing:next,ids:out.map(s=>s.id)};
}
