import {parallelSides} from '../../../packages/rf-visio/parallel';
import {arrangeSignalFlow,freePlace} from '../../../packages/rf-visio/arrange';
import {shapeOperation,takeApart,type ShapeOperation} from '../../../packages/rf-visio/shape-ops';
import {copySelection,groupShapes,mirrorSelection,orientShapes,pasteSelection,reorderShapes,rotateSelection,selectionBounds,setLocked,setPage,shapePorts,topGroup,ungroupShapes,vectorNodes,wiresAmong,CABLES,type Drawing} from '../../../packages/rf-visio/drawing';
import {adopt} from '../../../packages/rf-visio/adopt';
import {isOpenLine} from '../../../packages/rf-visio/line-touch';
import {parseDrawing} from '../../../packages/rf-visio/editor';
import {isBackground} from '../../../packages/rf-visio/book';
import {OPERATIONS} from './shape-icons';
import {newShape} from '../../../packages/rf-visio/join';
import {addShape} from '../../../packages/rf-visio/drawing';
import {writesInside} from '../../../packages/rf-visio/svg';
import {closeContextMenu,openContextMenu,type MenuItem} from '../menu';
import {act,el,entry,iconAct,onResize,refill} from '../dom';
import {icon} from '../frame/icons';
import {drag,floating,grip} from '../frame/panes';
import type {Group} from '../frame/ribbon';
import type {BenchHost} from '../host';
import {closePopover} from '../popover';
import {LEAST,MOST,DiagramCanvas,type Figure} from './canvas';
import type {ChainResult} from './chain';
import {FindBar} from './find';
import {PartLibrary} from './library';
import {DiagramOutput} from './output';
import {COMMON,partButton} from './parts';
import {DiagramProps} from './props';
import {QuickStrip} from './quick';
import {alignMenu,diagramTools,letters} from './tools';
import {DiagramStore,problem,styleFor} from './store';
import {CABLE_NAMES} from '../../../packages/rf-visio/cable';
/** Files that belong on this page and not among the measurements. */
export const DRAWING_FILE=/\.(vsdx|rfbook|rfdiagram)$/i;
type Side='library'|'style';const KEEP='rf-diagram-sides',CLIP='rf-studio-drawing:';
const FIGURES:readonly (readonly [Figure,string,string])[]=[['arrow','箭頭',''],['rectangle','矩形','Ctrl 8'],['ellipse','圓、橢圓','Ctrl 9'],['arc','弧線','Ctrl 7']];
/** Block diagrams, laid out like the drawing programs people know: parts on the left, paper in the middle, pages below. */
export class DiagramPage{
 readonly root=el('section','b-page b-diagram');readonly status=el('div','w-for');private readonly store:DiagramStore;private readonly canvas:DiagramCanvas;private readonly library:PartLibrary;private readonly props:DiagramProps;private readonly out:DiagramOutput;private readonly find:FindBar;
 private readonly left=el('aside','b-drawer left bd-left');private readonly right=el('aside','b-drawer right');private readonly tabs=el('div','b-tabs');private readonly quick:QuickStrip;private readonly hint=el('div','bd-hint');private readonly crumb=el('div','bd-crumb');private readonly scale=entry('畫面比例','100%',v=>{const n=Number(v.trim().replace(/[%％]$/,''));if(v.trim()&&n>=LEAST*100&&n<=MOST*100)this.canvas.zoom(n/100);else{this.host.report(`畫面比例要在 ${LEAST*100} 到 ${MOST*100}% 之間`);this.percent()}},true);
 private open=new Set<Side>(innerWidth>900?['library']:[]);private clip:Drawing|undefined;private naming='';private menuAt=[0,0];
 constructor(private readonly host:BenchHost,private readonly go:{chart(id:string):void;/** Opens the budget tool, when the program has it. */budget?(r:ChainResult):void;/** What the ribbon says may have changed. */changed():void}){
  let ready=false;const report=(t:string)=>host.report(t);
  this.store=new DiagramStore(host,()=>{if(ready)this.render()});
  this.canvas=new DiagramCanvas(this.store,{menu:(e,at,hit)=>{this.menuAt=[e.clientX,e.clientY];openContextMenu(this.menu(at,hit),e.clientX,e.clientY,'方塊圖')},mode:()=>{this.library?.showTool();go.changed()},inside:on=>{this.crumb.hidden=!on},more:()=>this.toggle('library',true),report,quiet:t=>{if(document.querySelector('.b-toast')?.textContent===t)report('')},view:()=>this.percent()});
  this.scale.classList.add('bd-scale');this.scale.onfocus=()=>this.scale.select();
  this.out=new DiagramOutput(host,()=>({all:this.store.pages,now:this.store.page,chosen:this.store.ids}));
  this.library=new PartLibrary(this.store,this.canvas,()=>this.toggle('library',false),report);
  this.props=new DiagramProps(host,this.store,this.canvas,this.out,{close:()=>this.toggle('style',false),chart:go.chart,...(go.budget?{budget:go.budget}:{}),edit:()=>this.edit(),operate:w=>this.operate(w),changed:()=>this.render(),importFile:()=>this.pickFile('.vsdx,.rfbook,.rfdiagram,.json',f=>this.drawing(f))});
  this.find=new FindBar(this.store,this.canvas,report);
  const c=this.canvas;
  this.left.setAttribute('aria-label','元件庫');this.right.setAttribute('aria-label','樣式');this.left.append(this.library.root);this.right.append(this.props.root);
  this.quick=new QuickStrip(COMMON.map(k=>{const p=partButton(k,()=>c.add(k));p.onpointerdown=e=>{if(e.button||e.pointerType==='touch')return;const x=e.clientX,y=e.clientY,move=(m:PointerEvent)=>{if(Math.hypot(m.clientX-x,m.clientY-y)<5)return;off();c.bring(k,m)},off=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',off)};addEventListener('pointermove',move);addEventListener('pointerup',off)};return p}),()=>!this.open.has('library'),()=>{this.go.changed();report('快速區關掉了；按上面的「快速區」可以再打開')});
  this.hint.append(el('b','','把元件拖到紙上'),el('span','','靠近另一個元件的接點放開，就會接線'));this.crumb.hidden=true;this.crumb.append(el('span','','編輯群組內容'),act('完成',()=>{while(this.store.leave());this.canvas.paint()},'b-primary'));this.canvas.root.append(this.crumb,this.hint,this.quick.root,this.find.root);
  grip(this.left,'right','rf-w-lib',214,150,460);grip(this.right,'left','rf-w-form',290,250,520);this.props.pin=floating(this.right,'.b-props-head','rf-dock-form');
  const small=(name:string,label:string,run:()=>void)=>{const b=act('',run,'b-icon',label);b.append(icon(name));return b};
  this.root.append(this.left,el('div','b-center',this.canvas.root),this.right);this.status.append(this.tabs,el('div','bd-zoom',small('minus','縮小 (Ctrl+−)',()=>c.zoom(c.zoomNow/1.2)),this.scale,small('plus','放大 (Ctrl+=)',()=>c.zoom(c.zoomNow*1.2)),small('fit','看全部 (Ctrl+0)',()=>c.fit())));onResize(this.canvas.root,()=>this.quick.place());
  try{const v=JSON.parse(localStorage.getItem(KEEP)??'null') as unknown;if(Array.isArray(v)&&innerWidth>900)this.open=new Set(v.filter((s):s is Side=>s==='library'||s==='style'))}catch{/* preference only */}
  document.addEventListener('keydown',e=>this.key(e),true);document.addEventListener('keyup',e=>{if(e.key===' ')this.canvas.hold(false)},true);addEventListener('blur',()=>this.canvas.hold(false));
  document.addEventListener('copy',e=>this.copy(e,false));document.addEventListener('cut',e=>this.copy(e,true));document.addEventListener('paste',e=>this.paste(e));
  this.root.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()});
  this.root.addEventListener('drop',e=>{const f=Array.from(e.dataTransfer?.files??[]),mine=f.filter(x=>x.type.startsWith('image/')||DRAWING_FILE.test(x.name));if(!mine.length)return;e.preventDefault();const at=this.canvas.at(e);mine.forEach((x,i)=>x.type.startsWith('image/')?void this.image(x,{x:at.x+i*30,y:at.y+i*30}):void this.drawing(x))});
  ready=true;this.sides();
 }
 // ---- tools
 get past(){return {undo:this.store.canUndo,redo:this.store.canRedo}}
 undo(){this.store.undo()}redo(){this.store.redo()}
 ribbon():Group[]{
  const c=this.canvas,at=(b:HTMLElement)=>{const r=b.getBoundingClientRect();return [r.left,r.bottom+5] as const};
  return diagramTools(this.store,c,{open:this.open,quick:this.quick.on,finding:!this.find.root.hidden,sheet:this.out.sheet,part:this.out.scope==='chosen',setSheet:q=>{this.out.set(q);this.render()},toggle:s=>this.toggle(s),toggleQuick:()=>{this.quick.on=!this.quick.on;this.go.changed()},picture:()=>this.pickFile('image/*',f=>this.image(f)),find:()=>{this.find.show(this.find.root.hidden);this.go.changed()},turn:()=>this.turn(),group:()=>this.group(),ungroup:()=>{const s=this.store;s.edit(d=>ungroupShapes(d,s.ids))},output:()=>void this.out.write(),preview:()=>this.preview(),copy:()=>void this.out.copy(),report:t=>this.host.report(t),changed:()=>this.go.changed(),
   line:()=>{if((c.mode==='pen'||c.mode==='figure'&&c.figure==='line')&&!c.cable)c.setMode('select');else this.draw('line')},
   figures:b=>{if(c.mode==='figure'&&c.figure!=='line'){c.setMode('select');return}openContextMenu([...FIGURES.map(([f,label,shortcut])=>({label,shortcut,run:()=>this.draw(f)})),'-',{label:'折線、曲線',shortcut:'P',run:()=>c.setMode('pen')},'-',...CABLES.map(k=>({label:CABLE_NAMES[k],run:()=>c.lay(k)}))],...at(b),'畫圖形')},
   flips:b=>openContextMenu([{label:'左右翻轉',shortcut:'Ctrl H',run:()=>this.flip('x')},{label:'上下翻轉',shortcut:'Ctrl J',run:()=>this.flip('y')}],...at(b),'翻轉')});
 }
 private draw(f:Figure){const c=this.canvas;c.setMode('select');c.figure=f;c.setMode('figure')}
 private get shown(){return !this.root.hidden&&this.root.offsetParent!==null}
 private sides(){for(const [s,n] of [['library',this.left],['style',this.right]] as const){n.hidden=!this.open.has(s)}this.quick.place()}
 toggle(side:Side,on=!this.open.has(side)){if(on)this.open.add(side);else this.open.delete(side);if(on&&innerWidth<=900)this.open=new Set([side]);this.sides();this.render();try{localStorage.setItem(KEEP,JSON.stringify([...this.open]))}catch{/* preference only */}}
 private percent(){this.scale.value=this.scale.defaultValue=Math.round(this.canvas.zoomNow*100)+'%'}
 /** Called whenever the application changed, and when the page is shown. */
 update(){if(!this.store.sync())this.render()}
 output(){return this.out.write()}
 preview(){this.props.preview()}
 copyPicture(){return this.out.copy()}
 private render(){
  this.hint.hidden=!!this.store.drawing.shapes.length||this.canvas.mode!=='select';this.renderTabs();
  if(!this.shown)return;this.canvas.paint();if(this.open.has('style'))this.props.render();this.find.update();this.quick.place();this.go.changed();
 }
 // ---- pages
 private renderTabs(){
  const s=this.store,list=s.pages.map((p,i)=>{
   if(this.naming===p.id){const done=(v:string)=>{this.naming='';if(v.trim()&&v!==p.name)s.renamePage(p.id,v);else this.renderTabs()},t=entry('頁面名稱',p.name,()=>{});t.classList.add('bd-tab-name');t.onblur=()=>done(t.value);t.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')t.blur();else if(e.key==='Escape'){t.value=p.name;t.blur()}};requestAnimationFrame(()=>{t.focus();t.select()});return t}
   const b=act(p.name,()=>s.open(p.id),'b-tab');b.setAttribute('aria-pressed',String(p.id===s.active));if(isBackground(s.pages,p.id)){b.classList.add('back');b.title='背景頁'}b.ondblclick=()=>this.rename(p.id);this.pullTab(b,p.id);
   b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();openContextMenu([{label:'重新命名',run:()=>this.rename(p.id)},{label:'複製這一頁',run:()=>s.addPage(p.drawing,(p.name+' 複本').slice(0,100))},{label:'往左移',disabled:!i,run:()=>s.movePage(p.id,-1)},{label:'往右移',disabled:i===s.pages.length-1,run:()=>s.movePage(p.id,1)},'-',{label:'刪除這一頁',disabled:s.pages.length<2,run:()=>s.removePage(p.id)}],e.clientX,e.clientY,p.name)};return b;
  });
  refill(this.tabs,...list,iconAct('plus','新增頁面',()=>s.addPage()));
 }
 /** A tab is pulled to its place among the others. */
 private pullTab(b:HTMLButtonElement,id:string){
  b.onpointerdown=e=>{if(e.button||e.pointerType==='touch')return;const x=e.clientX,home=b.getBoundingClientRect(),mark=el('i','bd-tab-mark');let to=-1,on=false;
   drag(e,m=>{if(!on){if(Math.abs(m.clientX-x)<5)return;on=true;b.classList.add('pulled');this.tabs.append(mark)}b.style.transform=`translateX(${m.clientX-x}px)`;const rest=Array.from(this.tabs.querySelectorAll<HTMLElement>('.b-tab')).filter(q=>q!==b),at=rest.filter(q=>{const r=q.getBoundingClientRect();return r.left+r.width/2<m.clientX}).length;to=at;const box=this.tabs.getBoundingClientRect(),next=rest[at]?.getBoundingClientRect(),last=rest[at-1]?.getBoundingClientRect();mark.style.left=(next?next.left-2:last?last.right+1:home.left)-box.left+this.tabs.scrollLeft+'px'},
    m=>{if(!on)return;b.addEventListener('click',c=>{c.stopImmediatePropagation();c.preventDefault()},{capture:true,once:true});b.style.transform='';b.classList.remove('pulled');mark.remove();const s=this.store,i=s.pages.findIndex(p=>p.id===id);setTimeout(()=>{if(m.type==='pointerup'&&to>=0&&to!==i)s.movePage(id,to-i);else this.renderTabs()})})};
 }
 private rename(id:string){this.naming=id;this.renderTabs()}
 // ---- right-click
 private menu(at:{x:number;y:number},hit:{shape?:string;wire?:string;node?:number;pin?:string}):MenuItem[]{
  if(hit.pin!==undefined){const pin=hit.pin;return [{label:'刪除接點',run:()=>this.canvas.removePin(pin)},'-',{label:'完成',run:()=>this.canvas.escape()}]}
  const s=this.store,c=this.canvas,d=s.drawing,ids=s.ids,shapes=d.shapes.filter(q=>s.chosen.has(q.id)),one=s.shape,paste:MenuItem={label:'貼上',shortcut:'Ctrl V',disabled:!this.clip,run:()=>this.put(at)};
  if(hit.node!==undefined){const i=hit.node;return [{label:'加節點',run:()=>c.addNode(i)},{label:'刪除節點',run:()=>c.removeNode(i)},'-',{label:'完成編輯',run:()=>c.escape()}]}
  if(hit.wire)return [{label:'寫文字',run:()=>c.write({wire:hit.wire!})},{label:'複製樣式',run:()=>c.paintFrom(false)},{label:'改樣式',run:()=>this.toggle('style',true)},'-',{label:'刪除',shortcut:'Del',run:()=>c.remove()}];
  const M=(list:readonly (MenuItem|false|null|undefined|'')[])=>list.filter((q):q is MenuItem=>!!q);
  if(!hit.shape)return [paste,{label:'全選',shortcut:'Ctrl A',disabled:!d.shapes.length,run:()=>this.all()},{label:'加文字',run:()=>c.newText(at)},'-',
   {label:c.checking?'關掉漏接檢查':'檢查漏接',disabled:!c.checking&&!d.shapes.length,run:()=>{c.check();this.go.changed()}},{label:'自動接線',checked:c.auto,run:()=>{c.setAuto(!c.auto);this.render()}},{label:'整理',run(){},items:[{label:'自動對齊與間距',disabled:d.shapes.length<2,run:()=>c.even()},{label:'收緊間距',disabled:d.shapes.length<2,run:()=>c.tighten()},{label:'全部靠齊格線',disabled:!d.shapes.length,run:()=>c.straighten()},{label:'依訊號流向排整齊',disabled:!d.connectors.length,run:()=>{const free=d.shapes.filter(q=>!q.hidden&&!q.locked).map(q=>q.id);if(s.edit(q=>arrangeSignalFlow(q,free)))c.fit()}},{label:'對齊線端並接上元件',disabled:!d.shapes.some(q=>isOpenLine(q)),run:()=>{const had=d.connectors.length;if(s.edit(q=>adopt(q,()=>s.id())))this.host.report(`線端已對齊，接上 ${s.drawing.connectors.length-had} 條線`)}}]},
   {label:'顯示',run(){},items:M([{label:'顯示格線',checked:c.grid,run:()=>{c.grid=!c.grid;this.render()}},{label:'顯示尺標',checked:c.ruler,run:()=>{c.ruler=!c.ruler;this.render()}},d.page?.guides&&{label:'清除參考線',run:()=>{s.edit(q=>setPage(q,{guides:undefined}))}}])},
   {label:'看全部',run:()=>c.fit()},'-',{label:'複製圖片',run:()=>void this.out.copy()},{label:'輸出',run:()=>void this.out.write()}];
  const lock=shapes.every(q=>q.locked),grouped=shapes.some(q=>q.groupId),part=s.part,whole=shapes.length>0&&shapes.every(q=>topGroup(q)!==undefined&&topGroup(q)===topGroup(shapes[0]));
  const plot=one?.plotId&&this.host.plots().find(p=>p.id===one.plotId);
  const lines=one&&vectorNodes(one),inner=one&&writesInside(one);
  return M([plot&&{label:'打開量測圖',run:()=>this.go.chart(plot.id)},lock&&{label:'解除鎖定',run:()=>s.edit(q=>setLocked(q,ids,false))},
   one&&!lock&&{label:'改文字',shortcut:'F2',run:()=>c.write({shape:one.id,inner})},inner&&!lock&&{label:one.label?'改名稱':'加名稱',run:()=>c.write({shape:one.id})},
   !lock&&(lines?{label:'編輯節點',run:()=>c.editNodes(one.id)}:whole?{label:'編輯群組內容',run:()=>this.edit()}:one&&!['annotation','image','node'].includes(one.kind)&&{label:'編輯元件',run:()=>this.edit()}),
   this.props.swapName&&{label:this.props.swapName,run:()=>this.other()},
   shapes.length>1&&!grouped&&!lock&&{label:'組成群組',shortcut:'Ctrl G',run:()=>this.group()},{label:'刪除',shortcut:'Del',disabled:lock,run:()=>c.remove()},'-',
   {label:'剪下',shortcut:'Ctrl X',disabled:lock,run:()=>{this.take();c.remove()}},{label:'複製',shortcut:'Ctrl C',run:()=>this.take()},paste,{label:'再製',shortcut:'Ctrl D',run:()=>this.twin()},'-',
   {label:'旋轉與翻轉',disabled:lock,run(){},items:[{label:'轉 90°',shortcut:'Ctrl R',run:()=>this.turn()},{label:'左右翻轉',shortcut:'Ctrl H',run:()=>this.flip('x')},{label:'上下翻轉',shortcut:'Ctrl J',run:()=>this.flip('y')}]},
   shapes.length>1&&!whole&&!lock&&{label:'切割與合併',run(){},items:OPERATIONS.map(([w,name])=>({label:name,run:()=>this.operate(w)}))},
   ...(lock?[]:parallelSides(d,s.chosen).map(q=>({label:'並聯'+q.name,run:()=>c.parallel(q.port,q.ids)}))),
   {label:'排列',run(){},items:M([{label:'移到最上層',shortcut:'Ctrl Shift F',disabled:lock,run:()=>s.edit(q=>reorderShapes(q,ids,'front'))},{label:'移到最下層',shortcut:'Ctrl Shift B',disabled:lock,run:()=>s.edit(q=>reorderShapes(q,ids,'back'))},{label:'靠齊格線',disabled:lock,run:()=>c.straighten()},grouped&&{label:'解散群組',shortcut:'Ctrl Shift G',run:()=>s.edit(q=>ungroupShapes(q,ids))},!lock&&{label:'鎖定',run:()=>s.edit(q=>setLocked(q,ids,true))}])},
   {label:'更多',run(){},items:M([part&&(part.bare||part.kind==='block'&&!one?.glyph)&&!lock&&{label:'編輯接點',run:()=>c.editPins(part.id)},{label:'複製樣式',run:()=>c.paintFrom(false)},{label:'加到我的元件',run:()=>this.library.save()},{label:'複製到另一頁',run:()=>this.pages()}])},'-',
   {label:'改樣式',run:()=>this.toggle('style',true)}]);
 }
 /** The choice of other parts, where the menu was. */
 private other(){const a=el('i','bd-anchor');[a.style.left,a.style.top]=this.menuAt.map(v=>v+'px');document.getElementById('bench')!.append(a);this.props.swap(a);const box=document.querySelector('.bd-swap'),gone=new MutationObserver(()=>{if(!box?.isConnected){a.remove();gone.disconnect()}});gone.observe(document.getElementById('bench')!,{childList:true})}
 /** Into the group, or a part turned into lines that can be changed one by one. */
 private edit(){const s=this.store,first=s.drawing.shapes.find(q=>s.chosen.has(q.id));if(!first)return;if(topGroup(first)){s.enter(first.id);this.outer();return}let made:string[]=[];if(!s.edit(d=>{const r=takeApart(d,first.id,s.id);made=r.ids;return r.drawing}))return;if(topGroup(s.drawing.shapes.find(q=>q.id===made[0])??{})){s.enter(made[0]);this.outer()}else{s.pick(made);this.canvas.editNodes(made[0])}}
 /** What gives the open part its size is chosen, so its frame can be pulled at once. */
 private outer(){const s=this.store,own=s.drawing.shapes.filter(q=>s.member(q.id)&&!q.hidden&&!q.locked),shell=own.find(q=>q.bare&&q.kind!=='node'),near=shell&&own.find(q=>q!==shell&&(['x','y','width','height'] as const).every(k=>Math.abs(q[k]-shell[k])<1));s.pick(near?[near.id]:[])}
 private operate(what:ShapeOperation){const s=this.store;let made:string[]=[];if(s.edit(d=>{const r=shapeOperation(d,s.ids,what,s.id);made=r.ids;return r.drawing}))s.pick(made)}
 private pages(){const s=this.store;openContextMenu([...s.pages.filter(p=>p.id!==s.active).map(p=>({label:p.name,run:()=>s.copyTo(p.id)})),'-',{label:'新的一頁',run:()=>s.copyTo('')}],this.menuAt[0],this.menuAt[1],'複製到哪一頁')}
 private all(){const s=this.store;s.pick(s.drawing.shapes.filter(q=>!q.hidden&&!q.locked).map(q=>q.id),s.drawing.connectors.filter(w=>s.holds(w)).map(w=>w.id))}
 private group(){const s=this.store;if(s.chosen.size>1){const id=s.id();s.edit(d=>groupShapes(d,s.ids,id))}}
 private turn(way=1){const s=this.store;this.canvas.turned(d=>s.chosen.size===1&&way>0?orientShapes(d,s.ids,'rotate'):rotateSelection(d,s.ids,90*way))}
 private flip(axis:'x'|'y'){const s=this.store;this.canvas.turned(d=>s.chosen.size===1?orientShapes(d,s.ids,axis==='x'?'flipX':'flipY'):mirrorSelection(d,s.ids,axis))}
 // ---- clipboard
 private take():string{const s=this.store;if(!s.chosen.size)return '';this.clip=copySelection(s.drawing,s.ids);this.canvas.spot=undefined;return CLIP+JSON.stringify(this.clip)}
 /** To the place that was pressed after copying, else to the pointer. Where something stands already, it goes to the free place beside that. */
 private put(at?:{x:number;y:number}){
  const s=this.store;if(!this.clip?.shapes.length)return;const c=this.canvas,spot=at?undefined:c.takeSpot(),exact=at??(spot?.fresh?spot:undefined),to=exact??c.pointer??spot,b=selectionBounds(this.clip,this.clip.shapes.map(q=>q.id)),by=to?c.snapped({x:to.x-b.width/2,y:to.y-b.height/2}):{x:b.x,y:b.y},more=exact?{x:0,y:0}:freePlace(s.drawing,{...b,...by},c.gap);
  try{const r=pasteSelection(s.drawing,{...this.clip,shapes:this.clip.shapes.map(q=>{const c={...q};delete c.locked;return c})},s.id,by.x-b.x+more.x,by.y-b.y+more.y);s.commit(this.canvas.placed(r.drawing,r.ids),r.ids,wiresAmong(r.drawing,r.ids))}catch(e){this.host.report(problem(e))}
 }
 private twin(){const s=this.store;if(!s.chosen.size)return;try{const by=freePlace(s.drawing,selectionBounds(s.drawing,s.ids),this.canvas.gap),r=pasteSelection(s.drawing,copySelection(s.drawing,s.ids),s.id,by.x,by.y);s.commit(this.canvas.placed(r.drawing,r.ids),r.ids,wiresAmong(r.drawing,r.ids))}catch(e){this.host.report(problem(e))}}
 private typing(t:EventTarget|null){return t instanceof Element&&!!t.closest('input:not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select,[contenteditable=true],dialog,.context-menu,.b-picker,.b-menu')}
 private copy(e:ClipboardEvent,cut:boolean){if(!this.shown||this.typing(e.target)||!this.store.chosen.size||getSelection()?.toString())return;const t=this.take();e.preventDefault();e.clipboardData?.setData('text/plain',t);if(cut)this.canvas.remove()}
 private paste(e:ClipboardEvent){
  if(!this.shown||this.typing(e.target))return;const f=Array.from(e.clipboardData?.files??[]).find(f=>f.type.startsWith('image/')),t=e.clipboardData?.getData('text/plain')??'';
  if(f){e.preventDefault();void this.image(f);return}if(t.startsWith(CLIP)){e.preventDefault();try{const d=parseDrawing(t.slice(CLIP.length));if(JSON.stringify(d)!==JSON.stringify(this.clip)){this.clip=d}}catch{this.host.report('剪貼簿的內容不能使用');return}this.put();return}
  if(t.trim()&&t.length<=2000){e.preventDefault();const s=this.store,id=s.id(),q=newShape(id,'annotation',this.canvas.takeSpot()??this.canvas.pointer??this.canvas.middle,styleFor('annotation'));s.edit(d=>this.canvas.placed(addShape(d,{...q,label:t.trim()}),[id]),[id])}
 }
 // ---- files
 private pickFile(accept:string,run:(f:File)=>unknown){const i=el('input');i.type='file';i.accept=accept;i.onchange=()=>{const f=i.files?.[0];if(f)void run(f)};i.click()}
 private async drawing(f:File){if(f.size>20_000_000){this.host.report('檔案太大');return}if(/\.vsdx$/i.test(f.name))await this.store.importVisio(await f.arrayBuffer(),this.canvas.snap);else this.store.import(await f.text(),f.name);this.canvas.fit()}
 /** Drawings opened or dropped anywhere in the program. */
 async receive(files:readonly File[]){for(const f of files)await this.drawing(f)}
 /** Pictures are made small enough to travel inside the project. */
 private async image(f:File,at:{x:number;y:number}=this.canvas.takeSpot()??this.canvas.middle){
  try{
   const bitmap=await createImageBitmap(f),flat=f.type==='image/jpeg';let side=1400,data='',w=0,h=0;
   for(;;){const k=Math.min(1,side/Math.max(bitmap.width,bitmap.height));w=Math.max(1,Math.round(bitmap.width*k));h=Math.max(1,Math.round(bitmap.height*k));const c=el('canvas');c.width=w;c.height=h;const g=c.getContext('2d');if(!g)throw Error('無法建立圖片');g.drawImage(bitmap,0,0,w,h);data=c.toDataURL(flat?'image/jpeg':'image/png',.88);if(data.length>800_000&&!flat){const j=c.toDataURL('image/webp',.88);if(j.startsWith('data:image/webp')&&j.length<data.length)data=j}if(data.length<=1_400_000||side<400)break;side=Math.round(side*.75)}
   bitmap.close();const s=this.store,id=s.id(),k=Math.min(1,360/Math.max(w,h)),q={...newShape(id,'image',at,styleFor('image')),width:Math.round(w*k),height:Math.round(h*k),image:data};q.x=Math.round(at.x-q.width/2);q.y=Math.round(at.y-q.height/2);s.edit(d=>this.canvas.placed(addShape(d,q),[id]),[id]);
  }catch(e){this.host.report('不能插入這張圖片：'+(/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'格式不支援或檔案損壞'))}
 }
 // ---- keys
 private key(e:KeyboardEvent){
  if(!this.shown||document.querySelector('dialog[open]')||e.isComposing)return;const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey,s=this.store,c=this.canvas,done=()=>{e.preventDefault();e.stopImmediatePropagation()};
  if(mod&&k==='f'&&!e.shiftKey){done();closeContextMenu();closePopover();this.find.show(true);return}
  if(this.typing(e.target))return;const button=e.target instanceof HTMLElement&&!!e.target.closest('button');
  if(e.key==='F3'){done();this.find.show(true);return}
  if(e.key==='F8'){done();const r=c.root.getBoundingClientRect();openContextMenu(alignMenu(s,c),r.left+r.width/2-70,r.top+90,'對齊');return}
  if(mod&&e.shiftKey&&!e.altKey){const run=({f:()=>s.edit(d=>reorderShapes(d,s.ids,'front')),b:()=>s.edit(d=>reorderShapes(d,s.ids,'back')),u:()=>s.edit(d=>ungroupShapes(d,s.ids)),p:()=>c.paintFrom(false),i:()=>c.zoom(1),l:()=>this.toggle('library')} as Record<string,()=>unknown>)[k];if(run){done();if(s.any||k==='i'||k==='l')run();return}}
  if(mod&&!e.shiftKey&&!e.altKey){const run=({1:()=>c.setMode('select'),2:()=>c.setMode('text'),3:()=>this.draw('line'),5:()=>c.setMode('pen'),6:()=>this.draw('line'),7:()=>this.draw('arc'),8:()=>this.draw('rectangle'),9:()=>this.draw('ellipse'),b:()=>letters(s,'bold'),i:()=>letters(s,'italic'),l:()=>{if(s.chosen.size)this.turn(-1)},h:()=>{if(s.chosen.size)this.flip('x')},j:()=>{if(s.chosen.size)this.flip('y')}} as Record<string,()=>unknown>)[k];if(run){done();run();return}}
  if(mod){
   if(k==='z'||k==='y'){done();if(k==='y'||e.shiftKey)s.redo();else s.undo()}
   else if(k==='a'){done();this.all()}else if(k==='d'){done();this.twin()}else if(k==='r'&&s.chosen.size&&!e.shiftKey){done();this.turn()}
   else if(k==='g'){done();if(e.shiftKey){if(s.chosen.size)s.edit(d=>ungroupShapes(d,s.ids))}else this.group()}
   else if(k==='='||k==='+'){done();c.zoom(c.zoomNow*1.2)}else if(k==='-'){done();c.zoom(c.zoomNow/1.2)}else if(k==='0'){done();c.fit()}
   return;
  }
  if(e.altKey)return;
  if(e.key==='Escape'){if(c.escape())done()}
  else if(e.key==='Delete'||e.key==='Backspace'){done();c.remove()}
  else if(e.key===' '&&!button){e.preventDefault();c.hold(true)}
  else if(e.key==='Enter'&&!button&&c.mode==='pen'){done();c.finishPen(false)}
  else if((e.key==='F2'||e.key==='Enter'&&!button)&&(s.part||s.wire)){done();c.write(s.wire?{wire:s.wire}:{shape:s.part!.id,inner:true})}
  else if(e.key.startsWith('Arrow')&&!button&&s.chosen.size){done();const x=k==='arrowleft'?-1:k==='arrowright'?1:0,y=k==='arrowup'?-1:k==='arrowdown'?1:0;c.walk(x,y,e.shiftKey)}
  else if(e.key==='Tab'&&!button&&s.drawing.shapes.length&&document.activeElement?.closest('.bd-stage')&&!e.shiftKey&&s.shape){const all=s.drawing.shapes.filter(q=>!q.hidden&&shapePorts(q).length),i=all.findIndex(q=>q.id===s.shape!.id);if(i>=0&&i<all.length-1){done();s.pick([all[i+1].id])}}
  // What is chosen is written on at once, as in Visio: the field opens under the key, which then lands in it. An input method goes on in there too.
  else if((e.key.length===1&&e.key!==' '||e.key==='Process')&&c.mode==='select'&&(s.part||s.wire)){e.stopImmediatePropagation();c.write(s.wire?{wire:s.wire}:{shape:s.part!.id})}
  else if(k==='t'&&!e.shiftKey){done();c.setMode('text')}else if(k==='p'&&!e.shiftKey){done();c.setMode('pen')}else if(k==='v'&&!e.shiftKey){done();c.setMode('select')}
 }
}
