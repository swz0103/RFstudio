import {typedNumber} from '../../../packages/model/typed-number';
import {canReshape,OTHER_SHAPES,reshape} from '../../../packages/rf-visio/keep-wired';
import {fitWritten,wrapPulled} from '../../../packages/rf-visio/wrap';
import {spreadShapes} from '../../../packages/rf-visio/snap';
import {isOpenLine} from '../../../packages/rf-visio/line-touch';
import {fitShell} from '../../../packages/rf-visio/shape-ops';
import {type Connector,type Drawing,stretchSelection,assignLayer,dragVectorNode,transformPoint,createLayer,duplicateSelectionArray,portsAfterSwap,removeEmptyLayer,renameLayer,swapPart,drawingFontStack,isDrawingFont,DEFAULT_LAYER,layerSummary,linkPlot,setCustomPorts,resizeAround,scaleSelection,setLayerLocked,setLayerVisibility,setLocked,setParams,styleShapes,styleWire,labelWire,renameShape,placeCaption,selectionBounds,setPage,vectorNodes,topGroup,CAPTION_SIDES,shapePorts,markShape,defaultStyle,defaultWireStyle,type LineCap,type CableKind,type DrawingFont,type PartParams,type Shape,type ShapeStyle,type WirePath,type WireStyle} from '../../../packages/rf-visio/drawing';
import {OPERATIONS} from './shape-icons';
import type {ShapeOperation} from '../../../packages/rf-visio/shape-ops';
import {dashes,headInset,headMarkup,PLAIN_HEAD,type ArrowHead,type HeadKind} from '../../../packages/rf-visio/line-ends';
import {resizePaper} from '../../../packages/rf-visio/snap';
import {MM,PAPERS,paperOf} from '../../../packages/rf-visio/page-setup';
import {parallelSides} from '../../../packages/rf-visio/parallel';
import {alignShapes,arrangeSignalFlow,matchShapeSize} from '../../../packages/rf-visio/arrange';
import type {LineType} from '../../../packages/rf-visio/line-ends';
import {isPassive,isStage} from '../../../packages/rf-visio/chain';
import {isBackground,PAGE_WORDS} from '../../../packages/rf-visio/book';
import {TITLE_FIELDS,titleValues} from '../../../packages/rf-visio/title-block';
import {layWire} from '../../../packages/rf-visio/smart-route';
import {asCable,CABLE_NAMES} from '../../../packages/rf-visio/cable';
import {tidyLines} from '../../../packages/rf-visio/line';
import {innerText} from '../../../packages/rf-visio/svg';
import {findSymbols,offered,spec} from '../../../packages/rf-visio/symbols';
import {fontOptions} from '../../../packages/format/fonts';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {colorField} from '../colors';
import {deed,deeds,pictures} from '../picture-rows';
import {readyShapes} from './ready-looks';
import {outputRows,previewDiagram} from './output-rows';
import {richField} from '../rich-field';
import {closePopover,openPopover} from '../popover';
import {fixed,number,show} from '../rf/frame';
import {openPicker} from '../cal/picker';
import {frequencyRange,shortName} from '../files';
import {chainResult,readGains,writeLevels,type ChainResult} from './chain';
import {DIAGRAM_FILES,type DiagramOutput} from './output';
import {partButton} from './parts';
import {WIRE_STYLE,type DiagramStore} from './store';
import {ALIGN,LINES} from './tools';
import {amount,opacityRow,styleButton} from '../style-buttons';
import {sectionList,type Section} from '../sections';
import type {DiagramCanvas} from './canvas';
const HEAD_NAMES:readonly (readonly [HeadKind,string])[]=[['triangle','實心三角'],['hollow','空心三角'],['open','開口'],['stealth','燕尾'],['diamond','菱形'],['hollowdiamond','空心菱形'],['dot','圓點'],['circle','空心圓'],['square','方塊'],['bar','短線'],['slash','斜線']];
const WAYS:readonly (readonly [WirePath|'',string])[]=[['','直角'],['straight','直線'],['curved','曲線']];
const KIND_PICTURES:readonly (readonly [CableKind|'',string,string])[]=[['','一般線','<path d="M4 9H22"/>'],['coax','同軸纜線','<path d="M9 9H17" stroke-width="3.500"/><path d="M4 5.500H8V12.500H4ZM18 5.500H22V12.500H18Z"/>'],['power','電源線','<path d="M10 9H16"/><path d="M6 7H10V11H6ZM16 7H20V11H16ZM3 9H6M20 9H23"/>']];
const WAY_PICTURES:readonly (readonly [WirePath|'',string,string])[]=[['','直角','<path d="M4 14H13V4H22"/>'],['straight','直線','<path d="M4 14 22 4"/>'],['curved','曲線','<path d="M4 14C15 14 11 4 22 4"/>']];
const CORNER_PICTURES:readonly (readonly [''|'round',string,string])[]=[['','直角','<path d="M4 14H18V4" stroke-linejoin="miter"/>'],['round','圓角','<path d="M4 14H11Q18 14 18 7V4"/>']];
const CAP_PICTURES:readonly (readonly [LineCap,string,string])[]=[['flat','平面','<path d="M4 9H19" stroke-width="7" stroke-linecap="butt"/>'],['round','圓頭','<path d="M4 9H9" stroke-width="7" stroke-linecap="butt"/><path d="M9 9H17" stroke-width="7" stroke-linecap="round"/>']];
const SIDES_OF=[['left','靠左','<path d="M4 4H22M4 9H15M4 14H19"/>'],['center','置中','<path d="M4 4H22M7.500 9H18.500M5.500 14H20.500"/>'],['right','靠右','<path d="M4 4H22M11 9H22M7 14H22"/>']] as const;
const GRIDS=[['none','不顯示','<path d="M4 2.500H22V15.500H4Z" opacity=".55"/><path d="M8 13 18 5"/>'],['line','線','<path d="M4 2.500H22V15.500H4ZM4 7H22M4 11H22M10 2.500V15.500M16 2.500V15.500"/>'],['dots','點','<path d="M4 2.500H22V15.500H4Z" opacity=".55"/><g class="s"><circle cx="9" cy="7" r="1.100"/><circle cx="13" cy="7" r="1.100"/><circle cx="17" cy="7" r="1.100"/><circle cx="9" cy="11" r="1.100"/><circle cx="13" cy="11" r="1.100"/><circle cx="17" cy="11" r="1.100"/></g>']] as const;
/** A wire that cannot be seen cannot be pressed either. */
const MOST_CLEAR=95;
const drawing=(w:number,h:number,inside:string)=>{const g=el('span','b-face-pic');g.innerHTML=`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${inside}</svg>`;return g};
const swatch=(color?:string)=>drawing(22,14,`<rect x="1" y="1" width="20" height="12" rx="2" fill="${color??'none'}" stroke="#8a94a0"/>${color?'':'<path d="M2 12L20 2" stroke="#8a94a0"/>'}`);
const kindName=(q:Shape)=>{const v=vectorNodes(q);return v?v.closed?'圖形':'線條':spec(q.kind).name};
const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
const layerLabel=(name:string)=>name===DEFAULT_LAYER?'預設圖層':name;
const same=<T,>(v:readonly T[]):T|undefined=>v.every(x=>x===v[0])?v[0]:undefined;
export interface PropsEvents{close():void;chart(id:string):void;budget?(r:ChainResult):void;importFile():void;edit():void;operate(what:ShapeOperation):void;/** The output settings changed. */changed():void}
/** Everything about what is chosen; with nothing chosen, about the page and the file it becomes. */
export class DiagramProps{
 readonly root=el('div','b-props');/** Fixes the window at the side. */pin:HTMLElement|null=null;private input='';private array:{columns:number;rows:number;gapX:number;gapY:number}|null=null;
 /** What 100 % means for things that have no size of their own: the size they had when first chosen. */private readonly before=new Map<string,number>();private free=false;
 constructor(private readonly host:BenchHost,private readonly store:DiagramStore,private readonly canvas:DiagramCanvas,private readonly out:DiagramOutput,private readonly on:PropsEvents){}
 private number(text:string,done:(v:number|undefined)=>void,lo=-Infinity,hi=Infinity){if(!text.trim()){done(undefined);return}const v=typedNumber(text);if(!Number.isFinite(v)||v<lo||v>hi){this.host.report(Number.isFinite(v)?`要在 ${lo} 到 ${hi} 之間`:'請輸入數字');this.render();return}done(v)}
 /** The open group, kept apart for parts, for plain shapes and for the page. */private readonly turned={part:'part',shape:'look',page:'page'};
 private groups(of:'part'|'shape'|'page',list:readonly Section[]):HTMLElement{const k=this.turned[of],open=k&&!list.some(q=>q.key===k)?list[0]?.key??'':k;return sectionList(list,open,v=>{this.turned[of]=v;this.render()})}
 private readonly refuse=(why:string)=>{this.host.report(why)};
 focusText(){this.turned.part=this.turned.shape='part';this.render();this.root.querySelector<HTMLElement>('textarea')?.focus()}
 render(){
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0,s=this.store,shapes=s.drawing.shapes.filter(q=>s.chosen.has(q.id)),wires=shapes.length?[]:s.wires,wire=wires[0];
  const title=wires.length>1?`${wires.length} 條線`:wire?wire.cable?CABLE_NAMES[wire.cable]:'線條':s.part?kindName(s.part):shapes.length===1?kindName(shapes[0]):shapes.length?`${shapes.length} 個元件`:'這一頁',body=el('div','b-props-body',...(wire?this.wire(wires):shapes.length?this.parts(shapes):this.page()));
  refill(this.root,el('div','b-props-head',el('b','bd-title',title),this.pin,iconAct('close','收合樣式',this.on.close)),body,el('div','b-props-out',act(this.out.scope==='chosen'?'輸出選取':'輸出',()=>void this.out.write(),'b-primary'),act('預覽',()=>this.preview(),'b-second'),choice('檔案格式',DIAGRAM_FILES,this.out.sheet.format,format=>{this.out.set({format});this.on.changed()})));
  body.scrollTop=scroll;if(active)this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(active)}"]`)?.focus();
 }
 preview(){previewDiagram(this.host,this.out,this.store.pages.length,()=>this.on.changed())}
 private color(label:string,value:string,set:(v:string)=>void){return colorField(label,value,set)}
 private flag(text:string,on:boolean,run:()=>void,label?:string){const b=act(text,run,'b-flag',label);b.setAttribute('aria-pressed',String(on));return b}
 private write(label:string,value:string,set:(v:string)=>void,hint=''){const t=el('textarea','b-input bd-text');t.placeholder=hint;t.setAttribute('aria-label',label);t.value=value;t.rows=Math.min(4,value.split('\n').length);let last=value;t.onblur=()=>{if(t.value===last)return;last=t.value;set(t.value)};t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();t.blur()}else if(e.key==='Escape'){t.value=last;t.blur()}};return t}
 // ---- chosen parts
 private parts(shapes:readonly Shape[]):HTMLElement[]{
  const s=this.store,one=shapes.length===1?shapes[0]:undefined,part=s.part,whole=shapes.every(q=>topGroup(q)!==undefined&&topGroup(q)===topGroup(shapes[0])),ids=shapes.map(q=>q.id),out:HTMLElement[]=[],list:Section[]=[],text=(one??part)?.kind==='annotation';
  if(one||part){const p=(one??part)!;list.push({key:'part',name:text?'文字內容':vectorNodes(p)?'名稱':'元件',note:p.label.split('\n')[0],rows:[...this.inner(p),row(text?'文字':'名稱',richField(this.write('文字',p.label,v=>s.edit(d=>fitWritten(renameShape(d,p.id,v),p.id)),text||!shapePorts(p).length?'':'寫在元件旁邊'))),...this.place(p),...this.numbers(p)]})}
  if(!one&&!whole){
   const tools=ALIGN.map(([m,t,p])=>iconAct(p,t,()=>s.edit(d=>alignShapes(d,ids,m)))),even=[iconAct('M4 3v18M20 3v18M9 8h6v8H9z','左右等距',()=>s.edit(d=>spreadShapes(d,ids,'horizontal'))),iconAct('M3 4h18M3 20h18M8 9v6h8V9z','上下等距',()=>s.edit(d=>spreadShapes(d,ids,'vertical')))];for(const b of even)b.disabled=shapes.length<3;const same=[iconAct('M3 6h18v5H3zM3 14h18v5H3zM3 3v18M21 3v18','同寬',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'width'))),iconAct('M6 3v18h5V3zM14 3v18h5V3zM3 3h18M3 21h18','同高',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'height')))];
   out.push(el('div','bd-aligns',...tools,...even,...same));
   if(shapes.every(q=>!shapePorts(q).length&&q.kind!=='annotation'&&q.kind!=='image'))out.push(el('div','bd-aligns bd-cuts',...OPERATIONS.map(([w,name,p,tip])=>{const b=iconAct(p,name,()=>this.on.operate(w));b.title=name+'：'+tip;return b})));
   if(s.drawing.connectors.some(w=>s.chosen.has(w.from.shapeId)&&s.chosen.has(w.to.shapeId)))out.push(deeds(deed('flow','依訊號流向排整齊',()=>s.edit(d=>arrangeSignalFlow(d,ids)))));
  }
  if(shapes.some(q=>q.kind!=='annotation'&&q.kind!=='image'))out.push(readyShapes(same(shapes.map(q=>JSON.stringify({...defaultStyle,...q.style})))?{...defaultStyle,...shapes[0].style}:undefined,v=>s.edit(d=>styleShapes(d,ids,v))));
  list.push({key:'look',name:'樣式',rows:this.look(shapes,ids)},this.size(shapes,ids,one));
  if(part&&(part.bare||part.kind==='block'&&!one?.glyph)){const edit=deeds(deed('pins','在圖上移動接點',()=>this.canvas.editPins(part.id)));list.push({key:'ports',name:'接點',note:shapePorts(part).length+' 個',rows:[...(one?.kind==='block'&&!one.glyph&&!one.rings?this.ports(one):[]),edit]})}
  const chain=shapes.some(q=>shapePorts(q).length)?this.chain(ids):null;if(chain)list.push(chain);
  const layers=layerSummary(s.drawing);if(layers.length>1){const now=same(shapes.map(q=>q.layer??DEFAULT_LAYER));list.push({key:'layer',name:'圖層',note:now===undefined?'混合':layerLabel(now),rows:[row('放在',choice('圖層',[...(now===undefined?[['','混合'] as const]:[]),...layers.map(l=>[l.name,layerLabel(l.name)] as const)],now??'',v=>{if(v)s.edit(d=>assignLayer(d,ids,v))}))]})}
  out.push(this.groups(one&&(text||shapePorts(one).length)?'part':'shape',list));
  if((whole||one&&one.kind!=='annotation'&&one.kind!=='image'&&one.kind!=='node')&&!shapes.some(q=>q.locked))out.push(deeds(deed('nodes',whole?'編輯群組內容':one&&vectorNodes(one)?'編輯節點':'編輯元件',()=>one&&vectorNodes(one)?this.canvas.editNodes(one.id):this.on.edit())));
  out.push(...this.repeat(ids));
  if(shapes.some(q=>q.locked))out.push(deeds(deed('unlock','解除鎖定',()=>s.edit(d=>setLocked(d,ids,false)))));
  return out;
 }
 /** The letters inside a symbol, for those that have some; the name stands beside it. */
 private inner(p:Shape):HTMLElement[]{const own=innerText(p);return own===undefined?[]:[row('圖內文字',this.write('圖內文字',own,v=>this.store.edit(d=>markShape(d,p.id,v))))]}
 /** Size and place in millimetres, as on the rulers, and the size in percent. The middle stays where it is, so wires stay straight. */
 private size(shapes:readonly Shape[],ids:readonly string[],one:Shape|undefined):Section{
  const s=this.store,b=one&&!one.rotation?one:selectionBounds(s.drawing,ids),w=one?.width??b.width,h=one?.height??b.height,key=[...ids].sort().join(),run=one&&isOpenLine(one)?vectorNodes(one)?.points.map(p=>transformPoint(one,p.x*one.width/100,p.y*one.height/100)):undefined,left=run?Math.min(...run.map(p=>p.x)):b.x,foot=run?Math.max(...run.map(p=>p.y)):b.y+b.height,own=one&&!one.glyph&&!one.rings&&!one.bare&&!vectorNodes(one)&&shapePorts(one).length?Math.hypot(spec(one.kind).width,spec(one.kind).height):undefined,now=Math.hypot(w,h);
  if(own===undefined&&!this.before.has(key))this.before.set(key,now);const full=own??this.before.get(key)!,cell=(name:string,value:number,set:(v:number)=>void,lo:number,hi:number)=>{const i=entry(name,String(+value.toFixed(2)),v=>this.number(v,n=>{if(n===undefined)this.render();else set(n)},lo,hi),true);i.dataset.narrow='';return i},keep=one?.kind==='image'&&!one.groupId&&!this.free;
  const fit=(f:(d:Drawing)=>Drawing)=>s.edit(d=>wrapPulled(d,fitShell(d,f(d),ids),ids)),scale=(k:number)=>fit(d=>{const q=selectionBounds(d,ids);return scaleSelection(d,ids,k,{x:q.x+q.width/2,y:q.y+q.height/2})}),side=(name:string,k:'width'|'height')=>cell(name,(k==='width'?w:h)/MM,v=>{const n=v*MM,was=k==='width'?w:h;if(!keep&&(!one||one.groupId)&&was>1e-6)fit(d=>{const q=selectionBounds(d,ids);return stretchSelection(d,ids,k==='width'?n/was:1,k==='height'?n/was:1,{x:q.x+q.width/2,y:q.y+q.height/2})});else if(one&&!keep)fit(d=>resizeAround(d,one.id,{[k]:n}));else if(was>1e-6)scale(n/was);else this.render()},.5,5000);
  const zero=this.canvas.net,move=(k:'x'|'y',v:number)=>this.canvas.nudge(k==='x'?v*MM+zero.x-left:0,k==='y'?zero.y-v*MM-foot:0),g=el('div','bd-size',row('大小',side('寬','width'),el('span','b-dash','×'),side('高','height'),el('span','b-dash','mm')),row('縮放',cell('縮放百分比',now/full*100,v=>scale(v/100*full/now),1,10000),el('span','b-dash','%'),one?.kind==='image'?this.flag('等比例',!this.free,()=>{this.free=!this.free;this.render()}):null),row('座標',cell('X 座標',(left-zero.x)/MM,v=>move('x',v),-5000,5000),el('span','b-dash',','),cell('Y 座標',(zero.y-foot)/MM,v=>move('y',v),-5000,5000),el('span','b-dash','mm')));const line=one&&isOpenLine(one)?vectorNodes(one):undefined;
  if(one){ // Upwards is more, as on the ruler. A bent line has the angle from its first to its last end against the level.
   const [m,n]=line&&line.points.length>1?[line.points[0],line.points[line.points.length-1]].map(p=>transformPoint(one,p.x*one.width/100,p.y*one.height/100)):[],bent=!!m&&!!n&&Math.hypot(n.x-m.x,n.y-m.y)>.01,now=bent?Math.atan2(m!.y-n!.y,n!.x-m!.x)*180/Math.PI:-(one.rotation??0),wrap=(v:number)=>(v%360+360)%360,shown=+(bent?now:wrap(now)).toFixed(2)+0;
   g.append(row('角度',entry('角度',String(shown),v=>this.number(v,n=>{if(n!==undefined&&n!==shown)s.edit(d=>({...d,shapes:d.shapes.map(q=>q.id===one.id?{...q,rotation:wrap((q.rotation??0)+now-n)}:q)}));else this.render()}),true),el('span','b-dash','°')));
  }
  if(one&&line&&!line.cubic&&line.points.length===2){ // A straight line is its length and its angle; the first end stays.
   const [a,e]=line.points.map(p=>transformPoint(one,p.x*one.width/100,p.y*one.height/100)) as [{x:number;y:number},{x:number;y:number}],l=Math.hypot(e.x-a.x,e.y-a.y),turn=Math.atan2(a.y-e.y,e.x-a.x),flat=Math.abs(a.y-e.y)<.01||Math.abs(a.x-e.x)<.01,/* A slanted line has no whole length: one decimal says enough. */slant=(v:number)=>+v.toFixed(flat?2:1),to=(length:number,angle:number)=>s.edit(d=>dragVectorNode(d,one.id,1,{x:a.x+length*Math.cos(angle),y:a.y-length*Math.sin(angle)}));
   g.querySelectorAll(':scope>*').forEach((r,i)=>{if(i!==2)r.remove()});g.prepend(row('長度',cell('長度',slant(l/MM),v=>to(v*MM,turn),.5,5000),el('span','b-dash','mm')),row('角度',cell('角度',slant(turn*180/Math.PI)+0,v=>to(l,v*Math.PI/180),-360,360),el('span','b-dash','°')));
   if(one.locked)g.querySelectorAll('input').forEach(i=>{i.disabled=true});return {key:'size',name:'長度與位置',note:`${+(l/MM).toFixed(1)} mm`,rows:[g]};
  }
  if(shapes.some(q=>q.locked))g.querySelectorAll('input').forEach(i=>{i.disabled=true});return {key:'size',name:'大小與位置',note:`${+(w/MM).toFixed(1)} × ${+(h/MM).toFixed(1)} mm`,rows:[g]};
 }
 /** The selection in rows and columns, and another part in the place of this one. */
 private repeat(ids:readonly string[]):HTMLElement[]{
  const s=this.store,a=this.array;
  if(a){
   const cell=(name:string,k:keyof typeof a,lo:number,hi:number,whole=false)=>{const u=whole?1:MM,i=entry(name,String(+(a[k]/u).toFixed(2)),v=>this.number(v,n=>{if(n!==undefined)a[k]=whole?Math.round(n):n*u;this.render()},lo,hi),true);i.dataset.narrow='';return i};
   const make=act('建立',()=>{if(a.columns*a.rows<2||a.columns*a.rows>100){this.host.report('總共要 2 到 100 個');return}let made:string[]=[];if(s.edit(d=>{const r=duplicateSelectionArray(d,ids,s.id,a.rows,a.columns,a.gapX,a.gapY);made=r.ids;return r.drawing})){this.array=null;s.pick([...ids,...made])}},'b-primary');
   return [el('div','b-group',el('p','b-opt-head','複製成陣列'),row('欄 × 列',cell('欄數','columns',1,100,true),el('span','b-dash','×'),cell('列數','rows',1,100,true)),row('間距',cell('左右間距','gapX',0,2500),el('span','b-dash','×'),cell('上下間距','gapY',0,2500),el('span','b-dash','mm'))),el('div','b-actions',make,act('取消',()=>{this.array=null;this.render()}))];
  }
  const what=this.swapName,swap=what?deed('swap',what,()=>this.swap(swap!)):undefined;
  return [deeds(...parallelSides(s.drawing,s.chosen).map(q=>deed('flow','並聯'+q.name,()=>this.canvas.parallel(q.port,q.ids))),swap,deed('array','複製成陣列',()=>{this.array={columns:2,rows:1,gapX:10*MM,gapY:10*MM};this.render()}))];
 }
 private get chosen(){return this.store.drawing.shapes.filter(q=>this.store.chosen.has(q.id))}
 /** What another thing in the place of the chosen ones is called, if there can be one. */
 get swapName():string{const all=this.chosen;return !all.length||all.some(q=>q.groupId)?'':all.every(canReshape)?'換成別的形狀':all.every(q=>!q.locked&&!q.ports&&!q.glyph&&!q.rings&&shapePorts(q).length&&q.kind!=='node')?'換成別的元件':''}
 /** Only parts that keep every wire are offered, those of the same subject first. */
 swap(from:HTMLElement){
  const s=this.store,all=this.chosen,ids=all.map(q=>q.id),figures=all.every(canReshape),own=spec(all[0].kind).group,fits=figures?OTHER_SHAPES.filter(k=>all.some(q=>q.kind!==k)):offered.filter(k=>k!=='node'&&spec(k).ports.length&&all.some(q=>q.kind!==k)&&all.every(q=>q.kind===k||portsAfterSwap(s.drawing,q.id,k))),box=el('div','b-picker bd-swap'),list=el('div','bd-parts');box.setAttribute('role','dialog');box.setAttribute('aria-label',this.swapName);
  const find=el('input','b-input');find.type='search';find.placeholder='找元件';find.setAttribute('aria-label','找元件');
  const draw=()=>{const q=find.value.trim(),seen=q?findSymbols(q).filter(k=>fits.includes(k)):[...fits.filter(k=>spec(k).group===own),...fits.filter(k=>spec(k).group!==own)];refill(list,...seen.map(k=>partButton(k,()=>{closePopover();s.edit(d=>figures?reshape(d,ids,k):all.reduce((n,q)=>q.kind===k?n:swapPart(n,q.id,k),d),ids)})));if(!seen.length)list.append(el('p','b-note',q?'找不到接點相容的元件':'沒有接點相容的元件'))};
  find.oninput=draw;draw();box.append(...(figures?[]:[find]),list);openPopover(from,box,'.bd-part',()=>figures?list.querySelector('button'):find,true);
 }
 private numbers(one:Shape):HTMLElement[]{
  const s=this.store,c=spec(one.kind),p=one.params??{},set=(v:Partial<PartParams>)=>s.edit(d=>setParams(d,[one.id],v)),out:HTMLElement[]=[];if(!c.ports.length&&one.kind!=='block'||one.kind==='node'||one.glyph||one.rings)return this.link(one);
  const cell=(name:string,label:string,unit:string,key:'gainDb'|'nfDb'|'oip3Dbm'|'freqGHz'|'powerDbm',sign=1,lo=-300,hi=300)=>{const v=p[key],e=entry(label,v===undefined?'':show(v*sign,7),t=>this.number(t,n=>set({[key]:n===undefined?undefined:n*sign+0,...(key==='gainDb'?{fileId:undefined,atGHz:undefined}:{})}),lo,hi),true);e.placeholder='未填';out.push(row(name,e,el('span','b-dash',unit)))};
  const loss=isPassive(one),element=['resistor','capacitor','inductor','tfr','shuntc','shuntr','mim','spiral','spiral3','choke','varactor'].includes(one.kind),origin=['source','vco','pll','crystal','acsource','rfport'].includes(one.kind);
  if(element){const e=entry('數值',p.value??'',v=>set({value:v||undefined}));e.placeholder='例如 50 Ω、2 pF';out.push(row('數值',e))}
  if(isStage(one)&&!element&&!origin)if(loss)cell('損耗','損耗','dB','gainDb',-1,-300,300);else{cell('增益','增益','dB','gainDb');cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(isStage(one)&&!element&&!origin)out.push(...this.measured(one));
  if(['mixer','iq','switch','limiter'].includes(one.kind)){cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(origin||['antenna','array'].includes(one.kind))cell('功率','功率','dBm','powerDbm');
  if(origin||c.group==='濾波器'||['mixer','multiplier','divider','tline','quarter'].includes(one.kind))cell('頻率','頻率','GHz','freqGHz',1,0,10000);
  if(!element){const e=entry('備註','' +(p.value??''),v=>set({value:v||undefined}));e.placeholder='型號、數值';out.push(row('備註',e))}
  if(Object.keys(p).some(k=>k!=='hidden'))out.push(row('圖上',this.flag('顯示數值',!p.hidden,()=>set({hidden:p.hidden?undefined:true}))));
  return [...out,...this.link(one)];
 }
 /** The gain of a part can come from its measured file. All such parts of a drawing are read at one frequency. */
 private measured(one:Shape):HTMLElement[]{
  const s=this.store,id=one.params?.fileId,all=this.host.sources(),now=all.find(q=>q.id===id),name=one.label.replace(/\s+/g,' ').trim()||spec(one.kind).name;if(!all.length&&!id)return [];
  const pick=(to:string)=>{
   if(!to){s.edit(d=>setParams(d,[one.id],{fileId:undefined,atGHz:undefined,gainDb:undefined}));return}
   const f=this.host.parsed(to)!.net!.freqHz,ghz=s.drawing.shapes.find(q=>q.id!==one.id&&q.params?.fileId)?.params?.atGHz??one.params?.atGHz??f.at(f.length>>1)!/1e9;this.gains([{id:one.id,name,fileId:to}],ghz)};
  const b=act(now?shortName(now):id?'檔案已刪除':'選檔案',()=>openPicker(this.host,b,'實測檔',()=>all.flatMap(q=>{const n=this.host.parsed(q.id)?.net;return n?[{id:q.id,name:q.alias??q.name,net:n,best:false,reason:n.ports===2?undefined:'需要二埠檔',info:[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]}]:[]}),id??'',pick),'b-link bd-file','實測檔');b.title=now?.name??'';return [row('實測檔',b)];
 }
 private gains(parts:Parameters<typeof readGains>[1],ghz:number){try{const next=readGains(this.store.drawing,parts,ghz,id=>this.host.parsed(id)?.net);this.store.edit(()=>next)}catch(e){this.host.report((e as Error).message);this.render()}}
 private link(one:Shape):HTMLElement[]{
  const plots=this.host.plots(),id=one.plotId,gone=id!==undefined&&!plots.some(p=>p.id===id);if(id===undefined&&(!plots.length||one.kind==='annotation'||one.kind==='node'))return [];
  const open=act('打開',()=>this.on.chart(id!));open.disabled=id===undefined||gone;return [row('量測圖',choice('量測圖',[['','無'],...plots.map(p=>[p.id,p.title||'未命名'] as const),...(gone?[[id,'曲線圖已刪除'] as const]:[])],id??'',v=>this.store.edit(d=>linkPlot(d,[one.id],v||undefined))),id!==undefined?open:null)];
 }
 /** How many ports each side has. Only the side that is changed is spaced anew. */
 private ports(one:Shape):HTMLElement[]{
  const now=shapePorts(one),SIDES={left:['左','in'],right:['右','out'],top:['上','top'],bottom:['下','bottom']} as const,sideOf=(p:{x:number;y:number})=>p.x===0?'left':p.x===1?'right':p.y===0?'top':'bottom';
  const set=(side:keyof typeof SIDES,n:number)=>{const old=now.filter(p=>sideOf(p)===side),others=now.filter(p=>sideOf(p)!==side),seen=new Set(others.map(p=>p.id)),name=SIDES[side][1];
   const made=Array.from({length:n},(_,i)=>{const base=old[i]?.id??(n===1?name:name+(i+1)),t=(i+1)/(n+1);let id=base,k=2;while(seen.has(id))id=base+'_'+k++;seen.add(id);return {id,x:side==='left'?0:side==='right'?1:t,y:side==='top'?0:side==='bottom'?1:t}});
   const list=[...others,...made],order=Object.keys(SIDES);list.sort((a,b)=>order.indexOf(sideOf(a))-order.indexOf(sideOf(b)));if(!this.store.edit(d=>setCustomPorts(d,one.id,list)))this.render()};
  const cell=(side:keyof typeof SIDES)=>[el('span','b-dash',SIDES[side][0]),amount(SIDES[side][0]+'邊接點',now.filter(p=>sideOf(p)===side).length,0,16,v=>set(side,Math.round(v)),this.refuse)];
  return [row('左右',...cell('left'),...cell('right')),row('上下',...cell('top'),...cell('bottom'))];
 }
 private look(shapes:readonly Shape[],ids:readonly string[]):HTMLElement[]{
  const s=this.store,first=()=>s.drawing.shapes.find(q=>q.id===ids[0])??shapes[0],now=():ShapeStyle=>({...defaultStyle,...first().style}),set=(v:Partial<ShapeStyle>)=>s.edit(d=>styleShapes(d,ids,v)),/* Wires chosen together with the parts take their lines, too. */ink=(v:{stroke?:string;strokeWidth?:number;lineType?:LineType;cap?:LineCap})=>s.edit(d=>s.wires.reduce((n,w)=>styleWire(n,w.id,v),styleShapes(d,ids,v))),text=shapes.every(q=>q.kind==='annotation'),out:HTMLElement[]=[];
  if(!text&&!shapes.every(q=>q.kind==='image')){const free=shapes.every(q=>{const v=vectorNodes(q);return v&&!v.closed});
   out.push(row('線條',this.line(()=>{const q=now();return {...q,cap:free?q.cap??(q.startHead||q.endHead?'flat':'round'):undefined,start:free?q.startHead:undefined,end:free?q.endHead:undefined}},ink,free?(k,v)=>set({[k==='start'?'startHead':'endHead']:v} as Partial<ShapeStyle>):undefined)));
   out.push(row('填色',styleButton('填色樣式',()=>{const f=now().fill;return [swatch(f==='none'?undefined:f),el('span','b-face-note',f==='none'?'不填色':'')]},again=>{const f=now().fill;return [row('填色',this.flag('無',f==='none',()=>{set({fill:f==='none'?'#ffffff':'none'});again()},'不填色'),this.color('填色',f==='none'?'#ffffff':f,v=>{set({fill:v});again()}))]})))}
  if(!shapes.every(q=>q.kind==='image'))out.push(row('文字',styleButton('文字樣式',()=>{const q=now(),t=el('span','b-face-text','Aa 字');t.style.cssText=`font-family:${q.fontFamily?drawingFontStack(q.fontFamily):''};font-weight:${q.bold?700:400};font-style:${q.italic?'italic':'normal'};color:${q.textColor}`;return [t,el('span','b-face-note',String(q.fontSize))]},again=>{
   const q=now(),font=q.fontFamily,known=fontOptions.some(([k])=>k===font),put=(v:Partial<ShapeStyle>)=>{set(v);again()};
   return [row('字體',choice<DrawingFont|''>('字體',[...(known?[]:[[font??'','預設'] as const]),...fontOptions],font??'',v=>{if(isDrawingFont(v)&&drawingFontStack(v))put({fontFamily:v})})),row('大小',amount('字級',q.fontSize,4,200,v=>put({fontSize:v}),this.refuse)),
    row('字樣',this.flag('B',!!q.bold,()=>put({bold:q.bold?undefined:true} as Partial<ShapeStyle>),'粗體'),this.flag('I',!!q.italic,()=>put({italic:q.italic?undefined:true} as Partial<ShapeStyle>),'斜體'),this.color('字色',q.textColor,v=>put({textColor:v}))),row('對齊',pictures('文字對齊',SIDES_OF,q.textAlign??'center',v=>put({textAlign:v})))]})));
  return [...out,opacityRow('',now().opacity,v=>set({opacity:v}),this.refuse,MOST_CLEAR)];
 }
 /** Colour, thickness and pattern of a line and, where it has ends, its arrowheads. */
 private line(now:()=>{stroke:string;strokeWidth:number;lineType:LineType;start?:ArrowHead;end?:ArrowHead;cap?:LineCap},set:(v:{stroke?:string;strokeWidth?:number;lineType?:LineType;cap?:LineCap})=>void,head?:(end:'start'|'end',v:ArrowHead|undefined)=>void):HTMLButtonElement{
  const b=styleButton('線條樣式',()=>{const q=now(),w=Math.min(4,q.strokeWidth),y=8,a={x:4,y},z={x:92,y},ink=q.stroke;
   return [drawing(96,16,`<path d="M${q.start?a.x+headInset(q.start,w):a.x} ${y}H${q.end?z.x-headInset(q.end,w):z.x}" stroke="${ink}" stroke-width="${w}"${dashes(q.lineType,w)} fill="none"/>${q.start?headMarkup(q.start,a,z,ink,w):''}${q.end?headMarkup(q.end,z,a,ink,w):''}`)]},again=>{
   const q=now(),end=(name:string,k:'start'|'end')=>{const h=q[k];return row(name,choice(name+'箭頭',[['','無'],...HEAD_NAMES],h?.kind??'',v=>{head!(k,v?{kind:v as HeadKind,size:h?.size??1}:undefined);again()}),h?amount(name+'大小',h.size*100,25,600,v=>{head!(k,{...h,size:Number((v/100).toFixed(4))});again()},this.refuse,'%'):null)};
   return [row('顏色',this.color('線條顏色',q.stroke,stroke=>{set({stroke});again()})),row('粗細',amount('線寬',q.strokeWidth,.25,20,strokeWidth=>{set({strokeWidth});again()},this.refuse)),row('線型',choice('線型',LINES,q.lineType,lineType=>{set({lineType});again()})),...(q.cap&&!(q.start&&q.end)?[row('線端',pictures('線端',CAP_PICTURES,q.cap,cap=>{set({cap});again()}))]:[]),...(head?[end('起點','start'),end('終點','end')]:[])]});
  b.classList.add('wide');return b;
 }
 /** Smaller letters below or above: marks what is selected in the text, or the last letter. */
 /** Where the name stands. Dragged names say so. */
 private place(one:Shape):HTMLElement[]{
  if(one.kind==='annotation'||one.kind==='node'||!one.label&&!one.params)return [];const names={below:'下方',above:'上方',left:'左邊',right:'右邊',inside:'中間'},moved=!!(one.caption?.dx||one.caption?.dy);
  return [row('位置',choice('名稱位置',[['','自動'],...CAPTION_SIDES.map(k=>[k,names[k]] as const),...(moved?[['moved','自己擺的'] as const]:[])],moved?'moved':one.caption?.side??'',v=>{if(v!=='moved')this.store.edit(d=>placeCaption(d,[one.id],v?{side:v as typeof CAPTION_SIDES[number]}:undefined))}))];
 }
 // ---- chosen wire
 private wire(all:readonly Connector[]):HTMLElement[]{
  const s=this.store,w=all[0]!,ids=new Set(all.map(c=>c.id)),now=()=>s.drawing.connectors.find(c=>c.id===w.id)?.style??defaultWireStyle,q=now(),set=(v:Partial<WireStyle>)=>s.edit(d=>all.reduce((n,c)=>styleWire(n,c.id,v),d)),text=entry('線上的文字',w.label??'',v=>s.edit(d=>labelWire(d,w.id,v)));text.placeholder='例如 2.4 GHz、−10 dBm';
  const lay=(path:WirePath|'')=>s.edit(d=>({...d,connectors:d.connectors.map(c=>ids.has(c.id)?layWire(d,c,path):c)})),auto=deed('route','重新走線',()=>lay(w.path??''));
  return [all.length>1?null:row('文字',text),row('種類',pictures('種類',KIND_PICTURES,w.cable??'',k=>s.edit(d=>tidyLines({...d,connectors:d.connectors.map(c=>ids.has(c.id)?asCable(c,k,WIRE_STYLE):c)})))),row(w.cable?'外觀':'線條',this.line(()=>{const c=now();return {...c,cap:w.cable?undefined:c.cap??'flat',start:c.startArrow?c.startHead??PLAIN_HEAD:undefined,end:c.endArrow?c.endHead??PLAIN_HEAD:undefined}},set,w.cable?undefined:(k,v)=>set((k==='start'?{startArrow:!!v,startHead:v}:{endArrow:!!v,endHead:v}) as Partial<WireStyle>))),opacityRow('',q.opacity,v=>set({opacity:v}),this.refuse,MOST_CLEAR),
   row('走法',pictures('走法',WAY_PICTURES,w.path??'',lay)),...(w.path?[]:[row('轉角',pictures('轉角',CORNER_PICTURES,q.cornerRadius?'round':'',v=>set({cornerRadius:v?WIRE_STYLE.cornerRadius:undefined})),q.cornerRadius?amount('轉角半徑',+(q.cornerRadius/MM).toFixed(1),0,100,v=>set({cornerRadius:+(v*MM).toFixed(3)}),this.refuse,'mm'):null)]),deeds(auto)].filter(q=>q!==null);
 }
 // ---- nothing chosen
 private page():HTMLElement[]{
  const s=this.store,o=this.out,q=o.sheet,out:HTMLElement[]=[];
  const list:Section[]=[],layers=layerSummary(s.drawing),chain=this.chain([]),[paper,grid,wires]=this.paper();list.push(paper,this.behind(),grid,wires);
  if(layers.length>1)list.push(this.layers());if(chain)list.push(chain);
  const file=outputRows(this.host,o,s.pages.length,()=>this.on.changed());
  if(file.length)list.push({key:'file',name:'輸出',note:q.format==='vsdx'?'':q.widthMm?`寬 ${q.widthMm} mm`:'原大小',rows:file});out.push(this.groups('page',list));
  out.push(deeds(deed('copy','複製圖片',()=>void o.copy()),deed('imp','匯入 Visio 檔',()=>this.on.importFile()),layers.length>1?null:deed('layers','加圖層',()=>this.addLayer())));return out;
 }
 /** Paper, colour and grid belong to the page and travel with it; sizes are in millimetres. */
 private paper():[Section,Section,Section]{
  const s=this.store,p=s.drawing.page,size=paperOf(p),c=this.canvas,g=c.net,set=(v:Parameters<typeof setPage>[1])=>s.edit(d=>setPage(d,v)),mm=(v:number)=>+(v/MM).toFixed(v>=100*MM?1:2),known=PAPERS.find(([,,w,h])=>Math.abs(w-size.width/MM)<.6&&Math.abs(h-size.height/MM)<.6)?.[0]??'';
  const paper=(w:number,h:number)=>s.edit(d=>resizePaper(d,w,h));
  const cell=(name:string,value:number,put:(px:number)=>void,lo:number,hi:number)=>{const i=entry(name,String(mm(value)),v=>this.number(v,n=>{if(n===undefined)this.render();else put(+(n*MM).toFixed(3))},lo,hi),true);i.dataset.narrow='';return i};
  /** Left empty, the distance follows the ruler and the zoom. */
  const free=(name:string,value:number|undefined,put:(px:number|undefined)=>void,lo:number,hi:number)=>{const i=entry(name,value===undefined?'':String(mm(value)),v=>this.number(v,n=>put(n===undefined?undefined:+(n*MM).toFixed(3)),lo,hi),true);i.dataset.narrow='';i.placeholder='自動';return i};
  const picked=()=>{const b=selectionBounds(s.drawing,s.drawing.shapes.filter(q=>!q.hidden).map(q=>q.id));const by=g.auto?10*MM:g.gap;set({x:+(b.x%by).toFixed(3),y:+(b.y%by).toFixed(3)})};
  // The paper ends as far after the last shape as it starts before the first one.
  const fitPaper=()=>{const b=selectionBounds(s.drawing,s.drawing.shapes.filter(q=>!q.hidden).map(q=>q.id)),end=(from:number,length:number)=>+(Math.max(20,Math.ceil((from+length+Math.max(8*MM,Math.min(from,20*MM)))/MM))*MM).toFixed(3);paper(end(b.x,b.width),end(b.y,b.height))};
  return [{key:'page',name:'頁面',note:s.page.name,rows:[row('名稱',entry('頁面名稱',s.page.name,v=>s.renamePage(s.page.id,v))),row('紙張',choice('紙張',[...(known?[]:[['','自訂'] as const]),...PAPERS.map(([k,n])=>[k,n] as const)],known,v=>{const f=PAPERS.find(([k])=>k===v);if(f)paper(+(f[2]*MM).toFixed(3),+(f[3]*MM).toFixed(3))})),row('寬 × 高',cell('紙張寬',size.width,v=>paper(v,size.height),14,5000),el('span','b-dash','×'),cell('紙張高',size.height,v=>paper(size.width,v),14,5000)),s.drawing.shapes.some(q=>!q.hidden)?deeds(deed('fit','紙張貼合圖形',fitPaper)):null,row('底色',this.color('頁面底色',p?.color??'#ffffff',v=>set({color:v.toLowerCase()==='#ffffff'?undefined:v})))]},
   {key:'grid',name:'格線',note:c.grid?g.auto?'跟著尺標':mm(g.gap)+' mm':'不顯示',rows:[row('格線',pictures('格線',GRIDS,c.grid?p?.look??'line':'none',v=>{c.grid=v!=='none';if(c.grid&&(v==='dots')!==(p?.look==='dots'))set({look:v==='dots'?'dots':undefined});else{c.paint();this.render()}}),this.flag('靠齊',c.snap,()=>{c.snap=!c.snap;this.render()},'靠齊格線')),row('格距',free('格線間距',g.auto?undefined:g.gap,v=>set(v===undefined?{gap:v,snap:v}:{gap:v,snap:g.ownSnap}),.6,500),el('span','b-dash','mm')),row('移動',free('每次移動',g.ownSnap,v=>set({snap:v,...(g.auto?{gap:undefined}:{})}),.2,500),el('span','b-dash','mm')),row('起點',cell('格線起點 X',g.x,v=>set({x:v||undefined}),-20000,20000),cell('格線起點 Y',size.height-g.y,v=>set({y:v?+(size.height-v).toFixed(3):undefined}),-20000,20000)),s.drawing.shapes.some(q=>!q.hidden)?deeds(deed('grid','格線對齊圖形',picked)):null]},
   {key:'wires',name:'線的走法',note:WAYS.find(([k])=>k===(p?.wires??''))![1],rows:[row('走法',pictures('整頁連接線',WAY_PICTURES,p?.wires??'',v=>s.edit(d=>{const wires=v||undefined;return {...setPage(d,{wires}),connectors:d.connectors.map(c=>c.path===wires?c:layWire(d,c,v))}}))),row('轉角',pictures('整頁轉角',CORNER_PICTURES,s.drawing.connectors.some(c=>!c.cable&&!!c.style?.cornerRadius===!!p?.sharp)?'mixed' as '':p?.sharp?'':'round',v=>s.edit(d=>({...setPage(d,{sharp:v?undefined:true}),connectors:d.connectors.map(c=>{if(c.cable)return c;const {cornerRadius,...look}=c.style??defaultWireStyle;return {...c,style:v?{...look,cornerRadius:cornerRadius||WIRE_STYLE.cornerRadius}:look}})})))),row('接線',this.flag('自動接線',c.auto,()=>{c.setAuto(!c.auto);this.render()},'元件靠近接點或線時自動接上')),row('交叉線',this.flag('跳線',!p?.flat,()=>set({flat:p?.flat?undefined:true}),'交叉線畫跳線'))]}];
 }
 /** The page behind this one, and the words of its title block. */
 private behind():Section{
  const s=this.store,now=s.page,used=isBackground(s.pages,now.id),back=s.pages.find(p=>p.id===now.background),others=s.pages.filter(p=>p.id!==now.id&&(p.background===undefined)),title=titleValues((back??now).drawing),g:HTMLElement[]=[];
  if(used)g.push(row('背景',el('span','b-dash',`${s.pages.filter(p=>p.background===now.id).length} 頁共用`)));
  else if(others.length)g.push(row('背景',choice('背景頁',[['','無'],...others.map(p=>[p.id,p.name] as const)],now.background??'',v=>s.setBackground(v||undefined)),back?act('編輯',()=>s.open(back.id),'b-link b-accent'):null));
  if(title&&(back||used))for(const [f,name] of TITLE_FIELDS)if(title[f]!==undefined){const own=title[f]!==PAGE_WORDS[0],i=entry(name,own?title[f]:'',v=>s.writeTitle(f,f==='title'&&!v.trim()?PAGE_WORDS[0]:v));if(f==='title')i.placeholder='用頁面名稱';g.push(row(name,i))}
  if(!back&&!used)g.push(deeds(deed('form','加標題欄',()=>s.addTitleBlock())));return {key:'back',name:'標題欄與背景',note:used?'':back?.name??'無',rows:g};
 }
 private addLayer(){const s=this.store,used=new Set(layerSummary(s.drawing).map(l=>l.name));let n=2;while(used.has('圖層 '+n))n++;s.edit(d=>createLayer(d,'圖層 '+n))}
 private layers():Section{
  const s=this.store;return {key:'layers',name:'圖層',note:layerSummary(s.drawing).length+' 個',rows:[...layerSummary(s.drawing).map(l=>{
   const fixed=l.name===DEFAULT_LAYER,name=fixed?el('span','','預設圖層'):entry('圖層名稱 '+l.name,l.name,v=>s.edit(d=>renameLayer(d,l.name,v.trim()))),see=this.flag('顯示',l.count===0||l.visible>0,()=>s.edit(d=>setLayerVisibility(d,l.name,!l.visible)),layerLabel(l.name)+' 顯示'),lock=this.flag('鎖定',l.count>0&&l.locked===l.count,()=>s.edit(d=>setLayerLocked(d,l.name,l.locked!==l.count)),layerLabel(l.name)+' 鎖定');see.disabled=lock.disabled=!l.count;
   return el('div','b-row bd-layer',name,el('div','b-cell',see,lock,!fixed&&!l.count?iconAct('close','刪除'+l.name,()=>s.edit(d=>removeEmptyLayer(d,l.name))):null));
  }),deeds(deed('layers','加圖層',()=>this.addLayer()))]};
 }
 /** Total gain and noise of the drawn chain, as far as the drawing says them. */
 private chain(ids:readonly string[]):Section|null{
  const s=this.store,r=chainResult(s.drawing,ids);if(!r||r.chain.parts.length<2||!r.chain.parts.some(p=>s.drawing.shapes.find(q=>q.id===p.id)?.params))return null;
  const g=el('div','bd-chain',row('總增益',el('b','',r.gainDb===undefined?'—':fixed(r.gainDb)+' dB')),row('總雜訊',el('b','',r.nfDb===undefined?'—':fixed(r.nfDb,2)+' dB')));
  if(r.iip3Dbm!==undefined)g.append(row('IIP3',el('b','',fixed(r.iip3Dbm)+' dBm')));
  const read=r.chain.parts.flatMap(p=>{const q=s.drawing.shapes.find(q=>q.id===p.id)?.params;return q?.fileId?[{id:p.id,name:p.name,fileId:q.fileId,at:q.atGHz}]:[]});
  if(read.length){const one=same(read.map(p=>p.at)),e=entry('量測檔的頻率',one===undefined?'':show(one,7),v=>{const f=number(v);if(f>=0)this.gains(read,f);else this.render()},true);e.placeholder='各不相同';g.append(row('頻率',e,el('span','b-dash','GHz')))}
  if(r.missing.length)g.append(el('p','b-note bd-missing',`還缺 ${[...new Set(r.missing)].slice(0,3).join('、')}${new Set(r.missing).size>3?' 等':''} 的${r.gainDb===undefined?'增益或損耗':'雜訊指數'}`));
  const left=[...new Set(r.chain.others)];if(left.length)g.append(el('p','b-note',`不在這條路上，沒有算：${left.slice(0,3).join('、')}${left.length>3?` 等 ${left.length} 個`:''}`));
  const head=r.chain.inputDbm,level=entry('輸入功率',head===undefined?this.input:show(head,6),v=>{this.input=v},true),mark=deed('text','標在線上',()=>{const v=level.value;if(Number.isNaN(typedNumber(v))){this.host.report('請先填輸入功率');level.focus();return}this.input=v;s.edit(d=>writeLevels(d,r.chain,Number(v)))});level.placeholder='未填';level.readOnly=head!==undefined;mark.disabled=r.gainDb===undefined;
  g.append(row('輸入功率',level,el('span','b-dash','dBm')),deeds(mark,...(this.on.budget?[deed('sum','打開系統增益與雜訊',()=>this.on.budget?.(r))]:[])));return {key:'chain',name:'訊號鏈',note:r.gainDb===undefined?'':fixed(r.gainDb)+' dB',rows:[g]};
 }
}
