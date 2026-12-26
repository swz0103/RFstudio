import {assignLayer,createLayer,duplicateSelectionArray,portsAfterSwap,removeEmptyLayer,renameLayer,swapPart,drawingFontStack,isDrawingFont,DEFAULT_LAYER,layerSummary,linkPlot,setCustomPorts,resizeAround,scaleSelection,setLayerLocked,setLayerVisibility,setLocked,setParams,styleShapes,styleWire,labelWire,renameShape,placeCaption,selectionBounds,setPage,vectorNodes,topGroup,CAPTION_SIDES,shapePorts,defaultStyle,defaultWireStyle,type DrawingFont,type PartParams,type Shape,type ShapeStyle,type WirePath,type WireStyle} from '../../../packages/rf-visio/drawing';
import {OPERATIONS} from './shape-icons';
import type {ShapeOperation} from '../../../packages/rf-visio/shape-ops';
import {PLAIN_HEAD,type ArrowHead,type HeadKind} from '../../../packages/rf-visio/line-ends';
import {MM,PAPERS,paperOf} from '../../../packages/rf-visio/page-setup';
import {alignShapes,arrangeSignalFlow,distributeShapes,matchShapeSize} from '../../../packages/rf-visio/arrange';
import {isPassive,isStage} from '../../../packages/rf-visio/chain';
import {isBackground,PAGE_WORDS} from '../../../packages/rf-visio/book';
import {TITLE_FIELDS,titleValues} from '../../../packages/rf-visio/title-block';
import {layWire} from '../../../packages/rf-visio/smart-route';
import {catalog,findSymbols,spec,type SymbolKind} from '../../../packages/rf-visio/symbols';
import {fontOptions} from '../../../packages/format/fonts';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {closePopover,openPopover} from '../popover';
import {fixed,number,show} from '../rf/frame';
import {openPicker} from '../cal/picker';
import {frequencyRange,shortName} from '../files';
import {chainResult,readGains,writeLevels,type ChainResult} from './chain';
import type {DiagramOutput} from './output';
import {partButton} from './parts';
import type {DiagramStore} from './store';
import {ALIGN,LINES} from './tools';
import type {DiagramCanvas} from './canvas';
const HEAD_NAMES:readonly (readonly [HeadKind,string])[]=[['triangle','實心三角'],['hollow','空心三角'],['open','開口'],['stealth','燕尾'],['diamond','菱形'],['hollowdiamond','空心菱形'],['dot','圓點'],['circle','空心圓'],['square','方塊'],['bar','短線'],['slash','斜線']];
const SIZES=[['0.6','小'],['1','中'],['1.5','大'],['2.2','特大']] as const,round=(v:number)=>String(+v.toFixed(3));
const WAYS:readonly (readonly [WirePath|'',string])[]=[['','直角'],['straight','直線'],['curved','曲線']];
const kindName=(q:Shape)=>{const v=vectorNodes(q);return v?v.closed?'圖形':'線條':spec(q.kind).name};
const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
const layerLabel=(name:string)=>name===DEFAULT_LAYER?'預設圖層':name;
const same=<T,>(v:readonly T[]):T|undefined=>v.every(x=>x===v[0])?v[0]:undefined;
export interface PropsEvents{close():void;chart(id:string):void;budget(r:ChainResult):void;importFile():void;edit():void;operate(what:ShapeOperation):void}
/** Everything about what is chosen; with nothing chosen, about the page and the file it becomes. */
export class DiagramProps{
 readonly root=el('div','b-props');/** Fixes the window at the side. */pin:HTMLElement|null=null;private input='';private array:{columns:number;rows:number;gapX:number;gapY:number}|null=null;
 /** What 100 % means for things that have no size of their own: the size they had when first chosen. */private readonly before=new Map<string,number>();private free=false;
 constructor(private readonly host:BenchHost,private readonly store:DiagramStore,private readonly canvas:DiagramCanvas,private readonly out:DiagramOutput,private readonly on:PropsEvents){}
 private number(text:string,done:(v:number|undefined)=>void,lo=-Infinity,hi=Infinity){const t=text.trim().replace('−','-');if(!t){done(undefined);return}const v=Number(t);if(!Number.isFinite(v)||v<lo||v>hi){this.host.report(Number.isFinite(v)?`要在 ${lo} 到 ${hi} 之間`:'請輸入數字');this.render();return}done(v)}
 focusText(){this.root.querySelector<HTMLElement>('textarea')?.focus()}
 render(){
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0,s=this.store,shapes=s.drawing.shapes.filter(q=>s.chosen.has(q.id)),wire=s.connector;
  const title=wire?'連線':s.part?kindName(s.part):shapes.length===1?kindName(shapes[0]):shapes.length?`${shapes.length} 個元件`:'這一頁',body=el('div','b-props-body',...(wire?this.wire():shapes.length?this.parts(shapes):this.page()));
  const size=this.out.size(s.page),f=this.out.sheet.format==='vsdx'?'Visio':this.out.sheet.format.toUpperCase();
  refill(this.root,el('div','b-props-head',el('b','bd-title',title),this.pin,iconAct('close','收合樣式',this.on.close)),body,el('div','b-props-out',act('輸出 '+f,()=>void this.out.write(),'b-primary'),el('span','b-note',size?`${size.widthMm} × ${Math.round(size.heightMm)} mm`:'')));
  body.scrollTop=scroll;if(active)this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(active)}"]`)?.focus();
 }
 private color(label:string,value:string,set:(v:string)=>void){const c=el('input','b-color');c.type='color';c.value=/^#[0-9a-f]{6}$/i.test(value)?value:'#ffffff';c.setAttribute('aria-label',label);c.onchange=()=>set(c.value);return c}
 private flag(text:string,on:boolean,run:()=>void,label?:string){const b=act(text,run,'b-flag',label);b.setAttribute('aria-pressed',String(on));return b}
 private write(label:string,value:string,set:(v:string)=>void){const t=el('textarea','b-input bd-text');t.setAttribute('aria-label',label);t.value=value;t.rows=Math.min(4,value.split('\n').length);let last=value;t.onblur=()=>{if(t.value===last)return;last=t.value;set(t.value)};t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();t.blur()}else if(e.key==='Escape'){t.value=last;t.blur()}};return t}
 // ---- chosen parts
 private parts(shapes:readonly Shape[]):HTMLElement[]{
  const s=this.store,one=shapes.length===1?shapes[0]:undefined,part=s.part,whole=shapes.every(q=>topGroup(q)!==undefined&&topGroup(q)===topGroup(shapes[0])),ids=shapes.map(q=>q.id),out:HTMLElement[]=[];
  if(one||part){const p=(one??part)!,g=el('div','b-group',row(p.kind==='annotation'?'文字':'名稱',this.write('文字',p.label,v=>s.edit(d=>renameShape(d,p.id,v)))),...this.place(p));g.append(...this.numbers(p));out.push(g)}
  if(!one&&!whole){
   const tools=ALIGN.map(([m,t,p])=>iconAct(p,t,()=>s.edit(d=>alignShapes(d,ids,m)))),even=[iconAct('M4 3v18M20 3v18M9 8h6v8H9z','左右等距',()=>s.edit(d=>distributeShapes(d,ids,'horizontal'))),iconAct('M3 4h18M3 20h18M8 9v6h8V9z','上下等距',()=>s.edit(d=>distributeShapes(d,ids,'vertical')))];for(const b of even)b.disabled=shapes.length<3;const same=[iconAct('M3 6h18v5H3zM3 14h18v5H3zM3 3v18M21 3v18','同寬',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'width'))),iconAct('M6 3v18h5V3zM14 3v18h5V3zM3 3h18M3 21h18','同高',()=>s.edit(d=>matchShapeSize(d,ids,ids[0],'height')))];
   out.push(el('div','bd-aligns',...tools,...even,...same));
   if(shapes.every(q=>!shapePorts(q).length&&q.kind!=='annotation'&&q.kind!=='image'))out.push(el('div','bd-aligns bd-cuts',...OPERATIONS.map(([w,name,p,tip])=>{const b=iconAct(p,name,()=>this.on.operate(w));b.title=name+'：'+tip;return b})));
   if(s.drawing.connectors.some(w=>s.chosen.has(w.from.shapeId)&&s.chosen.has(w.to.shapeId)))out.push(act('依訊號流向排整齊',()=>s.edit(d=>arrangeSignalFlow(d,ids)),'b-link b-blue'));
  }
  if((whole||one&&one.kind!=='annotation'&&one.kind!=='image'&&one.kind!=='node')&&!shapes.some(q=>q.locked))out.push(el('div','b-actions',act(whole?'編輯群組內容':one&&vectorNodes(one)?'編輯節點':'編輯元件',()=>one&&vectorNodes(one)?this.canvas.editNodes(one.id):this.on.edit()),part&&(part.bare||part.kind==='block'&&!one?.glyph)?act('編輯接點',()=>this.canvas.editPins(part.id)):null));
  const chain=shapes.some(q=>shapePorts(q).length)?this.chain(ids):null;if(chain)out.push(chain);
  out.push(this.look(shapes,ids));
  const g=this.size(shapes,ids,one);out.push(g);
  if(one){g.append(row('角度',entry('角度',show(one.rotation??0,5),v=>this.number(v,n=>s.edit(d=>({...d,shapes:d.shapes.map(q=>q.id===one.id?{...q,rotation:((n??0)%360+360)%360}:q)}))),true)));
   if(one.kind==='block'&&!one.glyph&&!one.rings)g.append(...this.ports(one));
  }
  const layers=layerSummary(s.drawing);if(layers.length>1)out.push(el('div','b-group',row('圖層',choice('圖層',[...(same(shapes.map(q=>q.layer??DEFAULT_LAYER))===undefined?[['','混合'] as const]:[]),...layers.map(l=>[l.name,layerLabel(l.name)] as const)],same(shapes.map(q=>q.layer??DEFAULT_LAYER))??'',v=>{if(v)s.edit(d=>assignLayer(d,ids,v))}))));
  out.push(...this.repeat(ids,one));
  if(shapes.some(q=>q.locked))out.push(el('div','b-actions',act('解除鎖定',()=>s.edit(d=>setLocked(d,ids,false)))));
  return out;
 }
 /** Size and place in millimetres, as on the rulers, and the size in percent. The middle stays where it is, so wires stay straight. */
 private size(shapes:readonly Shape[],ids:readonly string[],one:Shape|undefined):HTMLElement{
  const s=this.store,b=one&&!one.rotation?one:selectionBounds(s.drawing,ids),w=one?.width??b.width,h=one?.height??b.height,key=[...ids].sort().join(),own=one&&!one.glyph&&!one.rings&&!one.bare&&!vectorNodes(one)&&shapePorts(one).length?Math.hypot(spec(one.kind).width,spec(one.kind).height):undefined,now=Math.hypot(w,h);
  if(own===undefined&&!this.before.has(key))this.before.set(key,now);const full=own??this.before.get(key)!,cell=(name:string,value:number,set:(v:number)=>void,lo:number,hi:number)=>{const i=entry(name,String(+value.toFixed(2)),v=>this.number(v,n=>{if(n===undefined)this.render();else set(n)},lo,hi),true);i.dataset.narrow='';return i},keep=!one||!!one.groupId||one.kind==='image'&&!this.free;
  const scale=(k:number)=>s.edit(d=>{const q=selectionBounds(d,ids);return scaleSelection(d,ids,k,{x:q.x+q.width/2,y:q.y+q.height/2})}),side=(name:string,k:'width'|'height')=>cell(name,(k==='width'?w:h)/MM,v=>{const n=v*MM,was=k==='width'?w:h;if(!keep||was<1e-6&&one)s.edit(d=>resizeAround(d,one!.id,{[k]:n}));else if(was>1e-6)scale(n/was);else this.render()},.5,5000);
  const zero=this.canvas.net,move=(k:'x'|'y',v:number)=>this.canvas.nudge(k==='x'?v*MM+zero.x-b.x:0,k==='y'?v*MM+zero.y-b.y:0),g=el('div','b-group bd-size',row('大小',side('寬','width'),el('span','b-dash','×'),side('高','height'),el('span','b-dash','mm')),row('縮放',cell('縮放百分比',now/full*100,v=>scale(v/100*full/now),1,10000),el('span','b-dash','%'),one?.kind==='image'?this.flag('等比例',!this.free,()=>{this.free=!this.free;this.render()}):null),row('座標',cell('X 座標',(b.x-zero.x)/MM,v=>move('x',v),-5000,5000),el('span','b-dash',','),cell('Y 座標',(b.y-zero.y)/MM,v=>move('y',v),-5000,5000),el('span','b-dash','mm')));
  if(shapes.some(q=>q.locked))g.querySelectorAll('input').forEach(i=>{i.disabled=true});return g;
 }
 /** The selection in rows and columns, and another part in the place of this one. */
 private repeat(ids:readonly string[],one:Shape|undefined):HTMLElement[]{
  const s=this.store,a=this.array;
  if(a){
   const cell=(name:string,k:keyof typeof a,lo:number,hi:number,whole=false)=>{const u=whole?1:MM,i=entry(name,String(+(a[k]/u).toFixed(2)),v=>this.number(v,n=>{if(n!==undefined)a[k]=whole?Math.round(n):n*u;this.render()},lo,hi),true);i.dataset.narrow='';return i};
   const make=act('建立',()=>{if(a.columns*a.rows<2||a.columns*a.rows>100){this.host.report('總共要 2 到 100 個');return}let made:string[]=[];if(s.edit(d=>{const r=duplicateSelectionArray(d,ids,s.id,a.rows,a.columns,a.gapX,a.gapY);made=r.ids;return r.drawing})){this.array=null;s.pick([...ids,...made])}},'b-primary');
   return [el('div','b-group',el('p','b-opt-head','複製成陣列'),row('欄 × 列',cell('欄數','columns',1,100,true),el('span','b-dash','×'),cell('列數','rows',1,100,true)),row('間距',cell('左右間距','gapX',0,2500),el('span','b-dash','×'),cell('上下間距','gapY',0,2500),el('span','b-dash','mm'))),el('div','b-actions',make,act('取消',()=>{this.array=null;this.render()}))];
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
  const cell=(name:string,label:string,unit:string,key:'gainDb'|'nfDb'|'oip3Dbm'|'freqGHz'|'powerDbm',sign=1,lo=-300,hi=300)=>{const v=p[key],e=entry(label,v===undefined?'':show(v*sign,7),t=>this.number(t,n=>set({[key]:n===undefined?undefined:n*sign+0,...(key==='gainDb'?{fileId:undefined,atGHz:undefined}:{})}),lo,hi),true);e.placeholder='未填';out.push(row(name,e,el('span','b-dash',unit)))};
  const loss=isPassive(one),element=['resistor','capacitor','inductor','tfr','shuntc','shuntr','mim','spiral','spiral3','choke','varactor'].includes(one.kind),origin=['source','vco','pll','crystal','acsource','rfport'].includes(one.kind);
  if(element){const e=entry('數值',p.value??'',v=>set({value:v||undefined}));e.placeholder='例如 50 Ω、2 pF';out.push(row('數值',e))}
  if(isStage(one)&&!element&&!origin)if(loss)cell('損耗','損耗','dB','gainDb',-1,-300,300);else{cell('增益','增益','dB','gainDb');cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(isStage(one)&&!element&&!origin)out.push(...this.measured(one));
  if(['mixer','iq','switch','limiter'].includes(one.kind)){cell('雜訊指數','雜訊指數','dB','nfDb',1,0,300);cell('OIP3','OIP3','dBm','oip3Dbm')}
  if(origin||['antenna','array'].includes(one.kind))cell('功率','功率','dBm','powerDbm');
  if(origin||c.group==='濾波'||['mixer','multiplier','divider','tline','quarter'].includes(one.kind))cell('頻率','頻率','GHz','freqGHz',1,0,10000);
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
  const b=act(now?shortName(now):id?'檔案已刪除':'選檔案',()=>openPicker(b,'實測檔',()=>all.flatMap(q=>{const n=this.host.parsed(q.id)?.net;return n?[{id:q.id,name:q.alias??q.name,net:n,best:false,reason:n.ports===2?undefined:'需要二埠檔',info:[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]}]:[]}),id??'',pick),'b-link bd-file','實測檔');b.title=now?.name??'';return [row('實測檔',b)];
 }
 private gains(parts:Parameters<typeof readGains>[1],ghz:number){try{const next=readGains(this.store.drawing,parts,ghz,id=>this.host.parsed(id)?.net);this.store.edit(()=>next)}catch(e){this.host.report((e as Error).message);this.render()}}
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
   if(shapes.every(q=>{const v=vectorNodes(q);return v&&!v.closed}))g.append(this.head('起點',of('startHead'),v=>set({startHead:v} as Partial<ShapeStyle>)),this.head('終點',of('endHead'),v=>set({endHead:v} as Partial<ShapeStyle>)));
   g.append(row('填色',this.flag('無',fill==='none',()=>set({fill:fill==='none'?'#ffffff':'none'}),'不填色'),this.color('填色',fill&&fill!=='none'?fill:'#ffffff',v=>set({fill:v}))))}
  const known=fontOptions.some(([k])=>k===font),size=entry('字級',of('fontSize')===undefined?'':String(of('fontSize')),v=>this.number(v,n=>{if(n)set({fontSize:n})},4,200),true);size.dataset.narrow='';
  g.append(row('字體',choice<DrawingFont|''>('字體',[...(known?[]:[[font??'',font?'預設':'混合'] as const]),...fontOptions],font??'',v=>{if(isDrawingFont(v)&&drawingFontStack(v))set({fontFamily:v})}),size),row('字樣',this.flag('B',!!of('bold'),()=>set({bold:of('bold')?undefined:true} as Partial<ShapeStyle>),'粗體'),this.flag('I',!!of('italic'),()=>set({italic:of('italic')?undefined:true} as Partial<ShapeStyle>),'斜體'),...(shapes.length===1||this.store.part?[this.raise('x₂','_','下標'),this.raise('x²','^','上標')]:[])),row('字色',this.color('字色',of('textColor')??'#171c21',v=>set({textColor:v})),choice('文字對齊',[['left','靠左'],['center','置中'],['right','靠右']],of('textAlign')??'center',v=>set({textAlign:v}))));
  return g;
 }
 /** Smaller letters below or above: marks what is selected in the text, or the last letter. */
 private raise(text:string,sign:'_'|'^',label:string){const b=act(text,()=>{const t=this.root.querySelector<HTMLTextAreaElement>('textarea.bd-text');if(!t)return;let a=t.selectionStart,e=t.selectionEnd;if(a===e){e=t.value.length;a=Math.max(0,e-1)}if(a===e){t.focus();return}t.setRangeText(`${sign}{${t.value.slice(a,e)}}`,a,e,'end');t.focus();t.blur()},'b-flag',label);b.onpointerdown=e=>e.preventDefault();return b}
 private head(name:string,now:ArrowHead|undefined,set:(v:ArrowHead|undefined)=>void):HTMLElement{
  const kind=choice(name+'箭頭',[['','無'],...HEAD_NAMES],now?.kind??'',v=>set(v?{kind:v as HeadKind,size:now?.size??1}:undefined));if(!now)return row(name,kind);const k=String(now.size);return row(name,kind,choice(name+'大小',[...SIZES,...(SIZES.some(([v])=>v===k)?[]:[[k,round(now.size)+'×'] as const])],k,v=>set({...now,size:Number(v)})));
 }
 /** Where the name stands. Dragged names say so. */
 private place(one:Shape):HTMLElement[]{
  if(one.kind==='annotation'||one.kind==='node'||!one.label&&!one.params)return [];const names={below:'下方',above:'上方',left:'左邊',right:'右邊',inside:'中間'},moved=!!(one.caption?.dx||one.caption?.dy);
  return [row('位置',choice('名稱位置',[['','自動'],...CAPTION_SIDES.map(k=>[k,names[k]] as const),...(moved?[['moved','自己擺的'] as const]:[])],moved?'moved':one.caption?.side??'',v=>{if(v!=='moved')this.store.edit(d=>placeCaption(d,[one.id],v?{side:v as typeof CAPTION_SIDES[number]}:undefined))}))];
 }
 private width(label:string,value:number|undefined,set:(v:number)=>void){const i=entry(label,value===undefined?'':String(value),v=>this.number(v,n=>{if(n)set(n);else this.render()},.1,40),true);i.dataset.narrow='';return i}
 // ---- chosen wire
 private wire():HTMLElement[]{
  const s=this.store,w=s.connector!,q=w.style??defaultWireStyle,set=(v:Partial<WireStyle>)=>s.edit(d=>styleWire(d,w.id,v)),text=entry('線上的文字',w.label??'',v=>s.edit(d=>labelWire(d,w.id,v)));text.placeholder='例如 2.4 GHz、−10 dBm';
  const lay=(path:WirePath|'')=>s.edit(d=>({...d,connectors:d.connectors.map(c=>c.id===w.id?layWire(d,c,path):c)})),auto=act('重新走線',()=>lay(w.path??''));
  return [el('div','b-group',row('文字',text)),el('div','b-group',row('線條',this.color('線條顏色',q.stroke,v=>set({stroke:v})),this.width('線寬',q.strokeWidth,v=>set({strokeWidth:v})),choice('線型',LINES,q.lineType,v=>set({lineType:v}))),this.head('起點',q.startArrow?q.startHead??PLAIN_HEAD:undefined,v=>set({startArrow:!!v,startHead:v} as Partial<WireStyle>)),this.head('終點',q.endArrow?q.endHead??PLAIN_HEAD:undefined,v=>set({endArrow:!!v,endHead:v} as Partial<WireStyle>)),row('走法',choice('走法',WAYS,w.path??'',lay)),w.path?null:row('轉角',this.flag('圓角',(q.cornerRadius??0)>0,()=>set({cornerRadius:q.cornerRadius?0:4})))),el('div','b-actions',auto)];
 }
 // ---- nothing chosen
 private page():HTMLElement[]{
  const s=this.store,o=this.out,q=o.sheet,out:HTMLElement[]=[],set=(v:Parameters<DiagramOutput['set']>[0])=>{o.set(v);this.render()};
  const chain=this.chain([]);
  out.push(el('div','b-group',row('名稱',entry('頁面名稱',s.page.name,v=>s.renamePage(s.page.id,v)))),...this.paper(),this.behind());
  const layers=layerSummary(s.drawing);if(layers.length>1)out.push(this.layers());
  if(chain)out.push(chain);
  const width=entry('圖寬',q.widthMm?String(q.widthMm):'',v=>this.number(v,n=>set({widthMm:n??0}),10,2000),true);width.placeholder='原大小';
  out.push(el('div','b-group',row('格式',choice('格式',[['png','PNG'],['svg','SVG'],['pdf','PDF'],['vsdx','Visio']],q.format,v=>set({format:v}))),...(q.format==='vsdx'?[]:[row('圖寬',width,el('span','b-dash','mm'))]),...(q.format==='png'?[row('解析度',choice('解析度',[['150','150 dpi'],['300','300 dpi'],['600','600 dpi']],String(q.dpi),v=>set({dpi:Number(v)})))]:[]),...(q.format==='png'||q.format==='svg'?[row('背景',this.flag('透明',q.clear,()=>set({clear:!q.clear}),'透明背景'))]:[]),...(s.pages.length>1?[row('範圍',choice('範圍',[['now','這一頁'],['all','全部頁面']],q.all?'all':'now',v=>set({all:v==='all'})))]:[])));
  out.push(el('div','b-actions',act('複製圖片',()=>void o.copy()),act('匯入 Visio 檔',this.on.importFile),layers.length>1?null:act('加圖層',()=>this.addLayer())));return out;
 }
 /** Paper, colour and grid belong to the page and travel with it; sizes are in millimetres. */
 private paper():HTMLElement[]{
  const s=this.store,p=s.drawing.page,size=paperOf(p),c=this.canvas,g=c.net,set=(v:Parameters<typeof setPage>[1])=>s.edit(d=>setPage(d,v)),mm=(v:number)=>+(v/MM).toFixed(v>=100*MM?1:2),known=PAPERS.find(([,,w,h])=>Math.abs(w-size.width/MM)<.6&&Math.abs(h-size.height/MM)<.6)?.[0]??'';
  const cell=(name:string,value:number,put:(px:number)=>void,lo:number,hi:number)=>{const i=entry(name,String(mm(value)),v=>this.number(v,n=>{if(n===undefined)this.render();else put(+(n*MM).toFixed(3))},lo,hi),true);i.dataset.narrow='';return i};
  /** Left empty, the distance follows the ruler and the zoom. */
  const free=(name:string,value:number|undefined,put:(px:number|undefined)=>void,lo:number,hi:number)=>{const i=entry(name,value===undefined?'':String(mm(value)),v=>this.number(v,n=>put(n===undefined?undefined:+(n*MM).toFixed(3)),lo,hi),true);i.dataset.narrow='';i.placeholder='自動';return i};
  const picked=()=>{const b=selectionBounds(s.drawing,s.drawing.shapes.filter(q=>!q.hidden).map(q=>q.id));const by=g.auto?10*MM:g.gap;set({x:+(b.x%by).toFixed(3),y:+(b.y%by).toFixed(3)})};
  return [el('div','b-group',row('紙張',choice('紙張',[...(known?[]:[['','自訂'] as const]),...PAPERS.map(([k,n])=>[k,n] as const)],known,v=>{const f=PAPERS.find(([k])=>k===v);if(f)set({width:+(f[2]*MM).toFixed(3),height:+(f[3]*MM).toFixed(3)})})),row('寬 × 高',cell('紙張寬',size.width,v=>set({width:v,height:size.height}),14,5000),el('span','b-dash','×'),cell('紙張高',size.height,v=>set({width:size.width,height:v}),14,5000)),row('底色',this.color('頁面底色',p?.color??'#ffffff',v=>set({color:v.toLowerCase()==='#ffffff'?undefined:v})))),
   el('div','b-group',row('格線',choice('格線',[['none','不顯示'],['line','線'],['dots','點']],c.grid?p?.look??'line':'none',v=>{c.grid=v!=='none';if(c.grid&&(v==='dots')!==(p?.look==='dots'))set({look:v==='dots'?'dots':undefined});else{c.paint();this.render()}}),this.flag('靠齊',c.snap,()=>{c.snap=!c.snap;this.render()},'靠齊格線')),row('格距',free('格線間距',g.auto?undefined:g.gap,v=>set(v===undefined?{gap:v,snap:v}:{gap:v,snap:g.ownSnap}),.6,500),el('span','b-dash','mm')),row('移動',free('每次移動',g.ownSnap,v=>set({snap:v,...(g.auto?{gap:undefined}:{})}),.2,500),el('span','b-dash','mm')),row('起點',cell('格線起點 X',g.x,v=>set({x:v||undefined}),-20000,20000),cell('格線起點 Y',g.y,v=>set({y:v||undefined}),-20000,20000)),row('連接線',choice('整頁連接線',WAYS,p?.wires??'',v=>s.edit(d=>{const wires=v||undefined;return {...setPage(d,{wires}),connectors:d.connectors.map(c=>c.path===wires?c:layWire(d,c,v))}}))),row('交叉線',this.flag('跳線',!p?.flat,()=>set({flat:p?.flat?undefined:true}),'交叉線畫跳線')),s.drawing.shapes.some(q=>!q.hidden)?el('div','b-actions',act('格線對齊圖形',picked)):null)];
 }
 /** The page behind this one, and the words of its title block. */
 private behind():HTMLElement{
  const s=this.store,now=s.page,used=isBackground(s.pages,now.id),back=s.pages.find(p=>p.id===now.background),others=s.pages.filter(p=>p.id!==now.id&&(p.background===undefined)),title=titleValues((back??now).drawing),g=el('div','b-group');
  if(used)g.append(row('背景',el('span','b-dash',`${s.pages.filter(p=>p.background===now.id).length} 頁共用`)));
  else if(others.length)g.append(row('背景',choice('背景頁',[['','無'],...others.map(p=>[p.id,p.name] as const)],now.background??'',v=>s.setBackground(v||undefined)),back?act('編輯',()=>s.open(back.id),'b-link b-blue'):null));
  if(title&&(back||used))for(const [f,name] of TITLE_FIELDS)if(title[f]!==undefined){const own=title[f]!==PAGE_WORDS[0],i=entry(name,own?title[f]:'',v=>s.writeTitle(f,f==='title'&&!v.trim()?PAGE_WORDS[0]:v));if(f==='title')i.placeholder='用頁面名稱';g.append(row(name,i))}
  if(!back&&!used)g.append(el('div','b-actions',act('加標題欄',()=>s.addTitleBlock())));return g;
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
  const read=r.chain.parts.flatMap(p=>{const q=s.drawing.shapes.find(q=>q.id===p.id)?.params;return q?.fileId?[{id:p.id,name:p.name,fileId:q.fileId,at:q.atGHz}]:[]});
  if(read.length){const one=same(read.map(p=>p.at)),e=entry('量測檔的頻率',one===undefined?'':show(one,7),v=>{const f=number(v);if(f>=0)this.gains(read,f);else this.render()},true);e.placeholder='各不相同';g.append(row('頻率',e,el('span','b-dash','GHz')))}
  if(r.missing.length)g.append(el('p','b-note bd-missing',`還缺 ${[...new Set(r.missing)].slice(0,3).join('、')}${new Set(r.missing).size>3?' 等':''} 的${r.gainDb===undefined?'增益或損耗':'雜訊指數'}`));
  const left=[...new Set(r.chain.others)];if(left.length)g.append(el('p','b-note',`不在這條路上，沒有算：${left.slice(0,3).join('、')}${left.length>3?` 等 ${left.length} 個`:''}`));
  const head=r.chain.inputDbm,level=entry('輸入功率',head===undefined?this.input:show(head,6),v=>{this.input=v},true),mark=act('標在線上',()=>{const v=level.value.trim().replace('−','-');if(!v||!Number.isFinite(Number(v))){this.host.report('請先填輸入功率');level.focus();return}this.input=v;s.edit(d=>writeLevels(d,r.chain,Number(v)))});level.placeholder='未填';level.readOnly=head!==undefined;mark.disabled=r.gainDb===undefined;
  g.append(row('輸入功率',level,el('span','b-dash','dBm')),el('div','b-actions',mark,act('打開串接預算',()=>this.on.budget(r))));return g;
 }
}
