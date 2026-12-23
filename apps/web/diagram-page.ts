/**
 * 向量圖 — a Visio-style vector diagram editor for RF block diagrams.
 * Shapes stencil on the left, a white page on a gray canvas with rulers and grid, a format pane
 * on the right, page tabs and zoom at the bottom. It has its own undo history; its keyboard
 * shortcuts only act while focus is inside the diagram page, so the workspace undo is untouched.
 */
import {fontOptions,isFontFamily,familyStack} from '../../packages/model/fonts';
import {History} from '../../packages/app/history';
import {SHAPES,SHAPE_TYPES,type ShapeType} from '../../packages/diagram/shapes';
import {blankDiagram,createConnector,createShape,isBlank,PAGE_SIZES,validateDiagrams,type ArrowMode,type ConnectorEnd,type Diagram,type DiagramConnector,type DiagramShape,type Rotation} from '../../packages/diagram/model';
import {anchors,bounds,connectorAt,connectorPath,contains,handlePoints,HANDLES,nearestAnchor,normalizeRect,resizeRect,setBounds,shapeAt,snap,union,type Handle,type Point,type Rect} from '../../packages/diagram/geometry';
import {alignShapes,copyItems,deleteItems,distributeShapes,moveShapes,pasteItems,reorder,rotateShapes,type Align,type Clip} from '../../packages/diagram/edit';
import {contentSvg,diagramSvg,labelBox,stencilIcon} from '../../packages/diagram/render';
import {routeOrthogonal} from '../../packages/diagram/route';
import {download} from './browser-export';
import {openContextMenu,type MenuItem} from './context-menu';

export interface DiagramPage{getDiagrams():readonly Diagram[];load(list:readonly Diagram[]|undefined):void;isBlank():boolean}
type Tool='pointer'|'connector'|'text';
type Drag=
 |{kind:'move';start:Point;origin:Map<string,Point>;lead:Rect;moved:boolean;collapse?:string}
 |{kind:'resize';id:string;handle:Handle;start:Point;origin:Rect}
 |{kind:'marquee';start:Point;now:Point;add:boolean}
 |{kind:'connect';from:ConnectorEnd;now:Point;target?:ConnectorEnd}
 |{kind:'pan';x:number;y:number;left:number;top:number};

const SVGNS='http://www.w3.org/2000/svg';
const MIN_ZOOM=.1,MAX_ZOOM=4,PAD=160;
const GLYPHS:Record<string,string>={
 pointer:'M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-2.8-6.6L6 18z',
 connector:'M4 6h3a2 2 0 0 1 2 2v8a2 2 0 0 0 2 2h4M15 15l3 3-3 3M4 4v4',
 text:'M5 5h14M12 5v14M9 19h6',
 undo:'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
 redo:'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
 cut:'M6 7a2 2 0 1 0 0-.01M6 17a2 2 0 1 0 0 .01M8 8l12 9M8 16l12-9',
 copy:'M8 8h12v12H8zM4 16V4h12',
 paste:'M8 4h8v3H8zM6 6H5v15h14V6h-1M9 12h6M9 16h4',
 trash:'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
 rotL:'M4 4v5h5M4.6 9A8 8 0 1 1 6 16.5',
 rotR:'M20 4v5h-5M19.4 9A8 8 0 1 0 18 16.5',
 front:'M4 4h10v10H4zM10 10h10v10H10z',
 back:'M10 10h10v10H10zM4 4h10v10H4z',
 alignL:'M4 3v18M8 7h10M8 13h6M8 17h12',
 alignC:'M12 3v18M6 7h12M8 12h8M5 17h14',
 alignR:'M20 3v18M6 7h10M10 12h6M4 17h12',
 alignT:'M3 4h18M7 8v10M12 8v6M17 8v12',
 alignM:'M3 12h18M7 6v12M12 8v8M17 5v14',
 alignB:'M3 20h18M7 6v10M12 10v6M17 4v12',
 distH:'M4 4v16M20 4v16M9 8h6v8H9z',
 distV:'M4 4h16M4 20h16M8 9h8v6H8z',
 svg:'M6 3h9l4 4v14H6zM14 3v5h5M9 14l2 3 4-6',
 png:'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01',
 zoomIn:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6M11 8v6',
 zoomOut:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6',
 fit:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M8 8h8v8H8z',
 plus:'M12 5v14M5 12h14',
 chevron:'M6 9l6 6 6-6',
 search:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
};
function glyph(name:string){
 const svg=document.createElementNS(SVGNS,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','dg-glyph');
 const p=document.createElementNS(SVGNS,'path');p.setAttribute('d',GLYPHS[name]??'');svg.append(p);return svg;
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,props:Partial<HTMLElementTagNameMap[K]>&{className?:string}={},...children:(Node|string)[]){
 const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e;
}
function toolButton(name:string,label:string,glyphName:string,run:()=>void,shortcut?:string){
 const b=el('button',{type:'button',className:'dg-tool',title:shortcut?`${label} (${shortcut})`:label});
 b.setAttribute('aria-label',name);b.append(glyph(glyphName));b.onclick=run;return b;
}
const fileSafe=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'_').trim()||'diagram';
const isTextField=(t:EventTarget|null)=>t instanceof HTMLTextAreaElement||(t instanceof HTMLElement&&t.isContentEditable)||(t instanceof HTMLInputElement&&!['checkbox','radio','color','file','button','range'].includes(t.type));
const round=(v:number)=>Math.round(v*100)/100;

