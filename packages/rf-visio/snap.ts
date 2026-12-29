import {MM,netOf} from "./page-setup";
import {setPage,expandGroups,portPosition,selectionBounds,shapeBounds,shapePorts,topGroup,type Drawing,type Shape} from "./drawing";
import {isLoose,middleOf} from "./junction";
import {distributeShapes,translate} from "./arrange";
import {refreshSmart} from "./smart-route";
import type {Point} from "./interaction";
export type Net={readonly step:number;readonly x:number;readonly y:number};
/** The way to the nearest line of the grid. */
const toLine=(v:number,zero:number,step:number)=>{const by=Math.round((v-zero)/step)*step+zero-v;return Math.abs(by)<1e-6?0:by};
/** The point that belongs on the grid: the first port of a circuit symbol, so wires run on the lines; the lower left corner of anything else, where its coordinates count from. */
export function anchorOf(d:Drawing,ids:readonly string[]):Point{
 const all=new Set(expandGroups(d,ids)),list=d.shapes.filter(q=>all.has(q.id)),hold=list.find(q=>q.bare)??(list.length===1&&list[0].kind!=='block'?list[0]:undefined),port=hold&&shapePorts(hold)[0];
 if(hold&&isLoose(hold))return middleOf(hold);if(port)return portPosition(d,{shapeId:hold.id,portId:port.id});const b=selectionBounds(d,ids);return {x:b.x,y:b.y+b.height};
}
/** Things that move as one: a group, or a shape on its own. Locked and hidden ones stay where they are. */
function units(d:Drawing,ids?:readonly string[]):Shape[][]{
 const want=ids&&new Set(expandGroups(d,ids)),out=new Map<string,Shape[]>();
 for(const q of d.shapes)if(!want||want.has(q.id)){const k=topGroup(q)===undefined?'s'+q.id:'g'+topGroup(q),u=out.get(k);if(u)u.push(q);else out.set(k,[q])}
 return [...out.values()].filter(u=>u.every(q=>!q.locked&&!q.hidden));
}
const names=(u:readonly Shape[])=>u.map(q=>q.id);
function shift(d:Drawing,moves:readonly {readonly members:Shape[];readonly by:Point}[]):Drawing{
 const go=moves.filter(m=>m.by.x||m.by.y);if(!go.length)return d;
 const by=new Map(go.map(m=>[m.members,m.by]));return refreshSmart(d,translate(d,go.map(m=>({members:m.members,x:0,y:0,width:0,height:0})),u=>by.get(u.members)!));
}
/** Every chosen thing goes to its own nearest place on the grid. */
export function snapEach(d:Drawing,ids:readonly string[],net:Net):Drawing{
 return shift(d,units(d,ids).map(members=>{const a=anchorOf(d,names(members));return {members,by:{x:toLine(a.x,net.x,net.step),y:toLine(a.y,net.y,net.step)}}}));
}
/** Equal gaps, as near as half a millimetre allows: a gap of 10.33 mm would take everything off the grid. */
export function spreadShapes(d:Drawing,ids:readonly string[],axis:'horizontal'|'vertical'):Drawing{
 const next=distributeShapes(d,ids,axis),k=axis==='horizontal'?'x':'y',net=netOf(d.page),was=new Map(d.shapes.map(s=>[s.id,s[k]]));
 return shift(next,units(next,ids).map(members=>{const moved=members.some(q=>was.get(q.id)!==q[k]),by=moved?toLine(Math.min(...members.map(q=>shapeBounds(q)[k])),net[k],MM/2):0;return {members,by:{x:k==='x'?by:0,y:k==='y'?by:0}}}));
}
/** The chosen things go to the grid together and keep their places among each other. `along` leaves the other direction alone. */
export function snapTogether(d:Drawing,ids:readonly string[],net:Net,along?:'x'|'y'):Drawing{
 const members=units(d,ids).flat();if(!members.length)return d;const a=anchorOf(d,names(members)),to=(k:'x'|'y')=>along&&along!==k?0:toLine(a[k],net[k],net.step);
 return shift(d,[{members,by:{x:to('x'),y:to('y')}}]);
}
/** A whole page goes to the grid without being pulled apart: things that touch, are wired or stand closer than one
 * step move as one piece, by at most half a step, to where most of their corners meet the lines. */
