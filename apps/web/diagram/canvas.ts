import {CABLE_NAMES,CABLE_STYLE,looseEnds,moveCable} from '../../../packages/rf-visio/cable';
import {aimWire,onDot,within} from '../../../packages/rf-visio/aim';
import {Rulers} from './ruler';
import {touches,type Seg} from '../../../packages/rf-visio/contours';
import {anchorOf,resizePaper,snapEach,snapPage,snapTogether,stepTo,turnedEnd,type Net} from '../../../packages/rf-visio/snap';
import {gridAt,MM,netOf,paperOf} from '../../../packages/rf-visio/page-setup';
import {isOpenLine} from '../../../packages/rf-visio/line-touch';
import {fitShell,shapeOf} from '../../../packages/rf-visio/shape-ops';
import {topGroup,addCubicPath,addPolyline,addShape,copySelection,deletePolylineVertex,dragVectorNode,expandGroups,insertCubicAnchor,insertPolylineVertex,labelWire,markShape,wiresAmong,mergeCubicAnchor,pasteSelection,placeCaption,setCustomPorts,setParams,portPosition,removeWire,renameShape,rotateSelection,selectionBounds,setPage,shapeBounds,shapePorts,swapPart,transformPoint,vectorNodes,wireCurve,wirePoints,type WireStyle,type CableKind,type Drawing,type Endpoint,type Shape} from '../../../packages/rf-visio/drawing';
import {guidedDrag,type Gap,type Guide} from '../../../packages/rf-visio/guides';
import {evenOut} from '../../../packages/rf-visio/even';
import {tighten} from '../../../packages/rf-visio/tighten';
import {hitWire,marqueeSelection,marqueeWires,nearestPort,pullSelection,resizeShape,stretchShape,zoomAt,type Point,type ResizeHandle,type Viewport} from '../../../packages/rf-visio/interaction';
import {findMeet,meetParts,meetWire,neatWire,levelParts} from '../../../packages/rf-visio/neat';
import {openEnds} from '../../../packages/rf-visio/check';
import {bridgeParts,endsInPlace,hangers,turnEnds} from '../../../packages/rf-visio/keep-wired';
import {fitWritten,holdsText,wrapPulled} from '../../../packages/rf-visio/wrap';
import {healNodes,isLoose,middleOf,wireNear} from '../../../packages/rf-visio/junction';
import {drawWire,holdLine,holds,lineNear,linePoints,moveEnd,tidyLines,type Spot} from '../../../packages/rf-visio/line';
import {isDrawn,nearestPlace,places} from '../../../packages/rf-visio/places';
import {joinParallel} from '../../../packages/rf-visio/parallel';
import {type Join,applyJoin,applySplice,attachNext,findJoin,findReplaced,findSplice,freePort,isSymbol,newShape,turnInto} from '../../../packages/rf-visio/join';
import {caption,captionOf,drawingBox,drawingMarkup,escapeXml,fitsInside,marksOf,wireTextPlace,writesInside} from '../../../packages/rf-visio/svg';
import {straightenWires,moveWirePiece,portDirection,refreshSmart,wirePieces,ways} from '../../../packages/rf-visio/smart-route';
import {spec,type SymbolKind} from '../../../packages/rf-visio/symbols';
import {paintLook,pickLook,type Look} from '../../../packages/rf-visio/text';
import {drag,rightPull} from '../frame/panes';
import {el,onResize} from '../dom';
import {boxTools,pickAll,richBox} from '../rich-field';
import {nextParts,partButton,remember} from './parts';
import {problem,styleFor,WIRE_STYLE,type DiagramStore} from './store';
/** The smallest and the largest view, as a fraction of the true size. */
export const LEAST=.02,MOST=64;
const READABLE=.7,CORNERS=24;
/** What a tool waits for, said while it is chosen. */
const HINT:Partial<Record<Mode,string>>={pen:'逐點點下去；按兩下或按 Enter 結束'};
/** Two supplies look the same: these always say which one they are. */
const SUPPLY:Readonly<Record<string,string>>={vdd:'VDD',vgg:'VGG'};
const NS='http://www.w3.org/2000/svg',HANDLES:readonly ResizeHandle[]=['nw','n','ne','e','se','s','sw','w'];
export type Mode='select'|'text'|'pen'|'paint'|'figure';
export type Figure='line'|'arrow'|'rectangle'|'ellipse'|'arc';
const NAMES='rf-diagram-names',AUTO='rf-diagram-auto-wire';
const pairKey=(j:Join)=>[j.from,j.to].map(e=>e.shapeId+' '+e.portId).sort().join(' '),meetKey=(m:NonNullable<ReturnType<typeof findMeet>>)=>`${m.port.shapeId} ${m.port.portId} ${m.wire}`;
type Session={/** A line is being pulled: every place it can hold on to is marked. */readonly link?:boolean;/** The view stays where it is. */readonly still?:boolean;move(p:Point,e:PointerEvent):void;up(p:Point,e:PointerEvent):void;cancel?():void};
export interface CanvasEvents{menu(e:MouseEvent,at:Point,hit:{shape?:string;wire?:string;node?:number;pin?:string}):void;mode(m:Mode):void;/** Take a hint away again, if it still stands there. */quiet(text:string):void;inside(on:boolean):void;more():void;report(text:string):void;view():void}
const n1=(v:number)=>Math.round(v*1000)/1000;
const selectionBoundsOf=(list:readonly Shape[])=>{if(!list.length)return undefined;const b=list.map(shapeBounds),x=Math.min(...b.map(q=>q.x)),y=Math.min(...b.map(q=>q.y));return {x,y,width:Math.max(...b.map(q=>q.x+q.width))-x,height:Math.max(...b.map(q=>q.y+q.height))-y}};
/** A socket on the front of an instrument: its dot lies on the part and is meant for the line, never for moving. */
const onFace=(s:Shape,id:string)=>{const p=s.bare?undefined:shapePorts(s).find(q=>q.id===id);return !!p&&Math.min(p.x*s.width,(1-p.x)*s.width,p.y*s.height,(1-p.y)*s.height)>1};
/** The page itself: shows the drawing and turns pointer movements into changes. */
export class DiagramCanvas{
 readonly root=el('div','bd-stage');private readonly rulers=new Rulers();private readonly svg=document.createElementNS(NS,'svg');private readonly world=this.g();private readonly paper=this.g();private readonly art=this.g();private readonly over=this.g();
 private view:Viewport={x:0,y:0,zoom:1};private hoverWire='';private readonly views=new Map<string,Viewport>();private page='';private session?:Session|undefined;private space=false;private hover='';private strip?:HTMLElement|undefined;/** The port whose arrow was pressed last: the next part from the library goes there. */private aimed?:Endpoint|undefined;private editor?:HTMLElement|undefined;private frame=0;private shown?:Drawing;private readonly urls=new Map<string,string>();
 mode:Mode='select';grid=true;snap=true;nodes='';private look:Look|undefined;private sticky=false;private pen:{p:Point;out?:Point;spot?:Spot}[]=[];/** The points belong to a line that may hold on to things. */private trail=false;private penAt?:Point|undefined;private finger=new Map<number,Point>();private pinch?:{gap:number;view:Viewport;mid:Point}|undefined;
 /** The part whose name is chosen on its own, and the one whose ports are being moved. */
 private named='';private pins='';figure:Figure='line';/** What the tool for lines draws, when that is not a plain line. */cable:CableKind|undefined;/** New parts come with their name written under them. */names=(()=>{try{return localStorage.getItem(NAMES)==='1'}catch{return false}})();
 constructor(private readonly store:DiagramStore,private readonly on:CanvasEvents){
  this.svg.append(this.world);this.world.append(this.paper,this.art,this.over);this.svg.setAttribute('tabindex','0');this.svg.setAttribute('role','application');this.svg.setAttribute('aria-label','方塊圖畫布');this.art.setAttribute('class','bd-art');this.root.append(this.svg,this.rulers.root);this.root.classList.toggle('ruled',this.rulers.on);
  this.rulers.root.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();this.closeStrip();this.on.menu(e,this.middle,{})});
  const s=this.svg;
  rightPull(s,()=>{if(this.session)return undefined;const v=this.view;return {move:(dx,dy)=>{s.classList.add('grabbing');this.view={...v,x:v.x+dx,y:v.y+dy};this.keep()},end:(dx,dy,ok)=>{s.classList.remove('grabbing');this.view=ok?{...v,x:v.x+dx,y:v.y+dy}:v;this.keep()}}});
  this.rulers.root.addEventListener('pointerdown',e=>{const side=(e.target as Element).closest('.bd-ruler');if(!side||e.button)return;this.pullGuide(e,side.classList.contains('top')?'y':'x',-1)});
  s.addEventListener('pointerdown',e=>this.down(e));
  s.addEventListener('pointermove',e=>{this.above=e.pointerType==='touch'?undefined:this.screen(e);this.rulers.point(this.screen(e));if(this.finger.has(e.pointerId))this.finger.set(e.pointerId,{x:e.clientX,y:e.clientY});if(this.pinch)return this.pinching();if(this.session){this.guard(()=>this.session!.move(this.at(e),e));this.follows(e)}else this.idle(e)});
  const end=(e:PointerEvent,ok:boolean)=>{this.finger.delete(e.pointerId);if(this.pinch){if(!this.finger.size)this.pinch=undefined;return}const x=this.session;this.session=undefined;s.classList.remove('grabbing');if(!x)return;if(ok&&!e.button&&this.mode==='select'&&this.from&&Math.hypot(e.clientX-this.from.x,e.clientY-this.from.y)<4)this.spot={...this.at(e),fresh:true,page:this.store.active};if(ok)this.guard(()=>x.up(this.at(e),e));else x.cancel?.();this.paint();if(ok)this.tap(e)};
  s.addEventListener('pointerup',e=>end(e,true));s.addEventListener('pointercancel',e=>end(e,false));s.addEventListener('pointerleave',()=>{this.above=undefined;this.rulers.point(null);if(!this.session&&(this.hover||this.hoverWire)){this.hover=this.hoverWire='';this.overlay()}});
  s.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();if(this.mode==='pen'&&this.pen.length){this.finishPen(false);return}const p=this.at(e),pin=this.pinAt(e.target);if(pin!==undefined){this.on.menu(e,p,{pin});return}const node=this.nodeAt(e.target),{shape:id,wire}=this.meant(p);if(node===undefined){if(id){if(!this.store.chosen.has(id))this.store.pick([id])}else if(wire&&!this.store.links.has(wire))this.store.pick([],wire)}this.closeStrip();this.on.menu(e,p,{...(id?{shape:id}:{}),...(wire?{wire}:{}),...(node===undefined?{}:{node})})});
  s.addEventListener('wheel',e=>{e.preventDefault();this.closeStrip();const k=e.deltaMode===1?18:1;if(e.ctrlKey||e.metaKey)this.zoom(this.view.zoom*Math.exp(-e.deltaY*k*(Math.abs(e.deltaY)<40?.01:.0022)),this.screen(e));else{this.view={...this.view,x:this.view.x-(e.shiftKey?e.deltaY:e.deltaX)*k,y:this.view.y-(e.shiftKey?0:e.deltaY)*k};this.keep()}},{passive:false});
  onResize(this.root,()=>{if(this.root.clientWidth&&(this.fitted||!this.views.has(this.store.active)))this.settleView();else this.paper.childElementCount||this.paint()});
  document.addEventListener('pointerdown',e=>{if(this.strip&&!this.strip.contains(e.target as Node))this.closeStrip()},true);
 }
 private g(){return document.createElementNS(NS,'g')}
 /** Two presses on one place. The browser's own event is lost when the first press redraws what lies under the pointer. */
 private last={x:0,y:0,t:-1e9};private mark:Element|null=null;
 private tap(e:PointerEvent){if(e.button)return;/* The end of a drag is no press. */if(Math.hypot(e.clientX-this.from.x,e.clientY-this.from.y)>=6){this.last={...this.last,t:-1e9};return}const l=this.last,twice=e.timeStamp-l.t<350&&Math.hypot(e.clientX-l.x,e.clientY-l.y)<6;this.last=twice?{...l,t:-1e9}:{x:e.clientX,y:e.clientY,t:e.timeStamp};if(twice)this.double(e,this.mark)}
 private from={x:0,y:0};
 /** Held at the edge of the view, whatever is pulled takes the page along; on its way in from the edge (out of the library, say) it does not. */
 private inner?:object;private latest?:PointerEvent;private rolling=0;
 private follows(e:PointerEvent){
  this.latest=e;if(this.rolling||!this.session||this.session.still||e.pointerType==='touch')return;const step=()=>{this.rolling=0;const m=this.latest,x=this.session;if(!m||!x||!this.svg.isConnected)return;const p=this.screen(m),w=this.root.clientWidth,h=this.root.clientHeight,rim=18,k=this.rulers.edge,rimmed=(v:number,lo:number,hi:number)=>v<lo+rim?Math.min(14,(lo+rim-v)*.7):v>hi-rim?-Math.min(14,(v-hi+rim)*.7):0,ex=rimmed(p.x,k,w),ey=rimmed(p.y,k,h);
   if(!ex&&!ey)this.inner=x;const held=this.inner===x,dx=held||(this.from.x-m.clientX)*ex>0?ex:0,dy=held||(this.from.y-m.clientY)*ey>0?ey:0;
   if(!dx&&!dy||Math.hypot(m.clientX-this.from.x,m.clientY-this.from.y)<8)return;this.view={...this.view,x:this.view.x+dx,y:this.view.y+dy};this.fitted=false;this.views.set(this.store.active,this.view);this.world.setAttribute('transform',`translate(${n1(this.view.x)} ${n1(this.view.y)}) scale(${this.view.zoom})`);this.background(this.shown??this.store.drawing);this.guard(()=>x.move(this.at(m),m));this.rolling=requestAnimationFrame(step)};
  this.rolling=requestAnimationFrame(step);
 }
 private guard(run:()=>void){try{run()}catch(e){this.session=undefined;this.on.report(problem(e));this.paint()}}
 // ---- view
 get zoomNow(){return this.view.zoom}
 get ruler(){return this.rulers.on}
 set ruler(on:boolean){const whole=this.fitted;this.rulers.on=on;this.root.classList.toggle('ruled',on);if(whole)this.settleView();else this.place()}
 private screen(e:{clientX:number;clientY:number}):Point{const r=this.svg.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
 at(e:{clientX:number;clientY:number}):Point{const p=this.screen(e);return {x:(p.x-this.view.x)/this.view.zoom,y:(p.y-this.view.y)/this.view.zoom}}
 toScreen(p:Point):Point{return {x:p.x*this.view.zoom+this.view.x,y:p.y*this.view.zoom+this.view.y}}
 /** The place on this page that was pressed last, for what is pasted next. */
 spot:(Point&{fresh:boolean;page:string})|undefined;
 /** Where the pointer rests above the page. */
 private above?:Point|undefined;
 get pointer():Point|undefined{const p=this.above,v=this.view;return p&&{x:(p.x-v.x)/v.zoom,y:(p.y-v.y)/v.zoom}}
 takeSpot(){const q=this.spot;if(!q||q.page!==this.store.active)return undefined;this.spot={...q,fresh:false};return q}
 get middle():Point{return this.at({clientX:this.svg.getBoundingClientRect().left+this.root.clientWidth/2,clientY:this.svg.getBoundingClientRect().top+this.root.clientHeight/2})}
 private keep(){this.fitted=false;this.views.set(this.store.active,this.view);this.closeEditor();this.place();this.on.view()}
 zoom(to:number,at:Point={x:this.root.clientWidth/2,y:this.root.clientHeight/2}){this.view=zoomAt(this.view,at,Math.max(LEAST,Math.min(MOST,to)));this.keep()}
 /** Whole paper, or everything drawn when it reaches further. */
 fit(){const e=this.rulers.edge,w=this.root.clientWidth-e,h=this.root.clientHeight-e;if(w<=0||h<=0)return;const t=this.sheets(this.store.drawing),z=Math.max(LEAST,Math.min(1.6,(w-48)/t.width,(h-48)/t.height));this.view={zoom:z,x:e+(w-t.width*z)/2-t.x*z,y:e+(h-t.height*z)/2-t.y*z};this.keep();this.fitted=true}
 private fitted=false;
 /** First view, and after a side panel opened: the whole paper, but never so small that names cannot be read. */
 private settleView(){this.fit();if(this.view.zoom>=READABLE)return;const e=this.rulers.edge,w=this.root.clientWidth-e,h=this.root.clientHeight-e,z=READABLE,b=drawingBox(this.store.drawing)??{x:0,y:0,...paperOf(this.store.drawing.page)},t=this.sheets(this.store.drawing),place=(size:number,from:number,length:number,at:number,wide:number)=>length*z+48<=size?(size-length*z)/2-from*z:Math.max(size-24-(from+length)*z,Math.min(24-from*z,size/2-(at+wide/2)*z));this.view={zoom:z,x:e+place(w,t.x,t.width,b.x,b.width),y:e+place(h,t.y,t.height,b.y,b.height)};this.keep();this.fitted=true}
 /** Bring one place into view without changing the size. */
 reveal(b:{x:number;y:number;width:number;height:number}){const a=this.toScreen(b),z=this.view.zoom,w=this.root.clientWidth,h=this.root.clientHeight,e=20+this.rulers.edge;if(a.x>e&&a.y>e&&a.x+b.width*z<w-20&&a.y+b.height*z<h-20)return;this.view={zoom:z,x:w/2-(b.x+b.width/2)*z,y:h/2-(b.y+b.height/2)*z};this.keep()}
 private sheets(d:Drawing){const b=drawingBox(d)??{x:1,y:1,width:1,height:1},{width:W,height:H}=paperOf(d.page),x=Math.min(0,Math.floor(b.x/W)),y=Math.min(0,Math.floor(b.y/H)),cols=Math.max(1,Math.ceil((b.x+b.width)/W))-x,rows=Math.max(1,Math.ceil((b.y+b.height)/H))-y;return {x:x*W,y:y*H,width:cols*W,height:rows*H,cols,rows}}
 private place(){const v=this.view;this.world.setAttribute('transform',`translate(${n1(v.x)} ${n1(v.y)}) scale(${v.zoom})`);this.background(this.shown??this.store.drawing);this.overlay();this.putNote()}
 private background(d:Drawing){
  const t=this.sheets(d),z=this.view.zoom,line=1/z,paper=paperOf(d.page),g=gridAt(d.page,z),dots=d.page?.look==='dots',area=`x="${t.x}" y="${t.y}" width="${t.width}" height="${t.height}"`;
  const cell=(id:string,size:number,strong:boolean)=>{const n=+(line*2).toFixed(3),r=+(line*(strong?1.5:.9)).toFixed(3);return `<pattern id="${id}" x="${g.x}" y="${g.y}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${dots?`<path d="M0 0h.01M${size} 0h-.01M0 ${size}h.01M${size} ${size}h-.01" stroke="#6b7074" stroke-opacity="${strong?.75:.45}" stroke-width="${r*2}" stroke-linecap="round"/>`:`<path d="M${size} 0H0V${size}" fill="none" stroke="#6b7074" stroke-opacity="${strong?.23:.105}" stroke-width="${n}"/>`}</pattern>`};
  let breaks='';for(let i=1;i<t.cols;i++)breaks+=`M${t.x+i*paper.width} ${t.y}v${t.height}`;for(let i=1;i<t.rows;i++)breaks+=`M${t.x} ${t.y+i*paper.height}h${t.width}`;
  this.paper.innerHTML=`<defs>${cell('bdMinor',g.gap,false)}${cell('bdMajor',g.strong,true)}</defs><rect class="bd-paper" ${area} fill="${d.page?.color??'#ffffff'}"/>${this.grid?`${g.gap*z>=6?`<rect ${area} fill="url(#bdMinor)"/>`:''}${g.strong*z>=7.5?`<rect ${area} fill="url(#bdMajor)"/>`:''}`:''}${breaks?`<path d="${breaks}" stroke="#b3b8bc" stroke-width="${line.toFixed(3)}" stroke-dasharray="${6/z} ${5/z}" fill="none"/>`:''}`;
 }
 // ---- drawing
 private readonly href=(data:string)=>{let u=this.urls.get(data);if(!u){const [head,body]=data.split(','),raw=atob(body),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);u=URL.createObjectURL(new Blob([bytes],{type:head.slice(5,head.indexOf(';'))}));this.urls.set(data,u)}return u};
 private under:{of:Drawing|undefined;markup:string}={of:undefined,markup:''};
 /** The page as it looks, on top of the background it shares with others. */
 private ink(d:Drawing):string{const of=this.store.behind;if(of!==this.under.of)this.under={of,markup:of?`<g class="bd-under">${drawingMarkup(of,true,this.href)}</g>`:''};return this.under.markup+drawingMarkup(d,true,this.href)}
 paint(d:Drawing=this.store.drawing){
  const m=this.made;if(m&&this.store.drawing!==m.now){if(this.store.drawing===m.plain&&m.key)this.refused.add(m.key);this.made=undefined}
  if(this.page!==this.store.active){this.page=this.store.active;this.nodes='';this.pen=[];const v=this.views.get(this.page);if(v){this.view=v;this.on.view()}else if(this.root.clientWidth){this.shown=d;this.art.innerHTML=this.ink(d);this.settleView();return}}
  if(this.nodes&&!this.store.chosen.has(this.nodes))this.nodes='';if(this.pins&&!this.store.chosen.has(this.pins))this.pins='';if(this.named&&!this.store.chosen.has(this.named))this.named='';this.on.inside(!!this.store.inside);
  if(d!==this.shown||this.under.of!==this.store.behind){this.shown=d;this.art.innerHTML=this.ink(d)}
  this.place();if(this.checking&&!this.session){const n=openEnds(d).length;if(n!==this.told0){this.told0=n;this.on.report(n?`有 ${n} 個接點沒接，用紅圈標出來了`:'每個接點都接好了')}}
 }
 /** Ends and corners of the one drawn line that is chosen: they are pulled directly. */
 private tips(d:Drawing):{id:string;at:{i:number;p:Point}[];straight:boolean}|undefined{
  const s=this.store,q=s.chosen.size===1?d.shapes.find(v=>s.chosen.has(v.id)):undefined;if(!q||q.locked||q.groupId&&!s.inside||this.nodes||this.named||this.pins||this.mode!=='select'||!isOpenLine(q))return undefined;const v=vectorNodes(q);if(!v||v.closed)return undefined;
  const last=v.points.length-1,at=v.points.map((p,i)=>({i,p:transformPoint(q,p.x*q.width/100,p.y*q.height/100)})).filter(({i})=>v.cubic?i===0||i===last:true);return at.length>CORNERS?undefined:{id:q.id,at,straight:!v.cubic};
 }
 private preview(d:Drawing,extra=''){cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{if(!this.session)return;this.shown=d;this.art.innerHTML=this.ink(d);this.background(d);this.overlay(d,extra)})}
 /** Marks on every end that is not wired, until the check is switched off. They belong to the view and are never written to a file. */
 checking=false;private told0=-1;
 check(on=!this.checking){
  this.checking=on;this.told0=-1;this.paint();if(on&&openEnds(this.store.drawing).some(p=>{const q=this.toScreen(p);return q.x<this.rulers.edge||q.y<this.rulers.edge||q.x>this.root.clientWidth||q.y>this.root.clientHeight}))this.fit();
 }
 private overlay(d:Drawing=this.store.drawing,extra=''){
  const z=this.view.zoom,w=1.5/z,s=this.store,out:string[]=[],box=(b:{x:number;y:number;width:number;height:number},cls:string)=>`<rect class="${cls}" x="${n1(b.x-3/z)}" y="${n1(b.y-3/z)}" width="${n1(b.width+6/z)}" height="${n1(b.height+6/z)}" stroke-width="${w}"/>`;
  if(this.mode==='select'&&!s.inside){const q=paperOf(d.page),t=10/z;out.push(`<path data-paper="e" d="M${q.width} 0V${q.height}" stroke-width="${t}"/><path data-paper="s" d="M0 ${q.height}H${q.width}" stroke-width="${t}"/><circle data-paper="se" cx="${q.width}" cy="${q.height}" r="${8/z}"/>${this.paperPull?`<path class="bd-paper-edge" d="M0 0H${q.width}V${q.height}H0z" stroke-width="${w}"/>`:''}`)}
  const lines=d.page?.guides;if(lines?.length)out.push(this.guides(lines.map((g,i)=>i===this.moving?{axis:g.axis,position:-1e9}:g),true));
  if(s.inside){const b=selectionBoundsOf(d.shapes.filter(q=>s.member(q.id)||!s.drawing.shapes.some(o=>o.id===q.id)));if(b){const t=this.sheets(d),m=10/z,x=b.x-m,y=b.y-m,w=b.width+2*m,h=b.height+2*m;out.push(`<path class="bd-veil" d="M${t.x} ${t.y}h${t.width}v${t.height}h${-t.width}zM${x} ${y}v${h}h${w}v${-h}z"/><rect class="bd-inside" x="${x}" y="${y}" width="${w}" height="${h}" stroke-width="${1.2/z}" stroke-dasharray="${5/z} ${4/z}"/>`)}}
  const ids=[...s.chosen].filter(id=>d.shapes.some(q=>q.id===id)),one=ids.length===1?d.shapes.find(q=>q.id===ids[0]):undefined,busy=!!this.session,tips=this.tips(d),free=ids.length>0&&ids.every(id=>!d.shapes.find(q=>q.id===id)!.locked);
  if(this.named){const q=d.shapes.find(q=>q.id===this.named);if(q)out.push(box(captionOf(d,q).box,'bd-sel'))}
  else if(!this.pins)for(const id of ids)if(id!==this.nodes&&!tips?.straight)out.push(box(shapeBounds(d.shapes.find(q=>q.id===id)!),ids.length>1?'bd-sel soft':'bd-sel'));
  const wire=s.connector&&d.connectors.find(q=>q.id===s.wire),lit=!busy&&this.mode==='select'&&this.hoverWire&&!s.links.has(this.hoverWire)&&d.connectors.find(q=>q.id===this.hoverWire);
  if(lit)out.push(`<path class="bd-over" d="M${wirePieces(d,lit).map(v=>v.x+' '+v.y).join('L')}" stroke-width="${7/z}"/>`);
  if(this.lit&&this.made&&d===this.made.now)for(const id of this.made.wires){const q=d.connectors.find(v=>v.id===id);if(q)out.push(`<path class="bd-wire bd-made" d="M${wirePieces(d,q).map(v=>v.x+' '+v.y).join('L')}" stroke-width="${7/z}"/>`)}
  if(!wire)for(const w of s.wires){const p=d.connectors.find(q=>q.id===w.id);if(p)out.push(`<path class="bd-wire" d="M${wirePieces(d,p).map(q=>q.x+' '+q.y).join('L')}" stroke-width="${5/z}"/>`)}
  if(wire){const p=wirePieces(d,wire);out.push(`<path class="bd-wire" d="M${p.map(q=>q.x+' '+q.y).join('L')}" stroke-width="${5/z}"/>`);
   if(!busy&&this.mode==='select'&&wire.path==='curved'){const {a,b,c}=wireCurve(d,wire);out.push(`<path class="bd-lever" stroke-width="${1/z}" d="M${a.x} ${a.y}L${c[0].x} ${c[0].y}M${b.x} ${b.y}L${c[1].x} ${c[1].y}"/>`,...c.map((q,i)=>`<circle data-pull="${i}" class="bd-node lever" cx="${q.x}" cy="${q.y}" r="${4.5/z}" stroke-width="${w}"/>`))}
   if(!busy&&this.mode==='select'){for(let i=1;i<p.length&&!wire.path;i++){const a=p[i-1],b=p[i],len=Math.hypot(b.x-a.x,b.y-a.y);if(len*z>26&&(a.x===b.x||a.y===b.y))out.push(`<rect data-piece="${i}" class="bd-piece ${a.y===b.y?'ns':'ew'}" x="${(a.x+b.x)/2-(a.y===b.y?8:3)/z}" y="${(a.y+b.y)/2-(a.y===b.y?3:8)/z}" width="${(a.y===b.y?16:6)/z}" height="${(a.y===b.y?6:16)/z}" rx="${3/z}"/>`)}
    // On a very short wire they leave something of it in sight.
    const long=p.slice(1).reduce((n,q,i)=>n+Math.hypot(q.x-p[i].x,q.y-p[i].y),0)*z,round=Math.max(2.5,Math.min(5,long/4))/z;
    for(const [side,q] of [['from',p[0]],['to',p[p.length-1]]] as const)out.push(`<circle data-end="${side}" class="bd-end" cx="${q.x}" cy="${q.y}" r="${round}" stroke-width="${w}"/>`)}}
  if(tips){if(tips.straight)out.push(`<path class="bd-wire" d="M${tips.at.map(({p})=>p.x+' '+p.y).join('L')}" stroke-width="${5/z}"/>`)}
  if(!busy&&free&&this.mode==='select'&&!this.nodes&&!this.named&&!this.pins){
   const b=one&&!one.groupId?undefined:selectionBounds(d,ids),corner=(h:ResizeHandle):Point=>{const u=h.includes('w')?0:h.includes('e')?1:.5,v=h.includes('n')?0:h.includes('s')?1:.5;return b?{x:b.x+u*b.width,y:b.y+v*b.height}:transformPoint(one!,u*one!.width,v*one!.height)};
   if(b&&ids.length>1)out.push(box(b,'bd-sel'));
   // A side has its own handle while there is room for it between the corners.
   const tall=(b?.height??one!.height)*z>=24,wide=(b?.width??one!.width)*z>=24,near=(q:Point)=>tips?.at.some(({p})=>Math.hypot(p.x-q.x,p.y-q.y)*z<14),list=tips?.straight?[]:one?.kind==='annotation'&&!one.groupId&&!tall?(['w','e'] as const):HANDLES.filter(h=>h.length===2||(h==='n'||h==='s'?wide:tall));
   // Round a small part they stand a little outside, so that the part stays visible.
   const high=(b?.height??one!.height)*z,broad=(b?.width??one!.width)*z,apart=Math.min(high,broad)<56?5/z:0,off=(h:ResizeHandle)=>{const m=corner(h);if(!apart)return m;const c=b?{x:b.x+b.width/2,y:b.y+b.height/2}:transformPoint(one!,one!.width/2,one!.height/2),e=corner(h.includes('w')?'w':h.includes('e')?'e':h),f=corner(h.includes('n')?'n':h.includes('s')?'s':h),way=(q:Point)=>{const l=Math.hypot(q.x-c.x,q.y-c.y)||1;return {x:(q.x-c.x)/l*apart,y:(q.y-c.y)/l*apart}},u=way(e),v=way(f);return h.length===1?{x:m.x+u.x,y:m.y+u.y}:{x:m.x+u.x+v.x,y:m.y+u.y+v.y}};
   const called=one&&(one.label||one.params)?captionOf(d,one).box:undefined,onName=(q:Point)=>!!called&&q.x>called.x&&q.x<called.x+called.width&&q.y>called.y-6/z&&q.y<called.y+called.height+6/z;
   for(const h of list){if(near(corner(h)))continue;const q=off(h);if(apart&&h.length===1&&onName(q))continue;out.push(`<rect data-handle="${h}" class="bd-handle ${h}" x="${q.x-3.5/z}" y="${q.y-3.5/z}" width="${7/z}" height="${7/z}" stroke-width="${1.2/z}"/>`)}
   const top=b??shapeBounds(one!),spin={x:top.x+top.width+16/z,y:top.y-16/z};if(!tips?.straight||tips.at.length>2)out.push(`<g data-spin="1" class="bd-spin" transform="translate(${spin.x} ${spin.y}) scale(${1/z})"><circle r="9"/><path d="M4 -2.500A4.500 4.500 0 1 0 4.500 1M4.700 -5V-2H1.700"/></g>`);
   const plug=one??s.part;if(plug&&plug.kind!=='node')for(const p of shapePorts(plug)){const e={shapeId:plug.id,portId:p.id};if(!freePort(d,e))continue;const q=portPosition(d,e),v=portDirection(d,e),r=20/z;out.push(`<g data-next="${escapeXml(p.id)}" class="bd-next${this.aimed?.shapeId===plug.id&&this.aimed.portId===p.id?' on':''}" transform="translate(${n1(q.x+v.x*r)} ${n1(q.y+v.y*r)}) rotate(${Math.atan2(v.y,v.x)*180/Math.PI}) scale(${1/z})"><rect x="-10" y="-10" width="20" height="20" rx="10"/><path d="M-3.500 -5L4.500 0L-3.500 5Z"/></g>`)}
  }
  if(tips&&!busy)for(const {i,p} of tips.at)out.push(`<circle data-tip="${i}" class="bd-end tip" cx="${p.x}" cy="${p.y}" r="${5/z}" stroke-width="${w}"/>`);
  // The same marks at every step: with the line in hand, while it is pulled, and at the end of a wire that is moved.
  const linking=busy?!!this.session!.link:this.lining,live=linking?d.shapes.filter(q=>!q.hidden&&!q.locked):this.mode==='select'&&!busy&&this.hover&&!this.pins&&!this.nodes?d.shapes.filter(q=>q.id===this.hover&&!q.locked):[];
  for(const q of live){if(isLoose(q)){if(linking){const c=middleOf(q);out.push(`<circle class="bd-port still" cx="${c.x}" cy="${c.y}" r="${3/z}" stroke-width="${w}"/>`)}continue}
   for(const p of linking?places(q):shapePorts(q)){if(!linking&&s.chosen.has(q.id)&&!onFace(q,p.id))continue;const e={shapeId:q.id,portId:p.id},c=portPosition(d,e),used=!linking&&!freePort(d,e);out.push(`<circle data-port="${escapeXml(p.id)}" data-of="${escapeXml(q.id)}" class="bd-port${busy||used?' still':''}${used?' used':''}" cx="${c.x}" cy="${c.y}" r="${linking?4.5/z:Math.min(5/z,Math.max(2.5/z,Math.max(q.width,q.height)/8))}" stroke-width="${w}"/>`)}}
  if(this.pins){const q=d.shapes.find(q=>q.id===this.pins);if(q){const p=[[0,0],[1,0],[1,1],[0,1]].map(([x,y])=>transformPoint(q,x*q.width,y*q.height));out.push(`<path class="bd-rim" stroke-width="${8/z}" d="M${p.map(v=>v.x+' '+v.y).join('L')}Z"/><path class="bd-sel" stroke-width="${w}" d="M${p.map(v=>v.x+' '+v.y).join('L')}Z"/>`);for(const v of shapePorts(q)){const c=transformPoint(q,v.x*q.width,v.y*q.height);out.push(`<circle data-pin="${escapeXml(v.id)}" class="bd-node first" cx="${c.x}" cy="${c.y}" r="${5/z}" stroke-width="${w}"/>`)}}}
  if(this.nodes){const q=d.shapes.find(q=>q.id===this.nodes),v=q&&vectorNodes(q);if(q&&v){const pts=v.points.map(p=>transformPoint(q,p.x*q.width/100,p.y*q.height/100)),bez=v.cubic;
   if(bez)out.push(`<path class="bd-lever" stroke-width="${1/z}" d="${pts.map((p,i)=>i%3===1?`M${pts[i-1].x} ${pts[i-1].y}L${p.x} ${p.y}`:i%3===2?`M${pts[i+1].x} ${pts[i+1].y}L${p.x} ${p.y}`:'').join('')}"/>`);
   pts.forEach((p,i)=>{if(v.closed&&bez&&i===pts.length-1)return;const lever=bez&&i%3!==0;out.push(lever?`<circle data-node="${i}" class="bd-node lever" cx="${p.x}" cy="${p.y}" r="${4/z}" stroke-width="${w}"/>`:`<rect data-node="${i}" class="bd-node" x="${p.x-4/z}" y="${p.y-4/z}" width="${8/z}" height="${8/z}" stroke-width="${w}"/>`)})}}
  if(this.penHold)out.push(this.dots([this.penHold]));if(this.pen.length){const last=this.penAt,all=last?[...this.pen,{p:last}]:this.pen;out.push(`<path class="bd-pen" stroke-width="${w}" d="${this.penPath(all)}"/>`,...this.pen.map((q,i)=>`<circle class="bd-node${i?'':' first'}" cx="${q.p.x}" cy="${q.p.y}" r="${4/z}" stroke-width="${w}"/>`))}
  if(this.checking)out.push(...openEnds(d).map(p=>`<circle class="bd-open" cx="${n1(p.x)}" cy="${n1(p.y)}" r="${7/z}" stroke-width="${2/z}"/>`));
  this.over.innerHTML=out.join('')+extra;this.rulers.draw(this.view,this.net,ids.length?selectionBounds(d,ids):undefined,this.root.clientWidth,this.root.clientHeight);this.svg.dataset.mode=this.mode;
 }
 /** Shows only the line in hand while it is pulled; drawing a large page anew with every move would lag. */
 private follow(d:Drawing|undefined,id:string,extra:string,plain?:readonly Point[]){
  cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{if(!this.session)return;const w=d?.connectors.find(q=>q.id===id),q=d?.shapes.find(q=>q.id===id),v=q&&vectorNodes(q),p=d&&w?wirePoints(d,w):q&&v?v.points.map(o=>transformPoint(q,o.x*q.width/100,o.y*q.height/100)):plain??[];
   this.overlay(this.store.drawing,(p.length?`<path class="bd-pen" stroke-width="${2/this.view.zoom}" d="M${p.map(o=>o.x+' '+o.y).join('L')}"/>`:'')+extra)});
 }
 private guides(list:readonly Guide[],own=false){const z=this.view.zoom,r=this.root,a=this.at({clientX:this.svg.getBoundingClientRect().left,clientY:this.svg.getBoundingClientRect().top}),b={x:a.x+r.clientWidth/z,y:a.y+r.clientHeight/z};return list.map((g,i)=>{const path=g.axis==='x'?`M${g.position} ${g.from===undefined?a.y:g.from-12/z}V${g.to===undefined?b.y:g.to+12/z}`:`M${g.from===undefined?a.x:g.from-12/z} ${g.position}H${g.to===undefined?b.x:g.to+12/z}`;return `<path class="bd-guide${own?' own':''}" stroke-width="${1/z}" d="${path}"/>${own?`<path class="bd-guide-grip ${g.axis}" data-guide="${i}" stroke-width="${7/z}" d="${path}"/>`:''}`}).join('')}
 /** Where the thing in hand stands: a thin line to either ruler with the reading at its end. */
 private cross(p:Point):string{
  const z=this.view.zoom,k=this.rulers.edge,a=this.at({clientX:this.svg.getBoundingClientRect().left+k,clientY:this.svg.getBoundingClientRect().top+k}),b={x:a.x+(this.root.clientWidth-k)/z,y:a.y+(this.root.clientHeight-k)/z},g=this.net,read=(v:number)=>String(+(v/MM).toFixed(1)+0).replace('-','−');
  return `<path class="bd-cross" stroke-width="${1/z}" stroke-dasharray="${4/z} ${3/z}" d="M${a.x} ${p.y}H${b.x}M${p.x} ${a.y}V${b.y}"/>${this.tag({x:p.x,y:a.y+13/z},read(p.x-g.x),'cross')}${this.tag({x:a.x+(read(g.y-p.y).length*3.6+8)/z,y:p.y},read(g.y-p.y),'cross')}`;
 }
 private tag(p:Point,text:string,kind:string){const z=this.view.zoom,w=text.length*7.2+8;return `<g class="bd-tag ${kind}" transform="translate(${n1(p.x)} ${n1(p.y)}) scale(${1/z})"><rect x="${-w/2}" y="-8.500" width="${w}" height="17" rx="4"/><text y="4" text-anchor="middle" font-size="11.500">${text}</text></g>`}
 /** The free space beside what is dragged, in millimetres; equal spaces stand out. */
 private spaces(list:readonly Gap[]){const z=this.view.zoom,t=4/z;return list.map(g=>{const m=(g.from+g.to)/2,x=g.axis==='x',path=x?`M${g.from} ${g.at}H${g.to}M${g.from} ${g.at-t}v${2*t}M${g.to} ${g.at-t}v${2*t}`:`M${g.at} ${g.from}V${g.to}M${g.at-t} ${g.from}h${2*t}M${g.at-t} ${g.to}h${2*t}`,far=(g.to-g.from)*z<34;return `<path class="bd-space${g.even?' even':''}" stroke-width="${1.2/z}" d="${path}"/>${this.tag(x?{x:m,y:g.at-(far?14/z:0)}:{x:g.at+(far?20/z:0),y:m},String(+((g.to-g.from)/MM).toFixed(1)),g.even?'even':'space')}`}).join('')}
 /** Pull a line out of a ruler, move one, or push it back into the ruler to take it away. */
 private pullGuide(e:PointerEvent,axis:'x'|'y',index:number){
  const s=this.store,old=s.drawing.page?.guides??[];let at:number|undefined;
  drag(e,m=>{const q=this.screen(m),out=axis==='x'?q.x<=this.rulers.edge:q.y<=this.rulers.edge,p=this.snapped(this.at(m));at=out?undefined:p[axis];this.moving=index;this.overlay(s.drawing,at===undefined?'':this.guides([{axis,position:at}]))},
   ()=>{this.moving=-1;const moved=at!==undefined,rest=old.filter((_,i)=>i!==index),next=moved?[...rest,{axis,position:at!}]:rest;if(moved||index>=0&&next.length<old.length)s.edit(d=>setPage(d,{guides:next}));this.overlay()});
 }
 private moving=-1;
 private dots(list:readonly Point[]){const z=this.view.zoom;return list.map(p=>`<circle class="bd-hit" cx="${p.x}" cy="${p.y}" r="${8/z}" stroke-width="${2/z}"/>`).join('')}
 // ---- what is under the pointer
 /** Topmost part. An empty frame is only taken by its edge, so that things inside it stay within reach. */
 part(p:Point):string|undefined{return this.struck(p)?.id}
 /** What a press here means: a part, or a wire that a part or a joint reaches over. */
 private meant(p:Point):{shape?:string;wire?:string}{const o=this.struck(p),wire=aimWire(this.store.drawing,p,this.view.zoom,o);return wire?{wire}:o?{shape:o.id}:{}}
 private struck(p:Point):{id:string;inside:boolean}|undefined{
  const d=this.store.drawing,t=4/this.view.zoom,edge=5/this.view.zoom;let written:string|undefined,shell:string|undefined,beside:string|undefined;const inner=this.store.inside?(id:string)=>this.store.member(id):undefined;
  // Inside a group its own parts come first, whatever lies above them.
  for(const mine of inner?[true,false]:[true]){for(let i=d.shapes.length-1;i>=0;i--){const s=d.shapes[i];if(s.hidden||inner&&inner(s.id)!==mine||isLoose(s)&&d.connectors.filter(w=>w.from.shapeId===s.id||w.to.shapeId===s.id).length<3)continue;const q=transformPoint(s,p.x,p.y,true);
    if(q.x>=-t&&q.x<=s.width+t&&q.y>=-t&&q.y<=s.height+t){
     const inside=isLoose(s)?onDot(d,s,p):within(s,p);
     if(s.bare){if(!inner){if(inside)return {id:s.id,inside};beside??=s.id}else shell??=s.id}
     else if(shapePorts(s).length||s.kind==='annotation'||s.kind==='image'){if(inside)return {id:s.id,inside};beside??=s.id}
     else if(touches(s,p,edge)||this.store.chosen.size===1&&this.store.chosen.has(s.id)&&!d.shapes.some(o=>o.id!==s.id&&!o.hidden&&o.x<s.x+s.width&&s.x<o.x+o.width&&o.y<s.y+s.height&&s.y<o.y+o.height))return {id:s.id,inside:true}}
    if(!written){const c=captionOf(d,s),b=c.box;if(c.lines.length&&p.x>=b.x&&p.x<=b.x+b.width&&p.y>=b.y&&p.y<=b.y+b.height)written=s.id}}
   const id=beside??written??shell;if(id)return {id,inside:!beside&&!!shell&&!written}}
  return undefined;
 }
 /** The name of a chosen part, when it stands beside the part and not in it. */
 private nameAt(p:Point):string|undefined{const s=this.store.part;if(!s||s.locked||s.kind==='annotation'||hitWire(this.store.drawing,p,2/this.view.zoom))return undefined;const c=captionOf(this.store.drawing,s),b=c.box,q=shapeBounds(s);return c.lines.length&&p.x>=b.x&&p.x<=b.x+b.width&&p.y>=b.y&&p.y<=b.y+b.height&&!(p.x>q.x&&p.x<q.x+q.width&&p.y>q.y&&p.y<q.y+q.height)?s.id:undefined}
 private nodeAt(t:EventTarget|null){const n=(t as Element|null)?.closest?.('[data-node]')?.getAttribute('data-node');return n===null||n===undefined?undefined:Number(n)}
 private penHold?:Point;
 private idle(e:PointerEvent){
  // Where the line would hold on is shown before the button is pressed.
  if(this.lining||this.mode==='pen'){const g=this.lining?this.grip(this.at(e),this.pen[0]?.spot):undefined,was=this.penHold;this.penHold=g&&holds(g)?g.at:undefined;if(this.pen.length)this.penAt=g?.at??this.aim(this.at(e));else if(was?.x===this.penHold?.x&&was?.y===this.penHold?.y)return;this.overlay();return}
  if((e.target as Element).closest('[data-port],[data-next]'))return;const {shape:id='',wire=''}=this.mode==='select'?this.meant(this.at(e)):{shape:this.part(this.at(e))};this.svg.classList.toggle('over',!!id);this.svg.classList.toggle('on-wire',!!wire);if(id!==this.hover||wire!==this.hoverWire){this.hover=id;this.hoverWire=wire;this.overlay()}
 }
 /** Grid of this page at this view. */
 get net(){return gridAt(this.store.drawing.page,this.view.zoom)}
 /** The grid things are drawn to, or nothing when that is switched off. */
 get pull():Net|undefined{const g=this.net;return this.snap?{step:g.snap,x:g.x,y:g.y}:undefined}
 /** The end of a drawn line: on the grid, or on the middle of something close by, so a circle can be cut in half. */
 private aim(p:Point,own=''):Point{
  const g=this.snapped(p);if(!this.snap)return g;const near=8/this.view.zoom,port=nearestPort(this.store.drawing,p,near);if(port)return portPosition(this.store.drawing,port);const to=(k:'x'|'y')=>this.store.drawing.shapes.filter(q=>!q.hidden&&q.kind!=='annotation'&&q.id!==own&&p.x>q.x-60&&p.x<q.x+q.width+60&&p.y>q.y-60&&p.y<q.y+q.height+60).map(q=>k==='x'?q.x+q.width/2:q.y+q.height/2).filter(v=>Math.abs(v-p[k])<=near).sort((a,b)=>Math.abs(a-p[k])-Math.abs(b-p[k]))[0]??g[k];return {x:to('x'),y:to('y')};
 }
 /** The tool for lines is in hand. */
 private get lining(){return this.mode==='figure'&&(this.figure==='line'||this.figure==='arrow')||this.mode==='pen'&&this.trail}
 /** What the end of a line would hold on to here: a port, a small part, another line, or nothing. */
 private grip(p:Point,from?:Spot,o:{readonly wire?:string;readonly not?:string}={}):Spot{
  const s=this.store,all=s.drawing,z=this.view.zoom;if(s.inside&&all.shapes.some(q=>s.member(q.id)&&q.bare&&!isLoose(q)))return {at:this.aim(p)};
  const d=o.wire||o.not?{...all,shapes:all.shapes.filter(q=>q.id!==o.not),connectors:all.connectors.filter(w=>w.id!==o.wire&&w.from.shapeId!==o.not&&w.to.shapeId!==o.not)}:all,near=nearestPlace(d,p,14/z,from?.port,q=>!!linePoints(q)),hit=wireNear(d,p,9/z,from?.port),off=(q:Point)=>Math.hypot(q.x-p.x,q.y-p.y),aside=(q:Point)=>from?Math.min(Math.abs(q.x-from.at.x),Math.abs(q.y-from.at.y)):0;
  // Right on a line, a joint further along it does not pull the end away; nor does a port when the way to the line is straight.
  if(near&&!(hit&&off(hit.at)<=3/z&&(off(portPosition(d,near))>6/z&&isLoose(d.shapes.find(q=>q.id===near.shapeId)!)||from&&aside(p)<=3/z&&aside(portPosition(d,near))>4/z)))return {at:portPosition(d,near),port:near};
  // On a level or upright stretch the place is a whole one, as long as it stays within the stretch.
  const along=(at:Point,u:Point,v:Point,rim:number):Point=>{const g=this.snapped(at),k=Math.abs(u.y-v.y)<.01?'x':Math.abs(u.x-v.x)<.01?'y':undefined;
   // A port that looks along the stretch needs a little way before its line can turn; level with it, the line would loop back.
   const out=k&&from?.port&&!isLoose(d.shapes.find(q=>q.id===from.port!.shapeId)!)?ways(d,from.port).map(w=>w[k]):[],to=k&&out.length&&out.every(Boolean)?from!.at[k]+out[0]*2*MM:undefined;
   if(k&&to!==undefined&&Math.abs(from!.at[k]-at[k])<=Math.max(8/z,this.net.snap*.51)&&to-Math.min(u[k],v[k])>=rim&&Math.max(u[k],v[k])-to>=rim)return {...at,[k]:to};
   return k&&/* A line that comes in square stays straight. */from&&Math.abs(from.at[k]-at[k])<=Math.max(8/z,this.net.snap*.51)&&from.at[k]-Math.min(u[k],v[k])>=rim&&Math.max(u[k],v[k])-from.at[k]>=rim?{...at,[k]:from.at[k]}:k&&(g[k]-Math.min(u[k],v[k]))>=rim&&(Math.max(u[k],v[k])-g[k])>=rim?{...at,[k]:g[k]}:at};
  if(hit&&hit.id!==from?.wire){const l=wirePoints(d,d.connectors.find(q=>q.id===hit.id)!);return {at:along(hit.at,l[hit.segment-1],l[hit.segment],MM-.01),wire:hit.id}}
  const line=lineNear(d,p,9/z,o.not);if(line&&line.id!==from?.line)return {at:along(line.at,line.a,line.b,0),line:line.id};
  const id=this.part(p),body=id?d.shapes.find(q=>q.id===id):undefined;if(body&&!body.locked&&!isLoose(body)&&(!isDrawn(body)||Math.min(body.width,body.height)<=10*MM&&!isOpenLine(body))){const to=from?from.at:p,far=(e:Endpoint)=>{const q=portPosition(d,e);return Math.hypot(q.x-to.x,q.y-to.y)},e=places(body).map(q=>({shapeId:body.id,portId:q.id})).filter(q=>q.shapeId!==from?.port?.shapeId).sort((u,v)=>(from?Number(freePort(d,v))-Number(freePort(d,u)):0)||far(u)-far(v))[0];if(e)return {at:portPosition(d,e),port:e}}
  const at=this.aim(p,o.not);if(!from||!this.snap)return {at};
  // A line that was meant level or upright is, also when its start holds on beside the grid.
  const a=from.at,x=Math.abs(p.x-a.x),y=Math.abs(p.y-a.y),reach=Math.max(8/z,this.net.snap*.51);return {at:y<=reach&&x>4*y?{...at,y:a.y}:x<=reach&&y>4*x?{...at,x:a.x}:at};
 }
 /** New wires look like the others of this page. */
 private get wireLook():WireStyle{const {cornerRadius,...q}=WIRE_STYLE;return this.store.drawing.page?.sharp?q:{...q,cornerRadius}}
 /** The chosen parts side by side, joined by one line. */
 parallel(port:string,ids:readonly string[]){const s=this.store;s.edit(d=>joinParallel(d,ids,port,()=>s.id(),this.wireLook))}
 private joined(a:Spot,b:Spot,id:string,arrow=false,bends?:readonly Point[]):Drawing|undefined{
  const s=this.store,cable=this.cable;if(!bends?.length&&(a.port&&b.port&&a.port.shapeId===b.port.shapeId&&a.port.portId===b.port.portId||Math.hypot(a.at.x-b.at.x,a.at.y-b.at.y)<2))return undefined;try{const n=drawWire(s.drawing,a,b,id,()=>s.id(),cable?{...CABLE_STYLE[cable]}:{...this.wireLook,...(arrow?{endArrow:true}:{})},cable?{path:'curved',cable}:bends?.length?{bends}:{});return bends?.length||cable?n:this.met(neatWire(n,id),id)}catch{return undefined}
 }
 /** What the line passes a millimetre in front of is wired to it, as a step of its own. */
 private met(d:Drawing,id:string):Drawing{if(!this.auto)return d;const s=this.store,n=meetParts(s.drawing,d,id,()=>s.id(),this.wireLook);if(n!==d)this.offers.set(n,{plain:d,key:''});return n}
 /** The free space left between a copy and what stands beside it. */
 get gap(){const g=this.pull;return g?Math.ceil(5*MM/g.step-1e-9)*g.step:5*MM}
 /** New things start on the grid. */
 placed(d:Drawing,ids:readonly string[]):Drawing{return this.pull?snapTogether(d,ids,{...this.pull,step:this.stepOf(d,ids)}):d}
 private stepOf(d:Drawing,ids:readonly string[]){const g=gridAt(d.page,this.view.zoom);return ids.some(id=>{const q=d.shapes.find(s=>s.id===id);return !!q&&isSymbol(q)})?g.part:g.snap}
 snapped(p:Point):Point{const g=this.net,to=(v:number,o:number)=>+(Math.round((v-o)/g.snap)*g.snap+o).toFixed(3);return this.snap?{x:to(p.x,g.x),y:to(p.y,g.y)}:p}
 // ---- pointer down
 private down(e:PointerEvent){
  this.aimed=undefined;this.lit=false;this.dropNote();
  this.closeStrip();this.closeEditor();this.svg.focus({preventScroll:true});if(e.pointerType==='touch'){this.finger.set(e.pointerId,{x:e.clientX,y:e.clientY});if(this.finger.size===2){this.session?.cancel?.();this.session=undefined;const [a,b]=[...this.finger.values()];this.pinch={gap:Math.hypot(a.x-b.x,a.y-b.y),view:this.view,mid:this.screen({clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2})};this.paint();return}}
  if(e.button===2||this.session)return;this.mark=e.target as Element;this.from={x:e.clientX,y:e.clientY};const p=this.at(e),t=e.target as Element,d=this.store.drawing,s=this.store;this.svg.setPointerCapture(e.pointerId);
  if(e.button===1||this.space){e.preventDefault();return this.pan(e)}
  const line=t.closest('[data-guide]')?.getAttribute('data-guide');if(line&&this.mode==='select'&&!this.part(p)){this.svg.releasePointerCapture(e.pointerId);const g=d.page?.guides?.[Number(line)];if(g)this.pullGuide(e,g.axis,Number(line));return}
  if(this.mode==='select'&&e.shiftKey&&(e.ctrlKey||e.metaKey)&&!s.chosen.has(this.part(p)??'')){this.zoomBox(p);return}
  if(this.mode==='text'){e.preventDefault();return this.newText(p)}
  if(this.mode==='pen')return this.penDown(p,e);
  if(this.mode==='paint')return this.dab(p);if(this.mode==='figure')return this.drawFigure(p);
  const get=(name:string)=>t.closest(`[data-${name}]`)?.getAttribute(`data-${name}`)??undefined,next=get('next'),port=this.onPort(t,p)?get('port'):undefined,handle=get('handle') as ResizeHandle|undefined,piece=get('piece'),end=get('end') as 'from'|'to'|undefined,node=this.nodeAt(t);
  if(node!==undefined)return this.dragNode(node);const pin=get('pin');if(this.pins)return this.dragPin(pin,p);
  const tip=get('tip');if(tip)return this.dragTip(Number(tip));
  if(!next&&!port&&!handle&&!get('spin')){const name=this.nameAt(p);if(name)return this.dragName(name,p);this.named=''}
  if(next)return this.wireFrom({shapeId:s.ids[0],portId:next},e,true);
  if(port){this.wireFrom({shapeId:get('of')!,portId:port},e,false);return this.orWire(p,e)}
  if(end){this.dragEnd(end);return this.orWire(p,e)}
  if(piece)return this.dragPiece(Number(piece),p);const pull=get('pull');if(pull)return this.dragPull(Number(pull));
  if(handle){this.resize(handle,p);return this.orWire(p,e)}
  if(get('spin')){this.spin(p);return this.orWire(p,e)}
  const {shape:id,wire}=this.meant(p);
  if(id&&s.inside&&!s.member(id)){while(s.inside)s.leave();s.pick([id]);return this.move(p,id,e.ctrlKey||e.metaKey,true)}
  if(id){
   const all=expandGroups(d,[id]),many=e.shiftKey||e.ctrlKey||e.metaKey,fresh=!s.chosen.has(id);if(fresh)s.pick(many?[...s.chosen,...all]:all,many?[...s.links]:[]);
   // Shift takes a thing out again, but only when it was not pulled along a straight line.
   this.move(p,id,e.ctrlKey||e.metaKey,fresh||many,!fresh&&e.shiftKey&&!(e.ctrlKey||e.metaKey)?()=>s.pick(s.ids.filter(q=>!all.includes(q)),[...s.links]):undefined);return;
  }
  if(wire){if(e.shiftKey||e.ctrlKey||e.metaKey){s.pick(s.ids,s.links.has(wire)?[...s.links].filter(q=>q!==wire):[...s.links,wire]);this.session={move:()=>{},up:()=>{}};return}s.pick([],wire);const w=d.connectors.find(q=>q.id===wire)!;let by={x:0,y:0};
   // A cable that lies in the open is taken as a whole.
   if(w.cable&&looseEnds(d,w)){const a=portPosition(d,w.from),to=(q:Point)=>{const g=this.snapped({x:a.x+q.x-p.x,y:a.y+q.y-p.y});return {x:g.x-a.x,y:g.y-a.y}};this.session={move:q=>{by=to(q);this.preview(moveCable(d,w,by))},up:()=>{if(by.x||by.y){s.edit(()=>moveCable(d,w,by),[]);s.pick([],wire)}else this.paint()}};return}
   // Any stretch of a wire can be taken and pushed aside.
   if(!w.path&&!w.cable){const l=wirePieces(d,w),off=(i:number)=>{const a=l[i-1],b=l[i];return Math.hypot(p.x-Math.max(Math.min(a.x,b.x),Math.min(Math.max(a.x,b.x),p.x)),p.y-Math.max(Math.min(a.y,b.y),Math.min(Math.max(a.y,b.y),p.y)))},i=l.slice(1).map((_,k)=>k+1).sort((a,b)=>off(a)-off(b))[0];if(i&&(l[i].x===l[i-1].x||l[i].y===l[i-1].y))return this.dragPiece(i,p)}
   this.session={move:()=>{},up:()=>{}};return}
  const edge=get('paper');if(edge)return this.dragPaper(edge,p);
  if(e.pointerType==='touch'){if(s.chosen.size||s.wire)s.pick([]);return this.pan(e)}
  this.marquee(p,e.shiftKey);
 }
 /** What stands round the chosen thing is there to be pulled; a press alone reaches the wire that lies under it. */
 private orWire(p:Point,from:PointerEvent){
  const own=this.session,{wire}=this.meant(p),s=this.store;if(!own||!wire||s.links.has(wire))return;let moved=false;const far=(e:PointerEvent)=>moved||=Math.hypot(e.clientX-from.clientX,e.clientY-from.clientY)>=4;
  this.session={...own,move:(q,e)=>{if(far(e))own.move(q,e)},up:(q,e)=>{if(far(e))own.up(q,e);else{own.cancel?.();s.pick(from.shiftKey||from.ctrlKey||from.metaKey?s.ids:[],[...(from.shiftKey||from.ctrlKey||from.metaKey?s.links:[]),wire])}}};
 }
 /** A port is taken by its dot, outside or right on the edge; a little further in, the part itself is meant. */
 private onPort(t:Element,p:Point):boolean{const e=t.closest('[data-port]');if(!e||this.mode!=='select')return true;const s=this.store.drawing.shapes.find(q=>q.id===e.getAttribute('data-of'));if(!s||onFace(s,e.getAttribute('data-port')!))return true;const q=transformPoint(s,p.x,p.y,true);return Math.min(q.x,q.y,s.width-q.x,s.height-q.y)*this.view.zoom<=2}
 private pinching(){const [a,b]=[...this.finger.values()],q=this.pinch;if(!a||!b||!q)return;const mid=this.screen({clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2}),v=zoomAt(q.view,q.mid,Math.max(LEAST,Math.min(MOST,q.view.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,q.gap))));this.view={...v,x:v.x+mid.x-q.mid.x,y:v.y+mid.y-q.mid.y};this.keep()}
 private pan(e:PointerEvent){const from={x:e.clientX,y:e.clientY},v=this.view;this.svg.classList.add('grabbing');this.session={still:true,move:(_,m)=>{this.view={...v,x:v.x+m.clientX-from.x,y:v.y+m.clientY-from.y};this.keep()},up:()=>{}}}
 /** Ctrl Shift: the box that is pulled fills the view; a press alone goes one step closer. */
 private zoomBox(from:Point){
  this.svg.classList.add('zooming');const box=(p:Point)=>({x:Math.min(from.x,p.x),y:Math.min(from.y,p.y),width:Math.abs(p.x-from.x),height:Math.abs(p.y-from.y)}),end=()=>this.svg.classList.remove('zooming');
  this.session={still:true,move:p=>{const b=box(p),z=this.view.zoom;this.overlay(this.store.drawing,`<rect class="bd-marquee zoom" x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" stroke-width="${1.5/z}"/>`)},up:p=>{end();const b=box(p),z=this.view.zoom,e=this.rulers.edge,w=this.root.clientWidth-e,h=this.root.clientHeight-e;if(Math.max(b.width,b.height)*z<6){this.zoom(z*1.5,this.toScreen(from));return}const to=Math.max(LEAST,Math.min(MOST,Math.min(w/Math.max(b.width,1e-6),h/Math.max(b.height,1e-6))));this.view={zoom:to,x:e+w/2-(b.x+b.width/2)*to,y:e+h/2-(b.y+b.height/2)*to};this.keep()},cancel:end};
 }
 private marquee(from:Point,add:boolean){
  const s=this.store,before=add?s.ids:[],lines=add?[...s.links]:[];let moved=false;
  this.session={move:p=>{moved=true;const x=Math.min(from.x,p.x),y=Math.min(from.y,p.y);this.overlay(s.drawing,`<rect class="bd-marquee" x="${x}" y="${y}" width="${Math.abs(p.x-from.x)}" height="${Math.abs(p.y-from.y)}" stroke-width="${1/this.view.zoom}"/>`)},up:p=>{const hit=moved?marqueeSelection(s.drawing,from,p):[];if(this.nodes&&!moved)this.nodes='';if(!moved&&s.inside){s.leave();s.pick([]);return}s.pick([...before,...hit],[...lines,...(moved?marqueeWires(s.drawing,from,p).filter(id=>s.holds(s.drawing.connectors.find(w=>w.id===id)!)):[])])}};
 }
 // ---- moving parts
 private move(from:Point,id:string,copy:boolean,fresh:boolean,tapped?:()=>void){
  const s=this.store,lines=[...s.links];let base=s.drawing,ids=s.ids,moved=false,made=false,last=base,all=ids;if(ids.some(q=>base.shapes.find(o=>o.id===q)?.locked)){let told=false;this.session={move:p=>{if(!told&&Math.hypot(p.x-from.x,p.y-from.y)*this.view.zoom>6){told=true;this.on.report('這個物件鎖定了；先解除鎖定')}},up:()=>{}};return}
  this.session={move:(p,e)=>{
   if(!moved&&Math.hypot(p.x-from.x,p.y-from.y)*this.view.zoom<4)return;moved=true;
   if(copy&&!made){made=true;const r=pasteSelection(base,copySelection(base,ids),s.id,0,0);id=r.ids[ids.findIndex(q=>q===id)]??r.ids[0];base=r.drawing;ids=r.ids;s.chosen=new Set(ids)}
   // What hangs on the parts comes along, except with Alt.
   all=made||e.altKey?ids:[...ids,...hangers(base,ids)];last=this.carry(base,all,id,from,p,e);
  },up:(p,e)=>{if(!moved){if(tapped)return tapped();if(this.nodes&&!s.chosen.has(this.nodes))this.nodes='';
   // A second press on a group reaches the thing itself.
   if(!fresh&&s.chosen.size>1&&topGroup(s.drawing.shapes.find(q=>q.id===id)??{}))this.entered=s.enter(id)?e.timeStamp:-1e9;return}last=this.carry(base,all,id,from,p,e);{const n=this.settle(last,all,e.altKey);const ok=this.land(n,ids,made?wiresAmong(n,ids):lines);if(ok&&!this.note&&all.length>ids.length)this.teach('接地、電源跟著搬；按住 Alt 只搬這個',all)}},cancel:()=>{if(made)s.clear()}};
 }
 private entered=-1e9;
 /** Positions while the pointer holds the parts, with guide lines and what will be wired on release. */
 private carry(base:Drawing,ids:readonly string[],id:string,from:Point,p:Point,e:{readonly altKey:boolean;readonly shiftKey:boolean}):Drawing{
  const z=this.view.zoom,o=base.shapes.find(q=>q.id===id)!,origin=anchorOf(base,[o.id]),g=gridAt(base.page,z),loose=e.altKey,still=e.shiftKey?Math.abs(p.x-from.x)>Math.abs(p.y-from.y)?'y' as const:'x' as const:undefined,hands=loose||!this.auto,r=guidedDrag({id,ids,start:from,origin,base,zero:{x:g.x,y:g.y},...(base.page?.guides?{lines:base.page.guides}:{})},still?{...p,[still]:from[still]}:p,this.snap&&!loose?this.stepOf(base,ids):0,this.snap&&!loose?8/z:0);
  // Shift keeps the row or the column, also for what does not stand on the grid.
  let put=still?{...r.drawing,shapes:r.drawing.shapes.map((q,i)=>q===base.shapes[i]?q:{...q,[still]:base.shapes[i][still]})}:r.drawing,cut=hands||ids.length!==1?undefined:findSplice(put,ids[0],14/z);
  this.spun=false;if(!cut&&!hands&&ids.length===1){const t=turnInto(put,ids[0],14/z),n=t&&findSplice(t,ids[0],14/z);if(n){put=t;cut=n;this.spun=true}}
  // Over a wire that will take it in, the wire waits; it does not run around the part.
  const d=cut?put:refreshSmart(base,loose?put:turnEnds(base,put,new Set(ids))),{j,m}=hands||cut?{j:undefined,m:undefined}:this.faced(d,ids);let mark=this.guides(r.guides)+this.spaces(r.gaps)+this.cross(anchorOf(d,[o.id]));
  if(cut)mark+=`<path class="bd-wire" d="M${wirePieces(d,d.connectors.find(w=>w.id===cut)!).map(q=>q.x+' '+q.y).join('L')}" stroke-width="${6/z}"/>`;
  if(j){const a=portPosition(d,j.from),b=portPosition(d,j.to);mark+=`<path class="bd-pen" stroke-width="${2/z}" stroke-dasharray="${5/z} ${4/z}" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`+this.dots([a,b])}
  else if(m){const a=portPosition(d,m.port);mark+=`<path class="bd-pen" stroke-width="${2/z}" stroke-dasharray="${5/z} ${4/z}" d="M${a.x} ${a.y}L${m.at.x} ${m.at.y}"/>`+this.dots([a,m.at])}
  this.preview(d,mark);return d;
 }
 /** What was done to a drawing on release, in words. */
 private readonly how=new WeakMap<Drawing,string>();private spun=false;
 private settle(d:Drawing,ids:readonly string[],loose:boolean):Drawing{
  if(loose)return d;const s=this.store,cut=this.auto&&ids.length===1?findSplice(d,ids[0],14/this.view.zoom):undefined;if(cut){const n=applySplice(d,ids[0],cut,s.id()),away=n.shapes.some(q=>{const o=q.id===ids[0]?undefined:d.shapes.find(v=>v.id===q.id);return !!o&&Math.hypot(o.x-q.x,o.y-q.y)>.1});this.how.set(n,(this.spun?'已轉向並串進線裡':'已串進線裡')+(away?'，後面的往後讓':''));return n}
  const n=this.reach(d,ids),l=levelParts(n,ids),o=this.offers.get(n);if(o&&l!==n)this.offers.set(l,o);return l;
 }
 /** Wired to what it faces. */
 private reach(d:Drawing,ids:readonly string[]):Drawing{
  const s=this.store,{j,m}=this.auto?this.faced(d,ids):{j:undefined,m:undefined};if(!j&&!m)return d;
  const n=j?applyJoin(d,ids,j,s.id(),this.wireLook):meetWire(d,ids,m!,s.id(),()=>s.id(),this.wireLook);this.offers.set(n,{plain:d,key:j?pairKey(j):meetKey(m!)});return n;
 }
 /** Parts wire themselves to what they are put in front of; off for those who draw every line. */
 auto=(()=>{try{return localStorage.getItem(AUTO)!=='0'}catch{return true}})();
 setAuto(on:boolean){this.auto=on;try{localStorage.setItem(AUTO,on?'1':'0')}catch{/* preference only */}}
 /** What a drawing was before it was wired by itself. */
 private readonly offers=new WeakMap<Drawing,{readonly plain:Drawing;readonly key:string}>();
 /** Taken back once, a connection is not offered again. */
 private readonly refused=new Set<string>();private made?:{readonly plain:Drawing;readonly now:Drawing;readonly key:string;readonly wires:readonly string[]};private lit=false;private note?:HTMLElement;private noteEnd=0;
 private faced(d:Drawing,ids:readonly string[]){const j=findJoin(d,ids),m=j?undefined:findMeet(d,ids);return {j:j&&!this.refused.has(pairKey(j))?j:undefined,m:m&&!this.refused.has(meetKey(m))?m:undefined}}
 /** What the program did by itself is said beside it, where the eyes are, with the way back in it. It leaves by itself. */
 private tell(text:string,ids:readonly string[],wires:readonly string[]=[],back?:{readonly text:string;readonly title:string;run():void}){
  this.dropNote();const box=el('div','bd-note',el('span','',text)),leave=()=>{clearTimeout(this.noteEnd);this.noteEnd=window.setTimeout(()=>this.dropNote(),5000)};
  if(back){const b=el('button','',back.text);b.type='button';b.title=back.title;b.onclick=()=>{this.dropNote();back.run();this.svg.focus({preventScroll:true})};box.append(b)}else box.classList.add('plain');
  box.setAttribute('role','status');box.onpointerenter=()=>clearTimeout(this.noteEnd);box.onpointerleave=leave;this.root.append(box);this.note=box;this.noted={of:this.store.drawing,ids,wires};this.putNote();leave();
 }
 private noted?:{readonly of:Drawing;readonly ids:readonly string[];readonly wires:readonly string[]};
 private readonly undo={text:'還原',title:'Ctrl+Z',run:()=>this.store.undo()};
 /** A habit of the program is explained twice, not every time. */
 private readonly taught=new Map<string,number>();
 private teach(text:string,ids:readonly string[],back?:{readonly text:string;readonly title:string;run():void}){const n=this.taught.get(text)??0;if(n>1)return;this.taught.set(text,n+1);this.tell(text,ids,[],back)}
 private dropNote(){clearTimeout(this.noteEnd);this.note?.remove();this.note=undefined}
 /** Below the wire and its part, or on the side where it covers the least. */
 private putNote(){
  const box=this.note,m=this.noted;if(!box||!m)return;if(this.store.drawing!==m.of){this.dropNote();return}
  const d=m.of,z=this.view.zoom,seen=(b:{x:number;y:number;width:number;height:number})=>{const p=this.toScreen(b);return {l:p.x,t:p.y,r:p.x+b.width*z,b:p.y+b.height*z}},pts=d.connectors.filter(w=>m.wires.includes(w.id)).flatMap(w=>wirePoints(d,w)).map(p=>this.toScreen(p)),all=d.shapes.filter(q=>!q.hidden&&q.kind!=='node').map(q=>({id:q.id,...seen(shapeBounds(q))})),mine=all.filter(q=>m.ids.includes(q.id));if(!pts.length&&!mine.length){this.dropNote();return}
  const across=pts.length?pts.map(p=>p.x):mine.flatMap(q=>[q.l,q.r]),l=Math.min(...across,...mine.map(q=>q.l)),r=Math.max(...across,...mine.map(q=>q.r)),t=Math.min(...pts.map(p=>p.y),...mine.map(q=>q.t)),b=Math.max(...pts.map(p=>p.y),...mine.map(q=>q.b)),w=box.offsetWidth,h=box.offsetHeight,x=(Math.min(...across)+Math.max(...across)-w)/2,y=(t+b-h)/2,e=this.rulers.edge+6;
  const cover=(u:Point)=>all.reduce((n,q)=>n+Math.max(0,Math.min(q.r,u.x+w)-Math.max(q.l,u.x))*Math.max(0,Math.min(q.b,u.y+h)-Math.max(q.t,u.y)),0),spots=[{x,y:b+14},{x,y:t-h-40},{x:l-w-34,y},{x:r+44,y}].map(u=>({x:Math.max(e,Math.min(this.root.clientWidth-w-8,u.x)),y:Math.max(e,Math.min(this.root.clientHeight-h-8,u.y))}));
  let at=spots[0],least=Infinity;for(const u of spots){const n=cover(u);if(n<least-1){least=n;at=u}}box.style.left=Math.round(at.x)+'px';box.style.top=Math.round(at.y)+'px';
 }
 /** The change first, then the wires that came by themselves: one step back takes only those away. They are shown until the next press. */
 private land(n:Drawing,select:readonly string[],wires:readonly string[]=[]):boolean{
  const s=this.store,o=this.offers.get(n);if(!o){const was=s.drawing;if(!s.commit(n,select,wires))return false;const how=this.how.get(n);if(how&&s.drawing!==was)this.tell(how,select,[],this.undo);return true}if(o.plain!==s.drawing&&!s.commit(o.plain,select,wires))return false;
  const plain=s.drawing;if(!s.commit(n,select,wires))return false;const had=plain.connectors.map(w=>wirePoints(plain,w)),on=(p:Point)=>had.some(l=>l.some((b,i)=>{const a=l[i-1];return !!a&&Math.abs(Math.hypot(a.x-p.x,a.y-p.y)+Math.hypot(b.x-p.x,b.y-p.y)-Math.hypot(a.x-b.x,a.y-b.y))<.05}));
  const fresh=s.drawing.connectors.filter(w=>!plain.connectors.some(q=>q.id===w.id)&&!wirePoints(s.drawing,w).every(on)).map(w=>w.id);this.made={plain,now:s.drawing,key:o.key,wires:fresh};this.lit=true;this.paint();
  if(fresh.length)this.tell('已自動接線',select,fresh,{text:'取消接線',title:'Ctrl+Z；只取消接線，元件留著',run:()=>s.undo()});return true;
 }
 /** A part pulled out of the library: it is on the page as soon as the pointer is. */
 bring(kind:SymbolKind,e:PointerEvent){
  const s=this.store,id=s.id(),ghost=el('div','bd-ghost',partButton(kind,()=>{},false));document.body.append(ghost);let inside=false,last:Drawing|undefined,other:string|undefined;const shape=this.part0(newShape(id,kind,{x:0,y:0},styleFor(kind))),base=addShape(s.drawing,shape),from={x:0,y:0};
  // The window hears every move; the view asks again only when it has rolled under a still pointer.
  let heard:PointerEvent|undefined;this.from={x:e.clientX,y:e.clientY};this.session={move:(_,m)=>{if(m===heard)move(m)},up:()=>{}};const move=(m:PointerEvent)=>{heard=m;const r=this.svg.getBoundingClientRect();inside=m.clientX>r.left&&m.clientX<r.right&&m.clientY>r.top&&m.clientY<r.bottom;ghost.hidden=inside;ghost.style.transform=`translate(${m.clientX-26}px,${m.clientY-22}px)`;if(inside){const p=this.at(m);other=m.altKey?undefined:findReplaced(s.drawing,kind,p);if(other){last=this.replaced(s.drawing,other,kind);const b=shapeBounds(last.shapes.find(q=>q.id===other)!),z=this.view.zoom;this.preview(last,`<rect class="bd-swapped" x="${b.x-5/z}" y="${b.y-5/z}" width="${b.width+10/z}" height="${b.height+10/z}" rx="${4/z}" stroke-width="${2/z}"/>`);return}last=this.carry(base,[id],id,from,p.x||p.y?p:{x:.01,y:0},{altKey:m.altKey,shiftKey:false})}else{last=undefined;this.preview(s.drawing)}};
  const done=(ok:boolean,m?:PointerEvent)=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',stop);removeEventListener('keydown',key,true);ghost.remove();cancelAnimationFrame(this.frame);this.session=undefined;if(ok&&inside&&last){try{remember(kind);if(other){if(last===s.drawing)s.pick([other]);else if(s.commit(last,[other]))this.tell('已換掉原來的元件',[other],[],this.undo)}else if(this.land(this.settle(last,[id],!!m?.altKey),[id])&&!m?.altKey)this.laid={id,put:last,now:s.drawing}}catch(x){this.on.report(problem(x))}this.svg.focus({preventScroll:true})}this.paint()};
  const up=(m:PointerEvent)=>{move(m);done(true,m)},stop=()=>done(false),key=(k:KeyboardEvent)=>{if(k.key==='Escape'){k.stopImmediatePropagation();done(false)}};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',stop);addEventListener('keydown',key,true);move(e);
 }
 /** Dropped on another part it takes the place of that one, with its wires, its name and its direction. */
 private replaced(d:Drawing,id:string,kind:SymbolKind):Drawing{const old=d.shapes.find(q=>q.id===id)!;if(old.kind===kind)return d;const n=swapPart(d,id,kind),own=SUPPLY[kind];return own||old.label===(SUPPLY[old.kind]??' ')?renameShape(n,id,own??''):n}
 /** The part put down last, as it was before it was wired by itself. */
 private laid?:{readonly id:string;readonly put:Drawing;readonly now:Drawing};
 /** Turn or flip what is chosen. A part that was just put down looks again for what it faces; one in a line stays in its line. */
 turned(change:(d:Drawing)=>Drawing){
  const s=this.store,l=this.laid;this.laid=undefined;
  if(l&&l.now===s.drawing&&s.chosen.size===1&&s.chosen.has(l.id)&&!findSplice(l.put,l.id,14/this.view.zoom)){const put=change(l.put);if(this.land(this.reach(put,[l.id]),[l.id]))this.laid={id:l.id,put,now:s.drawing};return}
  s.edit(d=>endsInPlace(d,change(d)));
 }
 /** A new part has no name of its own unless that is wanted; text is what a text is for. */
 private part0(q:Shape):Shape{const own=SUPPLY[q.kind];return own?{...q,label:own}:this.names||q.kind==='annotation'?q:{...q,label:''}}
 private plain=(d:Drawing,id:string)=>{const own=SUPPLY[d.shapes.find(q=>q.id===id)!.kind];return own||!this.names?renameShape(d,id,own??''):d};
 setNames(on:boolean){this.names=on;try{localStorage.setItem(NAMES,on?'1':'0')}catch{/* preference only */}}
 /** Where a chain begins on an empty page: at the left, so that it has room to grow; the middle of the view when that is not in sight. */
 private get start():Point{const {width,height}=paperOf(this.store.drawing.page),p={x:width/8,y:height/2},q=this.toScreen(p),e=this.rulers.edge+40;return q.x>e&&q.y>e&&q.x<this.root.clientWidth-e&&q.y<this.root.clientHeight-e?p:this.middle}
 /** The port whose arrow was pressed; else a ground goes below a part and a supply above it. */
 private wanted(one:Shape,free:ReturnType<typeof shapePorts>,kind:SymbolKind){
  const a=this.aimed;this.aimed=undefined;const own=a?.shapeId===one.id?free.find(p=>p.id===a.portId):undefined,way=['ground','via'].includes(kind)?1:kind==='vdd'||kind==='vgg'?-1:0;
  return own??(way&&shapePorts(one).length>2?free.find(p=>portDirection(this.store.drawing,{shapeId:one.id,portId:p.id}).y===way):undefined);
 }
 /** Add a part without dragging: behind the chosen one when it has a free way out, else on an empty spot. */
 add(kind:SymbolKind,at?:Point){
  const s=this.store,d=s.drawing,one=s.shape,id=s.id();remember(kind);
  if(one&&!at&&!one.locked&&spec(kind).ports.length){const t=spec(one.kind).through??[],gated=kind==='vgg'&&shapePorts(one).some(p=>p.id==='gate'),ports=shapePorts(one).filter(p=>freePort(d,{shapeId:one.id,portId:p.id})&&(!gated||p.id==='gate')),port=this.wanted(one,ports,kind)??ports.find(p=>t.some(q=>q[1]===p.id)&&p.id!=='in')??(t.length&&ports.length===shapePorts(one).length?undefined:ports[0]);if(port){const was=s.drawing;this.next({shapeId:one.id,portId:port.id},kind);if(s.drawing!==was)this.teach('已接在選取的元件後面',s.ids,{text:'分開放',title:'不接線，放到空白處',run:()=>{s.undo();s.pick([]);this.add(kind)}});return}}
  const c=at??(d.shapes.some(q=>!q.hidden)||kind==='annotation'?this.middle:this.start),p=this.snapped(c);if(kind==='annotation'){this.newText(c);return}let q=this.part0(newShape(id,kind,p,styleFor(kind)));if(!at)for(let i=0;i<24&&d.shapes.some(o=>!o.hidden&&q.x<o.x+o.width+20&&o.x<q.x+q.width+20&&q.y<o.y+o.height+20&&o.y<q.y+q.height+20);i++)q={...q,x:q.x+(i%6===5?-500:100),y:q.y+(i%6===5?100:0)};
  if(s.edit(v=>this.placed(addShape(v,q),[id]),[id]))this.reveal(shapeBounds(q));
 }
 next(from:Endpoint,kind:SymbolKind){const s=this.store,id=s.id();remember(kind);if(s.edit(d=>{const v=this.plain(attachNext(d,from,kind,[id,s.id()],styleFor(kind),this.wireLook),id),p=portPosition(d,from),w=v.connectors[v.connectors.length-1],a=portPosition(v,w.to.shapeId===id?w.to:w.from);return this.pull?snapTogether(v,[id],{...this.pull,step:Math.min(this.pull.step,MM)},Math.abs(a.y-p.y)<.01?'x':Math.abs(a.x-p.x)<.01?'y':undefined):v},[id])){const q=s.drawing.shapes.find(q=>q.id===id);if(q)this.reveal(shapeBounds(q))}}
 // ---- wires
 private wireFrom(from:Endpoint,e:PointerEvent,arrow:boolean){
  const s=this.store,d=s.drawing,a=portPosition(d,from),start={x:e.clientX,y:e.clientY};let moved=false;
  const own:Spot={at:a,port:from},id=s.id(),make=(p:Point)=>{const b=this.grip(p,own);return {b,d:this.joined(own,b,id)}};
  this.session={link:true,move:(p,m)=>{if(!moved&&Math.hypot(m.clientX-start.x,m.clientY-start.y)<4)return;moved=true;const t=make(p),b=t.b.at,z=this.view.zoom,w=t.d?.connectors.find(q=>q.id===id);let path=`M${a.x} ${a.y}L${b.x} ${b.y}`;if(t.d&&w)path='M'+wirePoints(t.d,w).map(q=>q.x+' '+q.y).join('L');
   this.overlay(d,`<path class="bd-pen" stroke-width="${2/z}" d="${path}"/>${w&&holds(t.b)?this.dots([b]):this.cross(b)}`)},
   up:p=>{if(!moved){if(arrow)this.offer(from,this.toScreen({x:a.x+portDirection(d,from).x*34/this.view.zoom,y:a.y+portDirection(d,from).y*34/this.view.zoom}));else s.pick([from.shapeId]);return}
    const n=make(p).d;if(n){this.land(n,[]);s.pick([],id)}else this.paint()}};
 }
 /** A short row of parts next to a port; the chosen one is placed there and wired. */
 private offer(from:Endpoint,at:Point){
  this.aimed=from;this.overlay();
  const put=(kind:SymbolKind)=>{this.closeStrip();this.aimed=undefined;this.next(from,kind)};
  const box=el('div','bd-strip',...nextParts(8).map(k=>partButton(k,()=>put(k))));box.setAttribute('role','menu');box.setAttribute('aria-label','接下一個元件');this.root.append(box);this.strip=box;
  const w=box.offsetWidth,h=box.offsetHeight;box.style.left=Math.max(8,Math.min(this.root.clientWidth-w-8,at.x+6))+'px';box.style.top=Math.max(8,Math.min(this.root.clientHeight-h-8,at.y-h/2))+'px';box.onkeydown=e=>{const all=Array.from(box.querySelectorAll('button')),i=all.indexOf(document.activeElement as HTMLButtonElement),k={ArrowRight:1,ArrowLeft:-1,ArrowDown:4,ArrowUp:-4}[e.key];if(e.key==='Escape'){this.closeStrip();this.svg.focus()}else if(k)all[(i+k+all.length)%all.length].focus();else return;e.preventDefault();e.stopPropagation()};box.querySelector('button')?.focus({preventScroll:true});
 }
 closeStrip(){this.strip?.remove();this.strip=undefined}
 private dragEnd(side:'from'|'to'){
  const s=this.store,d=s.drawing,w=s.connector;if(!w)return;const other=w[side==='from'?'to':'from'],now=d.shapes.find(q=>q.id===w[side].shapeId)!,alone=isLoose(now)&&d.connectors.filter(q=>q.from.shapeId===now.id||q.to.shapeId===now.id).length===1?now.id:undefined,fixed:Spot={at:portPosition(d,other),port:other};let moved=false;
  const make=(p:Point)=>{const b=this.grip(p,fixed,{wire:w.id,...(alone?{not:alone}:{})});if(b.port?.shapeId===other.shapeId&&b.port.portId===other.portId||Math.hypot(b.at.x-fixed.at.x,b.at.y-fixed.at.y)<2)return undefined;try{return {b,d:neatWire(moveEnd(d,w.id,side,b,()=>s.id()),w.id)}}catch{return undefined}};
  this.session={link:true,move:p=>{moved=true;const t=make(p);this.follow(t?.d,w.id,t?holds(t.b)?this.dots([t.b.at]):'':'',t?[fixed.at,t.b.at]:undefined)},up:p=>{const t=moved?make(p):undefined;if(!t){this.paint();return}const had=new Set(d.shapes.map(q=>q.id));if(!s.edit(()=>t.d,[]))return;if(t.d.connectors.some(q=>q.id===w.id))s.pick([],w.id);else{const q=t.d.shapes.find(q=>!had.has(q.id)||isOpenLine(q)&&isLoose(d.shapes.find(o=>o.id===q.id)!));if(q)s.pick([q.id])}}};
 }
 /** Pull at one of the two control points of a curved wire. */
 private dragPull(i:number){const s=this.store,d=s.drawing,id=s.wire,to=(q:Drawing,p:Point):Drawing=>({...q,connectors:q.connectors.map(w=>w.id===id?{...w,bends:wireCurve(q,w).c.map((o,k)=>k===i?{x:+p.x.toFixed(2),y:+p.y.toFixed(2)}:{...o})}:w)});let moved=false;this.session={move:p=>{moved=true;this.preview(to(d,p))},up:p=>{if(!moved)return;s.edit(q=>to(q,p));s.pick([],id)}}}
 private dragPiece(i:number,from:Point){const s=this.store,d=s.drawing,id=s.wire,at=wirePieces(d,d.connectors.find(w=>w.id===id)!)[i],by=(p:Point)=>{const a=this.snapped({x:at.x+p.x-from.x,y:at.y+p.y-from.y});return {x:a.x-at.x,y:a.y-at.y}};let moved=false;this.session={move:p=>{if(!moved&&Math.hypot(p.x-from.x,p.y-from.y)*this.view.zoom<4)return;moved=true;const to=by(p);this.preview(moveWirePiece(d,id,i,to),this.cross({x:at.x+to.x,y:at.y+to.y}))},up:p=>{if(!moved)return;s.edit(q=>moveWirePiece(q,id,i,by(p)));s.pick([],id)}}}
 // ---- size, angle, nodes
 private resize(h:ResizeHandle,from:Point){
  const s=this.store,d=s.drawing,one=s.shape,ids=s.ids;let moved=false;const make=(p:Point,e:PointerEvent)=>wrapPulled(d,fitShell(d,pull(p,e),ids),ids),pull=(p:Point,e:PointerEvent)=>{
   const by={x:p.x-from.x,y:p.y-from.y},side=h.length===1,step=this.snap&&!e.altKey?this.net.snap:0;
   // A side changes one direction. A corner keeps the proportions of parts, groups and pictures, unless Shift is held; drawn shapes are free.
   if(!one||one.groupId)return pullSelection(d,ids,h,by,step,!side&&!e.shiftKey);const free=!shapePorts(one).length||one.kind==='block'||!!one.bare;
   if(!free&&(side||spec(one.kind).stretch&&!one.glyph&&!one.rings&&!e.shiftKey))return step?stretchShape(d,one.id,h,by,step):resizeShape(d,one.id,h,by,false);
   if(one.kind!=='image'&&step&&free&&!e.shiftKey&&!one.rotation){const c={x:one.x+(h.includes('w')?0:one.width),y:one.y+(h.includes('n')?0:one.height)},q=this.snapped({x:c.x+by.x,y:c.y+by.y});return resizeShape(d,one.id,h,{x:q.x-c.x,y:q.y-c.y},false)}
   if(step&&!free&&!e.shiftKey&&!one.glyph&&!one.rings)return stretchShape(d,one.id,h,by,Math.min(step,MM),true);
   return resizeShape(d,one.id,h,by,!side&&(one.kind==='image'||!free?!e.shiftKey:e.shiftKey),this.snap?5/this.view.zoom:0)};
  const pulled=(n:Drawing)=>{const b=selectionBounds(n,ids);return this.cross({x:h.includes('w')?b.x:b.x+b.width,y:h.includes('n')?b.y:b.y+b.height})+`<text class="bd-paper-size" x="${b.x+b.width/2}" y="${b.y+b.height+22/this.view.zoom}" font-size="${13/this.view.zoom}" text-anchor="middle">${+(b.width/MM).toFixed(1)} × ${+(b.height/MM).toFixed(1)} mm</text>`};
  this.session={move:(p,e)=>{moved=true;const n=make(p,e);if(n.shapes.some(q=>s.chosen.has(q.id)&&(q.width<4||q.height<4)))return;this.preview(refreshSmart(d,n),pulled(n))},up:(p,e)=>{if(!moved)return;const n=make(p,e);if(!n.shapes.some(q=>s.chosen.has(q.id)&&(q.width<4||q.height<4)))s.commit(n,ids,[...s.links])}};
 }
 private spin(from:Point){const s=this.store,d=s.drawing,b=selectionBounds(d,s.ids),c={x:b.x+b.width/2,y:b.y+b.height/2},a0=Math.atan2(from.y-c.y,from.x-c.x);let moved=false;const angle=(p:Point,e:PointerEvent)=>{const a=(Math.atan2(p.y-c.y,p.x-c.x)-a0)*180/Math.PI,k=e.altKey?1:15;return Math.round(a/k)*k};
  this.session={move:(p,e)=>{moved=true;const a=angle(p,e);this.preview(a?refreshSmart(d,rotateSelection(d,s.ids,a)):d)},up:(p,e)=>{const a=moved?angle(p,e):90;if(a)s.edit(q=>rotateSelection(q,s.ids,a))}}}
 /** Pull one end or corner of a drawn line; its length and angle stand beside it. Shift keeps to steps of 15 degrees. */
 private dragTip(i:number){
  const s=this.store,d=s.drawing,t=this.tips(d);if(!t)return;const k=t.at.findIndex(q=>q.i===i),beside=t.at[k?k-1:1]!.p;let moved=false;
  const end=(p:Point,e:PointerEvent):Point=>{return e.shiftKey?turnedEnd(beside,p,this.pull):this.aim(p,t.id)},put=(q:Point)=>dragVectorNode(d,t.id,i,q),first=k===0,last=k===t.at.length-1,id=s.id(),hold=(p:Point,e:PointerEvent)=>{if(e.shiftKey||!t.straight||!first&&!last||d.shapes.find(q=>q.id===t.id)!.groupId)return undefined;const b=this.grip(p,undefined,{not:t.id});if(!holds(b))return undefined;const far=this.grip(t.at[first?t.at.length-1:0].p,undefined,{not:t.id}),q=t.at[first?t.at.length-1:0].p;try{return {b,d:holdLine(d,t.id,first,b,id,()=>s.id(),holds(far)&&Math.hypot(far.at.x-q.x,far.at.y-q.y)<1&&far.port?.shapeId!==b.port?.shapeId?far:undefined)}}catch{return undefined}};
  this.session={link:true,move:(p,e)=>{const h=hold(p,e);if(h){moved=true;this.preview(h.d,this.dots([h.b.at]));return}const q=end(p,e);if(Math.hypot(q.x-beside.x,q.y-beside.y)<1)return;moved=true;this.preview(put(q),this.cross(q)+this.measure(beside,q))},up:(p,e)=>{const h=moved?hold(p,e):undefined;if(h){s.edit(()=>h.d,[]);s.pick([],id);return}const q=end(p,e);if(moved&&Math.hypot(q.x-beside.x,q.y-beside.y)>=1)s.commit(put(q));else this.paint()}};
 }
 /** Length and angle of a line while it is being drawn or pulled. */
 private measure(a:Point,b:Point){const z=this.view.zoom,l=Math.hypot(b.x-a.x,b.y-a.y),turn=Math.round(Math.atan2(a.y-b.y,b.x-a.x)*1800/Math.PI)/10,right=b.x>=a.x;return `<text class="bd-paper-size" x="${b.x+(right?14:-14)/z}" y="${b.y+(b.y>=a.y?20:-10)/z}" font-size="${14/z}" text-anchor="${right?'start':'end'}">${(l/MM).toFixed(1)} mm　${turn+0}°</text>`}
 private dragNode(i:number){const s=this.store,d=s.drawing,id=this.nodes;let moved=false;this.session={move:(p,e)=>{moved=true;this.preview(dragVectorNode(d,id,i,this.snapped(p),!e.altKey))},up:(p,e)=>{if(moved)s.edit(q=>dragVectorNode(q,id,i,this.snapped(p),!e.altKey))}}}
 /** Names can stand anywhere: drag to move, press and Delete to remove. */
 /** The edges of the paper are pulled to make it larger or smaller, a millimetre at a time. */
 private paperPull=false;
 private dragPaper(side:string,from:Point){
  const s=this.store,d=s.drawing,old=paperOf(d.page),mm=(v:number)=>+(Math.max(20,Math.min(5000,Math.round(v/MM)))*MM).toFixed(3);let now=d;
  const put=(p:Point)=>resizePaper(d,side.includes('e')?mm(old.width+p.x-from.x):old.width,side.includes('s')?mm(old.height+p.y-from.y):old.height);this.paperPull=true;const end=()=>{this.paperPull=false};
  this.session={move:p=>{now=put(p);const q=paperOf(now.page),z=this.view.zoom,a={x:q.width-12/z,y:q.height-12/z};this.preview(now,`<text class="bd-paper-size" x="${a.x}" y="${a.y}" font-size="${14/z}" text-anchor="end">${Math.round(q.width/MM)} × ${Math.round(q.height/MM)} mm</text>`)},up:()=>{end();if(now!==d)s.commit(now)},cancel:end};this.overlay();
 }
 private dragName(id:string,from:Point){
  const s=this.store,d=s.drawing,q=d.shapes.find(q=>q.id===id)!,now=captionOf(d,q).box,usual=caption(q).box,was={...q.caption,dx:(q.caption?.dx??0)+now.x-usual.x,dy:(q.caption?.dy??0)+now.y-usual.y};let moved=false;const put=(p:Point)=>placeCaption(d,[id],{...was,dx:Math.round((was.dx+p.x-from.x)*10)/10,dy:Math.round((was.dy+p.y-from.y)*10)/10});
  this.session={move:p=>{if(!moved&&Math.hypot(p.x-from.x,p.y-from.y)*this.view.zoom<4)return;moved=true;this.preview(put(p))},up:p=>{this.named=id;if(moved)s.commit(put(p));else this.overlay()}};
 }
 /** Ports slide along the edge of the part; a press on the edge makes a new one. */
 private dragPin(pin:string|undefined,from:Point):void{
  const s=this.store,d=s.drawing,id=this.pins,q=d.shapes.find(v=>v.id===id);if(!q)return;const rim=(p:Point)=>{const v=transformPoint(q,p.x,p.y,true),x=Math.max(0,Math.min(1,v.x/q.width)),y=Math.max(0,Math.min(1,v.y/q.height)),far=[[x*q.width,0,y],[(1-x)*q.width,1,y],[y*q.height,x,0],[(1-y)*q.height,x,1]].sort((a,b)=>a[0]-b[0])[0],near=(v:number)=>v===0||v===1?v:Math.round(v*40)/40;return {x:near(far[1]),y:near(far[2]),off:Math.hypot(v.x-far[1]*q.width,v.y-far[2]*q.height)*this.view.zoom}},ports=shapePorts(q);
  if(!pin){const a=rim(from);if(a.off>9){this.pins='';this.overlay();this.session={move:()=>{},up:()=>{}};return}let n=ports.length+1;while(ports.some(p=>p.id==='p'+n))n++;pin='p'+n;const key=pin;if(!s.edit(v=>setCustomPorts(v,id,[...ports,{id:key,x:a.x,y:a.y}])))return;return this.dragPin(pin,from)}
  let moved=false;const put=(p:Point)=>{const a=rim(p);return refreshSmart(d,setCustomPorts(d,id,ports.map(v=>v.id===pin?{id:v.id,x:a.x,y:a.y}:v)))};this.session={move:p=>{moved=true;this.preview(put(p))},up:p=>{if(moved)s.commit(put(p))}};
 }
 editPins(id:string){this.store.pick([id]);this.pins=id;this.nodes='';this.overlay()}
 pinAt(t:EventTarget|null){return this.pins?(t as Element|null)?.closest?.('[data-pin]')?.getAttribute('data-pin')??undefined:undefined}
 removePin(pin:string){const id=this.pins;this.store.edit(d=>{if(d.connectors.some(w=>[w.from,w.to].some(e=>e.shapeId===id&&e.portId===pin)))throw Error('這個接點有接線；先刪掉線');return setCustomPorts(d,id,shapePorts(d.shapes.find(q=>q.id===id)!).filter(p=>p.id!==pin))})}
 /** Lines, boxes, circles and bows drawn by dragging from one end to the other. */
 private drawFigure(from:Point){
  if(this.lining)return this.drawLine(from);
  const s=this.store,id=s.id(),f=this.figure,to=(p:Point)=>this.snapped(p),a=to(from);let moved=false;
  const make=(p:Point,e:PointerEvent):Shape|undefined=>{let b=to(p),x=b.x-a.x,y=b.y-a.y;if(e.shiftKey){const l=Math.max(Math.abs(x),Math.abs(y));x=l*Math.sign(x||1);y=l*Math.sign(y||1);b={x:a.x+x,y:a.y+y}}if(Math.hypot(x,y)<2)return undefined;
   if(f==='rectangle'||f==='ellipse')return Math.min(Math.abs(x),Math.abs(y))<2?undefined:{id,kind:f,x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(x),height:Math.abs(y),label:'',style:styleFor(f)};
   const k=.5522847498,seg:Seg=f==='arc'&&x&&y?{a,b,c:[{x:a.x,y:a.y+y*k},{x:b.x-x*k,y:b.y}]}:{a,b};return shapeOf(id,[{segs:[seg],closed:false}],styleFor('rectangle'))};
  this.session={move:(p,e)=>{moved=true;const q=make(p,e);this.preview(q?addShape(s.drawing,q):s.drawing,this.cross(to(p)))},up:(p,e)=>{const q=moved?make(p,e):undefined;if(q)s.edit(d=>addShape(d,q),[id]);if(!e.ctrlKey)this.setMode('select')}};
 }
 /** Every line starts here. It holds on to what it touches at either end; an end in the open stays where it is. A press without a pull starts a line point by point. */
 private drawLine(from:Point){
  const s=this.store,d=s.drawing,a=this.grip(from),id=s.id(),arrow=this.figure==='arrow',home=this.screen({clientX:this.from!.x,clientY:this.from!.y});let moved=false;
  const make=(p:Point,e:PointerEvent)=>{const b=this.grip(p,a);if(this.cable||holds(a)||holds(b)){const n=this.joined(a,b,id,arrow);return n&&{d:n,b,wire:true}}
   let to=b.at,x=to.x-a.at.x,y=to.y-a.at.y;if(e.shiftKey)to=turnedEnd(a.at,p,this.pull);if(Math.hypot(x,y)<2)return undefined;
   return {d:addShape(d,shapeOf(id,[{segs:[{a:a.at,b:to}],closed:false}],{...styleFor('rectangle'),...(arrow?{endHead:{kind:'triangle' as const,size:1}}:{})})),b:{at:to},wire:false}};
  const held=(b:Spot)=>this.dots([a,b].filter(holds).map(q=>q.at));
  this.session={link:true,move:(p,e)=>{const q=this.screen(e);if(!moved&&Math.hypot(q.x-home.x,q.y-home.y)<4)return;moved=true;const n=make(p,e);this.follow(n?.d,id,n?(holds(n.b)?'':this.cross(n.b.at))+(n.wire?held(n.b):this.measure(a.at,n.b.at)):'')},
   up:(p,e)=>{if(!moved){this.setMode('pen');this.trail=true;this.pen=[{p:a.at,spot:a}];this.overlay();return}const n=make(p,e);if(n){this.land(n.d,n.wire?[]:[id]);if(n.wire)s.pick([],id)}else this.paint();if(!e.ctrlKey&&!this.cable)this.setMode('select')}};
 }
 editNodes(id:string){this.nodes=id;this.store.pick([id])}
 addNode(i:number){const id=this.nodes;this.store.edit(d=>vectorNodes(d.shapes.find(s=>s.id===id)!)!.cubic?insertCubicAnchor(d,id,i-i%3):insertPolylineVertex(d,id,i))}
 removeNode(i:number){const id=this.nodes;this.store.edit(d=>vectorNodes(d.shapes.find(s=>s.id===id)!)!.cubic?mergeCubicAnchor(d,id,i-i%3):deletePolylineVertex(d,id,i))}
 // ---- free lines
 private penPath(list:readonly {p:Point;out?:Point}[]){let t='';list.forEach((q,i)=>{const a=list[i-1];t+=!i?`M${q.p.x} ${q.p.y}`:a.out||q.out?`C${(a.out??a.p).x} ${(a.out??a.p).y} ${q.out?2*q.p.x-q.out.x:q.p.x} ${q.out?2*q.p.y-q.out.y:q.p.y} ${q.p.x} ${q.p.y}`:`L${q.p.x} ${q.p.y}`});return t}
 private penDown(p:Point,e:PointerEvent){
  const first=this.pen[0]?.p;if(first&&this.pen.length>2&&Math.hypot(first.x-p.x,first.y-p.y)*this.view.zoom<9){this.finishPen(true);return}
  const got=this.trail?this.grip(p):undefined;let q=got?.at??this.aim(p);const last=this.pen[this.pen.length-1]?.p;if(last&&e.shiftKey&&!(got&&holds(got)))q=Math.abs(q.x-last.x)>Math.abs(q.y-last.y)?{x:q.x,y:last.y}:{x:last.x,y:q.y};if(last&&last.x===q.x&&last.y===q.y)return;const node:{p:Point;out?:Point;spot?:Spot}={p:q,...(got?{spot:got}:{})};this.pen.push(node);if(got&&last&&holds(got)){this.session={move:()=>{},up:()=>this.finishPen(false)};return}
  this.session={move:m=>{if(Math.hypot(m.x-q.x,m.y-q.y)*this.view.zoom>6){node.out=m;this.penAt=undefined;this.overlay()}},up:()=>{this.overlay()}};this.overlay();
 }
 finishPen(close:boolean){
  const list=this.pen,s=this.store,id=s.id(),trail=this.trail,a=list[0]?.spot,b=list[list.length-1]?.spot;this.pen=[];this.penAt=undefined;if(list.length<2){this.setMode('select');this.overlay();return}
  if(trail&&!close&&a&&b&&(this.cable||holds(a)||holds(b))&&!list.some(q=>q.out)){const n=this.joined(a,b,id,this.figure==='arrow',list.slice(1,-1).map(q=>q.p));if(n){const cable=this.cable;s.edit(()=>n,[]);if(cable)this.lay(cable);else this.setMode('select');s.pick([],id);return}}
  const curved=list.some(q=>q.out),pts:Point[]=[];if(curved)list.forEach((q,i)=>{if(i){const a=list[i-1];pts.push(a.out??a.p,q.out?{x:2*q.p.x-q.out.x,y:2*q.p.y-q.out.y}:q.p)}pts.push(q.p)});
  s.edit(d=>{const n=curved?addCubicPath(d,id,pts,close):addPolyline(d,id,list.map(q=>q.p),close);return {...n,shapes:n.shapes.map(q=>q.id===id?{...q,style:{...styleFor('rectangle'),...(trail&&!close&&this.figure==='arrow'?{endHead:{kind:'triangle' as const,size:1}}:{})}}:q)}},[id]);this.setMode('select');
 }
 // ---- format painter
 paintFrom(sticky:boolean){const t=this.store.hits[0];this.look=t&&pickLook(this.store.drawing,t);if(!this.look){this.on.report('請先選一個要複製樣式的物件');return}this.sticky=sticky;this.setMode('paint')}
 private dab(p:Point){const {shape:id,wire}=this.meant(p);if(!id&&!wire||!this.look){this.setMode('select');return}const look=this.look;this.store.edit(q=>paintLook(q,look,id?expandGroups(q,[id]).map(i=>({kind:'shape' as const,id:i})):[{kind:'wire',id:wire!}]));if(!this.sticky)this.setMode('select')}
 /** Draw cables, one after the other, until Escape or another tool; pressed again the tool is put away. */
 lay(kind:CableKind,again=false){if(again&&this.cable===kind){this.setMode('select');return}this.setMode('select');this.figure='line';this.cable=kind;this.setMode('figure');this.told=`${CABLE_NAMES[kind]}：從接頭拖到另一個接頭，可以連續接；按 Esc 結束`;this.on.report(this.told)}
 /** A cable pulled out of the library; its ends take the ports they come to lie on. */
 bringCable(kind:CableKind,e:PointerEvent,face:()=>HTMLElement){
  const s=this.store,id=s.id(),ghost=el('div','bd-ghost',face());document.body.append(ghost);let last:Drawing|undefined,heard:PointerEvent|undefined;this.from={x:e.clientX,y:e.clientY};this.session={move:(_,m)=>{if(m===heard)move(m)},up:()=>{}};
  const make=(p:Point):Drawing|undefined=>{const d=s.drawing,z=this.view.zoom,end=(x:number,not?:Endpoint):Spot=>{const q={x:p.x+x,y:p.y},near=nearestPort(d,q,16/z,not);return near?{at:portPosition(d,near),port:near}:{at:this.snapped(q)}},a=end(-20*MM),b=end(20*MM,a.port);try{return drawWire(d,a,b,id,()=>s.id(),{...CABLE_STYLE[kind]},{path:'curved',cable:kind})}catch{return undefined}};
  const move=(m:PointerEvent)=>{heard=m;const r=this.svg.getBoundingClientRect(),inside=m.clientX>r.left&&m.clientX<r.right&&m.clientY>r.top&&m.clientY<r.bottom;ghost.hidden=inside;ghost.style.transform=`translate(${m.clientX-26}px,${m.clientY-22}px)`;last=inside?make(this.at(m)):undefined;this.preview(last??s.drawing)};
  const done=(ok:boolean)=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',stop);removeEventListener('keydown',key,true);ghost.remove();cancelAnimationFrame(this.frame);this.session=undefined;const n=last;if(ok&&n){s.edit(()=>n,[]);s.pick([],id);this.svg.focus({preventScroll:true})}this.paint()};
  const up=(m:PointerEvent)=>{move(m);done(true)},stop=()=>done(false),key=(k:KeyboardEvent)=>{if(k.key==='Escape'){k.stopImmediatePropagation();done(false)}};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',stop);addEventListener('keydown',key,true);move(e);
 }
 setMode(m:Mode){this.penHold=undefined;if(m!=='pen'&&m!=='figure')this.cable=undefined;if(this.mode==='pen'&&m!=='pen'&&this.pen.length>1){const keep=this.pen;this.pen=[];this.mode=m;this.pen=keep;this.finishPen(false);return}this.mode=m;this.pen=[];this.trail=false;this.penAt=undefined;if(m!=='select')this.nodes=this.pins=this.named='';this.overlay();this.on.mode(m);const hint=m==='figure'&&this.figure==='line'&&!this.cable?'按住拖曳，碰到元件或別的線就會接上；或逐點點下去':HINT[m];if(hint)this.on.report(hint);else if(this.told)this.on.quiet(this.told);this.told=hint??''}
 private told='';
 // ---- text on the page
 /** It is part of the drawing only once something is written. */
 newText(p:Point){const q={...newShape(this.store.id(),'annotation',this.snapped(p),styleFor('annotation')),label:''};this.setMode('select');this.store.pick([]);requestAnimationFrame(()=>this.write({},q))}
 private double(e:MouseEvent,mark:Element|null){
  if(this.mode==='pen'){this.finishPen(false);return}if(this.mode!=='select'||mark?.closest('[data-next],[data-spin],[data-node]'))return;
  // The handles of a drawn line lie on the line itself.
  if(mark?.closest('[data-handle],[data-tip]')){const s=this.store.shape;if(s&&!s.locked&&!s.label&&vectorNodes(s))this.editNodes(s.id);return}
  const p=this.at(e),name=this.nameAt(p);if(name){this.named='';this.write({shape:name});return}
  const {shape:id,wire}=this.meant(p),within=this.store.drawing.shapes.find(q=>q.id===id);if(within?.groupId){if(within.kind==='annotation'){while(this.store.drawing.shapes.find(q=>q.id===within.id)?.groupId&&this.store.enter(within.id));this.write({shape:within.id})}else{this.store.enter(within.id)}return}
  const d=this.store.drawing;if(e.timeStamp-this.entered<500&&d.shapes.find(q=>q.id===id)?.kind!=='annotation')return;
  if(id){const s=d.shapes.find(q=>q.id===id)!;if(!s.locked&&vectorNodes(s)&&!s.label)this.editNodes(id);else this.write({shape:id,inner:true});return}
  if(wire){this.store.pick([],wire);this.write({wire})}
 }
 /** Type on the drawing itself, where the text will stand. */
 write(at:{shape?:string|undefined;wire?:string|undefined;/** The letters inside a symbol that has any, rather than its name. */inner?:boolean|undefined},fresh?:Shape){
  this.closeEditor();const s=this.store,d=s.drawing,z=this.view.zoom,shape=fresh??(at.shape&&d.shapes.find(q=>q.id===at.shape)),wire=at.wire&&d.connectors.find(q=>q.id===at.wire);if(!shape&&!wire||shape&&shape.locked){if(shape)this.on.report('這個物件鎖定了；先解除鎖定');return}
  const inside=at.inner&&shape&&writesInside(shape)?spec(shape.kind).marks??[]:[];
  let c:Point,size:number,text:string;if(shape&&inside.length){const seen=marksOf(shape),used=seen.length?seen:inside,q=used.map(m=>transformPoint(shape,m.x*shape.width/100,m.y*shape.height/100));c={x:q.reduce((n,v)=>n+v.x,0)/q.length,y:q.reduce((n,v)=>n+v.y,0)/q.length};size=used[0].size*Math.min(shape.width,shape.height)/100;text=shape.mark??inside.map(m=>m.text).join('\n')}else if(shape){const b=(fresh?caption(shape):captionOf(d,shape)).box;c={x:b.x+b.width/2,y:b.y+b.height/2};size=shape.style?.fontSize??13;text=shape.label}else{const q=wireTextPlace(d,wire as Exclude<typeof wire,''|undefined>);c={x:q.x,y:q.y-10};size=q.size;text=(wire as {label?:string}).label??''}
  const box=richBox(inside.length?'元件裡的文字':shape?'元件文字':'線上的文字',text,!wire);box.classList.add('bd-type');const bar=boxTools(box);bar.classList.add('bd-type-tools');const before=box.value;box.style.fontSize=Math.max(12,size*z)+'px';const p=this.toScreen(c),keeps=shape&&!inside.length&&shape.caption?.wrap&&holdsText(shape),grow=()=>{const w=this.root.clientWidth,above=Math.min(p.y-box.offsetHeight/2,shape&&this.root.clientWidth?this.toScreen(shapeBounds(shape)).y:1e9)-bar.offsetHeight-10;box.style.left=p.x+'px';box.style.top=p.y+'px';bar.style.left=Math.max(6,Math.min(w-bar.offsetWidth-6,p.x-bar.offsetWidth/2))+'px';bar.style.top=(above>4?above:p.y+box.offsetHeight/2+8)+'px'};if(keeps){box.style.width=shape.width*z+10+'px';box.style.whiteSpace='pre-wrap'}if(shape&&!inside.length&&shape.style?.bold)box.style.fontWeight='700';
  let done=false;const finish=(ok:boolean)=>{if(done)return;done=true;const v=box.value.replace(/\s+$/,''),same=v===before.replace(/\s+$/,'');this.editor=undefined;box.remove();bar.remove();
   if(fresh){if(ok&&v.trim())s.edit(q=>this.placed(fitWritten(addShape(q,{...fresh,label:v}),fresh.id),[fresh.id]),[fresh.id])}else if(shape&&inside.length){if(ok&&!same)s.edit(q=>fitsInside(shape,v)?markShape(q,shape.id,v):renameShape(q,shape.id,v))}else if(shape){if(ok&&!same)s.edit(q=>fitWritten(renameShape(q,shape.id,v),shape.id))}else if(ok&&!same)s.edit(q=>labelWire(q,at.wire!,v.replace(/\n/g,' ')))};
  box.oninput=grow;box.onblur=()=>finish(true);box.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();finish(true);this.svg.focus()}};this.editor=box;this.root.append(bar,box);grow();box.focus();pickAll(box);
 }
 private closeEditor(){const b=this.editor;if(b)b.blur()}
 // ---- keys shared with the page
 hold(on:boolean){this.space=on;this.svg.classList.toggle('hand',on)}
 /** Escape leaves whatever is going on, one step at a time. Returns false when nothing was. */
 escape():boolean{if(this.session){this.session.cancel?.();this.session=undefined;cancelAnimationFrame(this.frame);this.paint();return true}if(this.strip){this.closeStrip();return true}if(this.pen.length||this.mode!=='select'){this.pen=[];this.setMode('select');return true}if(this.nodes||this.pins||this.named){this.nodes=this.pins=this.named='';this.overlay();return true}if(this.store.inside)return this.store.leave();if(this.store.any){this.store.pick([]);return true}if(this.checking){this.check(false);this.on.mode(this.mode);return true}return false}
 remove(){const s=this.store;if(this.named){const id=this.named;this.named='';s.edit(d=>placeCaption(d.shapes.find(q=>q.id===id)?.params?setParams(renameShape(d,id,''),[id],{hidden:true}):renameShape(d,id,''),[id],undefined));return}const ids=s.chosen,lines=s.links;if(!s.any)return;if(ids.size&&!lines.size&&[...ids].every(id=>s.drawing.shapes.find(q=>q.id===id)?.locked)){this.on.report('這個物件鎖定了；先解除鎖定');return}
  const was=s.drawing,out=(d:Drawing,whole:boolean)=>{const bare=[...lines].reduce((n,id)=>removeWire(n,id),d),cut=whole?bridgeParts(bare,ids):bare;return tidyLines(healNodes(d,{...cut,shapes:cut.shapes.filter(q=>!ids.has(q.id)||q.locked),connectors:cut.connectors.filter(w=>![w.from,w.to].some(e=>ids.has(e.shapeId)&&!d.shapes.find(q=>q.id===e.shapeId)?.locked))}))};
  const pick=[...ids],links=[...lines];if(!s.edit(d=>out(d,true),[]))return;const near=new Set(was.connectors.filter(w=>[w.from,w.to].some(e=>pick.includes(e.shapeId))).map(w=>w.id)),shut=s.drawing.connectors.filter(w=>near.has(w.id)&&!pick.includes(w.from.shapeId)&&!pick.includes(w.to.shapeId)).map(w=>w.id);
  if(shut.length)this.tell('兩邊的線已接起來',[],shut,{text:'改成斷開',title:'刪掉元件，線也不接',run:()=>{s.undo();s.chosen=new Set(pick);s.links=new Set(links);s.edit(d=>out(d,false),[])}})}
 /** An arrow key: the chosen things go to the next line of the grid, or by half a millimetre. */
 walk(x:number,y:number,small=false){const s=this.store,ids=s.ids;if(!ids.length)return;const a=anchorOf(s.drawing,[ids[0]]),g=this.net,step=small?MM/2:g.snap;this.nudge(stepTo(a.x,g.x,step,x),stepTo(a.y,g.y,step,y))}
 /** Put what is there on the grid: every chosen thing by itself, or the whole page without pulling it apart. */
 straighten(){const s=this.store,g=this.net,ids=s.ids;if(ids.length?s.edit(d=>snapEach(d,ids,{step:g.snap,x:g.x,y:g.y})):s.edit(d=>straightenWires(snapPage(d,netOf(d.page)))))this.on.report('已靠齊格線')}
 /** Rows, columns and equal spaces, for what is chosen or for the whole page. */
 /** Without a choice the whole page. */
 tighten(){const s=this.store,ids=s.ids,was=s.drawing;if(s.edit(d=>tighten(d,ids.length>1?ids:undefined)))this.on.report(s.drawing===was?'已經夠緊了':'已收緊間距')}
 even(){const s=this.store,ids=s.ids;if(s.edit(d=>evenOut(d,ids.length>1?ids:undefined)))this.on.report('已對齊，間距也一樣了')}
 nudge(x:number,y:number){const s=this.store;if(!s.chosen.size)return;const all=new Set([...s.ids,...hangers(s.drawing,s.ids)]);s.edit(d=>turnEnds(d,{...d,shapes:d.shapes.map((q:Shape)=>all.has(q.id)&&!q.locked?{...q,x:q.x+x,y:q.y+y}:q)},all))}
}
