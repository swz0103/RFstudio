import {assignLayer,createLayer,duplicateSelectionArray,portsAfterSwap,removeEmptyLayer,renameLayer,swapPart,drawingFontStack,isDrawingFont,DEFAULT_LAYER,layerSummary,linkPlot,setCustomPorts,setGeometry,setLayerLocked,setLayerVisibility,setLocked,setParams,styleShapes,styleWire,labelWire,renameShape,shapePorts,defaultStyle,defaultWireStyle,type DrawingFont,type PartParams,type Shape,type ShapeStyle,type WireStyle} from '../../../packages/rf-visio/drawing';
import {alignShapes,arrangeSignalFlow,distributeShapes,matchShapeSize,type Alignment} from '../../../packages/rf-visio/arrange';
import {isPassive,isStage} from '../../../packages/rf-visio/chain';
import {smartBends} from '../../../packages/rf-visio/smart-route';
import {catalog,findSymbols,spec,type SymbolKind} from '../../../packages/rf-visio/symbols';
import {fontOptions} from '../../../packages/model/fonts';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {closePopover,openPopover} from '../popover';
import {fixed,show} from '../rf/frame';
import {chainResult,writeLevels,type ChainResult} from './chain';
import type {DiagramOutput} from './output';
import {partButton} from './parts';
import type {DiagramStore} from './store';
import type {DiagramCanvas} from './canvas';
const LINES=[['solid','實線'],['dash','虛線'],['dot','點線']] as const;
const ALIGN:readonly (readonly [Alignment,string,string])[]=[['left','靠左對齊','M4 3v18M8 7h12M8 16h7'],['center','左右置中','M12 3v18M5 7h14M8 16h8'],['right','靠右對齊','M20 3v18M4 7h12M9 16h7'],['top','靠上對齊','M3 4h18M7 8v12M16 8v7'],['middle','上下置中','M3 12h18M7 5v14M16 8v8'],['bottom','靠下對齊','M3 20h18M7 4v12M16 9v7']];
const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
const layerLabel=(name:string)=>name===DEFAULT_LAYER?'預設圖層':name;
const same=<T,>(v:readonly T[]):T|undefined=>v.every(x=>x===v[0])?v[0]:undefined;
export interface PropsEvents{close():void;chart(id:string):void;budget(r:ChainResult):void;importFile():void}
/** Everything about what is chosen; with nothing chosen, about the page and the file it becomes. */
export class DiagramProps{
 readonly root=el('div','b-props');private input='';private array:{columns:number;rows:number;gapX:number;gapY:number}|null=null;
 constructor(private readonly host:BenchHost,private readonly store:DiagramStore,private readonly canvas:DiagramCanvas,private readonly out:DiagramOutput,private readonly on:PropsEvents){}
 private number(text:string,done:(v:number|undefined)=>void,lo=-Infinity,hi=Infinity){const t=text.trim().replace('−','-');if(!t){done(undefined);return}const v=Number(t);if(!Number.isFinite(v)||v<lo||v>hi){this.host.report(Number.isFinite(v)?`要在 ${lo} 到 ${hi} 之間`:'請輸入數字');this.render();return}done(v)}
 focusText(){this.root.querySelector<HTMLElement>('textarea')?.focus()}
 render(){
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0,s=this.store,shapes=s.drawing.shapes.filter(q=>s.chosen.has(q.id)),wire=s.connector;
  const title=wire?'連線':shapes.length===1?spec(shapes[0].kind).name:shapes.length?`${shapes.length} 個元件`:'這一頁',body=el('div','b-props-body',...(wire?this.wire():shapes.length?this.parts(shapes):this.page()));
  const size=this.out.size(s.page),f=this.out.sheet.format.toUpperCase();
  refill(this.root,el('div','b-props-head',el('b','bd-title',title),iconAct('close','收合樣式',this.on.close)),body,el('div','b-props-out',act('輸出 '+f,()=>void this.out.write(),'b-primary'),el('span','b-note',size?`${size.widthMm} × ${Math.round(size.heightMm)} mm`:'')));
  body.scrollTop=scroll;if(active)this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(active)}"]`)?.focus();
 }
 private color(label:string,value:string,set:(v:string)=>void){const c=el('input','b-color');c.type='color';c.value=/^#[0-9a-f]{6}$/i.test(value)?value:'#ffffff';c.setAttribute('aria-label',label);c.onchange=()=>set(c.value);return c}
 private flag(text:string,on:boolean,run:()=>void,label?:string){const b=act(text,run,'b-flag',label);b.setAttribute('aria-pressed',String(on));return b}
 private write(label:string,value:string,set:(v:string)=>void){const t=el('textarea','b-input bd-text');t.setAttribute('aria-label',label);t.value=value;t.rows=Math.min(4,value.split('\n').length);let last=value;t.onblur=()=>{if(t.value===last)return;last=t.value;set(t.value)};t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();t.blur()}else if(e.key==='Escape'){t.value=last;t.blur()}};return t}
 // ---- chosen parts
 private parts(shapes:readonly Shape[]):HTMLElement[]{
  const s=this.store,one=shapes.length===1?shapes[0]:undefined,ids=shapes.map(q=>q.id),out:HTMLElement[]=[];
  if(one){const g=el('div','b-group',row('文字',this.write('文字',one.label,v=>s.edit(d=>renameShape(d,one.id,v)))));g.append(...this.numbers(one));out.push(g)}
  else{
   const tools=ALIGN.map(([m,t,p])=>iconAct(p,t,()=>s.edit(d=>alignShapes(d,ids,m)))),even=[iconAct('M4 3v18M20 3v18M9 8h6v8H9z','左右等距',()=>s.edit(d=>distributeShapes(d,ids,'horizontal'))),iconAct('M3 4h18M3 20h18M8 9v6h8V9z','上下等距',()=>s.edit(d=>distributeShapes(d,ids,'vertical')))];for(const b of even)b.disabled=shapes.length<3;const same=[iconAct('M3 6h18v5H3zM3 14h18v5H3zM3 3v18M21 3v18','同寬',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'width'))),iconAct('M6 3v18h5V3zM14 3v18h5V3zM3 3h18M3 21h18','同高',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'height')))];
   out.push(el('div','bd-aligns',...tools,...even,...same));
   if(s.drawing.connectors.some(w=>s.chosen.has(w.from.shapeId)&&s.chosen.has(w.to.shapeId)))out.push(act('依訊號流向排整齊',()=>s.edit(d=>arrangeSignalFlow(d,ids)),'b-link b-blue'));
  }
  const chain=shapes.some(q=>shapePorts(q).length)?this.chain(ids):null;if(chain)out.push(chain);
  out.push(this.look(shapes,ids));
  if(one){const g=el('div','b-group'),size=(k:'width'|'height',t:string)=>{const i=entry(t,show(one[k],5),v=>this.number(v,n=>{if(n)s.edit(d=>setGeometry(d,one.id,{[k]:n},one.kind==='image'));else this.render()},4,20000),true);i.dataset.narrow='';return i};
   g.append(row('大小',size('width','寬'),el('span','b-dash','×'),size('height','高')),row('角度',entry('角度',show(one.rotation??0,5),v=>this.number(v,n=>s.edit(d=>({...d,shapes:d.shapes.map(q=>q.id===one.id?{...q,rotation:((n??0)%360+360)%360}:q)}))),true)));
   if(one.kind==='block'&&!one.glyph&&!one.rings)g.append(...this.ports(one));
   out.push(g)}
  const layers=layerSummary(s.drawing);if(layers.length>1)out.push(el('div','b-group',row('圖層',choice('圖層',[...(same(shapes.map(q=>q.layer??DEFAULT_LAYER))===undefined?[['','混合'] as const]:[]),...layers.map(l=>[l.name,layerLabel(l.name)] as const)],same(shapes.map(q=>q.layer??DEFAULT_LAYER))??'',v=>{if(v)s.edit(d=>assignLayer(d,ids,v))}))));
  out.push(...this.repeat(ids,one));
  if(shapes.some(q=>q.locked))out.push(el('div','b-actions',act('解除鎖定',()=>s.edit(d=>setLocked(d,ids,false)))));
  return out;
 }
 /** The selection in rows and columns, and another part in the place of this one. */
 private repeat(ids:readonly string[],one:Shape|undefined):HTMLElement[]{
  const s=this.store,a=this.array;
  if(a){
   const cell=(name:string,k:keyof typeof a,lo:number,hi:number,whole=false)=>{const i=entry(name,String(a[k]),v=>this.number(v,n=>{if(n!==undefined)a[k]=whole?Math.round(n):n;this.render()},lo,hi),true);i.dataset.narrow='';return i};
   const make=act('建立',()=>{if(a.columns*a.rows<2||a.columns*a.rows>100){this.host.report('總共要 2 到 100 個');return}let made:string[]=[];if(s.edit(d=>{const r=duplicateSelectionArray(d,ids,s.id,a.rows,a.columns,a.gapX,a.gapY);made=r.ids;return r.drawing})){this.array=null;s.pick([...ids,...made])}},'b-primary');
   return [el('div','b-group',el('p','b-opt-head','複製成陣列'),row('欄 × 列',cell('欄數','columns',1,100,true),el('span','b-dash','×'),cell('列數','rows',1,100,true)),row('間距',cell('左右間距','gapX',0,10000),el('span','b-dash','×'),cell('上下間距','gapY',0,10000))),el('div','b-actions',make,act('取消',()=>{this.array=null;this.render()}))];
  }
  const swap=one&&!one.locked&&!one.ports&&!one.glyph&&!one.rings&&shapePorts(one).length&&one.kind!=='node'?act('換成別的元件',()=>this.swap(swap!,one)):undefined;
  return [el('div','b-actions',swap,act('複製成陣列',()=>{this.array={columns:2,rows:1,gapX:40,gapY:40};this.render()}))];
 }
 /** Only parts that keep every wire are offered, those of the same subject first. */
 private swap(from:HTMLElement,one:Shape){
  const s=this.store,own=spec(one.kind).group,fits=(Object.keys(catalog) as SymbolKind[]).filter(k=>k!==one.kind&&k!=='node'&&spec(k).ports.length&&portsAfterSwap(s.drawing,one.id,k)),box=el('div','b-picker bd-swap'),list=el('div','bd-parts');box.setAttribute('role','dialog');box.setAttribute('aria-label','換成別的元件');
  const find=el('input','b-input');find.type='search';find.placeholder='找元件';find.setAttribute('aria-label','找元件');
  const draw=()=>{const q=find.value.trim(),seen=q?findSymbols(q).filter(k=>fits.includes(k)):[...fits.filter(k=>spec(k).group===own),...fits.filter(k=>spec(k).group!==own)];refill(list,...seen.map(k=>partButton(k,()=>{closePopover();s.edit(d=>swapPart(d,one.id,k),[one.id])})));if(!seen.length)list.append(el('p','b-note',q?'找不到接點相容的元件':'沒有接點相容的元件'))};
  find.oninput=draw;draw();box.append(find,list);openPopover(from,box,'.bd-part',()=>find,true);
 }
 private numbers(one:Shape):HTMLElement[]{
  const s=this.store,c=spec(one.kind),p=one.params??{},set=(v:Partial<PartParams>)=>s.edit(d=>setParams(d,[one.id],v)),out:HTMLElement[]=[];if(!c.ports.length&&one.kind!=='block'||one.kind==='node'||one.glyph||one.rings)return this.link(one);
  const cell=(name:string,label:string,unit:string,key:'gainDb'|'nfDb'|'oip3Dbm'|'freqGHz'|'powerDbm',sign=1,lo=-300,hi=300)=>{const v=p[key],e=entry(label,v===undefined?'':show(v*sign,7),t=>this.number(t,n=>set({[key]:n===undefined?undefined:n*sign+0}),lo,hi),true);e.placeholder='未填';out.push(row(name,e,el('span','b-dash',unit)))};
  const loss=isPassive(one),element=['resistor','capacitor','inductor','tfr','shuntc','shuntr','mim','spiral','spiral3','choke','varactor'].includes(one.kind),origin=['source','vco','pll','crystal','acsource','rfport'].includes(one.kind);
  if(element){const e=entry('數值',p.value??'',v=>set({value:v||undefined}));e.placeholder='例如 50 Ω、2 pF';out.push(row('數值',e))}
  if(isStage(one)&&!element&&!origin)if(loss)cell('損耗','損耗','dB','gainDb',-1,-300,300);else{cell('增益','增益','dB','gainDb');cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(['mixer','iq','switch','limiter'].includes(one.kind)){cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(origin||['antenna','array'].includes(one.kind))cell('功率','功率','dBm','powerDbm');
  if(origin||c.group==='濾波'||['mixer','multiplier','divider','tline','quarter'].includes(one.kind))cell('頻率','頻率','GHz','freqGHz',1,0,10000);
  if(!element){const e=entry('備註','' +(p.value??''),v=>set({value:v||undefined}));e.placeholder='型號、數值';out.push(row('備註',e))}
  if(Object.keys(p).some(k=>k!=='hidden'))out.push(row('圖上',this.flag('顯示數值',!p.hidden,()=>set({hidden:p.hidden?undefined:true}))));
  return [...out,...this.link(one)];
 }
 private link(one:Shape):HTMLElement[]{
  const plots=this.host.plots(),id=one.plotId,gone=id!==undefined&&!plots.some(p=>p.id===id);if(id===undefined&&(!plots.length||one.kind==='annotation'||one.kind==='node'))return [];
  const open=act('打開',()=>this.on.chart(id!));open.disabled=id===undefined||gone;return [row('量測圖',choice('量測圖',[['','無'],...plots.map(p=>[p.id,p.title||'未命名'] as const),...(gone?[[id,'圖表已刪除'] as const]:[])],id??'',v=>this.store.edit(d=>linkPlot(d,[one.id],v||undefined))),id!==undefined?open:null)];
 }
 private ports(one:Shape):HTMLElement[]{
  const now=shapePorts(one),count=(x:number)=>now.filter(p=>p.x===x).length,make=(l:number,r:number)=>{const side=(x:number,n:number,old:readonly string[],name:string)=>Array.from({length:n},(_,i)=>({id:old[i]??(n===1?name:name+(i+1)),x,y:(i+1)/(n+1)})),ids=(x:number)=>now.filter(p=>p.x===x).map(p=>p.id),rest=now.filter(p=>p.x!==0&&p.x!==1);
   const list=[...side(0,l,ids(0),'in'),...side(1,r,ids(1),'out'),...rest],seen=new Set<string>();for(const p of list){let k=2,id=p.id;while(seen.has(id))id=p.id+'_'+k++;p.id=id;seen.add(id)}this.store.edit(d=>setCustomPorts(d,one.id,list))};
  const pick=(name:string,x:number)=>choice(name,Array.from({length:9},(_,i)=>[String(i),String(i)] as const),String(Math.min(8,count(x))),v=>x?make(count(0),Number(v)):make(Number(v),count(1)));
  return [row('接點',el('span','b-dash','左'),pick('左邊接點',0),el('span','b-dash','右'),pick('右邊接點',1))];
 }
 private look(shapes:readonly Shape[],ids:readonly string[]):HTMLElement{
  const s=this.store,of=<K extends keyof ShapeStyle>(k:K)=>same(shapes.map(q=>(q.style??defaultStyle)[k]??defaultStyle[k])) as ShapeStyle[K]|undefined,set=(v:Partial<ShapeStyle>)=>s.edit(d=>styleShapes(d,ids,v)),fill=of('fill'),g=el('div','b-group'),text=shapes.every(q=>q.kind==='annotation'),font=of('fontFamily');
  if(!text&&!shapes.every(q=>q.kind==='image')){g.append(row('線條',this.color('線條顏色',of('stroke')??'#171c21',v=>set({stroke:v})),this.width('線寬',of('strokeWidth'),v=>set({strokeWidth:v})),choice('線型',[...(of('lineType')?[]:[['','混合'] as const]),...LINES] as (readonly [string,string])[],of('lineType')??'',v=>{if(v)set({lineType:v as ShapeStyle['lineType']})})));
   g.append(row('填色',this.flag('無',fill==='none',()=>set({fill:fill==='none'?'#ffffff':'none'}),'不填色'),this.color('填色',fill&&fill!=='none'?fill:'#ffffff',v=>set({fill:v}))))}
  const known=fontOptions.some(([k])=>k===font),size=entry('字級',of('fontSize')===undefined?'':String(of('fontSize')),v=>this.number(v,n=>{if(n)set({fontSize:n})},4,200),true);size.dataset.narrow='';
  g.append(row('字體',choice<DrawingFont|''>('字體',[...(known?[]:[[font??'',font?'預設':'混合'] as const]),...fontOptions],font??'',v=>{if(isDrawingFont(v)&&drawingFontStack(v))set({fontFamily:v})}),size),row('字色',this.color('字色',of('textColor')??'#171c21',v=>set({textColor:v})),choice('文字對齊',[['left','靠左'],['center','置中'],['right','靠右']],of('textAlign')??'center',v=>set({textAlign:v}))));
  return g;
 }
 private width(label:string,value:number|undefined,set:(v:number)=>void){const i=entry(label,value===undefined?'':String(value),v=>this.number(v,n=>{if(n)set(n);else this.render()},.1,40),true);i.dataset.narrow='';return i}
 // ---- chosen wire
 private wire():HTMLElement[]{
  const s=this.store,w=s.connector!,q=w.style??defaultWireStyle,set=(v:Partial<WireStyle>)=>s.edit(d=>styleWire(d,w.id,v)),text=entry('線上的文字',w.label??'',v=>s.edit(d=>labelWire(d,w.id,v)));text.placeholder='例如 2.4 GHz、−10 dBm';
  const auto=act('重新走線',()=>s.edit(d=>({...d,connectors:d.connectors.map(c=>{if(c.id!==w.id)return c;const n={...c,autoRouteClearance:10};return {...n,bends:smartBends(d,n)}})})));
  return [el('div','b-group',row('文字',text)),el('div','b-group',row('線條',this.color('線條顏色',q.stroke,v=>set({stroke:v})),this.width('線寬',q.strokeWidth,v=>set({strokeWidth:v})),choice('線型',LINES,q.lineType,v=>set({lineType:v}))),row('箭頭',this.flag('起點',q.startArrow,()=>set({startArrow:!q.startArrow})),this.flag('終點',q.endArrow,()=>set({endArrow:!q.endArrow}))),row('轉角',this.flag('圓角',(q.cornerRadius??0)>0,()=>set({cornerRadius:q.cornerRadius?0:4})))),el('div','b-actions',auto)];
 }
 // ---- nothing chosen
 private page():HTMLElement[]{
  const s=this.store,o=this.out,q=o.sheet,out:HTMLElement[]=[],set=(v:Parameters<DiagramOutput['set']>[0])=>{o.set(v);this.render()};
  const chain=this.chain([]);
  out.push(el('div','b-group',row('名稱',entry('頁面名稱',s.page.name,v=>s.renamePage(s.page.id,v))),row('格線',this.flag('顯示',this.canvas.grid,()=>{this.canvas.grid=!this.canvas.grid;this.canvas.paint();this.render()},'顯示格線'),this.flag('靠齊',this.canvas.snap,()=>{this.canvas.snap=!this.canvas.snap;this.render()},'靠齊格線'))));
  const layers=layerSummary(s.drawing);if(layers.length>1)out.push(this.layers());
  if(chain)out.push(chain);
  const width=entry('圖寬',q.widthMm?String(q.widthMm):'',v=>this.number(v,n=>set({widthMm:n??0}),10,2000),true);width.placeholder='原大小';
  out.push(el('div','b-group',row('格式',choice('格式',[['png','PNG'],['svg','SVG'],['pdf','PDF']],q.format,v=>set({format:v}))),row('圖寬',width,el('span','b-dash','mm')),...(q.format==='png'?[row('解析度',choice('解析度',[['150','150 dpi'],['300','300 dpi'],['600','600 dpi']],String(q.dpi),v=>set({dpi:Number(v)})))]:[]),...(q.format!=='pdf'?[row('背景',this.flag('透明',q.clear,()=>set({clear:!q.clear}),'透明背景'))]:[]),...(s.pages.length>1?[row('範圍',choice('範圍',[['now','這一頁'],['all','全部頁面']],q.all?'all':'now',v=>set({all:v==='all'})))]:[])));
  out.push(el('div','b-actions',act('複製圖片',()=>void o.copy()),act('匯入 Visio 檔',this.on.importFile),layers.length>1?null:act('加圖層',()=>this.addLayer())));return out;
 }
 private addLayer(){const s=this.store,used=new Set(layerSummary(s.drawing).map(l=>l.name));let n=2;while(used.has('圖層 '+n))n++;s.edit(d=>createLayer(d,'圖層 '+n))}
 private layers():HTMLElement{
  const s=this.store;return el('div','b-group',el('p','b-opt-head','圖層'),...layerSummary(s.drawing).map(l=>{
   const fixed=l.name===DEFAULT_LAYER,name=fixed?el('span','','預設圖層'):entry('圖層名稱 '+l.name,l.name,v=>s.edit(d=>renameLayer(d,l.name,v.trim()))),see=this.flag('顯示',l.count===0||l.visible>0,()=>s.edit(d=>setLayerVisibility(d,l.name,!l.visible)),layerLabel(l.name)+' 顯示'),lock=this.flag('鎖定',l.count>0&&l.locked===l.count,()=>s.edit(d=>setLayerLocked(d,l.name,l.locked!==l.count)),layerLabel(l.name)+' 鎖定');see.disabled=lock.disabled=!l.count;
   return el('div','b-row bd-layer',name,el('div','b-cell',see,lock,!fixed&&!l.count?iconAct('close','刪除'+l.name,()=>s.edit(d=>removeEmptyLayer(d,l.name))):null));
  }),el('div','b-actions',act('加圖層',()=>this.addLayer())));
 }
 /** Total gain and noise of the drawn chain, as far as the drawing says them. */
 private chain(ids:readonly string[]):HTMLElement|null{
  const s=this.store,r=chainResult(s.drawing,ids);if(!r||r.chain.parts.length<2||!r.chain.parts.some(p=>s.drawing.shapes.find(q=>q.id===p.id)?.params))return null;
  const g=el('div','b-group bd-chain',el('p','b-opt-head','訊號鏈'),row('總增益',el('b','',r.gainDb===undefined?'—':fixed(r.gainDb)+' dB')),row('總雜訊',el('b','',r.nfDb===undefined?'—':fixed(r.nfDb,2)+' dB')));
  if(r.iip3Dbm!==undefined)g.append(row('IIP3',el('b','',fixed(r.iip3Dbm)+' dBm')));
  if(r.missing.length)g.append(el('p','b-note bd-missing',`還缺 ${[...new Set(r.missing)].slice(0,3).join('、')}${new Set(r.missing).size>3?' 等':''} 的${r.gainDb===undefined?'增益或損耗':'雜訊指數'}`));
  const head=r.chain.inputDbm,level=entry('輸入功率',head===undefined?this.input:show(head,6),v=>{this.input=v},true),mark=act('標在線上',()=>{const v=level.value.trim().replace('−','-');if(!v||!Number.isFinite(Number(v))){this.host.report('請先填輸入功率');level.focus();return}this.input=v;s.edit(d=>writeLevels(d,r.chain,Number(v)))});level.placeholder='未填';level.readOnly=head!==undefined;mark.disabled=r.gainDb===undefined;
  g.append(row('輸入功率',level,el('span','b-dash','dBm')),el('div','b-actions',mark,act('打開串接預算',()=>this.on.budget(r))));return g;
 }
}
