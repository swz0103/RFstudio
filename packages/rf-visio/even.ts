import {type Drawing,portPosition,shapeBounds,shapePorts,topGroup,expandGroups,type Shape} from "./drawing";
import {translate,type Unit} from "./arrange";
import {isLoose} from "./junction";
import {netOf} from "./page-setup";
import {portDirection,refreshSmart} from "./smart-route";
import {MM,spec} from "./symbols";
interface Item{readonly unit:Unit;/** Where wires pass through it: the level of its side ports, the middle of the ones above and below. */readonly ax:number;readonly ay:number;/** Its own middle, by which it is counted to a row. */readonly mid:number;readonly foot:boolean;x:number;y:number}
const median=(v:readonly number[])=>{const s=[...v].sort((a,b)=>a-b);return s.length%2?s[s.length>>1]:(s[s.length/2-1]+s[s.length/2])/2};
const whole=(v:number)=>Math.round(v/MM)*MM;
/** Lines and shapes that touch are one picture and move as one; so does what a wire ties to a picture, and what lies in its middle. */
function joined(d:Drawing,start:readonly Unit[],drawn:(u:Unit)=>boolean):Unit[]{
 const T=MM,touch=(a:Unit,b:Unit)=>a.x<=b.x+b.width+T&&b.x<=a.x+a.width+T&&a.y<=b.y+b.height+T&&b.y<=a.y+a.height+T,whole=new Set<Unit>();let units=[...start];
 const merge=(tied:(a:Unit,b:Unit)=>boolean):boolean=>{
  const up=units.map((_,i)=>i),root=(i:number):number=>{while(up[i]!==i)i=up[i]=up[up[i]];return i};let any=false;
  for(let i=0;i<units.length;i++)for(let j=i+1;j<units.length;j++)if(tied(units[i],units[j])){up[root(i)]=root(j);any=true}
  if(!any)return false;const all=new Map<number,Unit[]>();units.forEach((u,i)=>{const k=root(i),l=all.get(k);if(l)l.push(u);else all.set(k,[u])});
  units=[...all.values()].map(l=>{if(l.length===1)return l[0];const x=Math.min(...l.map(u=>u.x)),y=Math.min(...l.map(u=>u.y)),u:Unit={members:l.flatMap(u=>u.members),x,y,width:Math.max(...l.map(u=>u.x+u.width))-x,height:Math.max(...l.map(u=>u.y+u.height))-y};whole.add(u);return u});return true;
 };
 const free=new Set(units.filter(drawn));merge((a,b)=>(free.has(a)||free.has(b))&&touch(a,b));
 for(let more=true;more;){more=false;
  const home=new Map(units.flatMap(u=>u.members.map(s=>[s.id,u] as const))),ties=new Map<Unit,Set<Unit>>();for(const w of d.connectors){const a=home.get(w.from.shapeId),b=home.get(w.to.shapeId);if(a&&b&&a!==b&&(whole.has(a)||whole.has(b)))for(const [p,q] of [[a,b],[b,a]] as const){const l=ties.get(p);if(l)l.add(q);else ties.set(p,new Set([q]))}}
  if(ties.size&&merge((a,b)=>!!ties.get(a)?.has(b)))more=true;if(whole.size&&merge((a,b)=>(whole.has(a)||whole.has(b))&&touch(a,b)))more=true;
 }
 return units;
}
/** Things that nearly stand in a row or a column stand exactly so, and the spaces within a row become equal. Nothing changes its order;
 * frames around other things, locked and hidden things stay, and a text goes with the part beside it. */
