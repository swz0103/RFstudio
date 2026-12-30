import {type Drawing,type Shape,type ShapeStyle,type WireStyle,assertLockedUnchanged,closeGroup,emptyDrawing,inGroup,openGroup,topGroup,expandGroups,selectionBounds,shapeBounds,wiresAmong} from '../../../packages/rf-visio/drawing';
import {parseVsdx} from '../../../packages/rf-visio/vsdx';
import {backdropOf,bookOf,copyNetworkToPage,isBackground,MAX_PAGES,parseDrawingBook,validatePageName,type DrawingBook,type DrawingPage} from '../../../packages/rf-visio/book';
import {paperOf} from '../../../packages/rf-visio/page-setup';
import {adopt} from '../../../packages/rf-visio/adopt';
import {titleBlock,type TitleField,writeTitle} from '../../../packages/rf-visio/title-block';
import {parseDrawing} from '../../../packages/rf-visio/editor';
import {refreshSmart,squareWires} from '../../../packages/rf-visio/smart-route';
import type {TextHit} from '../../../packages/rf-visio/text';
import type {BenchHost} from '../host';
export const PART_STYLE:Readonly<ShapeStyle>={stroke:'#171c21',strokeWidth:2.4,lineType:'solid',fill:'#ffffff',opacity:1,fontSize:10,textColor:'#171c21',fontFamily:'inter',textAlign:'center'};
export const FRAME_STYLE:Readonly<ShapeStyle>={...PART_STYLE,fill:'none',fontSize:13};
export const WIRE_STYLE:Readonly<WireStyle>={stroke:'#171c21',strokeWidth:2.4,lineType:'solid',opacity:1,startArrow:false,endArrow:false,cornerRadius:3.78};
export const styleFor=(kind:Shape['kind']):ShapeStyle=>['rectangle','ellipse','annotation','image'].includes(kind)?{...FRAME_STYLE}:{...PART_STYLE};
export const problem=(e:unknown)=>{const t=e instanceof Error?e.message:String(e);if(/[\u4e00-\u9fff]/.test(t))return t;return /Locked|Unlock/.test(t)?'有元件鎖定了；先解除鎖定':/Assembly exceeds/.test(t)?'一個元件最多 1000 個圖形、400 條線':/duplicate layer/i.test(t)?'已經有這個名稱的圖層':/layer name/.test(t)?'圖層名稱不能空白，最多 80 字':/Group spans/.test(t)?'群組裡的元件要在同一個圖層':/group members/.test(t)?'群組裡有隱藏的元件；先讓它顯示':/limit|large|exceed/i.test(t)?'內容太多，超過上限':'這個動作不能用在目前的選取'};
type State={pages:readonly DrawingPage[];active:string};
/** Pages, selection and undo of the diagrams. Everything the editor does goes through `commit`. */
export class DiagramStore{
 private state:State;private past:State[]=[];private future:State[]=[];private book:DrawingBook|undefined;
 chosen=new Set<string>();/** Chosen wires. */links=new Set<string>();/** The group whose contents are being edited, as its path. */inside='';private view:{of:Drawing;path:string;drawing:Drawing}|undefined;
 constructor(private readonly host:BenchHost,private readonly changed:()=>void){this.state=this.blank();this.sync(true)}
 private blank():State{const id=this.id();return {pages:[{id,name:'頁面 1',drawing:emptyDrawing()}],active:id}}
 readonly id=()=>crypto.randomUUID?.()??this.host.newId();
 get pages(){return this.state.pages}get active(){return this.state.active}
 get page(){return this.state.pages.find(p=>p.id===this.state.active)??this.state.pages[0]}
 /** What the editor works on. Inside a group its parts stand on their own; `commit` puts them back. */
 get drawing():Drawing{const of=this.page.drawing,path=this.inside;if(!path)return of;if(this.view?.of!==of||this.view.path!==path)this.view={of,path,drawing:openGroup(of,path)};return this.view.drawing}
 /** What is drawn behind the page and can not be touched from it. */
 get behind(){return backdropOf(this.state.pages,this.page)}
 member(id:string){return !this.inside||this.page.drawing.shapes.some(s=>s.id===id&&inGroup(s,this.inside))}
 /** Go into the outermost group of this object. */
 enter(id:string):boolean{const g=topGroup(this.drawing.shapes.find(s=>s.id===id)??{});if(!g)return false;this.inside=this.inside?this.inside+'/'+g:g;this.pick([id]);return true}
 /** One level out, with the group just left as the selection. */
 leave():boolean{if(!this.inside)return false;const path=this.inside;this.inside=path.split('/').slice(0,-1).join('/');this.pick(this.page.drawing.shapes.filter(s=>inGroup(s,path)&&!s.hidden).map(s=>s.id));return true}
 get canUndo(){return this.past.length>0}get canRedo(){return this.future.length>0}
 get empty(){return this.state.pages.length===1&&!this.drawing.shapes.length}
 /** Another project was opened: start over with its diagrams. */
 sync(first=false){const b=this.host.diagram();if(b===this.book&&!first)return false;this.book=b;this.state=b?{pages:b.pages.map(p=>{const d=squareWires(p.drawing);return d===p.drawing?p:{...p,drawing:d}}),active:b.activePageId}:this.blank();this.past=[];this.future=[];this.clear();if(!first)this.changed();return true}
 private publish(next:State):boolean{
  const book=bookOf(next.pages,next.active);if(!this.host.setDiagram(book)){this.host.report('正在存檔，請再試一次');return false}
  this.book=book;this.state=next;return true;
 }
 private push(next:State):boolean{const now=this.state;if(!this.publish(next))return false;this.past=[...this.past,now].slice(-100);this.future=[];this.tidy();this.changed();return true}
 private tidy(){if(this.inside&&!this.page.drawing.shapes.some(s=>inGroup(s,this.inside)))this.inside='';const d=this.drawing;this.chosen=new Set([...this.chosen].filter(id=>d.shapes.some(s=>s.id===id&&!s.hidden)));this.links=new Set([...this.links].filter(id=>d.connectors.some(w=>w.id===id)))}
 /** Accept a changed page. Wires that find their own way follow; locked parts may not change. */
 commit(next:Drawing,select?:readonly string[],wires:readonly string[]=[]):boolean{
  const now=this.drawing;try{const d=refreshSmart(now,next);if(d!==now){assertLockedUnchanged(now,d);if(d.shapes.length>2000||d.connectors.length>4000)throw Error('limit')}
   if(select){this.chosen=new Set(select);this.links=new Set(wires)}
   if(d===now){this.changed();return true}
   return this.push({...this.state,pages:this.state.pages.map(p=>p.id===this.page.id?{...p,drawing:this.inside?closeGroup(this.page.drawing,d,this.inside):d}:p)});
  }catch(e){this.host.report(problem(e));this.changed();return false}
 }
 /** Run a change and report in plain words when it is not possible. */
 edit(change:(d:Drawing)=>Drawing,select?:readonly string[]):boolean{try{return this.commit(change(this.drawing),select)}catch(e){this.host.report(problem(e));this.changed();return false}}
 private travel(from:State[],to:State[]):void{const s=from.pop();if(!s)return;to.push(this.state);if(!this.publish(s)){to.pop();from.push(s);return}this.tidy();this.changed()}
 undo(){this.travel(this.past,this.future)}redo(){this.travel(this.future,this.past)}
 clear(){this.chosen=new Set();this.links=new Set();this.inside=''}
 pick(ids:readonly string[],wire:string|readonly string[]=''){this.chosen=new Set(expandGroups(this.drawing,ids.filter(id=>this.member(id))));this.links=new Set(typeof wire==='string'?wire?[wire]:[]:wire);this.changed()}
 get ids(){return [...this.chosen]}
 /** Both ends are in sight, and in the group that is open. */
 holds(w:{from:{shapeId:string};to:{shapeId:string}}){return [w.from,w.to].every(e=>this.member(e.shapeId)&&!this.drawing.shapes.find(q=>q.id===e.shapeId)?.hidden)}
 get wires(){return this.links.size?this.drawing.connectors.filter(w=>this.links.has(w.id)):[]}
 /** The one wire, when nothing else is chosen. */
 get wire(){return this.links.size===1&&!this.chosen.size?[...this.links][0]!:''}
 set wire(id:string){this.links=new Set(id?[id]:[])}
 get any(){return this.chosen.size>0||this.links.size>0}
 get shape():Shape|undefined{return this.chosen.size===1?this.drawing.shapes.find(s=>this.chosen.has(s.id)):undefined}
 /** The one part that is chosen, also when its lines are separate objects around it. */
 get part():Shape|undefined{if(this.shape)return this.shape;const list=this.drawing.shapes.filter(s=>this.chosen.has(s.id)),bare=list.filter(s=>s.bare);return bare.length===1&&list.every(s=>topGroup(s)!==undefined&&topGroup(s)===topGroup(bare[0]))?bare[0]:undefined}
 get connector(){return this.wire?this.drawing.connectors.find(w=>w.id===this.wire):undefined}
 get hits():TextHit[]{return [...this.ids.map(id=>({kind:'shape' as const,id})),...[...this.links].map(id=>({kind:'wire' as const,id}))]}
 /** Looking at another page is not a change to undo. */
 open(id:string){if(id===this.state.active||!this.state.pages.some(p=>p.id===id))return;if(this.publish({...this.state,active:id})){this.clear();this.changed()}}
 addPage(drawing:Drawing=emptyDrawing(),name=''){
  if(this.pages.length>=MAX_PAGES){this.host.report(`最多 ${MAX_PAGES} 頁`);return}const used=new Set(this.pages.map(p=>p.name));let n=this.pages.length+1;while(used.has('頁面 '+n))n++;
  const id=this.id(),now=this.page,background=isBackground(this.pages,now.id)?now.id:now.background,fresh=background!==undefined&&!drawing.shapes.length&&now.drawing.page?{...drawing,page:now.drawing.page}:drawing;this.clear();this.push({pages:[...this.pages,{id,name:name||'頁面 '+n,drawing:fresh,...(background===undefined?{}:{background})}],active:id});
 }
 /** The chosen parts with the wires between them, on another page or a new one. They keep their place, or go below what is there. */
 copyTo(id:string){
  const from={...this.page,drawing:this.drawing},to=this.pages.find(p=>p.id===id),ids=this.ids;if(!ids.length||to?.id===from.id)return;if(!to&&this.pages.length>=MAX_PAGES){this.host.report(`最多 ${MAX_PAGES} 頁`);return}
  try{
   const target=to?.drawing??emptyDrawing(),b=selectionBounds(from.drawing,expandGroups(from.drawing,ids)),there=target.shapes.map(shapeBounds),hit=there.some(q=>b.x<q.x+q.width+20&&q.x<b.x+b.width+20&&b.y<q.y+q.height+20&&q.y<b.y+b.height+20),y=hit?Math.ceil((Math.max(...there.map(q=>q.y+q.height))+40)/10)*10:b.y;
   const r=copyNetworkToPage(from.drawing,target,ids,'top-left',{x:b.x,y},this.id),used=new Set(this.pages.map(p=>p.name));let n=this.pages.length+1;while(used.has('頁面 '+n))n++;
   const page=to?{...to,drawing:r.drawing}:{id:this.id(),name:'頁面 '+n,drawing:r.drawing};this.chosen=new Set(r.ids);this.links=new Set(wiresAmong(r.drawing,r.ids));this.inside='';
   if(this.push({pages:to?this.pages.map(p=>p===to?page:p):[...this.pages,page],active:page.id}))this.host.report(`已複製到「${page.name}」`+(r.omittedExternalWires?`，${r.omittedExternalWires} 條接到外面的線沒有複製`:''));
  }catch(e){this.host.report(problem(e));this.changed()}
 }
 /** Draw another page behind this one; that page then has none of its own. */
 setBackground(id:string|undefined){const now=this.page;this.push({...this.state,pages:this.pages.map(p=>{const {background:_b,...rest}=p;return p.id===now.id?id?{...rest,background:id}:rest:p.id===id?rest:p})})}
 /** A new page with border and title block, behind every page of the same paper that has no background yet. */
 addTitleBlock(){
  if(this.pages.length>=MAX_PAGES){this.host.report(`最多 ${MAX_PAGES} 頁`);return}const id=this.id(),used=new Set(this.pages.map(p=>p.name)),day=new Date(),two=(n:number)=>String(n).padStart(2,'0');let name='背景',n=2;while(used.has(name))name='背景 '+n++;
  const own=paperOf(this.page.drawing.page),fits=(p:DrawingPage)=>{const q=paperOf(p.drawing.page);return Math.abs(q.width-own.width)<1&&Math.abs(q.height-own.height)<1};
  const drawing=titleBlock(this.page.drawing.page,{date:`${day.getFullYear()}-${two(day.getMonth()+1)}-${two(day.getDate())}`});
  if(this.push({...this.state,pages:[...this.pages.map(p=>p.background!==undefined||isBackground(this.pages,p.id)||!fits(p)?p:{...p,background:id}),{id,name,drawing}]}))this.host.report('已加標題欄；同樣大小的頁面共用');
 }
 writeTitle(field:TitleField,value:string){const id=this.page.background??this.page.id;try{this.push({...this.state,pages:this.pages.map(p=>p.id===id?{...p,drawing:writeTitle(p.drawing,field,value)}:p)})}catch(e){this.host.report(problem(e));this.changed()}}
 renamePage(id:string,name:string){try{const n=validatePageName(name.trim());this.push({...this.state,pages:this.pages.map(p=>p.id===id?{...p,name:n}:p)})}catch{this.host.report('頁面名稱要在 100 字以內');this.changed()}}
 removePage(id:string){const i=this.pages.findIndex(p=>p.id===id);if(i<0||this.pages.length<2)return;const pages=this.pages.filter(p=>p.id!==id).map(p=>{if(p.background!==id)return p;const {background:_b,...rest}=p;return rest});this.clear();if(this.push({pages,active:this.state.active===id?pages[Math.min(i,pages.length-1)].id:this.state.active}))this.host.report('已刪除頁面，可以復原')}
 movePage(id:string,by:number){const i=this.pages.findIndex(p=>p.id===id),j=i+by;if(i<0||j<0||j>=this.pages.length)return;const pages=[...this.pages];pages.splice(j,0,...pages.splice(i,1));this.push({...this.state,pages})}
 replaceAll(pages:readonly DrawingPage[]){this.push({...this.state,pages})}
 private receive(pages:readonly DrawingPage[],note=''){
  const base=this.empty?[]:this.pages;if(base.length+pages.length>MAX_PAGES)throw Error(`最多 ${MAX_PAGES} 頁`);const ids=new Map(pages.map(p=>[p.id,this.id()])),added=pages.map(p=>{const {background,...rest}=p,to=background===undefined?undefined:ids.get(background);return {...rest,id:ids.get(p.id)!,...(to===undefined?{}:{background:to})}});this.clear();if(this.push({pages:[...base,...added],active:added[0].id}))this.host.report(`已加入 ${added.length} 頁`+note);
 }
 /** A Visio drawing: every page becomes a page here. */
 async importVisio(bytes:ArrayBuffer,snap=true){
  try{const {pages,notes}=await parseVsdx(bytes);this.receive(snap?pages.map(p=>isBackground(pages,p.id)?p:{...p,drawing:adopt(p.drawing,()=>this.id())}):pages,(snap?'；位置已靠齊格線，外形不變':'')+(notes.length?`；${notes.join('，')}`:''))}catch(e){this.host.report('不能讀取這個 Visio 檔：'+(/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'格式不對或檔案損壞'))}
 }
 /** Files saved by the earlier diagram editor, a whole book or one page, arrive as new pages. */
 import(text:string,name:string){
  try{const v=JSON.parse(text) as {pages?:unknown},pages=Array.isArray(v?.pages)?parseDrawingBook(text).pages:[{id:'',name:name.replace(/\.[^.]+$/,'').slice(0,100)||'頁面',drawing:parseDrawing(text)}];
   this.receive(pages);
  }catch(e){this.host.report('不能讀取這個工程圖檔：'+(/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'格式不對或檔案損壞'))}
 }
}
