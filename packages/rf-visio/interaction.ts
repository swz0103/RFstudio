import { type Drawing, expandGroups, selectionBounds, stretchSelection, topGroup, setGeometry, transformPoint, shapeBounds, wirePoints, shapePorts, portPosition, type Endpoint } from "./drawing";
import {MM} from "./symbols";
export type Point={x:number;y:number};
export type Viewport={x:number;y:number;zoom:number};
export function worldPoint(p:Point,v:Viewport):Point {
 if(![p.x,p.y,v.x,v.y,v.zoom].every(Number.isFinite)||v.zoom<=0) throw new Error("Invalid viewport");
 return {x:(p.x-v.x)/v.zoom,y:(p.y-v.y)/v.zoom};
}
export function zoomAt(v:Viewport,p:Point,zoom:number):Viewport {
 const w=worldPoint(p,v);
 if(!Number.isFinite(zoom)||zoom<.01||zoom>100) throw new Error("Invalid zoom");
 return {x:p.x-w.x*zoom,y:p.y-w.y*zoom,zoom};
}
export type Drag={id:string;start:Point;origin:Point;base:Drawing;ids:readonly string[];/** Where the grid starts. */zero?:Point;/** Lines the user pulled out of the rulers. */lines?:readonly {readonly axis:"x"|"y";readonly position:number}[]};
export function previewDrag(d:Drag,p:Point,grid:number):Drawing {
 if(![p.x,p.y,grid].every(Number.isFinite)||grid<0)throw Error("Invalid drag");
 if(p.x===d.start.x&&p.y===d.start.y)return d.base;
 const snap=(v:number,zero:number)=>grid?Math.round((v-zero)/grid)*grid+zero:v;
 const dx=snap(d.origin.x+p.x-d.start.x,d.zero?.x??0)-d.origin.x,dy=snap(d.origin.y+p.y-d.start.y,d.zero?.y??0)-d.origin.y;
 const ids=new Set(d.ids);
 return {...d.base,shapes:d.base.shapes.map(s=>{if(!ids.has(s.id))return s;const x=s.x+dx,y=s.y+dy;if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid move");return {...s,x,y};})};
}

export function marqueeSelection(d:Drawing,start:Point,end:Point):string[]{
 if(![start.x,start.y,end.x,end.y].every(Number.isFinite))throw Error("Invalid selection bounds");
 const l=Math.min(start.x,end.x),r=Math.max(start.x,end.x),t=Math.min(start.y,end.y),b=Math.max(start.y,end.y);
 if(l===r||t===b)return [];
 return d.shapes.filter(s=>{if(s.hidden)return false;const a=shapeBounds(s);return a.x>=l-1e-9&&a.x+a.width<=r+1e-9&&a.y>=t-1e-9&&a.y+a.height<=b+1e-9;}).map(s=>s.id);
}

/** Wires that lie in the box from end to end. */
export function marqueeWires(d:Drawing,start:Point,end:Point):string[]{
 const l=Math.min(start.x,end.x),r=Math.max(start.x,end.x),t=Math.min(start.y,end.y),b=Math.max(start.y,end.y),seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 return l===r||t===b?[]:d.connectors.filter(w=>seen.has(w.from.shapeId)&&seen.has(w.to.shapeId)&&wirePoints(d,w).every(p=>p.x>=l&&p.x<=r&&p.y>=t&&p.y<=b)).map(w=>w.id);
}

export type ResizeHandle="nw"|"n"|"ne"|"e"|"se"|"s"|"sw"|"w";
/** Length and height of a part pulled one by one, or with `lock` both together, to whole steps at which its ports lie on whole steps too. */
export function stretchShape(d:Drawing,id:string,handle:ResizeHandle,delta:Point,step:number,lock=false):Drawing{
 const s=d.shapes.find(s=>s.id===id),free=resizeShape(d,id,handle,delta,lock),r=free.shapes.find(q=>q.id===id);if(!s||!r||!(step>0))return free;
 const ports=shapePorts(s),square=lock&&Math.abs(s.width-s.height)<1e-6,fit=(want:number,now:number,k:'x'|'y')=>{const good=(n:number)=>ports.every(p=>(square?['x','y'] as const:[k]).every(q=>Math.abs(p[q]*n-Math.round(p[q]*n))<1e-6)),n=Math.max(1,Math.round(want/step));if(Math.abs(want-now)<step/2)return now;for(let i=0;i<60;i++)for(const m of want/step>n?[n+i,n-i]:[n-i,n+i])if(m>0&&good(m))return m*step;return n*step};
 const hx=handle.includes('w')?-1:handle.includes('e')?1:0,hy=handle.includes('n')?-1:handle.includes('s')?1:0,w=hx?fit(r.width,s.width,'x'):s.width,h=hy?fit(r.height,s.height,'y'):s.height,a=transformPoint(s,0,0),b=transformPoint(s,hx*(w-s.width),hy*(h-s.height));
 return resizeShape(d,id,handle,{x:b.x-a.x,y:b.y-a.y},false);
}
/** Pull at the frame around everything chosen: a side changes one direction, a corner both, with `lock` in proportion.
 * With a step the size, and every place for a wire, ends on whole steps where that is possible. */
export function pullSelection(d:Drawing,ids:readonly string[],handle:ResizeHandle,by:Point,step:number,lock:boolean):Drawing{
 const b=selectionBounds(d,ids),hx=handle.includes('w')?-1:handle.includes('e')?1:0,hy=handle.includes('n')?-1:handle.includes('s')?1:0,at={x:hx<0?b.x+b.width:b.x,y:hy<0?b.y+b.height:b.y},all=new Set(expandGroups(d,ids));
 const ports=d.shapes.filter(s=>all.has(s.id)&&s.kind!=='node').flatMap(s=>shapePorts(s).map(p=>portPosition(d,{shapeId:s.id,portId:p.id}))),unit=Math.min(step,MM/2),whole=(v:number)=>Math.abs(v/unit-Math.round(v/unit))<1e-3;
 const fit=(k:'x'|'y',size:number,want:number)=>{if(size<1e-6)return 1;if(!(step>0))return Math.max(.01,want/size);if(Math.abs(want-size)<step/2)return 1;const first=Math.max(1,Math.round(want/step))*step,good=(to:number)=>ports.every(p=>whole((p[k]-at[k])*to/size));if(good(first))return first/size;
  // Else the nearest whole size at which wires still leave from a whole place, but never far from the hand.
  const fine=Math.min(step,MM),n=Math.round(want/fine);for(let i=0;i*fine<=step;i++)for(const m of [n+i,n-i])if(m>0&&good(m*fine))return m*fine/size;return first/size};
 let kx=hx?(b.width+hx*by.x)/Math.max(b.width,1e-6):1,ky=hy?(b.height+hy*by.y)/Math.max(b.height,1e-6):1;
 if(lock&&hx&&hy){const vx=hx*b.width,vy=hy*b.height,k=1+(by.x*vx+by.y*vy)/Math.max(vx*vx+vy*vy,1e-9);kx=ky=b.width>=b.height?fit('x',b.width,b.width*k):fit('y',b.height,b.height*k)}
 else{if(hx)kx=fit('x',b.width,b.width*kx);if(hy)ky=fit('y',b.height,b.height*ky)}
 return stretchSelection(d,ids,Math.max(.01,kx),Math.max(.01,ky),at);
}
export function resizeShape(d:Drawing,id:string,handle:ResizeHandle,delta:Point,lock:boolean,snapTolerance=0):Drawing{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||!["nw","n","ne","e","se","s","sw","w"].includes(handle)||![delta.x,delta.y].every(Number.isFinite))throw Error("Invalid resize");
 const hx=handle.includes("w")?-1:handle.includes("e")?1:0,hy=handle.includes("n")?-1:handle.includes("s")?1:0;
 const a=transformPoint(s,0,0),local=transformPoint(s,a.x+delta.x,a.y+delta.y,true);
 let w=Math.max(.01,s.width+hx*local.x),h=Math.max(.01,s.height+hy*local.y);
 if(lock){const scale=Math.max(.01/s.width,.01/s.height,hx&&hy?(Math.abs(w/s.width-1)>=Math.abs(h/s.height-1)?w/s.width:h/s.height):hx?w/s.width:h/s.height);w=s.width*scale;h=s.height*scale;}
 if(!Number.isFinite(snapTolerance)||snapTolerance<0)throw Error("Invalid resize snap tolerance");
 if(snapTolerance>0){
  const targets=d.shapes.filter(q=>q.id!==id&&!q.hidden&&(s.groupId===undefined||topGroup(q)!==topGroup(s)));
  const nearest=(value:number,key:"width"|"height")=>{let best=value,distance=snapTolerance;for(const q of targets){const next=q[key],error=Math.abs(value-next);if(next>=.01&&error<=distance){distance=error;best=next;}}return best;};
  if(lock){const candidates=[...(hx?[nearest(w,"width")/s.width]:[]),...(hy?[nearest(h,"height")/s.height]:[])].filter(f=>Math.abs(f*s.width-w)>1e-12||Math.abs(f*s.height-h)>1e-12);if(candidates.length){const factor=candidates.reduce((a,b)=>Math.hypot(a*s.width-w,a*s.height-h)<=Math.hypot(b*s.width-w,b*s.height-h)?a:b);w=factor*s.width;h=factor*s.height;}}
  else {if(hx)w=nearest(w,"width");if(hy)h=nearest(h,"height");}
 }
 const ax=(1-hx)/2,ay=(1-hy)/2;
 const old=transformPoint(s,ax*s.width,ay*s.height);
 const next=transformPoint({...s,width:w,height:h},ax*w,ay*h);
 return setGeometry(d,id,{x:s.x+old.x-next.x,y:s.y+old.y-next.y,width:w,height:h});
}

/** Hit the same orthogonal centerline used by SVG; last painted wire wins. */
export function hitWire(d:Drawing,p:Point,tolerance:number):string|null{
 if(![p.x,p.y,tolerance].every(Number.isFinite)||tolerance<0)throw Error("Invalid wire hit");
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 // The nearest one; the topmost where several lie on each other.
 let best:string|null=null,least=tolerance+1e-9;
 for(let i=d.connectors.length-1;i>=0;i--){
  const w=d.connectors[i];if(!visible.has(w.from.shapeId)||!visible.has(w.to.shapeId)||(w.style?.opacity??1)===0)continue;
  const points=wirePoints(d,w);
  for(let j=1;j<points.length;j++){const u=points[j-1],v=points[j],dx=v.x-u.x,dy=v.y-u.y,len=dx*dx+dy*dy;
   const t=len?Math.max(0,Math.min(1,((p.x-u.x)*dx+(p.y-u.y)*dy)/len)):0;
   const far=Math.max(0,Math.hypot(p.x-u.x-t*dx,p.y-u.y-t*dy)-(w.style?.strokeWidth??2)/2);if(far<=least&&(best===null||far<least-1e-6)){best=w.id;least=far}
  }
 }
 return best;
}

/** Nearest visible unlocked port, with stable drawing-order tie breaking. */
export function nearestPort(d:Drawing,p:Point,tolerance:number,exclude?:Endpoint):Endpoint|null{
 if(![p.x,p.y,tolerance].every(Number.isFinite)||tolerance<0)throw Error("Invalid port hit");
 let best=tolerance,result:Endpoint|null=null;
 for(const s of d.shapes){if(s.hidden||s.locked)continue;
 for(const port of shapePorts(s)){const e={shapeId:s.id,portId:port.id};if(exclude?.shapeId===e.shapeId&&exclude.portId===e.portId)continue;
 const q=portPosition(d,e),distance=Math.hypot(p.x-q.x,p.y-q.y);
 if(distance<=best){best=distance;result=e;}
 }}
 return result;
}



