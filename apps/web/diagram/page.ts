import {arrangeSignalFlow} from '../../../packages/rf-visio/arrange';
import {shapeOperation,takeApart,type ShapeOperation} from '../../../packages/rf-visio/shape-ops';
import {copySelection,groupShapes,mirrorSelection,orientShapes,pasteSelection,reorderShapes,rotateSelection,selectionBounds,setLocked,shapePorts,topGroup,ungroupShapes,vectorNodes,type Drawing} from '../../../packages/rf-visio/drawing';
import {parseDrawing} from '../../../packages/rf-visio/editor';
import {gridOf} from '../../../packages/rf-visio/page-setup';
import {OPERATIONS} from './shape-icons';
import {newShape} from '../../../packages/rf-visio/join';
import {addShape} from '../../../packages/rf-visio/drawing';
import {closeContextMenu,openContextMenu,type MenuItem} from '../menu';
import {act,el,entry,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {closePopover} from '../popover';
import {DiagramCanvas,type Figure,type Mode} from './canvas';
import type {ChainResult} from './chain';
import {FindBar} from './find';
import {PartLibrary} from './library';
import {DiagramOutput} from './output';
import {COMMON,partButton} from './parts';
import {DiagramProps} from './props';
import {DiagramStore,problem,styleFor} from './store';
/** Files that belong on this page and not among the measurements. */
export const DRAWING_FILE=/\.(vsdx|rfbook|rfdiagram)$/i;
type Side='library'|'style';const KEEP='rf-diagram-sides',CLIP='rf-studio-drawing:';
const ICON={text:'M5 6V4h14v2M12 4v16M9 20h6',pen:'M4 20l1.500-5L16 4.500l3.500 3.500L9 18.500zM14 6.500l3.500 3.500',paint:'M5 4h12v5H5zM17 6.500h3V12h-8v3M10.500 15h3v6h-3z',image:'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.500 9.500h.01',figure:'M4 13V4h9v9zM16 11a5 5 0 1 0 .01 0M4 20h5',find:'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l5 5'};
/** Block diagrams, laid out like the drawing programs people know: parts on the left, paper in the middle, pages below. */
export class DiagramPage{
 readonly root=el('section','b-page b-diagram');private readonly store:DiagramStore;private readonly canvas:DiagramCanvas;private readonly library:PartLibrary;private readonly props:DiagramProps;private readonly out:DiagramOutput;private readonly find:FindBar;
 private readonly left=el('aside','b-drawer left bd-left');private readonly right=el('aside','b-drawer right');private readonly tabs=el('div','b-tabs');private readonly palette=el('div','bd-palette');private readonly hint=el('div','bd-hint');private readonly crumb=el('div','bd-crumb');private readonly bar:Record<string,HTMLButtonElement>={};private readonly scale=entry('畫面比例','100%',v=>{const n=Number(v.trim().replace(/[%％]$/,''));if(v.trim()&&n>=10&&n<=600)this.canvas.zoom(n/100);else{this.host.report('畫面比例要在 10 到 600% 之間');this.percent()}},true);
 private open=new Set<Side>(innerWidth>900?['library']:[]);private clip:Drawing|undefined;private pasted=0;private naming='';private menuAt=[0,0];
 constructor(private readonly host:BenchHost,private readonly go:{chart(id:string):void;budget(r:ChainResult):void}){
  let ready=false;const report=(t:string)=>host.report(t);
  this.store=new DiagramStore(host,()=>{if(ready)this.render()});
  this.canvas=new DiagramCanvas(this.store,{menu:(e,at,hit)=>{this.menuAt=[e.clientX,e.clientY];openContextMenu(this.menu(at,hit),e.clientX,e.clientY,'方塊圖')},mode:m=>this.modes(m),inside:on=>{this.crumb.hidden=!on},more:()=>this.toggle('library',true),report,view:()=>this.percent()});
  this.scale.classList.add('bd-scale');this.scale.onfocus=()=>this.scale.select();
  this.out=new DiagramOutput(host,()=>({all:this.store.pages,now:this.store.page}));
  this.library=new PartLibrary(this.store,this.canvas,()=>this.toggle('library',false),report);
  this.props=new DiagramProps(host,this.store,this.canvas,this.out,{close:()=>this.toggle('style',false),chart:go.chart,budget:go.budget,edit:()=>this.edit(),operate:w=>this.operate(w),importFile:()=>this.pickFile('.vsdx,.rfbook,.rfdiagram,.json',f=>this.drawing(f))});
  this.find=new FindBar(this.store,this.canvas,report);
  const b=this.bar,c=this.canvas;b.library=act('元件庫',()=>this.toggle('library'),'b-tab b-side');b.style=act('樣式',()=>this.toggle('style'),'b-tab b-side');
  b.undo=iconAct('undo','復原 (Ctrl+Z)',()=>this.store.undo());b.redo=iconAct('redo','重做 (Ctrl+Y)',()=>this.store.redo());
  b.text=iconAct(ICON.text,'文字 (T)',()=>c.setMode(c.mode==='text'?'select':'text'));b.pen=iconAct(ICON.pen,'畫線 (P)，拖曳可以畫曲線',()=>c.setMode(c.mode==='pen'?'select':'pen'));
  b.figure=iconAct(ICON.figure,'畫圖形',()=>{if(c.mode==='figure'){c.setMode('select');return}const r=b.figure.getBoundingClientRect(),draw=(label:string,f:Figure):MenuItem=>({label,run:()=>{c.setMode('select');c.figure=f;c.setMode('figure')}});openContextMenu([draw('直線','line'),draw('箭頭','arrow'),draw('矩形','rectangle'),draw('圓、橢圓','ellipse'),draw('弧線','arc'),'-',{label:'折線、曲線',shortcut:'P',run:()=>c.setMode('pen')}],r.left,r.top-190,'畫圖形')});
  b.paint=iconAct(ICON.paint,'格式刷，連按兩下可以連續刷',()=>{if(c.mode==='paint')c.setMode('select');else c.paintFrom(false)});b.paint.ondblclick=()=>c.paintFrom(true);
  b.image=iconAct(ICON.image,'插入圖片',()=>this.pickFile('image/*',f=>this.image(f)));b.find=iconAct(ICON.find,'尋找與取代 (Ctrl+F)',()=>this.find.show(this.find.root.hidden));b.fit=iconAct('fit','看全部',()=>c.fit());
  this.left.setAttribute('aria-label','元件庫');this.right.setAttribute('aria-label','樣式');this.palette.setAttribute('aria-label','常用元件');this.left.append(this.library.root);this.right.append(this.props.root);
  for(const k of COMMON){const p=partButton(k,()=>c.add(k));p.onpointerdown=e=>{if(e.button||e.pointerType==='touch')return;const x=e.clientX,y=e.clientY,move=(m:PointerEvent)=>{if(Math.hypot(m.clientX-x,m.clientY-y)<5)return;off();c.bring(k,m)},off=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',off)};addEventListener('pointermove',move);addEventListener('pointerup',off)};this.palette.append(p)}
  this.hint.append(el('b','','把元件拖到紙上'),el('span','','放在另一個元件旁邊就會自動接線'));this.crumb.hidden=true;this.crumb.append(el('span','','編輯群組內容'),act('完成',()=>{while(this.store.leave());this.canvas.paint()},'b-primary'));this.canvas.root.append(this.crumb,this.hint,this.palette,this.find.root);
  this.root.append(this.left,el('div','b-center',this.canvas.root,el('div','b-bar',b.library,el('div','b-bar-mid',this.tabs),el('div','b-tools',b.undo,b.redo,el('i','bd-gap'),b.text,b.figure,b.pen,b.paint,b.image,b.find,el('i','bd-gap'),iconAct('M5 12h14','縮小 (Ctrl+−)',()=>c.zoom(c.zoomNow/1.2)),this.scale,iconAct('M5 12h14M12 5v14','放大 (Ctrl+=)',()=>c.zoom(c.zoomNow*1.2)),b.fit),b.style)),this.right);
  try{const v=JSON.parse(localStorage.getItem(KEEP)??'null') as unknown;if(Array.isArray(v)&&innerWidth>900)this.open=new Set(v.filter((s):s is Side=>s==='library'||s==='style'))}catch{/* preference only */}
  document.addEventListener('keydown',e=>this.key(e),true);document.addEventListener('keyup',e=>{if(e.key===' ')this.canvas.hold(false)},true);addEventListener('blur',()=>this.canvas.hold(false));
  document.addEventListener('copy',e=>this.copy(e,false));document.addEventListener('cut',e=>this.copy(e,true));document.addEventListener('paste',e=>this.paste(e));
  this.root.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()});
  this.root.addEventListener('drop',e=>{const f=Array.from(e.dataTransfer?.files??[]),mine=f.filter(x=>x.type.startsWith('image/')||DRAWING_FILE.test(x.name));if(!mine.length)return;e.preventDefault();const at=this.canvas.at(e);mine.forEach((x,i)=>x.type.startsWith('image/')?void this.image(x,{x:at.x+i*30,y:at.y+i*30}):void this.drawing(x))});
  ready=true;this.sides();
 }
 private get shown(){return !this.root.hidden&&this.root.offsetParent!==null}
 private sides(){for(const [s,n] of [['library',this.left],['style',this.right]] as const){n.hidden=!this.open.has(s);this.bar[s].setAttribute('aria-pressed',String(this.open.has(s)))}this.palette.hidden=this.open.has('library')}
 toggle(side:Side,on=!this.open.has(side)){if(on)this.open.add(side);else this.open.delete(side);if(on&&innerWidth<=900)this.open=new Set([side]);this.sides();this.render();try{localStorage.setItem(KEEP,JSON.stringify([...this.open]))}catch{/* preference only */}}
 private percent(){this.scale.value=this.scale.defaultValue=Math.round(this.canvas.zoomNow*100)+'%'}
 private modes(m:Mode){for(const k of ['text','figure','pen','paint'])this.bar[k].setAttribute('aria-pressed',String(m===k))}
 /** Called whenever the application changed, and when the page is shown. */
 update(){if(!this.store.sync())this.render()}
 output(){return this.out.write()}
 copyPicture(){return this.out.copy()}
 private render(){
  this.bar.undo.disabled=!this.store.canUndo;this.bar.redo.disabled=!this.store.canRedo;this.hint.hidden=!!this.store.drawing.shapes.length||this.canvas.mode!=='select';this.renderTabs();
  if(!this.shown)return;this.canvas.paint();if(this.open.has('style'))this.props.render();this.find.update();
 }
 // ---- pages
 private renderTabs(){
  const s=this.store,list=s.pages.map((p,i)=>{
   if(this.naming===p.id){const done=(v:string)=>{this.naming='';if(v.trim()&&v!==p.name)s.renamePage(p.id,v);else this.renderTabs()},t=entry('頁面名稱',p.name,()=>{});t.classList.add('bd-tab-name');t.onblur=()=>done(t.value);t.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')t.blur();else if(e.key==='Escape'){t.value=p.name;t.blur()}};requestAnimationFrame(()=>{t.focus();t.select()});return t}
   const b=act(p.name,()=>s.open(p.id),'b-tab');b.setAttribute('aria-pressed',String(p.id===s.active));b.ondblclick=()=>this.rename(p.id);
   b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();openContextMenu([{label:'重新命名',run:()=>this.rename(p.id)},{label:'複製這一頁',run:()=>s.addPage(p.drawing,(p.name+' 複本').slice(0,100))},{label:'往左移',disabled:!i,run:()=>s.movePage(p.id,-1)},{label:'往右移',disabled:i===s.pages.length-1,run:()=>s.movePage(p.id,1)},'-',{label:'刪除這一頁',disabled:s.pages.length<2,run:()=>s.removePage(p.id)}],e.clientX,e.clientY,p.name)};return b;
  });
  refill(this.tabs,...list,iconAct('plus','新增頁面',()=>s.addPage()));
 }
 private rename(id:string){this.naming=id;this.renderTabs()}
 // ---- right-click
 private menu(at:{x:number;y:number},hit:{shape?:string;wire?:string;node?:number;pin?:string}):MenuItem[]{
  if(hit.pin!==undefined){const pin=hit.pin;return [{label:'刪除接點',run:()=>this.canvas.removePin(pin)},'-',{label:'完成',run:()=>this.canvas.escape()}]}
  const s=this.store,c=this.canvas,d=s.drawing,ids=s.ids,shapes=d.shapes.filter(q=>s.chosen.has(q.id)),one=s.shape,paste:MenuItem={label:'貼上',shortcut:'Ctrl V',disabled:!this.clip,run:()=>this.put(at)};
  if(hit.node!==undefined){const i=hit.node;return [{label:'加節點',run:()=>c.addNode(i)},{label:'刪除節點',run:()=>c.removeNode(i)},'-',{label:'完成編輯',run:()=>c.escape()}]}
  if(hit.wire)return [{label:'寫文字',run:()=>c.write({wire:hit.wire!})},{label:'複製樣式',run:()=>c.paintFrom(false)},{label:'改樣式',run:()=>this.toggle('style',true)},'-',{label:'刪除',shortcut:'Del',run:()=>c.remove()}];
  if(!hit.shape)return [paste,{label:'全選',shortcut:'Ctrl A',disabled:!d.shapes.length,run:()=>this.all()},{label:'依訊號流向排整齊',disabled:!d.connectors.length,run:()=>{const free=d.shapes.filter(q=>!q.hidden&&!q.locked).map(q=>q.id);if(s.edit(q=>arrangeSignalFlow(q,free)))c.fit()}},{label:'加文字',run:()=>c.add('annotation',at)},'-',{label:'顯示格線',checked:c.grid,run:()=>{c.grid=!c.grid;this.render()}},{label:'顯示尺標',checked:c.ruler,run:()=>{c.ruler=!c.ruler}},{label:'看全部',run:()=>c.fit()},'-',{label:'複製圖片',run:()=>void this.out.copy()},{label:'輸出',run:()=>void this.out.write()}];
  const lock=shapes.every(q=>q.locked),grouped=shapes.some(q=>q.groupId),part=s.part,whole=shapes.length>0&&shapes.every(q=>topGroup(q)!==undefined&&topGroup(q)===topGroup(shapes[0]));
  const plot=one?.plotId&&this.host.plots().find(p=>p.id===one.plotId);
  return [...(plot?[{label:'打開量測圖',run:()=>this.go.chart(plot.id)}] as MenuItem[]:[]),
   ...(one&&!lock?[{label:'改文字',shortcut:'F2',run:()=>c.write({shape:one.id})}] as MenuItem[]:[]),...(one&&vectorNodes(one)&&!lock?[{label:'編輯節點',run:()=>c.editNodes(one.id)}] as MenuItem[]:[]),
   ...((one&&!vectorNodes(one)&&one.kind!=='annotation'&&one.kind!=='image'&&one.kind!=='node'||whole)&&!lock?[{label:whole?'編輯群組內容':'編輯元件',run:()=>this.edit()}] as MenuItem[]:[]),...(part&&(part.bare||part.kind==='block'&&!one?.glyph)&&!lock?[{label:'編輯接點',run:()=>c.editPins(part.id)}] as MenuItem[]:[]),...(shapes.length>1&&!whole&&!lock?[{label:'切割與合併',run:()=>openContextMenu(OPERATIONS.map(([w,name])=>({label:name,run:()=>this.operate(w)})),this.menuAt[0],this.menuAt[1],'切割與合併')}] as MenuItem[]:[]),'-',
   {label:'剪下',shortcut:'Ctrl X',disabled:lock,run:()=>{this.take();c.remove()}},{label:'複製',shortcut:'Ctrl C',run:()=>this.take()},paste,{label:'再製',shortcut:'Ctrl D',run:()=>this.twin()},{label:'複製到另一頁',run:()=>this.pages()},'-',
   {label:'轉 90°',shortcut:'Ctrl R',disabled:lock,run:()=>this.turn()},{label:'左右翻轉',disabled:lock,run:()=>this.flip('x')},{label:'上下翻轉',disabled:lock,run:()=>this.flip('y')},'-',
   {label:'移到最上層',disabled:lock,run:()=>s.edit(q=>reorderShapes(q,ids,'front'))},{label:'移到最下層',disabled:lock,run:()=>s.edit(q=>reorderShapes(q,ids,'back'))},...(shapes.length>1&&!grouped?[{label:'組成群組',shortcut:'Ctrl G',run:()=>this.group()}] as MenuItem[]:grouped?[{label:'解散群組',shortcut:'Ctrl Shift G',run:()=>s.edit(q=>ungroupShapes(q,ids))}] as MenuItem[]:[]),{label:lock?'解除鎖定':'鎖定',run:()=>s.edit(q=>setLocked(q,ids,!lock))},'-',
   {label:'加到我的元件',run:()=>this.library.save()},{label:'複製樣式',run:()=>c.paintFrom(false)},{label:'改樣式',run:()=>this.toggle('style',true)},'-',{label:'刪除',shortcut:'Del',disabled:lock,run:()=>c.remove()}];
 }
 /** Into the group, or a part turned into lines that can be changed one by one. */
 private edit(){const s=this.store,first=s.drawing.shapes.find(q=>s.chosen.has(q.id));if(!first)return;if(topGroup(first)){s.enter(first.id);s.pick([]);return}let made:string[]=[];if(!s.edit(d=>{const r=takeApart(d,first.id,s.id);made=r.ids;return r.drawing}))return;if(topGroup(s.drawing.shapes.find(q=>q.id===made[0])??{})){s.enter(made[0]);s.pick([])}else{s.pick(made);this.canvas.editNodes(made[0])}}
 private operate(what:ShapeOperation){const s=this.store;let made:string[]=[];if(s.edit(d=>{const r=shapeOperation(d,s.ids,what,s.id);made=r.ids;return r.drawing}))s.pick(made)}
 private pages(){const s=this.store;openContextMenu([...s.pages.filter(p=>p.id!==s.active).map(p=>({label:p.name,run:()=>s.copyTo(p.id)})),'-',{label:'新的一頁',run:()=>s.copyTo('')}],this.menuAt[0],this.menuAt[1],'複製到哪一頁')}
 private all(){this.store.pick(this.store.drawing.shapes.filter(q=>!q.hidden&&!q.locked).map(q=>q.id))}
 private group(){const s=this.store;if(s.chosen.size>1){const id=s.id();s.edit(d=>groupShapes(d,s.ids,id))}}
 private turn(){const s=this.store;s.edit(d=>s.chosen.size===1?orientShapes(d,s.ids,'rotate'):rotateSelection(d,s.ids,90))}
 private flip(axis:'x'|'y'){const s=this.store;s.edit(d=>s.chosen.size===1?orientShapes(d,s.ids,axis==='x'?'flipX':'flipY'):mirrorSelection(d,s.ids,axis))}
 // ---- clipboard
 private take():string{const s=this.store;if(!s.chosen.size)return '';this.clip=copySelection(s.drawing,s.ids);this.pasted=0;return CLIP+JSON.stringify(this.clip)}
 private put(at?:{x:number;y:number}){
  const s=this.store;if(!this.clip?.shapes.length)return;const b=selectionBounds(this.clip,this.clip.shapes.map(q=>q.id)),n=++this.pasted*20,to=at&&this.canvas.snapped({x:at.x-b.width/2,y:at.y-b.height/2});
  try{const r=pasteSelection(s.drawing,{...this.clip,shapes:this.clip.shapes.map(q=>{const c={...q};delete c.locked;return c})},s.id,to?to.x-b.x:n,to?to.y-b.y:n);s.commit(r.drawing,r.ids)}catch(e){this.host.report(problem(e))}
 }
 private twin(){const s=this.store;if(!s.chosen.size)return;try{const r=pasteSelection(s.drawing,copySelection(s.drawing,s.ids),s.id,20,20);s.commit(r.drawing,r.ids)}catch(e){this.host.report(problem(e))}}
 private typing(t:EventTarget|null){return t instanceof Element&&!!t.closest('input:not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select,[contenteditable=true],dialog,.context-menu,.b-picker,.b-menu')}
 private copy(e:ClipboardEvent,cut:boolean){if(!this.shown||this.typing(e.target)||!this.store.chosen.size||getSelection()?.toString())return;const t=this.take();e.preventDefault();e.clipboardData?.setData('text/plain',t);if(cut)this.canvas.remove()}
 private paste(e:ClipboardEvent){
  if(!this.shown||this.typing(e.target))return;const f=Array.from(e.clipboardData?.files??[]).find(f=>f.type.startsWith('image/')),t=e.clipboardData?.getData('text/plain')??'';
  if(f){e.preventDefault();void this.image(f);return}if(t.startsWith(CLIP)){e.preventDefault();try{const d=parseDrawing(t.slice(CLIP.length));if(JSON.stringify(d)!==JSON.stringify(this.clip)){this.clip=d;this.pasted=0}}catch{this.host.report('剪貼簿的內容不能使用');return}this.put();return}
  if(t.trim()&&t.length<=2000){e.preventDefault();const s=this.store,id=s.id(),q=newShape(id,'annotation',this.canvas.middle,styleFor('annotation'));s.edit(d=>addShape(d,{...q,label:t.trim()}),[id])}
 }
 // ---- files
 private pickFile(accept:string,run:(f:File)=>unknown){const i=el('input');i.type='file';i.accept=accept;i.onchange=()=>{const f=i.files?.[0];if(f)void run(f)};i.click()}
 private async drawing(f:File){if(f.size>20_000_000){this.host.report('檔案太大');return}if(/\.vsdx$/i.test(f.name))await this.store.importVisio(await f.arrayBuffer());else this.store.import(await f.text(),f.name);this.canvas.fit()}
 /** Drawings opened or dropped anywhere in the program. */
 async receive(files:readonly File[]){for(const f of files)await this.drawing(f)}
 /** Pictures are made small enough to travel inside the project. */
 private async image(f:File,at=this.canvas.middle){
  try{
   const bitmap=await createImageBitmap(f),flat=f.type==='image/jpeg';let side=1400,data='',w=0,h=0;
   for(;;){const k=Math.min(1,side/Math.max(bitmap.width,bitmap.height));w=Math.max(1,Math.round(bitmap.width*k));h=Math.max(1,Math.round(bitmap.height*k));const c=el('canvas');c.width=w;c.height=h;const g=c.getContext('2d');if(!g)throw Error('無法建立圖片');g.drawImage(bitmap,0,0,w,h);data=c.toDataURL(flat?'image/jpeg':'image/png',.88);if(data.length>800_000&&!flat){const j=c.toDataURL('image/webp',.88);if(j.startsWith('data:image/webp')&&j.length<data.length)data=j}if(data.length<=1_400_000||side<400)break;side=Math.round(side*.75)}
   bitmap.close();const s=this.store,id=s.id(),k=Math.min(1,360/Math.max(w,h)),q={...newShape(id,'image',at,styleFor('image')),width:Math.round(w*k),height:Math.round(h*k),image:data};q.x=Math.round(at.x-q.width/2);q.y=Math.round(at.y-q.height/2);s.edit(d=>addShape(d,q),[id]);
  }catch(e){this.host.report('不能插入這張圖片：'+(/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'格式不支援或檔案損壞'))}
 }
 // ---- keys
 private key(e:KeyboardEvent){
  if(!this.shown||document.querySelector('dialog[open]')||e.isComposing)return;const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey,s=this.store,c=this.canvas,done=()=>{e.preventDefault();e.stopImmediatePropagation()};
  if(mod&&k==='f'&&!e.shiftKey){done();closeContextMenu();closePopover();this.find.show(true);return}
  if(this.typing(e.target))return;const button=e.target instanceof HTMLElement&&!!e.target.closest('button');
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
  else if((e.key==='F2'||e.key==='Enter'&&!button)&&(s.part||s.wire)){done();c.write(s.wire?{wire:s.wire}:{shape:s.part!.id})}
  else if(e.key.startsWith('Arrow')&&!button&&s.chosen.size){done();const n=e.shiftKey?1:gridOf(s.drawing.page).snap,x=k==='arrowleft'?-n:k==='arrowright'?n:0,y=k==='arrowup'?-n:k==='arrowdown'?n:0;c.nudge(x,y)}
  else if(e.key==='Tab'&&!button&&s.drawing.shapes.length&&document.activeElement?.closest('.bd-stage')&&!e.shiftKey&&s.shape){const all=s.drawing.shapes.filter(q=>!q.hidden&&shapePorts(q).length),i=all.findIndex(q=>q.id===s.shape!.id);if(i>=0&&i<all.length-1){done();s.pick([all[i+1].id])}}
  else if(k==='t'&&!e.shiftKey){done();c.setMode('text')}else if(k==='p'&&!e.shiftKey){done();c.setMode('pen')}else if(k==='v'&&!e.shiftKey){done();c.setMode('select')}
 }
}
