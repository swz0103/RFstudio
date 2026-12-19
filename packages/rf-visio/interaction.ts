import { type Drawing, setGeometry, transformPoint, shapeBounds, wirePoints, routePoints, shapePorts, portPosition, type Endpoint } from "./drawing";
import { type History, apply } from "./editor";
export type Point={x:number;y:number};
export type Viewport={x:number;y:number;zoom:number};
export function worldPoint(p:Point,v:Viewport):Point {
 if(![p.x,p.y,v.x,v.y,v.zoom].every(Number.isFinite)||v.zoom<=0) throw new Error("Invalid viewport");
 return {x:(p.x-v.x)/v.zoom,y:(p.y-v.y)/v.zoom};
}
export function zoomAt(v:Viewport,p:Point,zoom:number):Viewport {
 const w=worldPoint(p,v);
 if(!Number.isFinite(zoom)||zoom<.1||zoom>8) throw new Error("Invalid zoom");
 return {x:p.x-w.x*zoom,y:p.y-w.y*zoom,zoom};
}
/** Select only a visible primitive of the selected editable RF block.
 * Reverse draw order is intentional; a filled glyph covers lower glyphs.
 * Tolerance is in world units, independent of symbol rotation and scale. */
export function hitGlyphPrimitive(d:Drawing,id:string,p:Point,tolerance:number):number|null{
 if(![p.x,p.y,tolerance].every(Number.isFinite)||tolerance<0)throw Error("Invalid glyph hit point");
 const s=d.shapes.find(s=>s.id===id);
 if(!s||s.kind!=="block"||s.hidden||s.locked||!s.glyph)return null;
 const q=transformPoint(s,p.x,p.y,true);
 const distance=(ax:number,ay:number,bx:number,by:number)=>{
  const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy;
  const u=den?Math.max(0,Math.min(1,((q.x-ax)*dx+(q.y-ay)*dy)/den)):0;
  return Math.hypot(q.x-ax-u*dx,q.y-ay-u*dy);
 };
 for(let i=s.glyph.length-1;i>=0;i--){
  const g=s.glyph[i],style=g.style??s.style;
  // SVG applies parent opacity to every primitive, including overrides.
  if((s.style?.opacity??1)===0||(style?.opacity??1)===0)continue;
  const radius=tolerance+(style?.strokeWidth??2)/2;
  const x=(n:number)=>n*s.width/100,y=(n:number)=>n*s.height/100;
  if(g.kind==="line"){
   if(distance(x(g.x1),y(g.y1),x(g.x2),y(g.y2))<=radius)return i;
  }else if(g.kind==="cubic"){
   // Adaptive de Casteljau subdivision in world-scale local coordinates;
   // flatness relative to the hit tolerance, bounded recursion.
   const a={x:x(g.x1),y:y(g.y1)},b={x:x(g.cx1),y:y(g.cy1)},c={x:x(g.cx2),y:y(g.cy2)},e={x:x(g.x2),y:y(g.y2)};
   const mid=(p:Point,q:Point)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
   const hit=(a:Point,b:Point,c:Point,e:Point,depth:number):boolean=>{
    if(q.x<Math.min(a.x,b.x,c.x,e.x)-radius||q.x>Math.max(a.x,b.x,c.x,e.x)+radius||q.y<Math.min(a.y,b.y,c.y,e.y)-radius||q.y>Math.max(a.y,b.y,c.y,e.y)+radius)return false;
    const flat=Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y)+Math.hypot(b.x-2*c.x+e.x,b.y-2*c.y+e.y);
    if(depth>=14||flat<=Math.max(.001,radius/4))return distance(a.x,a.y,e.x,e.y)<=radius;
    const ab=mid(a,b),bc=mid(b,c),ce=mid(c,e),abc=mid(ab,bc),bce=mid(bc,ce),m=mid(abc,bce);
    return hit(a,ab,abc,m,depth+1)||hit(m,bce,ce,e,depth+1);
   };if(hit(a,b,c,e,0))return i;
  }else{
   const left=x(g.x),top=y(g.y),w=x(g.width),h=y(g.height);
   const filled=(style?.fill??"none")!=="none";
   if(g.kind==="rect"){
    const inside=q.x>=left&&q.x<=left+w&&q.y>=top&&q.y<=top+h;
    if(filled&&inside)return i;
    if(Math.min(distance(left,top,left+w,top),distance(left+w,top,left+w,top+h),distance(left+w,top+h,left,top+h),distance(left,top+h,left,top))<=radius)return i;
   }else{
    const rx=w/2,ry=h/2,dx=q.x-left-rx,dy=q.y-top-ry;
    const radial=Math.hypot(dx/rx,dy/ry);
    if(filled&&radial<=1)return i;
    // Conservative outline hit near a scaled ellipse: compare to the
    // intersection along the local radial ray; no bounding-box false hits.
    if(radial>0&&Math.hypot(dx-dx/radial,dy-dy/radial)<=radius)return i;
    if(radial===0&&Math.min(rx,ry)<=radius)return i;
   }
  }
 }
 return null;
}
export function hitShape(d:Drawing,p:Point):string|null {
 for(let i=d.shapes.length-1;i>=0;i--){
  const s=d.shapes[i];if(s.hidden)continue;
  const local=transformPoint(s,p.x,p.y,true);
  if(local.x>=0&&local.x<=s.width&&local.y>=0&&local.y<=s.height)return s.id;
 }
 return null;
}
export type Drag={id:string;start:Point;origin:Point;base:Drawing;ids:readonly string[]};
export function beginDrag(d:Drawing,p:Point,selected:readonly string[]=[]):Drag|null {
 const id=hitShape(d,p);
 if(id===null)return null;
 const s=d.shapes.find(s=>s.id===id)!;
 const ids=selected.includes(id)?[...new Set(selected)]:[id];
 if(ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error('Invalid selection');
 return {id,ids,start:{...p},origin:{x:s.x,y:s.y},base:d};
}
export function previewDrag(d:Drag,p:Point,grid:number):Drawing {
 if(![p.x,p.y,grid].every(Number.isFinite)||grid<0)throw Error("Invalid drag");
 if(p.x===d.start.x&&p.y===d.start.y)return d.base;
 const snap=(v:number)=>grid?Math.round(v/grid)*grid:v;
 const dx=snap(d.origin.x+p.x-d.start.x)-d.origin.x,dy=snap(d.origin.y+p.y-d.start.y)-d.origin.y;
 const ids=new Set(d.ids);
 return {...d.base,shapes:d.base.shapes.map(s=>{if(!ids.has(s.id))return s;const x=s.x+dx,y=s.y+dy;if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid move");return {...s,x,y};})};
}
export function finishDrag(h:History,d:Drag,p:Point,grid:number):History {
 if(h.present!==d.base)throw new Error("Drawing changed during drag");
 if(p.x===d.start.x&&p.y===d.start.y)return h;
 return apply(h,previewDrag(d,p,grid));
}

export function marqueeSelection(d:Drawing,start:Point,end:Point):string[]{
 if(![start.x,start.y,end.x,end.y].every(Number.isFinite))throw Error("Invalid selection bounds");
 const l=Math.min(start.x,end.x),r=Math.max(start.x,end.x),t=Math.min(start.y,end.y),b=Math.max(start.y,end.y);
 if(l===r||t===b)return [];
 return d.shapes.filter(s=>{if(s.hidden)return false;const a=shapeBounds(s);return a.x>=l-1e-9&&a.x+a.width<=r+1e-9&&a.y>=t-1e-9&&a.y+a.height<=b+1e-9;}).map(s=>s.id);
}

export type Guide={axis:"x"|"y";position:number};
export function guidedDrag(d:Drag,p:Point,grid:number,tolerance:number):{drawing:Drawing;guides:Guide[]}{
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid snap tolerance");
 const raw=previewDrag(d,p,0);
 if(raw===d.base)return {drawing:raw,guides:[]};
 const fallback=previewDrag(d,p,grid),ids=new Set(d.ids),moving=raw.shapes.filter(s=>ids.has(s.id)),fixed=raw.shapes.filter(s=>!s.hidden&&!ids.has(s.id));
 const guides:Guide[]=[];const shift={x:0,y:0};
 for(const axis of ["x","y"] as const){
  const size=axis==="x"?"width":"height";
  const anchors=(s:typeof moving[number])=>{const b=shapeBounds(s);return [b[axis],b[axis]+b[size]/2,b[axis]+b[size]];};
  const targets=fixed.flatMap(anchors).sort((a,b)=>a-b);
  let best=tolerance,match:number|undefined,delta=0;
  if(tolerance>0)for(const a of moving)for(const x of anchors(a)){
   let lo=0,hi=targets.length;while(lo<hi){const mid=(lo+hi)>>>1;if(targets[mid]<x)lo=mid+1;else hi=mid;}
   for(const y of targets.slice(Math.max(0,lo-1),lo+1)){
   const distance=Math.abs(y-x);if(distance<=best&&(match===undefined||distance<best)){best=distance;match=y;delta=y-x;}
  }
  }
  // Equal edge-to-edge gaps between nearest neighbours in the same row/column.
  // Compute one rigid selection envelope so grouped shapes keep their offsets.
  if(tolerance>0&&moving.length){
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
 return {drawing:{...raw,shapes:raw.shapes.map(s=>ids.has(s.id)?{...s,x:s.x+shift.x,y:s.y+shift.y}:s)},guides};
}

export type ResizeHandle="nw"|"n"|"ne"|"e"|"se"|"s"|"sw"|"w";
export function resizeShape(d:Drawing,id:string,handle:ResizeHandle,delta:Point,lock:boolean,snapTolerance=0):Drawing{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||!["nw","n","ne","e","se","s","sw","w"].includes(handle)||![delta.x,delta.y].every(Number.isFinite))throw Error("Invalid resize");
 const hx=handle.includes("w")?-1:handle.includes("e")?1:0,hy=handle.includes("n")?-1:handle.includes("s")?1:0;
 const a=transformPoint(s,0,0),local=transformPoint(s,a.x+delta.x,a.y+delta.y,true);
 let w=Math.max(.01,s.width+hx*local.x),h=Math.max(.01,s.height+hy*local.y);
 if(lock){const scale=Math.max(.01/s.width,.01/s.height,hx&&hy?(Math.abs(w/s.width-1)>=Math.abs(h/s.height-1)?w/s.width:h/s.height):hx?w/s.width:h/s.height);w=s.width*scale;h=s.height*scale;}
 if(!Number.isFinite(snapTolerance)||snapTolerance<0)throw Error("Invalid resize snap tolerance");
 if(snapTolerance>0){
  const targets=d.shapes.filter(q=>q.id!==id&&!q.hidden&&(s.groupId===undefined||q.groupId!==s.groupId));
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

/** Editing must not pick a nearby port on a different object, even
 * when drawings overlap. Hit-test only the selected, editable RF block. */
export function nearestEditablePort(d:Drawing,id:string,p:Point,tolerance:number):Endpoint|null{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||s.kind!=="block"||s.hidden||s.locked)return null;
 return nearestPort({...d,shapes:[s]},p,tolerance);
}

/** Transient endpoint preview: never mutates the document or history. */
export function previewWireEndpoint(d:Drawing,id:string,side:"from"|"to",p:Point,tolerance:number):{points:Point[];target:Endpoint|null}{
 const w=d.connectors.find(w=>w.id===id);
 if(!w||(side!=="from"&&side!=="to"))throw Error("Invalid wire endpoint");
 const fixed=w[side==="from"?"to":"from"];
 const target=nearestPort(d,p,tolerance,fixed);
 const moving=target?portPosition(d,target):p,anchor=portPosition(d,fixed);
 const a=side==="from"?moving:anchor,b=side==="from"?anchor:moving;
 return {points:routePoints(a,b,w.bends),target};
}

/** Directed connectivity selection. Hidden shapes are explicit graph cuts;
 * a visible group is treated as a single selection unit. Cycle-safe traversal. */
export function connectedSelection(d:Drawing,seeds:readonly string[],direction:'both'|'upstream'|'downstream'):string[]{
 if(!['both','upstream','downstream'].includes(direction))throw Error('Invalid connectivity direction');
 const visible=new Map(d.shapes.filter(s=>!s.hidden).map(s=>[s.id,s]));
 if(!seeds.length||seeds.some(id=>!visible.has(id)))throw Error('Select a visible component');
 const groups=new Map<string,string[]>(),edges=new Map<string,string[]>();
 for(const s of visible.values()){edges.set(s.id,[]);if(s.groupId!==undefined){const g=groups.get(s.groupId)??[];g.push(s.id);groups.set(s.groupId,g);}}
 for(const w of d.connectors){
  const a=w.from.shapeId,b=w.to.shapeId;if(!visible.has(a)||!visible.has(b))continue;
  if(direction!=='upstream')edges.get(a)!.push(b);
  if(direction!=='downstream')edges.get(b)!.push(a);
 }
 const found=new Set<string>(),queue:string[]=[],expandedGroups=new Set<string>();
 const add=(id:string)=>{if(!found.has(id)){found.add(id);queue.push(id);}};
 for(const id of seeds)add(id);
 for(let i=0;i<queue.length;i++){const id=queue[i],g=visible.get(id)!.groupId;if(g!==undefined&&!expandedGroups.has(g)){expandedGroups.add(g);for(const member of groups.get(g)!)add(member);}for(const adjacent of edges.get(id)!)add(adjacent);}
 return d.shapes.filter(s=>found.has(s.id)).map(s=>s.id);
}
