import {base64} from '../format/base64';
import {child,children,parseXml,textOf,type XmlNode} from '../format/xml';
import {readZip} from '../format/zip-read';
import {fontOptions,type FontFamily} from '../format/fonts';
import {type ArrowHead,type HeadKind,type LineType} from './line-ends';
import {MM,type PageSetup,validatePageSetup} from './page-setup';
import {type Connector,type Drawing,type Port,type Shape,type ShapeStyle,type WireStyle,MAX_GLYPH,addShape,connect,emptyDrawing} from './drawing';
import {textWidth} from './svg';
import {type P,type Path,outlines} from './vsdx-path';
import {type Theme,onWhite,themeOf} from './vsdx-theme';
import {cell,mainRow,num,sections,sheetOf,textCell,textNode,type Sheet,type Styles} from './vsdx-shape';

export interface VisioPage{readonly id:string;readonly name:string;readonly drawing:Drawing;/** The page of the file that lies behind this one. */readonly background?:string}
export interface VisioFile{readonly pages:readonly VisioPage[];/** What differs from the original, in words. */readonly notes:readonly string[]}
const PALETTE='#000000 #ffffff #ff0000 #00ff00 #0000ff #ffff00 #ff00ff #00ffff #800000 #008000 #000080 #808000 #800080 #008080 #c0c0c0 #e6e6e6 #cdcdcd #b3b3b3 #9a9a9a #808080 #666666 #4d4d4d #333333 #1a1a1a'.split(' ');
const ROOT='visio/document',INK='#171c21',NEAR=4;
/** Arrowheads by their number in the file; the many variants of one form share it. */
const HEAD_OF=new Map<number,HeadKind>([...[1,3,7,12].map(n=>[n,'open'] as const),...[5,6,8].map(n=>[n,'stealth'] as const),...[9,23,24].map(n=>[n,'slash'] as const),...[10,42].map(n=>[n,'dot'] as const),...[20,41].map(n=>[n,'circle'] as const),...[14,15,16,17,18].map(n=>[n,'hollow'] as const),[11,'diamond'],[22,'hollowdiamond'],[21,'square'],[25,'bar']]),HEAD_SIZE=[.75,.85,1,1.3,1.7,2.4,3.2];
const headOf=(s:Sheet,end:'Begin'|'End'):ArrowHead|undefined=>{const n=num(s,end+'Arrow');return n>0?{kind:HEAD_OF.get(n)??'triangle',size:HEAD_SIZE[num(s,end+'ArrowSize',2)]??1}:undefined};
const LINE_OF:Record<number,LineType>={0:'solid',1:'solid',3:'dot',10:'dot',4:'dashdot',11:'dashdot',17:'dashdot',5:'dashdotdot',12:'dashdotdot',20:'dashdotdot',7:'longdash',8:'longdash',16:'longdash'};
/** Families by the name they have in the file. */
const familyOf=(name:string|undefined):FontFamily|'inter'=>fontOptions.find(([,label])=>label.toLowerCase()===name?.trim().toLowerCase())?.[0]??'inter';
const colour=(v:string|undefined,start:string)=>{const t=v?.trim().toLowerCase()??'';return /^#[0-9a-f]{6}$/.test(t)?t:/^\d+$/.test(t)?PALETTE[+t]??start:start};
const light=(c:string)=>{const v=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const contrast=(a:string,b:string)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
/** Words that a page fills in for itself. */
const FIELDS:Record<string,string>={'PAGENAME()':'{頁名}','PAGENUMBER()':'{頁次}','PAGECOUNT()':'{總頁數}'};
/** Corners of the plain block of the library, as a share of its shorter side. */
const ROUND=.05;
const round=(v:number)=>Math.round(v*1000)/1000;
type Affine=(p:P)=>P;
/** Shape coordinates to those of its parent: about the pin, mirrored first, then turned. */
function placed(s:Sheet):Affine{
 const px=num(s,'PinX'),py=num(s,'PinY'),lx=num(s,'LocPinX',num(s,'Width')/2),ly=num(s,'LocPinY',num(s,'Height')/2),a=num(s,'Angle'),fx=num(s,'FlipX')?-1:1,fy=num(s,'FlipY')?-1:1,c=Math.cos(a),n=Math.sin(a);
 return p=>{const x=(p.x-lx)*fx,y=(p.y-ly)*fy;return {x:px+x*c-y*n,y:py+x*n+y*c}};
}
const box=(p:readonly P[])=>{const x=p.map(q=>q.x),y=p.map(q=>q.y),l=Math.min(...x),t=Math.min(...y);return {x:l,y:t,width:Math.max(...x)-l,height:Math.max(...y)-t}};
/** Break lines where the text box of the original did. */
function wrap(text:string,width:number,size:number):string{
 return text.split('\n').map(line=>{if(width<size*2||textWidth(line,size)<=width*1.12)return line;const out:string[]=[];let now='';for(const w of line.match(/[\u2e80-\uffef]|[^\s\u2e80-\uffef]+\s*|\s+/g)??[]){if(now&&textWidth((now+w).trimEnd(),size)>width*1.12){out.push(now.trimEnd());now=''}now+=w}out.push(now.trimEnd());return out.join('\n')}).join('\n');
}
/** The text of a shape with its raised and lowered letters written as ^{2} and _{G}. */
function words(s:Sheet):string{
 let row='0',out='';for(const c of textNode(s)?.nodes??[]){if(typeof c!=='string'&&c.name==='cp'){row=c.at.IX??'0';continue}const t=typeof c==='string'?c:c.name==='fld'?FIELDS[(sections(s,'Field').get('0')?.rows[Number(c.at.IX??0)]?.cells.get('Value')?.at.F??'').toUpperCase()]??textOf(c):'';if(!t)continue;
  const pos=textCell(s,'Character','Pos',row);out+=t.replace(/[^\r\n]+/g,q=>q.trim()&&(pos==='1'||pos==='2')?`${pos==='1'?'^':'_'}{${q.replace(/[{}]/g,'')}}`:q)}
 return out;
}
class PageReader{
 drawing=emptyDrawing();readonly wires:Connector[]=[];private n=0;
 private readonly made=new Map<string,string[]>();private readonly shapes:Shape[]=[];
 private readonly glued=new Map<string,Partial<Record<'BeginX'|'EndX',string>>>();private readonly hiddenLayers:Set<string>;
 private readonly sheetOfPage:Sheet;private readonly late:(()=>void)[]=[];
 constructor(page:XmlNode,private readonly body:XmlNode,private readonly masters:ReadonlyMap<string,XmlNode>,private readonly styles:Styles,private readonly pictures:ReadonlyMap<string,string>,private readonly theme:Theme|undefined,private readonly note:(k:string)=>void){
  for(const c of children(child(body,'Connects'),'Connect')){const from=c.at.FromCell;if((from==='BeginX'||from==='EndX')&&c.at.FromSheet&&c.at.ToSheet)this.glued.set(c.at.FromSheet,{...this.glued.get(c.at.FromSheet),[from]:c.at.ToSheet})}
  this.sheetOfPage=sheetOf(child(page,'PageSheet')??{name:'PageSheet',at:{},nodes:[]},styles);
  this.hiddenLayers=new Set(children(child(page,'PageSheet'),'Section').filter(s=>s.at.N==='Layer').flatMap(s=>children(s,'Row').filter(r=>children(r,'Cell').some(c=>c.at.N==='Visible'&&c.at.V==='0')).map(r=>r.at.IX??'')));
 }
 read():Drawing{
  const sheet=this.sheetOfPage,k=96*num(sheet,'PageScale',1)/(num(sheet,'DrawingScale',1)||1),top=num(sheet,'PageHeight',11);
  const base:Affine=p=>({x:p.x*k,y:(top-p.y)*k});this.drawing={...this.drawing,page:this.paper(k,top)};
  for(const s of children(child(this.body,'Shapes'),'Shape'))this.shape(s,undefined,base,k,'',[]);for(const f of this.late)f();
  if(this.shapes.length>2000||this.wires.length>4000)throw Error('這份 Visio 檔的圖形太多（一頁最多 2000 個）');
  // A group is kept only where it holds more than one thing and something else stands beside it.
  const used=new Map<string,number>(),paths=(g:string)=>{const v=g.split('/');return v.map((_,i)=>v.slice(0,i+1).join('/'))};for(const s of this.shapes)for(const p of paths(s.groupId!))used.set(p,(used.get(p)??0)+1);
  for(const s of this.shapes){const {groupId,...rest}=s,all=paths(groupId!),keep=all.filter((p,i)=>used.get(p)!>1&&used.get(p)!==(i?used.get(all[i-1]):0)).map(p=>p.slice(p.lastIndexOf('/')+1)).join('/');this.drawing=addShape(this.drawing,keep?{...rest,groupId:keep}:rest)}
  for(const w of this.wires)this.drawing=connect(this.drawing,w);return this.drawing;
 }
 /** Paper and grid as the file has them, so that what was drawn on the grid is on the grid here. */
 private paper(k:number,top:number):PageSetup{
  const s=this.sheetOfPage,metric=['MM','CM','M'].includes(s.cells.get('DrawingScale')?.at.U??s.cells.get('PageScale')?.at.U??'MM'),fixed=num(s,'XGridSpacing')>0&&num(s,'XGridDensity',8)===0?num(s,'XGridSpacing')*k:0,/* A grid in millimetres that follows the zoom does so here; one in inches keeps a quarter inch, as the rulers are metric. */own=fixed?{gap:round(fixed),snap:round(fixed)}:metric?{}:{gap:24,snap:6},turn=fixed?fixed*5:metric?10*MM:120,into=(v:number,by:number)=>round(((v%by)+by)%by);
  try{return validatePageSetup({width:round(num(s,'PageWidth',8.5)*k),height:round(top*k),...own,x:into(num(s,'XGridOrigin')*k,turn),y:into((top-num(s,'YGridOrigin'))*k,turn)})??{}}catch{return {}}
 }
 private sheet(node:XmlNode,master:XmlNode|undefined):{sheet:Sheet;master:XmlNode|undefined}{
  if(node.at.Master!==undefined){const m=this.masters.get(node.at.Master),tops=children(child(m,'Shapes'),'Shape'),first=tops[0];/* A master of several loose shapes becomes a group where it is used. */if(tops.length>1&&node.at.Type==='Group')return {sheet:sheetOf(node,this.styles),master:m};return {sheet:sheetOf(node,this.styles,first&&sheetOf(first,this.styles)),master:first}}
  if(node.at.MasterShape!==undefined&&master){const find=(n:XmlNode):XmlNode|undefined=>n.at.ID===node.at.MasterShape?n:children(child(n,'Shapes'),'Shape').map(find).find(Boolean),found=find(master);return {sheet:sheetOf(node,this.styles,found&&sheetOf(found,this.styles)),master}}
  return {sheet:sheetOf(node,this.styles),master};
 }
 private put(owner:readonly string[],group:string,s:Omit<Shape,'id'|'groupId'>):Shape{const q:Shape={...s,id:'v'+(++this.n),groupId:group,x:round(s.x),y:round(s.y),width:Math.max(.5,round(s.width)),height:Math.max(.5,round(s.height))};this.shapes.push(q);for(const o of owner)this.made.set(o,[...(this.made.get(o)??[]),q.id]);return q}
 private shape(node:XmlNode,parent:XmlNode|undefined,above:Affine,k:number,group:string,owner:readonly string[]){
  const {sheet:s,master}=this.sheet(node,parent);if(node.at.Del==='1')return;const id=node.at.ID??'',mine=[...owner,id],set=(group?group+'/':'')+'g'+(id||'x'+this.n),at=placed(s),to:Affine=p=>above(at(p)),w=num(s,'Width'),h=num(s,'Height');
  const layers=(cell(s,'LayerMember')??'').split(';').filter(Boolean);if(layers.length&&layers.every(l=>this.hiddenLayers.has(l))){this.note('隱藏圖層裡的圖形沒有帶入');return}
  const kids=children(child(node,'Shapes'),'Shape'),glue=this.glued.get(id);
  if(glue?.BeginX&&glue.EndX&&!kids.length){this.late.push(()=>{if(!this.wire(s,glue as Record<'BeginX'|'EndX',string>,to,w,h,k))this.draw(s,node,to,w,h,k,set,mine)});return}
  this.draw(s,node,to,w,h,k,set,mine);for(const c of kids)this.shape(c,master,to,k,set,mine);
 }
 private themed(s:Sheet,what:'fill'|'line'):string|undefined{const Name=what==='fill'?'Fill':'Line',page=this.sheetOfPage;return this.theme?.[what](num(s,`QuickStyle${Name}Color`,100),num(s,`QuickStyle${Name}Matrix`,100),num(page,'VariationColorIndex'),num(page,'VariationStyleIndex'))}
 private stroke(s:Sheet,k:number){
  const pattern=num(s,'LinePattern',1),none=pattern===0||num(s,'LineColorTrans')>=1;return {none,stroke:onWhite(colour(cell(s,'LineColor')??this.themed(s,'line'),INK),num(s,'LineColorTrans')),strokeWidth:Math.min(20,Math.max(.75,num(s,'LineWeight',.01)*Math.min(96,Math.max(k,48)))),lineType:LINE_OF[pattern]??'dash' as const};
 }
 private solid(s:Sheet):string{const c=cell(s,'FillForegnd')??this.themed(s,'fill');return c==='none'?c:onWhite(colour(c,'#ffffff'),num(s,'FillForegndTrans'))}
 private look(s:Sheet,k:number):{style:ShapeStyle;line:boolean;fill:string}{
  const {none,...line}=this.stroke(s,k),fill=num(s,'FillPattern',1)===0||num(s,'FillForegndTrans')>=1?'none':this.solid(s);if(num(s,'FillPattern',1)>1)this.note('漸層與花紋填色改成單一顏色');
  const size=Math.min(96,Math.max(6,Number(textCell(s,'Character','Size',mainRow(s))??.1111)*96)),align=textCell(s,'Paragraph','HorzAlign'),bits=Number(textCell(s,'Character','Style',mainRow(s))??0);let text=colour(textCell(s,'Character','Color',mainRow(s)),INK);if(contrast(text,fill==='none'?'#ffffff':fill)<1.5)text=contrast(INK,fill==='none'?'#ffffff':fill)>=3?INK:'#ffffff';
  return {style:{...line,opacity:1,fill,fontSize:round(size),textColor:text,fontFamily:familyOf(textCell(s,'Character','Font',mainRow(s))),...(bits&1?{bold:true as const}:{}),...(bits&2?{italic:true as const}:{}),textAlign:align==='0'?'left':align==='2'?'right':'center'},line:!none,fill};
 }
 private draw(s:Sheet,node:XmlNode,to:Affine,w:number,h:number,k:number,group:string,owner:readonly string[]){
  const {style,line,fill}=this.look(s,k),text=num(s,'HideText')?'':words(s).replace(/\r\n?|\u2028/g,'\n').replace(/[\x00-\x09\x0b-\x1f]/g,' ').replace(/\s+$/,'').slice(0,1900);let own:Shape|undefined,count=0;
  const picture=child(node,'ForeignData')??child(s.base?.node,'ForeignData');
  if(picture){const url=this.pictures.get(child(picture,'Rel')?.at.id??'');if(url){const b=box([to({x:0,y:0}),to({x:w,y:h})]);this.put(owner,group,{kind:'image',label:'',image:url,...b})}else this.note('有圖片的格式不支援，沒有帶入')}
  for(const g of [...sections(s,'Geometry')].sort((a,b)=>Number(a[0])-Number(b[0])).map(e=>e[1])){
   const flag=(n:string)=>Number(g.cells.get(n)?.at.V??0)!==0;if(flag('NoShow'))continue;const inside=flag('NoFill')?'none':fill,edge=line&&!flag('NoLine');if(inside==='none'&&!edge)continue;
   for(const path of outlines(g,w,h,()=>this.note('少數特殊曲線以直線代替'))){const q=this.path(path,to,{...style,fill:inside,...(edge?{}:{stroke:inside==='none'?style.stroke:inside,strokeWidth:.25})},group,owner);if(q){own=q;count++}}
  }
  if(own&&count===1&&own.glyph&&!(own.style!.fill!=='none')){const start=headOf(s,'Begin'),end=headOf(s,'End');if(start||end)own.style={...own.style!,...(start?{startHead:start}:{}),...(end?{endHead:end}:{})}}
  if(!text.trim())return;
  // Text in the middle of a plain box belongs to the box; any other text is placed where it stood.
  const tw=num(s,'TxtWidth',w),th=num(s,'TxtHeight',h),pin={x:num(s,'TxtPinX',w/2),y:num(s,'TxtPinY',h/2)},lx=num(s,'TxtLocPinX',tw/2),ly=num(s,'TxtLocPinY',th/2),mid={x:pin.x-lx+tw/2,y:pin.y-ly+th/2},vertical=cell(s,'VerticalAlign')??'1',centre=Math.abs(mid.x-w/2)<.02*Math.max(w,.1)&&Math.abs(mid.y-h/2)<.02*Math.max(h,.1);
  const size=style.fontSize,wide=Math.max(tw*k,1),label=wrap(text,w&&tw?wide:0,size),lines=label.split('\n').length;
  if(own&&count===1&&(own.kind==='rectangle'||own.kind==='ellipse'||own.kind==='block'&&!own.glyph&&!own.rings)&&centre&&vertical==='1'){own.label=label;return}
  const c=to(mid),high=lines*size*1.3,room=th*k,y=vertical==='0'?c.y-room/2:vertical==='2'?c.y+room/2-high:c.y-high/2,full=Math.max(wide,...label.split('\n').map(t=>textWidth(t,size)));
  const o=to({x:0,y:0}),e=to({x:1,y:0}),lean=Math.atan2(e.y-o.y,e.x-o.x)*180/Math.PI-num(s,'TxtAngle')*180/Math.PI,angle=Math.round((((lean%360)+360)%360)*100)/100,flipped=angle>179.9&&angle<180.1;
  this.put(owner,group,{kind:'annotation',label,x:c.x-full/2,y,width:full,height:high,style,...(angle>.1&&angle<359.9&&!flipped?{rotation:angle}:{})});
 }
 private path(path:Path,to:Affine,style:ShapeStyle,group:string,owner:readonly string[]):Shape|undefined{
  const from=to(path.from),pieces=path.pieces.map(q=>({to:to(q.to),...(q.c?{c:[to(q.c[0]),to(q.c[1])] as const}:{})})),points=[from,...pieces.flatMap(q=>[...(q.c??[]),q.to])],b=box(points),near=(a:P,c:P)=>Math.hypot(a.x-c.x,a.y-c.y)<.05;
  if(b.width<.01&&b.height<.01)return undefined;const end=pieces[pieces.length-1].to,closed=near(from,end),curved=pieces.some(q=>q.c);
  if(closed&&!curved){const corners=[from,...pieces.map(q=>q.to)].filter((p,i,a)=>!i||!near(p,a[i-1]));corners.pop();
   if(corners.length===4&&corners.every((p,i)=>{const q=corners[(i+1)%4];return Math.abs(p.x-q.x)<.05||Math.abs(p.y-q.y)<.05})&&b.width>.5&&b.height>.5)return this.put(owner,group,{kind:'rectangle',label:'',...b,style})}
  if(closed&&curved&&pieces.length===4&&pieces.every(q=>q.c)&&pieces.every(q=>[b.x,b.x+b.width].some(x=>Math.abs(q.to.x-x)<.05)&&Math.abs(q.to.y-b.y-b.height/2)<.05||[b.y,b.y+b.height].some(y=>Math.abs(q.to.y-y)<.05)&&Math.abs(q.to.x-b.x-b.width/2)<.05))return this.put(owner,group,{kind:'ellipse',label:'',...b,style});
  if(closed&&pieces.length===8&&pieces.filter(q=>q.c).length===4&&pieces.every((q,i)=>!!q.c!==!!pieces[(i+1)%8].c)&&points.every(p=>[p.x-b.x,b.x+b.width-p.x].some(v=>v<.05)||[p.y-b.y,b.y+b.height-p.y].some(v=>v<.05))){const corner=Math.min(...pieces.map((q,i)=>q.c?Math.abs(q.to.x-(i?pieces[i-1].to:from).x):Infinity));if(Math.abs(corner-ROUND*Math.min(b.width,b.height))<.6)return this.put(owner,group,{kind:'block',label:'',...b,ports:[],style})}
  // A level or upright line has no height or width of its own.
  const a={x:b.width<1?b.x-(1-b.width)/2:b.x,y:b.height<1?b.y-(1-b.height)/2:b.y,width:Math.max(1,b.width),height:Math.max(1,b.height)},n=(p:P)=>({x:Math.min(100,Math.max(0,(p.x-a.x)/a.width*100)),y:Math.min(100,Math.max(0,(p.y-a.y)/a.height*100))}),same=(p:P,q:P)=>p.x===q.x&&p.y===q.y,start=n(from);
  const glyph:NonNullable<Shape['glyph']>=[];let last=start;pieces.forEach((q,i)=>{const e=closed&&i===pieces.length-1?start:n(q.to),c=q.c?.map(n);
   if(curved){const [u,v]=c??[last,e];if(!(same(last,e)&&same(u,e)&&same(v,e)))glyph.push({kind:'cubic',x1:last.x,y1:last.y,cx1:u.x,cy1:u.y,cx2:v.x,cy2:v.y,x2:e.x,y2:e.y})}
   else if(!same(last,e))glyph.push({kind:'line',x1:last.x,y1:last.y,x2:e.x,y2:e.y});last=e});
  if(!glyph.length)return undefined;let first:Shape|undefined;for(let i=0;i<glyph.length;i+=MAX_GLYPH){const q=this.put(owner,group,{kind:'block',label:'',...a,ports:[],glyph:glyph.slice(i,i+MAX_GLYPH),style:closed&&glyph.length<=MAX_GLYPH?style:{...style,fill:'none'}});first??=q}return first;
 }
 /** One curve and nothing else. */
 private bent(s:Sheet,w:number,h:number){const all=[...sections(s,'Geometry').values()].flatMap(g=>outlines(g,w,h,()=>{}));return all.length===1&&all[0].pieces.length===1&&!!all[0].pieces[0].c}
 private track(s:Sheet,to:Affine,w:number,h:number):P[]|undefined{const all=[...sections(s,'Geometry').values()].filter(g=>Number(g.cells.get('NoShow')?.at.V??0)===0).flatMap(g=>outlines(g,w,h,()=>{}));return all.length===1&&all[0].pieces.length===1&&all[0].pieces[0].c?[all[0].from,...all[0].pieces[0].c,all[0].pieces[0].to].map(to):all.length===1&&all[0].pieces.every(q=>!q.c)?[all[0].from,...all[0].pieces.map(q=>q.to)].map(to).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.05):undefined}
 /** A line that was glued at both ends stays a wire, as long as both parts have a side to hold it. */
 private wire(s:Sheet,glue:Record<'BeginX'|'EndX',string>,to:Affine,w:number,h:number,k:number):boolean{
  const p=this.track(s,to,w,h),{none,...line}=this.stroke(s,k);if(!p||p.length<2||none)return false;
  const hold=(id:string,at:P)=>{let best:{q:Shape;x:number;y:number;d:number}|undefined;for(const key of this.made.get(id)??[]){const q=this.shapes.find(v=>v.id===key)!;if(!['rectangle','ellipse','block'].includes(q.kind)||q.kind==='ellipse'&&q.label||q.kind==='block'&&q.glyph&&q.style!.fill!=='none'&&!q.glyph.some(g=>g.kind==='ellipse')||(q.ports?.length??0)>=32)continue;
   const x=(at.x-q.x)/q.width,y=(at.y-q.y)/q.height,c=[{x:0,y},{x:1,y},{x,y:0},{x,y:1}].map(v=>({x:Math.min(1,Math.max(0,v.x)),y:Math.min(1,Math.max(0,v.y))})).map(v=>({...v,d:Math.hypot((v.x-x)*q.width,(v.y-y)*q.height)})).sort((a,b)=>a.d-b.d)[0];if(c.d<=NEAR&&(!best||c.d<best.d))best={q,...c}}return best};
  const a=hold(glue.BeginX,p[0]),b=hold(glue.EndX,p[p.length-1]);if(!a||!b||a.q===b.q)return false;
  const port=({q,x,y}:{q:Shape;x:number;y:number}):{shapeId:string;portId:string}=>{const ports:Port[]=[...(q.ports??[])],old=ports.find(v=>Math.hypot((v.x-x)*q.width,(v.y-y)*q.height)<.5);if(old)return {shapeId:q.id,portId:old.id};const id='p'+(ports.length+1);
   if(q.kind==='ellipse')q.glyph=[{kind:'ellipse',x:0,y:0,width:100,height:100,style:{stroke:q.style!.stroke,strokeWidth:q.style!.strokeWidth,lineType:q.style!.lineType,fill:q.style!.fill,opacity:1}}];q.kind='block';q.ports=[...ports,{id,x,y}];return {shapeId:q.id,portId:id}};
  const place=({q,x,y}:{q:Shape;x:number;y:number})=>({x:q.x+x*q.width,y:q.y+y*q.height}),start=place(a),stop=place(b),bends=p.slice(1,-1).map(v=>({...v})),follow=(from:P,was:P,v:{x:number;y:number}|undefined)=>{if(!v)return;if(Math.abs(was.x-v.x)<.05)v.x=from.x;else if(Math.abs(was.y-v.y)<.05)v.y=from.y};
  const path=this.bent(s,w,h)?'curved' as const:p.length===2&&Math.abs(p[0].x-p[1].x)>.05&&Math.abs(p[0].y-p[1].y)>.05?'straight' as const:undefined;if(!path){follow(start,p[0],bends[0]);follow(stop,p[p.length-1],bends[bends.length-1])}const label=words(s).replace(/\s+/g,' ').trim().slice(0,200),from=headOf(s,'Begin'),till=headOf(s,'End'),corner=num(s,'Rounding')*k,style:WireStyle={...line,opacity:1,...(corner>0&&corner<=1000?{cornerRadius:round(corner)}:{}),startArrow:!!from,endArrow:!!till,...(from?{startHead:from}:{}),...(till?{endHead:till}:{})};
  this.wires.push({id:'w'+(++this.n),from:port(a),to:port(b),style,...(path==='straight'?{path}:path?{path,bends}:{bends}),...(label?{label}:{})});return true;
 }
}
const type=(n:string)=>({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'} as Record<string,string>)[n.slice(n.lastIndexOf('.')+1).toLowerCase()];
/** Pages of a Visio drawing as pages of this program: shapes, text and wires that can be edited. Nothing in the file is run. */
export async function parseVsdx(bytes:ArrayBuffer):Promise<VisioFile>{
 const files=await readZip(bytes,n=>/^visio\/((_rels\/)?document\W[.a-z]+|theme\/.*\.xml|(pages|masters)\/.*\.(xml|rels)|media\/.*\.(png|jpe?g))$/i.test(n)),dec=new TextDecoder('utf-8'),xml=(n:string)=>{const b=files.get(n);return b&&parseXml(dec.decode(b).replace(/^\uFEFF/,''))};
 const links=(n:string)=>new Map(children(xml(n.replace(/([^/]+)$/,'_rels/$1.rels')),'Relationship').filter(r=>r.at.TargetMode!=='External').map(r=>[r.at.Id??'',new URL(r.at.Target??'','file:///'+n).pathname.slice(1)] as const));
 const list=xml('visio/pages/pages.xml');if(!list)throw Error('不是 Visio 圖檔（.vsdx），或裡面沒有頁面');
 const styles=new Map<string,Sheet>();for(const s of children(child(xml(ROOT+'.xml'),'StyleSheets'),'StyleSheet'))styles.set(s.at.ID??'',sheetOf(s,styles));
 const masters=new Map<string,XmlNode>(),from=links('visio/masters/masters.xml');for(const m of children(xml('visio/masters/masters.xml'),'Master')){const b=xml(from.get(child(m,'Rel')?.at.id??'')??'');if(b)masters.set(m.at.ID??'',b)}
 const themes=(from:string)=>{const t=[...links(from).values()].find(f=>/theme\/[^/]*\.xml$/.test(f)),x=t?xml(t):undefined;return x&&themeOf(x)},common=themes(ROOT+'.xml');
 const notes=new Map<string,true>(),note=(k:string)=>notes.set(k,true),pages:VisioPage[]=[],targets=links('visio/pages/pages.xml');
 for(const p of children(list,'Page')){
  const file=targets.get(child(p,'Rel')?.at.id??''),body=file?xml(file):undefined;if(!file||!body)continue;
  const pictures=new Map<string,string>();for(const [id,target] of links(file)){const b=files.get(target),t=type(target);if(b&&t&&b.length<2_200_000)pictures.set(id,`data:${t};base64,${base64(b)}`)}
  const drawing=new PageReader(p,body,masters,styles,pictures,themes(file)??common,note).read();if(drawing.shapes.length)pages.push({id:p.at.ID??'',...(p.at.BackPage===undefined||p.at.BackPage===p.at.ID?{}:{background:p.at.BackPage}),name:(p.at.Name??p.at.NameU??'').replace(/[\x00-\x1f]/g,'').trim().slice(0,100)||'頁面',drawing});
 }
 if(!pages.length)throw Error('這份 Visio 檔裡沒有可以帶入的圖形');
 // A background may have one of its own in the file; here there is one layer of them, and one that no page uses is left out.
 const base=new Set(children(list,'Page').filter(p=>p.at.Background==='1').map(p=>p.at.ID??'')),used=new Set(pages.filter(p=>!base.has(p.id)).map(p=>p.background)),kept=pages.filter(p=>!base.has(p.id)||used.has(p.id)||pages.every(q=>base.has(q.id))).map(p=>{const {background,...rest}=p;return background!==undefined&&!base.has(p.id)&&base.has(background)&&pages.some(q=>q.id===background)?{...rest,background}:rest});if(pages.some(p=>base.has(p.id)&&p.background!==undefined))note('背景頁自己的背景沒有帶入');
 return {pages:kept,notes:[...notes.keys()]};
}