/** The end of a line held to every fifteenth degree: level, upright and halfway on the grid, else a whole number of steps long. */
export function turnedEnd(from:{x:number;y:number},p:{x:number;y:number},net?:Net):{x:number;y:number}{
 const x=p.x-from.x,y=p.y-from.y,n=Math.round(Math.atan2(y,x)/(Math.PI/12)),t=n*Math.PI/12,c=Math.cos(t),s=Math.sin(t),l=x*c+y*s,on=(v:number,k:'x'|'y')=>net?+(Math.round((v-net[k])/net.step)*net.step+net[k]).toFixed(3):v;
 if(n%12===0)return {x:on(from.x+l*c,'x'),y:from.y};if(n%6===0)return {x:from.x,y:on(from.y+l*s,'y')};
 if(n%3===0){const to=on(from.x+l*c,'x'),by=Math.abs(to-from.x);return {x:to,y:from.y+by*Math.sign(s)}}
 const far=net?Math.max(1,Math.round(l/net.step))*net.step:l;return {x:from.x+far*c,y:from.y+far*s};
}
export function snapPage(d:Drawing,net:Net):Drawing{
 const all=units(d),boxes=all.map(u=>{const b=u.map(shapeBounds);return [Math.min(...b.map(q=>q.x)),Math.min(...b.map(q=>q.y)),Math.max(...b.map(q=>q.x+q.width)),Math.max(...b.map(q=>q.y+q.height))]}),root=all.map((_,i)=>i);
 const find=(i:number):number=>{while(root[i]!==i)i=root[i]=root[root[i]];return i},near=(a:readonly number[],b:readonly number[])=>a[0]<b[2]+net.step&&b[0]<a[2]+net.step&&a[1]<b[3]+net.step&&b[1]<a[3]+net.step;
 for(let i=0;i<all.length;i++)for(let j=0;j<i;j++)if(find(i)!==find(j)&&near(boxes[i],boxes[j]))root[find(i)]=find(j);
 const home=new Map(all.flatMap((u,i)=>u.map(q=>[q.id,i] as const)));for(const w of d.connectors){const a=home.get(w.from.shapeId),b=home.get(w.to.shapeId);if(a!==undefined&&b!==undefined)root[find(a)]=find(b)}
 const pieces=new Map<number,number[]>();all.forEach((_,i)=>{const k=find(i),p=pieces.get(k);if(p)p.push(i);else pieces.set(k,[i])});
 return shift(d,[...pieces.values()].map(list=>{
  const solid=list.filter(i=>all[i].some(q=>q.kind!=='annotation')),marks=(solid.length?solid:list).map(i=>anchorOf(d,names(all[i]))),best=(k:'x'|'y')=>{
   const ways=marks.map(a=>toLine(a[k],net[k],net.step)).sort((a,b)=>a-b);let count=0,by=0;
   for(let i=0,j=0;i<ways.length;i++){while(ways[i]-ways[j]>.2)j++;const n=i-j+1,mid=ways[(i+j)>>1];if(n>count||n===count&&Math.abs(mid)<Math.abs(by)){count=n;by=mid}}return by};
  return {members:list.flatMap(i=>all[i]),by:{x:best('x'),y:best('y')}};
 }));
}
/** Another paper size. Y counts from the lower edge, so the grid may move against the drawing; the drawing goes along by less than a step. */
export function resizePaper(d:Drawing,width:number,height:number):Drawing{
 const was=netOf(d.page),out=setPage(d,{width,height}),now=netOf(out.page),by=-toLine(now.y,was.y,was.step);if(!by||now.step!==was.step||!d.shapes.length)return out;
 const moved=shift(out,[{members:[...out.shapes],by:{x:0,y:by}}]),lines=out.page?.guides;return lines?setPage(moved,{guides:lines.map(q=>q.axis==='y'?{...q,position:q.position+by}:q)}):moved;
}
/** One press of an arrow key: to the next line of the grid, not just the same distance further. */
export function stepTo(v:number,zero:number,step:number,way:number):number{if(!way)return 0;const n=(v-zero)/step,to=way>0?Math.floor(n+1e-4)+1:Math.ceil(n-1e-4)-1;return to*step+zero-v}