export function evenOut(d:Drawing,ids?:readonly string[]):Drawing{
 const want=ids?.length?new Set(expandGroups(d,ids)):undefined,byKey=new Map<string,Shape[]>();for(const s of d.shapes)if(!want||want.has(s.id)){const k=topGroup(s)===undefined?"s"+s.id:"g"+topGroup(s),u=byKey.get(k);if(u)u.push(s);else byKey.set(k,[s])}
 const units=[...byKey.values()].filter(m=>m.every(s=>!s.locked&&!s.hidden)).map((members):Unit=>{const b=members.map(shapeBounds),x=Math.min(...b.map(q=>q.x)),y=Math.min(...b.map(q=>q.y));return {members,x,y,width:Math.max(...b.map(q=>q.x+q.width))-x,height:Math.max(...b.map(q=>q.y+q.height))-y}});
 const word=(u:Unit)=>u.members.every(s=>s.kind==="annotation"),drawn=(u:Unit)=>u.members.every(s=>s.kind==="node"||!shapePorts(s).length),inside=(o:Unit,u:Unit)=>o.x>=u.x&&o.y>=u.y&&o.x+o.width<=u.x+u.width&&o.y+o.height<=u.y+u.height;
 const words=units.filter(word),dots=units.filter(u=>u.members.every(isLoose)),solid=units.filter(u=>!word(u)&&!dots.includes(u)),frames=solid.filter(u=>drawn(u)&&solid.some(o=>o!==u&&inside(o,u)&&o.width*o.height<u.width*u.height*.9&&o.width>1&&o.height>1)),things=joined(d,solid.filter(u=>!frames.includes(u)),drawn);
 if(things.length<2)throw Error("至少要有兩個元件才能對齊");
 const net=netOf(d.page),on=(v:number,k:"x"|"y")=>whole(v-net[k])+net[k];
 const items=things.map((unit):Item=>{const p=unit.members.flatMap(s=>shapePorts(s).map(q=>({at:portPosition(d,{shapeId:s.id,portId:q.id}),v:portDirection(d,{shapeId:s.id,portId:q.id})}))),side=p.find(q=>q.v.x),up=p.find(q=>q.v.y);/* An antenna beside the row stands on its line. */const foot=!side&&p.length===1&&up?.v.y===1&&spec(unit.members[0]!.kind).group==="天線"?up:undefined;const ay=((side??foot)?.at.y??unit.y+unit.height/2)-unit.y;return {unit,foot:!!foot,mid:foot?unit.height/2:ay,ax:(up?.at.x??unit.x+unit.width/2)-unit.x,ay,x:unit.x,y:unit.y}});
 // Rows: what overlaps the row by more than half of the smaller one belongs to it.
 const rows:Item[][]=[];for(const q of [...items].sort((a,b)=>a.y+a.mid-b.y-b.mid)){const mid=q.y+q.mid,row=rows.find(r=>Math.abs(median(r.map(o=>o.y+o.mid))-mid)<Math.min(q.unit.height,...r.map(o=>o.unit.height))/2+1&&!r.some(o=>o.x<q.x+q.unit.width-1&&q.x<o.x+o.unit.width-1));if(row)row.push(q);else rows.push([q])}
 for(const r of rows){const firm=r.filter(q=>!q.foot),level=on(median((firm.length?firm:r).map(q=>q.y+q.ay)),"y");for(const q of r)q.y=level-q.ay;r.sort((a,b)=>a.x-b.x)}
 const fixed:number[]=[],edge=(q:Item)=>q.x+q.unit.width;
 for(const r of [...rows].sort((a,b)=>b.length-a.length)){
  const spaces=r.slice(1).map((q,i)=>Math.max(0,q.x-edge(r[i]))),gap=Math.max(2*MM,whole(spaces.length?median(spaces):0)),held=r.map(q=>{const c=q.x+q.ax,t=fixed.filter(v=>Math.abs(v-c)<Math.max(4*MM,q.unit.width/2)).sort((a,b)=>Math.abs(a-c)-Math.abs(b-c))[0];return t===undefined?undefined:t-q.ax});
  // Two things of one row never take the same column, nor one that would lay them over each other.
  let right=-Infinity;for(let i=0;i<r.length;i++){const h=held[i];if(h===undefined)continue;if(h<right+2*MM)held[i]=undefined;else right=h+r[i].unit.width}
  const first=held.findIndex(h=>h!==undefined);
  if(first<0){r[0].x=on(r[0].x+r[0].ax,"x")-r[0].ax;for(let i=1;i<r.length;i++)r[i].x=edge(r[i-1])+gap}
  else{r[first].x=held[first]!;for(let i=first-1;i>=0;i--)r[i].x=r[i+1].x-gap-r[i].unit.width;
   for(let i=first+1;i<r.length;i++){let j=i;while(j<r.length&&held[j]===undefined)j++;const between=r.slice(i,j),from=edge(r[i-1]);
    if(j<r.length){const room=held[j]!-from-between.reduce((n,q)=>n+q.unit.width,0),each=room/(between.length+1);if(each<MM&&between.length){for(const q of between)q.x=edge(r[r.indexOf(q)-1])+gap;r[j].x=Math.max(held[j]!,edge(r[j-1])+gap)}else{for(const [n,q] of between.entries())q.x=from+whole(each*(n+1)+between.slice(0,n).reduce((v,o)=>v+o.unit.width,0));r[j].x=held[j]!}i=j}
    else{for(const q of between)q.x=edge(r[r.indexOf(q)-1])+gap;break}}}
  for(const q of r)if(!fixed.some(v=>Math.abs(v-q.x-q.ax)<.01))fixed.push(q.x+q.ax);
 }
 // Three rows or more stand equally far apart.
 const lines=rows.map(r=>({r,top:Math.min(...r.map(q=>q.y)),foot:Math.max(...r.map(q=>q.y+q.unit.height))})).sort((a,b)=>a.top-b.top),gaps=lines.slice(1).map((l,i)=>l.top-lines[i].foot);
 if(gaps.length>1&&gaps.every(g=>g>=0)){const g=whole(median(gaps));let foot=lines[0].foot;for(const l of lines.slice(1)){const by=on(l.r[0].y+l.r[0].ay+foot+g-l.top,"y")-l.r[0].y-l.r[0].ay;for(const q of l.r)q.y+=by;foot=l.foot+by}}
 const middle=(u:Unit)=>({x:u.x+u.width/2,y:u.y+u.height/2}),side=[...words,...dots].flatMap(u=>{const c=middle(u),o=items.map(q=>({q,l:Math.hypot(Math.max(q.unit.x-c.x,0,c.x-q.unit.x-q.unit.width),Math.max(q.unit.y-c.y,0,c.y-q.unit.y-q.unit.height))})).sort((a,b)=>a.l-b.l)[0];return o.l<15*MM?[{u,q:o.q}]:[]});
 // Nothing may come to lie on something else; then the rows are made level and the places along them stay.
 const own=items.map(q=>{const l=[q.unit,...side.filter(v=>v.q===q&&words.includes(v.u)).map(v=>v.u)],x=Math.min(...l.map(u=>u.x)),y=Math.min(...l.map(u=>u.y));return {q,x,y,r:Math.max(...l.map(u=>u.x+u.width)),b:Math.max(...l.map(u=>u.y+u.height))}});
 const over=(along:boolean)=>own.some((a,i)=>own.some((b,j)=>{if(j<=i)return false;const lap=(p:number,q:number,v:number,w:number)=>Math.min(a.r+p,b.r+v)-Math.max(a.x+p,b.x+v)>1&&Math.min(a.b+q,b.b+w)-Math.max(a.y+q,b.y+w)>1,dx=(q:Item)=>along?q.x-q.unit.x:0;return lap(dx(a.q),a.q.y-a.q.unit.y,dx(b.q),b.q.y-b.q.unit.y)&&!lap(0,0,0,0)}));
 if(over(true)){if(over(false))throw Error("這樣排會讓圖形疊在一起；請只選要對齊的幾個");for(const q of items)q.x=q.unit.x}
 const to=new Map(items.map(q=>[q.unit,{x:q.x-q.unit.x,y:q.y-q.unit.y}]));
 // A frame goes with what is in it, when that is one thing; around several it stays.
 for(const f of frames){const within=items.filter(({unit:u})=>u.x<f.x+f.width&&f.x<u.x+u.width&&u.y<f.y+f.height&&f.y<u.y+u.height);if(within.length===1)to.set(f,to.get(within[0].unit)!)}
 // A text and a loose end keep their place beside the nearest thing.
 for(const {u,q} of side)to.set(u,to.get(q.unit)!);
 return refreshSmart(d,translate(d,[...to.keys()],u=>to.get(u)!));
}
