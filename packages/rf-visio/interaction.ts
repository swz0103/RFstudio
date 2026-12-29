import { type Drawing, topGroup, setGeometry, transformPoint, shapeBounds, wirePoints, shapePorts, portPosition, type Endpoint } from "./drawing";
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
export type Drag={id:string;start:Point;origin:Point;base:Drawing;ids:readonly string[];/** Where the grid starts. */zero?:Point;/** Lines the user pulled out of the rulers. */lines?:readonly Guide[]};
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

export type Guide={axis:"x"|"y";position:number};
/** With a grid, the grid and the lines from the rulers decide; other things only show that they are in line. Without one, they pull. */
export function guidedDrag(d:Drag,p:Point,grid:number,tolerance:number):{drawing:Drawing;guides:Guide[]}{
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid snap tolerance");
 const raw=previewDrag(d,p,0);
 if(raw===d.base)return {drawing:raw,guides:[]};
 const fallback=previewDrag(d,p,grid),ids=new Set(d.ids),moving=raw.shapes.filter(s=>ids.has(s.id)),fixed=raw.shapes.filter(s=>!s.hidden&&!ids.has(s.id));
 const guides:Guide[]=[];const shift={x:0,y:0};
 for(const axis of ["x","y"] as const){
  const size=axis==="x"?"width":"height";
  const anchors=(s:typeof moving[number])=>{const b=shapeBounds(s);return [b[axis],b[axis]+b[size]/2,b[axis]+b[size]];};
  const targets=[...(grid?[]:fixed.flatMap(anchors)),...(d.lines??[]).filter(g=>g.axis===axis).map(g=>g.position)].sort((a,b)=>a-b);
  let best=tolerance,match:number|undefined,delta=0;
  if(tolerance>0)for(const a of moving)for(const x of anchors(a)){
   let lo=0,hi=targets.length;while(lo<hi){const mid=(lo+hi)>>>1;if(targets[mid]<x)lo=mid+1;else hi=mid;}
   for(const y of targets.slice(Math.max(0,lo-1),lo+1)){
   const distance=Math.abs(y-x);if(distance<=best&&(match===undefined||distance<best)){best=distance;match=y;delta=y-x;}
  }
  }
  // Equal edge-to-edge gaps between nearest neighbours in the same row/column.
  // Compute one rigid selection envelope so grouped shapes keep their offsets.
  if(tolerance>0&&!grid&&moving.length){
   const other=axis==="x"?"y":"x",otherSize=axis==="x"?"height":"width";
   const boxes=moving.map(shapeBounds),left=Math.min(...boxes.map(b=>b[axis])),right=Math.max(...boxes.map(b=>b[axis]+b[size]));
   const crossMin=Math.min(...boxes.map(b=>b[other])),crossMax=Math.max(...boxes.map(b=>b[other]+b[otherSize]));
   let before=-Infinity,after=Infinity;
   for(const s of fixed){const b=shapeBounds(s);if(b[other]+b[otherSize]<crossMin||b[other]>crossMax)continue;const end=b[axis]+b[size];if(end<=left)before=Math.max(before,end);if(b[axis]>=right)after=Math.min(after,b[axis]);}
   if(Number.isFinite(before)&&Number.isFinite(after)){
    const gap=(after-before-(right-left))/2,desired=before+gap-left,distance=Math.abs(desired);
    if(gap>=0&&distance<=best&&(match===undefined||distance<best)){best=distance;delta=desired;match=left+desired;}
   }
   // Extend the nearest non-overlapping pair on either side of the selection.
   // Only use neighbours sharing the selection's cross-axis span.
   const row=fixed.map(shapeBounds).filter(b=>b[other]+b[otherSize]>=crossMin&&b[other]<=crossMax);
   const preceding=row.filter(b=>b[axis]+b[size]<=left).sort((a,b)=>(b[axis]+b[size])-(a[axis]+a[size]));
   const following=row.filter(b=>b[axis]>=right).sort((a,b)=>a[axis]-b[axis]);
   const considerGap=(desired:number)=>{const distance=Math.abs(desired);if(distance<=best&&(match===undefined||distance<best)){best=distance;delta=desired;match=left+desired;}};
   if(preceding.length>=2){
    const near=preceding[0],far=preceding.slice(1).find(b=>b[axis]+b[size]<=near[axis]);
    if(far){const gap=near[axis]-far[axis]-far[size];considerGap(near[axis]+near[size]+gap-left);}
   }
   if(following.length>=2){
    const near=following[0],far=following.slice(1).find(b=>b[axis]>=near[axis]+near[size]);
    if(far){const gap=far[axis]-near[axis]-near[size];considerGap(near[axis]-gap-right);}
   }
   // A matching port coordinate is also a valid alignment target.
   const ports=(shapes:typeof moving)=>shapes.flatMap(s=>shapePorts(s).map(port=>portPosition(raw,{shapeId:s.id,portId:port.id})[axis]));
   const fixedPorts=ports(fixed).sort((a,b)=>a-b);
   for(const x of ports(moving)){let lo=0,hi=fixedPorts.length;while(lo<hi){const mid=(lo+hi)>>>1;if(fixedPorts[mid]<x)lo=mid+1;else hi=mid;}for(const y of fixedPorts.slice(Math.max(0,lo-1),lo+1)){const distance=Math.abs(y-x);if(distance<=best&&(match===undefined||distance<best)){best=distance;match=y;delta=y-x;}}}
  }
  if(match!==undefined){shift[axis]=delta;guides.push({axis,position:match});}
  else shift[axis]=fallback.shapes.find(s=>s.id===d.id)![axis]-raw.shapes.find(s=>s.id===d.id)![axis];
 }
 const drawing={...raw,shapes:raw.shapes.map(s=>ids.has(s.id)?{...s,x:s.x+shift.x,y:s.y+shift.y}:s)};
 if(grid)for(const axis of ["x","y"] as const){
  if(guides.some(g=>g.axis===axis))continue;const size=axis==="x"?"width":"height",ends=(s:typeof moving[number])=>{const b=shapeBounds(s);return [b[axis],b[axis]+b[size]/2,b[axis]+b[size]]};
  const there=new Set(fixed.flatMap(ends).map(v=>Math.round(v*50))),hit=drawing.shapes.filter(s=>ids.has(s.id)).flatMap(ends).find(v=>there.has(Math.round(v*50)));if(hit!==undefined)guides.push({axis,position:hit});
 }
 return {drawing,guides};
}