export function initDiagramPage(opts:{onChange:()=>void;status:(message:string)=>void}):DiagramPage{
 const main=document.getElementById('workspace');
 if(!main)throw Error('向量圖結構不完整');
 // ---- State ----
 let diagrams:Diagram[]=[blankDiagram()],active=0,tool:Tool='pointer',zoom=1,snapOn=true,gridOn=true,fitted=false;
 let selection=new Set<string>(),hover:string|undefined,drag:Drag|undefined,clip:Clip|undefined,pasteCount=0,spaceDown=false;
 let offX=PAD,offY=PAD,editing:{id:string;box:HTMLTextAreaElement}|undefined;
 const history=new History<Diagram[]>(diagrams,100,v=>structuredClone(v));
 const doc=()=>diagrams[active];

 // ---- DOM ----
 // The section is in the page template (the left rail links to it); build its contents here.
 const section=document.getElementById('diagramWorkspace')??el('section',{id:'diagramWorkspace',className:'diagram-workspace',tabIndex:-1,hidden:true});
 section.setAttribute('aria-label','向量圖');section.hidden=true;section.replaceChildren();
 const toolbar=el('div',{className:'dg-toolbar'});toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','向量圖工具');
 const stencil=el('aside',{id:'diagramStencil',className:'dg-stencil'});stencil.setAttribute('aria-label','圖形');
 const canvasWrap=el('div',{className:'dg-canvas-wrap'});
 const rulerH=el('div',{className:'dg-ruler dg-ruler-h'}),rulerV=el('div',{className:'dg-ruler dg-ruler-v'}),corner=el('div',{className:'dg-ruler-corner'});
 const scroller=el('div',{id:'diagramCanvas',className:'dg-scroller',tabIndex:0});scroller.setAttribute('aria-label','繪圖頁');scroller.setAttribute('role','application');
 const svg=document.createElementNS(SVGNS,'svg');svg.id='diagramSvg';svg.setAttribute('class','dg-svg');
 svg.innerHTML='<defs><pattern id="dgGridMinor" patternUnits="userSpaceOnUse"><path class="dg-grid-minor" fill="none"/></pattern><pattern id="dgGridMajor" patternUnits="userSpaceOnUse"><rect class="dg-grid-fill" fill="url(#dgGridMinor)"/><path class="dg-grid-major" fill="none"/></pattern></defs><g class="dg-world"><rect class="dg-page-shadow"/><rect class="dg-page"/><rect class="dg-grid" fill="url(#dgGridMajor)"/><g class="dg-content"></g><g class="dg-overlay"></g></g>';
 const world=svg.querySelector<SVGGElement>('.dg-world')!,content=svg.querySelector<SVGGElement>('.dg-content')!,overlay=svg.querySelector<SVGGElement>('.dg-overlay')!;
 scroller.append(svg);
 canvasWrap.append(corner,rulerH,rulerV,scroller);
 const format=el('aside',{id:'diagramFormat',className:'dg-format'});format.setAttribute('aria-label','圖形格式');
 const footer=el('div',{className:'dg-footer'});
 const tabs=el('div',{className:'dg-page-tabs'});tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','向量圖頁面');
 const zoomBox=el('div',{className:'dg-zoom'});
 footer.append(tabs,zoomBox);
 const body=el('div',{className:'dg-body'});body.append(stencil,canvasWrap,format);
 section.append(toolbar,body,footer);
 const ghost=el('div',{className:'dg-drag-ghost',hidden:true});document.body.append(ghost);
 if(!section.isConnected)main.insertBefore(section,document.getElementById('status'));

 // ---- History ----
 const sync=()=>{undoBtn.disabled=!history.canUndo;redoBtn.disabled=!history.canRedo};
 function commit(message?:string){
  if(history.commit(diagrams)){opts.onChange();if(message)opts.status(message)}
  sync();render();
 }
 function travel(dir:'undo'|'redo'){
  if(dir==='undo'?!history.canUndo:!history.canRedo)return;
  finishEdit(false);
  diagrams=history[dir]();active=Math.min(active,diagrams.length-1);
  const ids=new Set(doc().shapes.map(s=>s.id).concat(doc().connectors.map(c=>c.id)));
  selection=new Set([...selection].filter(id=>ids.has(id)));
  opts.onChange();opts.status(dir==='undo'?'已復原向量圖編輯':'已重做向量圖編輯');sync();render();
 }

 // ---- Toolbar ----
 const toolButtons=new Map<Tool,HTMLButtonElement>();
 const group=(label:string,...items:HTMLElement[])=>{const g=el('div',{className:'dg-tgroup'});g.setAttribute('role','group');g.setAttribute('aria-label',label);g.append(...items);return g};
 const setTool=(t:Tool)=>{tool=t;for(const [k,b] of toolButtons)b.setAttribute('aria-pressed',String(k===t));scroller.dataset.tool=t;renderOverlay()};
 for(const [t,name,label,g,key] of [['pointer','指標工具','指標','pointer','Ctrl+1'],['connector','連接線工具','連接線','connector','Ctrl+3'],['text','文字工具','文字','text','Ctrl+2']] as const){
  const b=toolButton(name,label,g,()=>setTool(t),key);b.classList.add('dg-tool-labeled');b.append(el('span',{textContent:label}));toolButtons.set(t,b);
 }
 const undoBtn=toolButton('復原向量圖','復原','undo',()=>travel('undo'),'Ctrl+Z');
 const redoBtn=toolButton('重做向量圖','重做','redo',()=>travel('redo'),'Ctrl+Y');
 const alignMenu=el('select',{className:'dg-align',title:'對齊與分散'});alignMenu.setAttribute('aria-label','對齊圖形');
 for(const [v,l] of [['','對齊…'],['left','靠左對齊'],['center','水平置中'],['right','靠右對齊'],['top','靠上對齊'],['middle','垂直置中'],['bottom','靠下對齊'],['dist-x','水平均分'],['dist-y','垂直均分']])alignMenu.append(el('option',{value:v,textContent:l}));
 alignMenu.onchange=()=>{const v=alignMenu.value;alignMenu.value='';if(!v)return;if(v.startsWith('dist-'))distributeShapes(doc(),selection,v.slice(5) as 'x'|'y');else alignShapes(doc(),selection,v as Align);commit()};
 toolbar.append(
  group('工具',...toolButtons.values()),
  group('編輯',undoBtn,redoBtn),
  group('剪貼簿',toolButton('剪下圖形','剪下','cut',()=>cut(),'Ctrl+X'),toolButton('複製圖形','複製','copy',()=>copy(),'Ctrl+C'),toolButton('貼上圖形','貼上','paste',()=>paste(),'Ctrl+V'),toolButton('刪除圖形','刪除','trash',()=>remove(),'Delete')),
  group('排列',toolButton('向左旋轉','向左旋轉 90°','rotL',()=>rotate(-90),'Ctrl+L'),toolButton('向右旋轉','向右旋轉 90°','rotR',()=>rotate(90),'Ctrl+R'),toolButton('移到最上層','移到最上層','front',()=>arrange('front'),'Ctrl+Shift+]'),toolButton('移到最下層','移到最下層','back',()=>arrange('back'),'Ctrl+Shift+['),alignMenu),
  group('匯出',toolButton('匯出向量圖 SVG','匯出 SVG','svg',()=>exportSvg()),toolButton('匯出向量圖 PNG','匯出 PNG','png',()=>void exportPng())),
 );

 // ---- Stencil ----
 const search=el('input',{type:'search',placeholder:'搜尋圖形',className:'dg-search'});search.setAttribute('aria-label','搜尋圖形');
 const stencilHead=el('div',{className:'dg-pane-head'},el('h2',{textContent:'圖形'}));
 const searchWrap=el('label',{className:'dg-search-wrap'});searchWrap.append(glyph('search'),search);
 stencil.append(el('div',{className:'dg-stencil-top'},stencilHead,searchWrap));
 const categories:[string,string,ShapeType[]][]=[['basic','基本圖形',SHAPE_TYPES.filter(t=>SHAPES[t].category==='basic')],['rf','RF 元件',SHAPE_TYPES.filter(t=>SHAPES[t].category==='rf')]];
 for(const [key,title,types] of categories){
  const sec=el('div',{className:'dg-stencil-section'});sec.dataset.category=key;
  const head=el('button',{type:'button',className:'dg-stencil-head'});head.setAttribute('aria-expanded','true');head.append(glyph('chevron'),el('span',{textContent:title}));
  const list=el('div',{className:'dg-stencil-list'});
  head.onclick=()=>{const open=head.getAttribute('aria-expanded')!=='true';head.setAttribute('aria-expanded',String(open));list.hidden=!open};
  for(const t of types){
   const item=el('button',{type:'button',className:'dg-stencil-item',title:`${SHAPES[t].label}：拖曳到頁面，或按一下加入`});
   item.dataset.shape=t;item.setAttribute('aria-label',SHAPES[t].label);
   item.innerHTML=stencilIcon(t);item.append(el('span',{textContent:SHAPES[t].label}));
   bindStencilDrag(item,t);list.append(item);
  }
  sec.append(head,list);stencil.append(sec);
 }
 search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const item of Array.from(stencil.querySelectorAll<HTMLElement>('.dg-stencil-item'))){const t=item.dataset.shape as ShapeType;item.hidden=!!q&&!(SHAPES[t].label.toLowerCase().includes(q)||t.includes(q)||SHAPES[t].defaultText.toLowerCase().includes(q))}};

 function bindStencilDrag(item:HTMLButtonElement,t:ShapeType){
  let start:Point|undefined,dragging=false,suppressClick=false;
  item.addEventListener('pointerdown',e=>{if(e.button!==0)return;start={x:e.clientX,y:e.clientY};dragging=false;item.setPointerCapture(e.pointerId)});
  item.addEventListener('pointermove',e=>{
   if(!start)return;
   if(!dragging&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>4){dragging=true;ghost.innerHTML=stencilIcon(t,40);ghost.hidden=false;section.classList.add('dg-dragging')}
   if(dragging){ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';scroller.classList.toggle('dg-drop-target',overCanvas(e))}
  });
  const end=(e:PointerEvent)=>{
   if(!start)return;
   const moved=dragging||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4;start=undefined;dragging=false;ghost.hidden=true;section.classList.remove('dg-dragging');scroller.classList.remove('dg-drop-target');
   if(!moved||e.type==='pointercancel')return;
   suppressClick=true;setTimeout(()=>{suppressClick=false});
   if(overCanvas(e))addShape(t,toPage(e));
  };
  item.addEventListener('pointerup',end);item.addEventListener('pointercancel',end);
  // Click (or Enter) without dragging: drop into the middle of the visible page area.
  item.addEventListener('click',()=>{if(suppressClick)return;addShape(t,viewCenter())});
 }
 const overCanvas=(e:{clientX:number;clientY:number})=>{const r=scroller.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
 function addShape(t:ShapeType,at:Point){
  finishEdit(true);
  const d=doc(),s=createShape(d,t,at.x,at.y);
  if(snapOn){const b=bounds(s);setBounds(s,{...b,x:snap(b.x,d.grid),y:snap(b.y,d.grid)})}
  d.shapes.push(s);selection=new Set([s.id]);setTool('pointer');
  commit(`已加入「${SHAPES[t].label}」`);scroller.focus({preventScroll:true});
 }

 // ---- Coordinates & zoom ----
 function toPage(e:{clientX:number;clientY:number}):Point{const r=svg.getBoundingClientRect();return {x:(e.clientX-r.left-offX)/zoom,y:(e.clientY-r.top-offY)/zoom}}
 function viewCenter():Point{const r=scroller.getBoundingClientRect();const p=toPage({clientX:r.left+r.width/2,clientY:r.top+r.height/2});const d=doc();return {x:Math.max(40,Math.min(d.width-40,p.x)),y:Math.max(40,Math.min(d.height-40,p.y))}}
 function layout(){
  const d=doc(),vw=scroller.clientWidth,vh=scroller.clientHeight,pw=d.width*zoom,ph=d.height*zoom;
  offX=Math.max(PAD,(vw-pw)/2);offY=Math.max(PAD,(vh-ph)/2);
  const W=Math.max(vw,pw+offX*2),H=Math.max(vh,ph+offY*2);
  svg.setAttribute('width',String(Math.round(W)));svg.setAttribute('height',String(Math.round(H)));
  world.setAttribute('transform',`translate(${offX} ${offY}) scale(${zoom})`);
  const page=svg.querySelector('.dg-page')!,shadow=svg.querySelector('.dg-page-shadow')!,grid=svg.querySelector('.dg-grid')!;
  for(const r of [page,shadow,grid]){r.setAttribute('width',String(d.width));r.setAttribute('height',String(d.height))}
  shadow.setAttribute('x',String(2/zoom));shadow.setAttribute('y',String(3/zoom));
  const g=d.grid,major=g*5,minor=svg.querySelector('#dgGridMinor')!,maj=svg.querySelector('#dgGridMajor')!;
  minor.setAttribute('width',String(g));minor.setAttribute('height',String(g));minor.querySelector('path')!.setAttribute('d',`M${g} 0H0V${g}`);
  maj.setAttribute('width',String(major));maj.setAttribute('height',String(major));maj.querySelector('rect')!.setAttribute('width',String(major));maj.querySelector('rect')!.setAttribute('height',String(major));maj.querySelector('path')!.setAttribute('d',`M${major} 0H0V${major}`);
  svg.classList.toggle('dg-grid-dense',g*zoom<5);
  grid.toggleAttribute('hidden',!gridOn);
  renderRulers();
 }
 function setZoom(z:number,anchor?:{clientX:number;clientY:number}){
  const r=scroller.getBoundingClientRect(),a=anchor??{clientX:r.left+r.width/2,clientY:r.top+r.height/2};
  const p=toPage(a);
  zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,Math.round(z*1000)/1000));
  layout();
  scroller.scrollLeft=p.x*zoom+offX-(a.clientX-r.left);scroller.scrollTop=p.y*zoom+offY-(a.clientY-r.top);
  renderZoom();renderOverlay();positionEditor();
 }
 function fitPage(){
  const d=doc(),vw=scroller.clientWidth||800,vh=scroller.clientHeight||600;
  zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,Math.min((vw-48)/d.width,(vh-48)/d.height)));
  layout();scroller.scrollLeft=offX+d.width*zoom/2-vw/2;scroller.scrollTop=offY+d.height*zoom/2-vh/2;
  renderZoom();renderOverlay();positionEditor();renderRulers();
 }
 scroller.addEventListener('wheel',e=>{
  if(!(e.ctrlKey||e.metaKey))return;e.preventDefault();
  setZoom(zoom*Math.pow(1.0015,-e.deltaY),e);
 },{passive:false});
 scroller.addEventListener('scroll',()=>{renderRulers();});
 new ResizeObserver(()=>{if(!section.hidden){layout();renderOverlay()}}).observe(scroller);

 // ---- Rulers ----
 function rulerSvg(length:number,thickness:number,from:number,horizontal:boolean,mark?:[number,number]){
  // `from` = page coordinate at the ruler's start; pick a step that keeps labels ~60px apart.
  const steps=[5,10,20,50,100,200,500,1000,2000,5000];const step=steps.find(s=>s*zoom>=60)??5000,minor=step/5;
  let ticks='',labels='';
  const first=Math.floor(from/minor)*minor,to=from+length/zoom;
  for(let v=first;v<=to;v+=minor){
   const at=(v-from)*zoom,isMajor=Math.abs(v/step-Math.round(v/step))<1e-6,len=isMajor?thickness*.6:thickness*.25;
   ticks+=horizontal?`M${at.toFixed(1)} ${thickness}v${-len}`:`M${thickness} ${at.toFixed(1)}h${-len}`;
   if(isMajor)labels+=horizontal?`<text x="${(at+3).toFixed(1)}" y="${thickness*.5}">${Math.round(v)}</text>`:`<text transform="translate(${thickness*.5} ${(at+3).toFixed(1)}) rotate(-90)" text-anchor="end">${Math.round(v)}</text>`;
  }
  const band=mark?(horizontal?`<rect class="dg-ruler-mark" x="${((mark[0]-from)*zoom).toFixed(1)}" y="0" width="${((mark[1]-mark[0])*zoom).toFixed(1)}" height="${thickness}"/>`:`<rect class="dg-ruler-mark" x="0" y="${((mark[0]-from)*zoom).toFixed(1)}" width="${thickness}" height="${((mark[1]-mark[0])*zoom).toFixed(1)}"/>`):'';
  return `<svg width="${horizontal?length:thickness}" height="${horizontal?thickness:length}" aria-hidden="true">${band}<path d="${ticks}"/>${labels}</svg>`;
 }
 function renderRulers(){
  if(section.hidden)return;
  const sel=union(doc().shapes.filter(s=>selection.has(s.id)).map(bounds));
  rulerH.innerHTML=rulerSvg(scroller.clientWidth,18,(scroller.scrollLeft-offX)/zoom,true,sel&&[sel.x,sel.x+sel.w]);
  rulerV.innerHTML=rulerSvg(scroller.clientHeight,18,(scroller.scrollTop-offY)/zoom,false,sel&&[sel.y,sel.y+sel.h]);
 }

 // ---- Rendering ----
 function render(){
  if(!doc())return;
  layout();
  content.innerHTML=contentSvg(doc());
  renderOverlay();renderPane();renderTabs();renderZoom();
 }
 function renderContent(){content.innerHTML=contentSvg(doc());renderOverlay();renderRulers()}
 function svgEl(tag:string,attrs:Record<string,string|number>){const e=document.createElementNS(SVGNS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e}
 function renderOverlay(){
  overlay.replaceChildren();
  const d=doc(),u=1/zoom,shapes=d.shapes.filter(s=>selection.has(s.id));
  for(const c of d.connectors.filter(c=>selection.has(c.id))){
   const path=connectorPath(d,c),pts=path.map(p=>`${p.x} ${p.y}`).join('L');
   overlay.append(svgEl('path',{d:'M'+pts,class:'dg-sel-connector'}));
   for(const p of [path[0],path[path.length-1]])overlay.append(svgEl('rect',{x:p.x-3.5*u,y:p.y-3.5*u,width:7*u,height:7*u,class:'dg-glue'}));
  }
  for(const s of shapes){const b=bounds(s);overlay.append(svgEl('rect',{x:b.x,y:b.y,width:b.w,height:b.h,class:'dg-sel-box'}))}
  if(shapes.length>1){const b=union(shapes.map(bounds))!;overlay.append(svgEl('rect',{x:b.x-4*u,y:b.y-4*u,width:b.w+8*u,height:b.h+8*u,class:'dg-sel-group'}))}
  if(shapes.length===1&&selection.size===1&&!editing){
   const hp=handlePoints(bounds(shapes[0]));
   for(const h of HANDLES){const p=hp[h];const r=svgEl('rect',{x:p.x-4*u,y:p.y-4*u,width:8*u,height:8*u,class:`dg-handle dg-handle-${h}`});r.dataset.handle=h;overlay.append(r)}
  }
  // Connection points (blue ×) on the shape under the pointer, or on every shape while connecting.
  const showAll=drag?.kind==='connect'||tool==='connector';
  for(const s of d.shapes){
   if(!(showAll||s.id===hover))continue;
   anchors(s).forEach((a,i)=>{
    const g=svgEl('g',{class:'dg-anchor',transform:`translate(${a.x} ${a.y})`});g.dataset.anchor=`${s.id}:${i}`;
    g.append(svgEl('circle',{r:6*u,class:'dg-anchor-hit'}),svgEl('path',{d:`M${-3*u} ${-3*u}L${3*u} ${3*u}M${3*u} ${-3*u}L${-3*u} ${3*u}`,class:'dg-anchor-x'}));
    overlay.append(g);
   });
  }
  if(drag?.kind==='marquee'){const r=normalizeRect(drag.start,drag.now);overlay.append(svgEl('rect',{x:r.x,y:r.y,width:r.w,height:r.h,class:'dg-marquee'}))}
  if(drag?.kind==='connect'){
   const g=drag,from=d.shapes.find(s=>s.id===g.from.shape)!,a=anchors(from)[g.from.point];
   const t=g.target?d.shapes.find(s=>s.id===g.target!.shape):undefined;
   const path:Point[]=t&&g.target?routeOrthogonal(a,anchors(t)[g.target.point],bounds(from),bounds(t)):[a,g.now];
   overlay.append(svgEl('path',{d:'M'+path.map(p=>`${p.x} ${p.y}`).join('L'),class:'dg-connect-preview'}));
   if(t&&g.target){const p=anchors(t)[g.target.point];overlay.append(svgEl('circle',{cx:p.x,cy:p.y,r:7*u,class:'dg-connect-target'}))}
  }
 }
 function renderZoom(){
  zoomLabel.textContent=Math.round(zoom*100)+'%';zoomRange.value=String(Math.round(Math.log2(zoom)*100));
 }
 function renderTabs(){
  tabs.replaceChildren();
  diagrams.forEach((d,i)=>{
   const t=el('button',{type:'button',className:'dg-page-tab',textContent:d.name,title:'按兩下重新命名'});
   t.setAttribute('role','tab');t.setAttribute('aria-selected',String(i===active));t.tabIndex=i===active?0:-1;
   t.onclick=()=>{if(i===active)return;finishEdit(true);active=i;selection.clear();render();fitPage()};
   t.ondblclick=()=>renameTab(t,i);
   tabs.append(t);
  });
  const add=el('button',{type:'button',className:'dg-page-add',title:'新增頁面'});add.setAttribute('aria-label','新增頁面');add.append(glyph('plus'));
  add.onclick=()=>{const used=new Set(diagrams.map(d=>d.id));let k=diagrams.length+1;while(used.has('page-'+k))k++;const d=blankDiagram('page-'+k,'頁面-'+k);const cur=doc();d.width=cur.width;d.height=cur.height;diagrams.push(d);active=diagrams.length-1;selection.clear();commit('已新增頁面');fitPage()};
  tabs.append(add);
 }
 function renameTab(t:HTMLButtonElement,i:number){
  const input=el('input',{type:'text',value:diagrams[i].name,className:'dg-tab-rename',maxLength:80});input.setAttribute('aria-label','頁面名稱');
  t.replaceWith(input);input.select();input.focus();
  let done=false;
  const finish=(ok:boolean)=>{if(done)return;done=true;const v=input.value.trim();if(ok&&v&&v!==diagrams[i].name&&!/[\u0000-\u001f\u007f]/.test(v)){diagrams[i].name=v;commit('已重新命名頁面')}else render()};
  input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')finish(true);else if(e.key==='Escape')finish(false)};
  input.onblur=()=>finish(true);
 }
 const zoomLabel=el('span',{className:'dg-zoom-label'});
 const zoomRange=el('input',{type:'range',min:String(Math.round(Math.log2(MIN_ZOOM)*100)),max:String(Math.round(Math.log2(MAX_ZOOM)*100)),step:'1',className:'dg-zoom-range'});zoomRange.setAttribute('aria-label','縮放比例');
 zoomRange.oninput=()=>setZoom(Math.pow(2,Number(zoomRange.value)/100));
 zoomBox.append(
  toolButton('縮小','縮小','zoomOut',()=>setZoom(zoom/1.25),'Ctrl+-'),zoomRange,toolButton('放大','放大','zoomIn',()=>setZoom(zoom*1.25),'Ctrl++'),zoomLabel,
  toolButton('調整為頁面大小','調整為頁面大小','fit',()=>fitPage(),'Ctrl+Shift+W'),
 );

 // ---- Format pane ----
 function field(label:string,input:HTMLElement,key:string){
  input.dataset.field=key;if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',label);
  const row=el('label',{className:'dg-field'},el('span',{textContent:label}),input);return row;
 }
 function numberInput(value:number,step:number,min:number,max:number,apply:(v:number)=>void){
  const i=el('input',{type:'number',value:String(round(value)),step:String(step),min:String(min),max:String(max)});
  i.onchange=()=>{const v=Number(i.value);if(i.value.trim()===''||!Number.isFinite(v)||v<min||v>max){i.value=String(round(value));opts.status(`請輸入 ${min}–${max} 之間的數值`);return}apply(v);commit()};
  return i;
 }
 function colorInput(value:string,apply:(v:string)=>void){const i=el('input',{type:'color',value:value==='none'?'#ffffff':value});i.onchange=()=>{apply(i.value);commit()};return i}
 function paneSection(title:string,...rows:HTMLElement[]){const s=el('section',{className:'dg-pane-section'},el('h3',{textContent:title}));s.append(...rows);return s}
 function renderPane(){
  const focused=document.activeElement instanceof HTMLElement&&format.contains(document.activeElement)?document.activeElement.dataset.field:undefined;
  format.replaceChildren();
  const d=doc(),shapes=d.shapes.filter(s=>selection.has(s.id)),conns=d.connectors.filter(c=>selection.has(c.id));
  const head=el('div',{className:'dg-pane-head'});format.append(head);
  if(shapes.length===1&&!conns.length)shapePane(head,shapes[0]);
  else if(shapes.length>1||conns.length>1||(shapes.length&&conns.length))multiPane(head,shapes,conns);
  else if(conns.length===1)connectorPane(head,conns[0]);
  else pagePane(head,d);
  if(focused)format.querySelector<HTMLElement>(`[data-field="${focused}"]`)?.focus({preventScroll:true});
 }
 function fontInput(list:(DiagramShape|DiagramConnector)[]){
  const f=el('select');f.append(el('option',{value:'',textContent:'預設'}));for(const [v,l] of fontOptions)f.append(el('option',{value:v,textContent:l}));f.value=list[0].fontFamily??'';
  f.onchange=()=>{for(const x of list){if(isFontFamily(f.value))x.fontFamily=f.value;else delete x.fontFamily}commit()};return f;
 }
 function styleRows(list:DiagramShape[]){
  const s=list[0];
  const noFill=el('input',{type:'checkbox',checked:s.fill==='none'});noFill.onchange=()=>{for(const x of list)x.fill=noFill.checked?'none':(SHAPES[x.type].fill==='none'?'#ffffff':SHAPES[x.type].fill);commit()};
  const noLine=el('input',{type:'checkbox',checked:s.stroke==='none'});noLine.onchange=()=>{for(const x of list)x.stroke=noLine.checked?'none':'#2f3b4c';commit()};
  return [
   paneSection('填滿',field('色彩',colorInput(s.fill,v=>{for(const x of list)x.fill=v}),'fill'),field('無填滿',noFill,'noFill')),
   paneSection('線條',field('色彩',colorInput(s.stroke,v=>{for(const x of list)x.stroke=v}),'stroke'),field('寬度 (pt)',numberInput(s.strokeWidth,.25,0,50,v=>{for(const x of list)x.strokeWidth=v}),'strokeWidth'),field('無線條',noLine,'noLine')),
   paneSection('文字格式',field('字型',fontInput(list),'fontFamily'),field('字型大小',numberInput(s.fontSize,1,4,200,v=>{for(const x of list)x.fontSize=v}),'fontSize'),field('文字色彩',colorInput(s.textColor,v=>{for(const x of list)x.textColor=v}),'textColor')),
  ];
 }
 function shapePane(head:HTMLElement,s:DiagramShape){
  head.append(el('h2',{textContent:'圖形格式'}),el('span',{className:'dg-pane-sub',textContent:SHAPES[s.type].label}));
  const text=el('textarea',{value:s.text,rows:2,maxLength:2000});text.onchange=()=>{s.text=text.value.replace(/\r\n?/g,'\n');commit()};
  const b=bounds(s);
  const rot=el('select');for(const r of [0,90,180,270])rot.append(el('option',{value:String(r),textContent:r+'°'}));rot.value=String(s.rotation);rot.onchange=()=>{s.rotation=Number(rot.value) as Rotation;commit()};
  const geo=(key:'x'|'y'|'w'|'h',label:string,min:number)=>field(label,numberInput(b[key],1,min,1e5,v=>{const r=bounds(s);r[key]=v;setBounds(s,r)}),key);
  format.append(
   paneSection('圖形資料',field('文字',text,'text')),
   paneSection('位置與大小',el('div',{className:'dg-grid2'},geo('x','X',-1e5),geo('y','Y',-1e5),geo('w','寬',1),geo('h','高',1)),field('旋轉',rot,'rotation')),
   ...styleRows([s]),
  );
 }
 function multiPane(head:HTMLElement,shapes:DiagramShape[],conns:DiagramConnector[]){
  head.append(el('h2',{textContent:'多重選取'}),el('span',{className:'dg-pane-sub',textContent:`${shapes.length} 個圖形、${conns.length} 條連接線`}));
  if(shapes.length){
   const row=el('div',{className:'dg-align-row'});
   for(const [m,g,l] of [['left','alignL','靠左對齊'],['center','alignC','水平置中'],['right','alignR','靠右對齊'],['top','alignT','靠上對齊'],['middle','alignM','垂直置中'],['bottom','alignB','靠下對齊']] as const)row.append(toolButton(l,l,g,()=>{alignShapes(doc(),selection,m);commit()}));
   row.append(toolButton('水平均分','水平均分','distH',()=>{distributeShapes(doc(),selection,'x');commit()}),toolButton('垂直均分','垂直均分','distV',()=>{distributeShapes(doc(),selection,'y');commit()}));
   format.append(paneSection('對齊',row),...styleRows(shapes));
  }
  if(conns.length)format.append(...connectorRows(conns));
 }
 function connectorRows(list:DiagramConnector[]){
  const c=list[0];
  const arrow=el('select');for(const [v,l] of [['none','無'],['end','終點'],['both','兩端']])arrow.append(el('option',{value:v,textContent:l}));arrow.value=c.arrow;arrow.onchange=()=>{for(const x of list)x.arrow=arrow.value as ArrowMode;commit()};
  const dashed=el('input',{type:'checkbox',checked:c.dashed});dashed.onchange=()=>{for(const x of list)x.dashed=dashed.checked;commit()};
  return [paneSection('連接線',field('色彩',colorInput(c.stroke,v=>{for(const x of list)x.stroke=v}),'cstroke'),field('寬度 (pt)',numberInput(c.strokeWidth,.25,.25,50,v=>{for(const x of list)x.strokeWidth=v}),'cwidth'),field('箭頭',arrow,'arrow'),field('虛線',dashed,'dashed'))];
 }
 function connectorPane(head:HTMLElement,c:DiagramConnector){
  head.append(el('h2',{textContent:'連接線格式'}),el('span',{className:'dg-pane-sub',textContent:'直角連接線'}));
  const text=el('textarea',{value:c.text,rows:2,maxLength:2000});text.onchange=()=>{c.text=text.value.replace(/\r\n?/g,'\n');commit()};
  format.append(paneSection('標籤',field('文字',text,'ctext'),field('字型',fontInput([c]),'cfont')),...connectorRows([c]));
 }
 function pagePane(head:HTMLElement,d:Diagram){
  head.append(el('h2',{textContent:'頁面設定'}),el('span',{className:'dg-pane-sub',textContent:`${d.shapes.length} 個圖形、${d.connectors.length} 條連接線`}));
  const name=el('input',{type:'text',value:d.name,maxLength:80});name.onchange=()=>{const v=name.value.trim();if(v&&!/[\u0000-\u001f\u007f]/.test(v)){d.name=v;commit()}else name.value=d.name};
  const size=el('select');size.append(el('option',{value:'',textContent:'自訂'}));
  for(const [label,[w,h]] of Object.entries(PAGE_SIZES))size.append(el('option',{value:label,textContent:label,selected:w===d.width&&h===d.height}));
  size.onchange=()=>{const v=PAGE_SIZES[size.value as keyof typeof PAGE_SIZES];if(!v)return;d.width=v[0];d.height=v[1];commit();fitPage()};
  const snapBox=el('input',{type:'checkbox',checked:snapOn});snapBox.onchange=()=>{snapOn=snapBox.checked};
  const gridBox=el('input',{type:'checkbox',checked:gridOn});gridBox.onchange=()=>{gridOn=gridBox.checked;layout()};
  const del=el('button',{type:'button',className:'dg-danger',textContent:'刪除此頁面',disabled:diagrams.length<2});
  del.onclick=()=>{if(diagrams.length<2)return;if(d.shapes.length&&!confirm(`刪除「${d.name}」及其 ${d.shapes.length} 個圖形？（可復原）`))return;diagrams.splice(active,1);active=Math.max(0,active-1);selection.clear();commit('已刪除頁面');fitPage()};
  format.append(
   paneSection('頁面',field('名稱',name,'pageName'),field('大小',size,'pageSize'),el('div',{className:'dg-grid2'},field('寬',numberInput(d.width,1,50,20000,v=>{d.width=v}),'pageW'),field('高',numberInput(d.height,1,50,20000,v=>{d.height=v}),'pageH'))),
   paneSection('格線',field('間距',numberInput(d.grid,1,1,200,v=>{d.grid=v}),'grid'),field('貼齊格線',snapBox,'snap'),field('顯示格線',gridBox,'showGrid')),
   paneSection('頁面管理',del),
   el('p',{className:'dg-hint',textContent:'從左側拖曳圖形到頁面；滑過圖形時從藍色 × 連接點拖曳即可畫出連接線。按兩下圖形可編輯文字。'}),
  );
 }

 // ---- Text editing in place ----
 function startEdit(id:string){
  finishEdit(true);
  const d=doc(),s=d.shapes.find(s=>s.id===id),c=d.connectors.find(c=>c.id===id);
  if(!s&&!c)return;
  const box=el('textarea',{className:'dg-text-editor',value:s?s.text:c!.text});box.setAttribute('aria-label','編輯圖形文字');box.dataset.id=id;
  editing={id,box};scroller.append(box);positionEditor();renderOverlay();
  box.focus();box.select();
  box.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){e.preventDefault();finishEdit(false);scroller.focus({preventScroll:true})}
   else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finishEdit(true);scroller.focus({preventScroll:true})}
  });
  box.addEventListener('blur',()=>finishEdit(true));
 }
 function positionEditor(){
  if(!editing)return;
  const d=doc(),s=d.shapes.find(s=>s.id===editing!.id),c=d.connectors.find(c=>c.id===editing!.id);
  let r:Rect,size=12;
  if(s){const l=labelBox(s,d);r={x:l.x,y:l.y,w:l.w,h:l.below?Math.max(l.h,s.fontSize*2.6):l.h};size=s.fontSize}
  else if(c){const p=connectorPath(d,c),m=p[Math.floor(p.length/2)];r={x:m.x-60,y:m.y-14,w:120,h:28}}
  else return;
  const st=editing.box.style;
  st.left=offX+r.x*zoom+'px';st.top=offY+r.y*zoom+'px';st.width=Math.max(60,r.w*zoom)+'px';st.height=Math.max(24,r.h*zoom)+'px';st.fontSize=Math.max(10,size*zoom)+'px';const family=(s??c)?.fontFamily;st.fontFamily=family?familyStack(family):'';
 }
 function finishEdit(save:boolean){
  if(!editing)return;
  const {id,box}=editing;editing=undefined;box.remove();
  if(save){const d=doc(),s=d.shapes.find(s=>s.id===id),c=d.connectors.find(c=>c.id===id),v=box.value.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,'').slice(0,2000);if(s)s.text=v;else if(c)c.text=v;commit()}
  else render();
 }

 // ---- Pointer interaction ----
 const tolerance=()=>6/zoom;
 svg.addEventListener('pointerdown',e=>{
  if(editing&&e.target!==editing.box)finishEdit(true);
  scroller.focus({preventScroll:true});
  if(e.button===1||(e.button===0&&spaceDown)){e.preventDefault();drag={kind:'pan',x:e.clientX,y:e.clientY,left:scroller.scrollLeft,top:scroller.scrollTop};svg.setPointerCapture(e.pointerId);return}
  if(e.button!==0)return;
  const p=toPage(e),d=doc(),target=e.target as Element;
  svg.setPointerCapture(e.pointerId);
  if(tool==='text'){
   const s=createShape(d,'text',snapOn?snap(p.x,d.grid):p.x,snapOn?snap(p.y,d.grid):p.y);s.text='';d.shapes.push(s);selection=new Set([s.id]);setTool('pointer');render();startEdit(s.id);return;
  }
  const handle=target.closest<SVGElement>('[data-handle]')?.dataset.handle as Handle|undefined;
  if(handle&&selection.size===1){const s=d.shapes.find(s=>selection.has(s.id));if(s){drag={kind:'resize',id:s.id,handle,start:p,origin:bounds(s)};return}}
  const anchorAttr=target.closest<SVGElement>('[data-anchor]')?.dataset.anchor;
  if(anchorAttr){const [shape,point]=anchorAttr.split(':');drag={kind:'connect',from:{shape,point:Number(point)},now:p};renderOverlay();return}
  const s=shapeAt(d,p,2/zoom);
  if(tool==='connector'&&s){const a=nearestAnchor(d,p,Infinity,s.id);if(a){drag={kind:'connect',from:a.end,now:p};renderOverlay();return}}
  if(s){
   let collapse:string|undefined;
   if(e.shiftKey){if(selection.has(s.id))selection.delete(s.id);else selection.add(s.id)}
   else if(!selection.has(s.id))selection=new Set([s.id]);
   else collapse=s.id;
   const origin=new Map(d.shapes.filter(x=>selection.has(x.id)).map(x=>[x.id,{x:x.x,y:x.y}]));
   drag={kind:'move',start:p,origin,lead:bounds(s),moved:false,collapse};
   renderOverlay();renderPane();renderRulers();return;
  }
  const c=connectorAt(d,p,tolerance());
  if(c){if(e.shiftKey){if(selection.has(c.id))selection.delete(c.id);else selection.add(c.id)}else selection=new Set([c.id]);drag=undefined;renderOverlay();renderPane();return}
  if(!e.shiftKey)selection.clear();
  drag={kind:'marquee',start:p,now:p,add:e.shiftKey};renderOverlay();renderPane();renderRulers();
 });
 const CURSORS:Record<Handle,string>={nw:'nwse',se:'nwse',ne:'nesw',sw:'nesw',n:'ns',s:'ns',e:'ew',w:'ew'};
 svg.addEventListener('pointermove',e=>{
  const p=toPage(e),d=doc();
  if(!drag){
   const s=shapeAt(d,p,8/zoom)?.id;
   if(s!==hover){hover=s;renderOverlay()}
   const t=e.target as Element,h=t.closest<SVGElement>('[data-handle]')?.dataset.handle as Handle|undefined;
   svg.style.cursor=h?CURSORS[h]+'-resize':t.closest('[data-anchor]')||tool!=='pointer'?'crosshair':s?'move':'default';
   return;
  }
  if(drag.kind==='pan'){scroller.scrollLeft=drag.left-(e.clientX-drag.x);scroller.scrollTop=drag.top-(e.clientY-drag.y);return}
  if(drag.kind==='move'){
   let dx=p.x-drag.start.x,dy=p.y-drag.start.y;
   if(!drag.moved&&Math.hypot(dx,dy)*zoom<3)return;
   drag.moved=true;
   if(snapOn){dx=snap(drag.lead.x+dx,d.grid)-drag.lead.x;dy=snap(drag.lead.y+dy,d.grid)-drag.lead.y}
   for(const s of d.shapes){const o=drag.origin.get(s.id);if(o){s.x=o.x+dx;s.y=o.y+dy}}
   renderContent();return;
  }
  if(drag.kind==='resize'){
   const g=drag,s=d.shapes.find(s=>s.id===g.id);if(!s)return;
   setBounds(s,resizeRect(g.origin,g.handle,p.x-g.start.x,p.y-g.start.y,4,snapOn?d.grid:0));renderContent();return;
  }
  if(drag.kind==='marquee'){drag.now=p;renderOverlay();return}
  if(drag.kind==='connect'){
   drag.now=p;
   const over=shapeAt(d,p,4/zoom);
   const hit=nearestAnchor(d,p,12/zoom,undefined,drag.from)??(over?nearestAnchor(d,p,Infinity,over.id,drag.from):undefined);
   drag.target=hit?.end;hover=over?.id;renderOverlay();
  }
 });
 const endDrag=(e:PointerEvent)=>{
  const d=doc(),g=drag;drag=undefined;
  if(!g)return;
  if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
  if(g.kind==='move'){if(g.moved)commit();else if(g.collapse&&!e.shiftKey&&selection.size>1){selection=new Set([g.collapse]);renderOverlay();renderPane();renderRulers()}return}
  if(g.kind==='resize'){commit();return}
  if(g.kind==='marquee'){
   const r=normalizeRect(g.start,g.now);
   if(r.w*zoom>2||r.h*zoom>2){
    const inside=d.shapes.filter(s=>contains(r,bounds(s))).map(s=>s.id);
    const set=new Set(g.add?[...selection,...inside]:inside);
    for(const c of d.connectors)if(set.has(c.from.shape)&&set.has(c.to.shape))set.add(c.id);
    selection=set;
   }
   renderOverlay();renderPane();renderRulers();return;
  }
  if(g.kind==='connect'){
   if(g.target&&e.type==='pointerup'){const c=createConnector(d,g.from,g.target);d.connectors.push(c);selection=new Set([c.id]);commit('已建立連接線')}
   else renderOverlay();
  }
 };
 svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);
 svg.addEventListener('pointerleave',()=>{if(!drag&&hover){hover=undefined;renderOverlay()}});
 svg.addEventListener('dblclick',e=>{
  const p=toPage(e),d=doc(),s=shapeAt(d,p,2/zoom)??d.shapes.find(s=>{const l=labelBox(s,d);return l.below&&p.x>=l.x&&p.x<=l.x+l.w&&p.y>=l.y&&p.y<=l.y+l.h});
  const target=s?.id??connectorAt(d,p,tolerance())?.id;
  if(target){selection=new Set([target]);startEdit(target)}
 });

 // Right-click: a Visio-style shortcut menu for the item under the pointer (or the page).
 svg.addEventListener('contextmenu',e=>{
  e.preventDefault();e.stopPropagation();finishEdit(true);
  const p=toPage(e),d=doc(),s=shapeAt(d,p,2/zoom),c=s?undefined:connectorAt(d,p,tolerance()),hit=s?.id??c?.id;
  if(hit&&!selection.has(hit)){selection=new Set([hit]);renderOverlay();renderPane();renderRulers()}
  let x=e.clientX,y=e.clientY;if(x===0&&y===0){const r=scroller.getBoundingClientRect();x=r.left+r.width/2;y=r.top+r.height/2}
  const hasShapes=d.shapes.some(s=>selection.has(s.id));
  const items:MenuItem[]=hit?[
   {label:'剪下',shortcut:'Ctrl+X',disabled:!hasShapes,run:cut},
   {label:'複製',icon:'copy',shortcut:'Ctrl+C',disabled:!hasShapes,run:()=>{copy()}},
   {label:'貼上',shortcut:'Ctrl+V',disabled:!clip,run:paste},
   {label:'再製',shortcut:'Ctrl+D',disabled:!hasShapes,run:duplicate},
   '-',
   {label:'編輯文字',icon:'edit',shortcut:'F2',disabled:selection.size!==1,run:()=>startEdit([...selection][0])},
   {label:'向右旋轉 90°',shortcut:'Ctrl+R',disabled:!hasShapes,run:()=>rotate(90)},
   {label:'向左旋轉 90°',shortcut:'Ctrl+L',disabled:!hasShapes,run:()=>rotate(-90)},
   {label:'移到最上層',disabled:!hasShapes,run:()=>arrange('front')},
   {label:'移到最下層',disabled:!hasShapes,run:()=>arrange('back')},
   '-',
   {label:'刪除',icon:'trash',shortcut:'Delete',run:remove},
  ]:[
   {label:'貼上',shortcut:'Ctrl+V',disabled:!clip,run:paste},
   {label:'全選',shortcut:'Ctrl+A',disabled:!d.shapes.length,run:()=>{selection=new Set([...d.shapes.map(s=>s.id),...d.connectors.map(c=>c.id)]);render()}},
   '-',
   {label:'顯示格線',checked:gridOn,run:()=>{gridOn=!gridOn;render()}},
   {label:'貼齊格線',checked:snapOn,run:()=>{snapOn=!snapOn;render()}},
   {label:'調整為頁面大小',icon:'focus',shortcut:'Ctrl+Shift+W',run:fitPage},
   '-',
   {label:'匯出 SVG',icon:'export',run:exportSvg},
   {label:'匯出 PNG',icon:'export',run:()=>void exportPng()},
  ];
  openContextMenu(items,x,y,'向量圖');
 });

 // ---- Commands ----
 function remove(){finishEdit(false);if(!selection.size)return;const n=deleteItems(doc(),selection);selection.clear();commit(`已刪除 ${n} 個項目`)}
 function copy(){const c=copyItems(doc(),selection);if(!c.shapes.length)return false;clip=c;pasteCount=0;opts.status(`已複製 ${c.shapes.length} 個圖形`);return true}
 function cut(){if(copy())remove()}
 function paste(){if(!clip)return;pasteCount++;const off=doc().grid*2*pasteCount;selection=new Set(pasteItems(doc(),clip,off,off));commit('已貼上')}
 function duplicate(){const c=copyItems(doc(),selection);if(!c.shapes.length)return;const off=doc().grid*2;selection=new Set(pasteItems(doc(),c,off,off));commit('已複製圖形')}
 function rotate(deg:number){if(!doc().shapes.some(s=>selection.has(s.id)))return;rotateShapes(doc(),selection,deg);commit()}
 function arrange(where:'front'|'back'){reorder(doc(),selection,where);commit()}
 function nudge(dx:number,dy:number){if(!doc().shapes.some(s=>selection.has(s.id)))return;moveShapes(doc(),selection,dx,dy);commit()}
 function exportSvg(){
  const d=doc();download(new Blob([diagramSvg(d)],{type:'image/svg+xml;charset=utf-8'}),fileSafe(d.name)+'.svg');opts.status(`已匯出「${d.name}」SVG`);
 }
 async function exportPng(scale=2){
  const d=doc(),url=URL.createObjectURL(new Blob([diagramSvg(d)],{type:'image/svg+xml;charset=utf-8'}));
  try{
   const img=new Image();img.src=url;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=Math.round(d.width*scale);canvas.height=Math.round(d.height*scale);
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法建立圖片');ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('PNG 轉換失敗')),'image/png'));
   download(blob,fileSafe(d.name)+'.png');opts.status(`已匯出「${d.name}」PNG（${canvas.width}×${canvas.height}）`);
  }catch(e){opts.status('PNG 匯出失敗：'+(e instanceof Error?e.message:String(e)))}
  finally{URL.revokeObjectURL(url)}
 }

 // ---- Keyboard (scoped to the diagram page) ----
 section.addEventListener('keydown',e=>{
  if(isTextField(e.target))return;
  const ctrl=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(ctrl&&!e.altKey&&(k==='z'||k==='y')){
   // Own history; never let the workspace-wide undo see these while the diagram has focus.
   e.preventDefault();e.stopPropagation();travel(k==='y'||e.shiftKey?'redo':'undo');return;
  }
  const onCanvas=e.target===scroller||e.target===section||scroller.contains(e.target as Node);
  if(!onCanvas)return;
  if(ctrl&&!e.altKey){
   const map:Record<string,()=>void>={c:()=>{copy()},x:cut,v:paste,d:duplicate,a:()=>{const d=doc();selection=new Set([...d.shapes.map(s=>s.id),...d.connectors.map(c=>c.id)]);render()},
    l:()=>rotate(-90),r:()=>rotate(90),'1':()=>setTool('pointer'),'2':()=>setTool('text'),'3':()=>setTool('connector'),'=':()=>setZoom(zoom*1.25),'+':()=>setZoom(zoom*1.25),'-':()=>setZoom(zoom/1.25)};
   if(e.shiftKey&&k==='w'){e.preventDefault();e.stopPropagation();fitPage();return}
   if(e.shiftKey&&(e.key===']'||e.key==='}')){e.preventDefault();arrange('front');return}
   if(e.shiftKey&&(e.key==='['||e.key==='{')){e.preventDefault();arrange('back');return}
   const run=map[k];if(run){e.preventDefault();e.stopPropagation();run()}
   return;
  }
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove();return}
  if(e.key==='Escape'){selection.clear();setTool('pointer');renderPane();renderRulers();return}
  if(e.key==='F2'&&selection.size===1){e.preventDefault();startEdit([...selection][0]);return}
  if(e.key===' '&&e.target===scroller){e.preventDefault();spaceDown=true;scroller.classList.add('dg-panning');return}
  const step=e.shiftKey?doc().grid:1,dirs:Record<string,[number,number]>={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
  if(dirs[e.key]&&selection.size){e.preventDefault();nudge(...dirs[e.key])}
 });
 section.addEventListener('keyup',e=>{if(e.key===' '){spaceDown=false;scroller.classList.remove('dg-panning')}});

 // ---- Page switching (left rail / ribbon) ----
 const link=document.querySelector<HTMLAnchorElement>('.work-nav a[href="#diagramWorkspace"]');
 function show(on:boolean){
  if(on===!section.hidden)return;
  section.hidden=!on;main!.classList.toggle('diagram-mode',on);
  if(on){render();if(!fitted){fitted=true;fitPage()}scroller.focus({preventScroll:true})}
  else finishEdit(true);
 }
 for(const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('.work-nav a[href^="#"]')))a.addEventListener('click',()=>show(a===link));
 addEventListener('hashchange',()=>{if(location.hash==='#diagramWorkspace')show(true);else if(document.querySelector(`.work-nav a[href="${CSS.escape(location.hash)}"]`))show(false)});
 // A chart-workspace command from the Home ribbon brings the chart workspace back (saving/opening stays here).
 document.getElementById('ribbonHome')?.addEventListener('click',e=>{
  const b=(e.target as HTMLElement).closest<HTMLElement>('button,label.button,select');
  if(!b||section.hidden||['saveFile','saveFileAs','openFile'].includes(b.id))return;
  show(false);for(const a of Array.from(document.querySelectorAll('.work-nav a')))a.removeAttribute('aria-current');
  document.querySelector('.work-nav a[href="#plotWorkspace"]')?.setAttribute('aria-current','location');
 });
 if(location.hash==='#diagramWorkspace')show(true);
 setTool('pointer');sync();

 return {
  getDiagrams:()=>diagrams,
  isBlank:()=>isBlank(diagrams),
  load(list){
   finishEdit(false);
   diagrams=list&&list.length?validateDiagrams(list):[blankDiagram()];
   active=0;selection.clear();clip=undefined;history.reset(diagrams);sync();
   if(!section.hidden){render();fitPage()}else fitted=false;
  },
 };
}