export type ResizeHandle="nw"|"n"|"ne"|"e"|"se"|"s"|"sw"|"w";
/** Length and height of a part pulled one by one, or with `lock` both together, to whole steps at which its ports lie on whole steps too. */
export function stretchShape(d:Drawing,id:string,handle:ResizeHandle,delta:Point,step:number,lock=false):Drawing{
 const s=d.shapes.find(s=>s.id===id),free=resizeShape(d,id,handle,delta,lock),r=free.shapes.find(q=>q.id===id);if(!s||!r||!(step>0))return free;
 const ports=shapePorts(s),square=lock&&Math.abs(s.width-s.height)<1e-6,fit=(want:number,now:number,k:'x'|'y')=>{const good=(n:number)=>ports.every(p=>(square?['x','y'] as const:[k]).every(q=>Math.abs(p[q]*n-Math.round(p[q]*n))<1e-6)),n=Math.max(1,Math.round(want/step));if(Math.abs(want-now)<step/2)return now;for(let i=0;i<60;i++)for(const m of want/step>n?[n+i,n-i]:[n-i,n+i])if(m>0&&good(m))return m*step;return n*step};
 const hx=handle.includes('w')?-1:handle.includes('e')?1:0,hy=handle.includes('n')?-1:handle.includes('s')?1:0,w=hx?fit(r.width,s.width,'x'):s.width,h=hy?fit(r.height,s.height,'y'):s.height,a=transformPoint(s,0,0),b=transformPoint(s,hx*(w-s.width),hy*(h-s.height));
 return resizeShape(d,id,handle,{x:b.x-a.x,y:b.y-a.y},false);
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
 for(let i=d.connectors.length-1;i>=0;i--){
  const w=d.connectors[i];if(!visible.has(w.from.shapeId)||!visible.has(w.to.shapeId)||(w.style?.opacity??1)===0)continue;
  const points=wirePoints(d,w);
  for(let j=1;j<points.length;j++){const u=points[j-1],v=points[j],dx=v.x-u.x,dy=v.y-u.y,len=dx*dx+dy*dy;
   const t=len?Math.max(0,Math.min(1,((p.x-u.x)*dx+(p.y-u.y)*dy)/len)):0;
   if(Math.hypot(p.x-u.x-t*dx,p.y-u.y-t*dy)<=tolerance+(w.style?.strokeWidth??2)/2)return w.id;
  }
 }
 return null;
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



