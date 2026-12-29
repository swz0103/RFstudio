import {isLoose,withDots} from './junction';
import {textParts} from '../format/rich-text';
import {FONT_FAMILIES,isFontFamily} from '../format/fonts';
import {writeZip} from '../format/zip-write';
import {type DrawingPage,isBackground,PAGE_WORDS,sheetsOf} from './book';
import {boundsOf,contoursOf,type Contour,type P,type Seg} from './contours';
import {type Connector,type Drawing,type Shape,type Port,type ShapeStyle,SIDE_PORTS,defaultStyle,defaultWireStyle,layerNames,portPosition,shapeBounds,shapeLayer,shapePorts,transformPoint,vectorNodes,wireCurve,wirePoints} from './drawing';
import {type ArrowHead,type HeadKind,type LineType,PLAIN_HEAD} from './line-ends';
import {gridAt,paperOf} from './page-setup';
import {backParts,type Box,caption,overParts,textWidth,wireText,wireTextPlace} from './svg';
import {spec} from './symbols';
/** Writes pages as a Visio drawing (.vsdx): parts and groups stay parts and groups, wires are connectors glued to them. */
const NS='http://schemas.microsoft.com/office/visio/2012/main',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PACK='http://schemas.openxmlformats.org/package/2006',MS='http://schemas.microsoft.com/visio/2010/relationships',HEAD='<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n';
const ARROW:Record<HeadKind,number>={triangle:13,hollow:14,open:1,stealth:5,diamond:11,hollowdiamond:22,dot:10,circle:20,square:21,bar:25,slash:9},ARROW_SIZE=[.75,.85,1,1.3,1.7,2.4,3.2],LINE:Record<LineType,number>={solid:1,dash:2,dot:3,dashdot:4,dashdotdot:5,longdash:16};
/** Where the parts of the file lie. */
const DOC='visio/document',BOOK=DOC+'.xml';
const FIELD=['PAGENAME()','PAGENUMBER()','PAGECOUNT()'];
const xml=(t:string)=>t.replace(/[\x00-\x08\x0b-\x1f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const num=(v:number)=>String(+v.toFixed(6)),inch=(v:number)=>num(v/96);
const cell=(n:string,v:string|number,f='',u='')=>`<Cell N="${n}" V="${typeof v==='number'?num(v):xml(v)}"${u?` U="${u}"`:''}${f?` F="${xml(f)}"`:''}/>`;
const section=(n:string,rows:string,ix?:number)=>`<Section N="${n}"${ix===undefined?'':` IX="${ix}"`}>${rows}</Section>`,row=(ix:number,cells:string,type='')=>`<Row${type?` T="${type}"`:''} IX="${ix}">${cells}</Row>`;
interface Look{readonly stroke:string;readonly strokeWidth:number;readonly lineType:LineType;readonly opacity:number}
interface Run{readonly look:Look;fill:string;readonly items:{readonly c:Contour;readonly filled:boolean}[]}
/** Lines of one look and at most one filled area, unless the areas are meant to cut holes into each other. */
function runsOf(s:Shape):Run[]{
 const a=s.style??defaultStyle,out:Run[]=[],holes=!!s.rings||s.ports?.length===0&&!vectorNodes(s);
 for(const c of contoursOf(s)){
  const q=c.style,look:Look={stroke:q?.stroke??a.stroke,strokeWidth:q?.strokeWidth??a.strokeWidth,lineType:q?.lineType??a.lineType,opacity:a.opacity*(q?.opacity??1)},fill=!c.closed||c.fill==='none'?'none':c.fill==='ink'?look.stroke:q?.fill??a.fill,last=out[out.length-1];
  if(!c.line&&fill==='none')continue;const item={c,filled:fill!=='none'};
  if(last&&JSON.stringify(last.look)===JSON.stringify(look)&&(!item.filled||last.fill==='none'&&!holes||holes&&(last.fill===fill||last.fill==='none'))){last.items.push(item);if(item.filled)last.fill=fill}else out.push({look,fill,items:[item]});
 }
 return out;
}
const lineCells=(q:Look,flat=false)=>cell('LineWeight',q.strokeWidth/96)+cell('LineColor',q.stroke)+cell('LinePattern',LINE[q.lineType])+cell('LineColorTrans',1-q.opacity)+cell('LineCap',flat?1:0);
const headCells=(end:'Begin'|'End',h:ArrowHead|undefined)=>h?cell(end+'Arrow',ARROW[h.kind])+cell(end+'ArrowSize',ARROW_SIZE.reduce((b,v,i)=>Math.abs(v-h.size)<Math.abs(ARROW_SIZE[b]-h.size)?i:b,0)):'';
/** Lines and curves as fractions of a box, so that the shape can be stretched. */
function geometry(segs:readonly Seg[],closed:boolean,to:(p:P)=>P,ix:number,filled:boolean,line:boolean):string{
 const at=(p:P,x='X',y='Y')=>{const q=to(p);return cell(x,q.x)+cell(y,q.y)};let rows=row(1,at(segs[0].a),'RelMoveTo'),n=1;
 segs.forEach((s,i)=>{const end=closed&&i===segs.length-1?segs[0].a:s.b;rows+=row(++n,s.c?at(end)+at(s.c[0],'A','B')+at(s.c[1],'C','D'):at(end),s.c?'RelCubBezTo':'RelLineTo')});
 return section('Geometry',cell('NoFill',filled?0:1)+cell('NoLine',line?0:1)+cell('NoShow',0)+cell('NoSnap',0)+rows,ix);
}
interface Words{readonly text:string;readonly size:number;readonly soft?:boolean}
interface Face{readonly colour:string;readonly font:string;readonly asian:string;readonly bold:boolean;readonly italic:boolean;readonly opacity:number}
const faceOf=(a:ShapeStyle):Face=>{const f=a.fontFamily??'sans-serif',name=f==='serif'?'Times New Roman':f==='monospace'?'Courier New':isFontFamily(f)&&f!=='inter'?FONT_FAMILIES[f][0]:'Arial',asian=/[\u2e80-\uffff]/.test(name)?name:'Microsoft JhengHei';return {colour:a.textColor,font:name,asian,bold:!!a.bold,italic:!!a.italic,opacity:a.opacity}};
/** Text in a box of its own; `in` says where the box of the shape starts. Words of a page become fields that Visio fills in. */
function words(lines:readonly Words[],box:Box,align:'start'|'middle'|'end',a:Face,of:Box,fields?:readonly string[]):{cells:string;sections:string;text:string}{
 const looks:string[]=[],rows:string[]=[],used:string[]=[];let text='';const wear=(size:number,soft:boolean,pos:number,bold=a.bold,italic=a.italic)=>{const key=[size,soft,pos,bold,italic].join();let i=looks.indexOf(key);if(i<0){i=looks.push(key)-1;rows.push(row(i,cell('Font',a.font)+cell('Color',a.colour)+cell('Style',(bold?1:0)+(italic?2:0))+cell('Case',0)+cell('Pos',pos)+cell('FontScale',1)+cell('Size',size/96)+cell('ColorTrans',1-a.opacity*(soft?.72:1))+cell('AsianFont',a.asian)+cell('LangID','zh-TW')))}return `<cp IX="${i}"/>`};
 lines.forEach((l,i)=>{for(const p of textParts(l.text)){text+=wear(l.size,!!l.soft,p.level===1?1:p.level===-1?2:0,a.bold||p.bold,a.italic||p.italic);
  for(const t of fields?p.text.split(/(\{頁名\}|\{頁次\}|\{總頁數\})/):[p.text]){const k=fields?PAGE_WORDS.indexOf(t as typeof PAGE_WORDS[number]):-1;if(k<0){text+=xml(t);continue}text+=`<fld IX="${used.length}">${xml(fields![k])}</fld>`;used.push(row(used.length,cell('Value',fields![k],FIELD[k],'STR')+cell('Format','esc(0)','FIELDPICTURE(0)','STR')+cell('Type',0)+cell('UICat',0)+cell('UICod',0)+cell('UIFmt',0)))}}
  if(i<lines.length-1)text+='\n'});
 const wide=Math.max(box.width*1.2+6,textWidth('00',lines[0].size)),x=align==='start'?box.x:align==='end'?box.x+box.width-wide:box.x+box.width/2-wide/2;
 return {cells:cell('TxtPinX',(x+wide/2-of.x)/96)+cell('TxtPinY',(of.y+of.height-box.y-box.height/2)/96)+cell('TxtWidth',wide/96)+cell('TxtHeight',box.height/96)+cell('TxtLocPinX',wide/192,'TxtWidth*0.5')+cell('TxtLocPinY',box.height/192,'TxtHeight*0.5')+cell('TxtAngle',0)+['LeftMargin','RightMargin','TopMargin','BottomMargin'].map(n=>cell(n,0)).join('')+cell('VerticalAlign',1),
  sections:section('Character',rows.join(''))+section('Paragraph',row(0,cell('SpLine',-1.15)+cell('HorzAlign',align==='start'?0:align==='end'?2:1)))+(used.length?section('Field',used.join('')):''),text:`<Text>${text}</Text>`};
}
const placed=(b:Box,of:Box,more='')=>cell('PinX',(b.x+b.width/2-of.x)/96)+cell('PinY',(of.y+of.height-b.y-b.height/2)/96)+cell('Width',b.width/96)+cell('Height',b.height/96)+cell('LocPinX',b.width/192,'Width*0.5')+cell('LocPinY',b.height/192,'Height*0.5')+more;
const union=(list:readonly Box[]):Box=>{const x=Math.min(...list.map(b=>b.x)),y=Math.min(...list.map(b=>b.y));return {x,y,width:Math.max(...list.map(b=>b.x+b.width))-x,height:Math.max(...list.map(b=>b.y+b.height))-y}};
const solid=(b:Box):Box=>({x:b.width<.1?b.x-(.1-b.width)/2:b.x,y:b.height<.1?b.y-(.1-b.height)/2:b.y,width:Math.max(.1,b.width),height:Math.max(.1,b.height)});
class PageWriter{
 private n=0;private readonly sheets=new Map<string,number>();private readonly connects:string[]=[];readonly pictures:string[]=[];private readonly seen:readonly Shape[];private readonly back:ReadonlySet<string>;private readonly layers:readonly string[];
 constructor(private readonly d:Drawing,private readonly fields:readonly string[]|undefined,private readonly media:(data:string)=>string|undefined){this.seen=d.shapes.filter(s=>!s.hidden&&!isLoose(s));this.back=backParts(this.seen);this.layers=layerNames(d)}
 private open(type:string,id:number,cells:string,member=''){return `<Shape ID="${id}" Type="${type}" LineStyle="0" FillStyle="0" TextStyle="0">${cells}${member}`}
 private member(s:Shape){return this.layers.length>1?cell('LayerMember',String(this.layers.indexOf(shapeLayer(s)))):''}
 private body(run:Run,of:Box,id:number,box:Box,extra='',tail=''){
  const at=(p:P)=>({x:(p.x-box.x)/box.width,y:(box.y+box.height-p.y)/box.height}),filled=run.fill!=='none';
  return this.open('Shape',id,placed(box,of)+lineCells(run.look)+cell('FillForegnd',filled?run.fill:'#ffffff')+cell('FillPattern',filled?1:0)+cell('FillForegndTrans',1-run.look.opacity)+extra)+run.items.map((q,i)=>geometry(q.c.segs,q.c.closed,at,i,q.filled,q.c.line)).join('')+tail;
 }
 /** Ports of a part; of a drawn shape only the places a wire holds on to. */
 private held(s:Shape):readonly Port[]{const own=shapePorts(s);if(own.length)return own;const used=new Set(this.d.connectors.flatMap(w=>[w.from,w.to]).filter(e=>e.shapeId===s.id).map(e=>e.portId));return used.size?SIDE_PORTS.filter(p=>used.has(p.id)):own}
 /** One part: a single shape where that says everything, else a group of its lines and letters. */
 private part(s:Shape,of:Box):string{
  const a=s.style??defaultStyle,id=++this.n,runs=s.kind==='image'?[]:runsOf(s),marks=s.glyph||s.rings||s.bare?[]:spec(s.kind).marks??[],said=caption(s),frame=solid(union([shapeBounds(s),...(runs.length?[boundsOf(runs.flatMap(r=>r.items.map(q=>q.c)))]:[])]));this.sheets.set(s.id,id);
  const w=said.lines.length?words(said.lines,said.box,said.anchor,faceOf(a),frame,this.fields):{cells:'',sections:'',text:''},ports=this.held(s).map((p,i)=>{const q=transformPoint(s,p.x*s.width,p.y*s.height);return row(i,cell('X',(q.x-frame.x)/96,`Width*${num((q.x-frame.x)/frame.width)}`)+cell('Y',(frame.y+frame.height-q.y)/96,`Height*${num((frame.y+frame.height-q.y)/frame.height)}`)+cell('DirX',0)+cell('DirY',0)+cell('Type',0)+cell('AutoGen',0)+cell('Prompt',''),'Connection')}),glue=ports.length?section('Connection',ports.join('')):'';
  const own=w.cells+this.member(s),tail=w.sections+glue+w.text+'</Shape>';
  if(s.kind==='image'){
   const box={x:s.x,y:s.y,width:s.width,height:s.height},file=s.image&&this.media(s.image);if(!file)return '';let k=this.pictures.indexOf(file);if(k<0)k=this.pictures.push(file)-1;
   return this.open('Foreign',id,placed(box,of,cell('Angle',-(s.rotation??0)*Math.PI/180)+cell('FlipX',s.flipX?1:0)+cell('FlipY',s.flipY?1:0))+cell('ImgOffsetX',0)+cell('ImgOffsetY',0)+cell('ImgWidth',s.width/96,'Width*1')+cell('ImgHeight',s.height/96,'Height*1')+cell('LinePattern',0)+own)+tail.replace('</Shape>',`<ForeignData ForeignType="Bitmap" CompressionType="${/\.png$/.test(file)?'PNG':'JPEG'}"><Rel r:id="rId${k+1}"/></ForeignData></Shape>`);
  }
  if(!runs.length&&!marks.length)return this.open('Shape',id,placed(frame,of)+cell('LinePattern',0)+cell('FillPattern',0)+own)+tail;
  const ends=(r:Run)=>r.items.length===1&&!r.items[0].c.closed?headCells('Begin',a.startHead)+headCells('End',a.endHead)+(a.cap==='flat'?cell('LineCap',1):''):'';
  if(runs.length===1&&!marks.length)return this.body(runs[0],of,id,frame,ends(runs[0])+own,tail);
  const inner=runs.map(r=>this.body(r,frame,++this.n,solid(boundsOf(r.items.map(q=>q.c))),ends(r))+'</Shape>').join('')+marks.map(m=>{
   const q=transformPoint(s,m.x*s.width/100,m.y*s.height/100),size=m.size*Math.min(s.width,s.height)/100*(m.size>28?.9:1),wide=Math.max(4,textWidth(m.text,size)),box={x:q.x-wide/2,y:q.y-size*.6,width:wide,height:size*1.2},t=words([{text:m.text,size}],box,'middle',{...faceOf(a),colour:a.stroke,font:'Arial',bold:true},box);
   return this.open('Shape',++this.n,placed(box,frame)+cell('LinePattern',0)+cell('FillPattern',0)+t.cells)+t.sections+t.text+'</Shape>'}).join('');
  return this.open('Group',id,placed(frame,of)+cell('LinePattern',0)+cell('FillPattern',0)+own)+w.sections+glue+w.text+`<Shapes>${inner}</Shapes></Shape>`;
 }
 private wire(w:Connector,of:Box):string{
  const d=this.d,id=++this.n,s=w.style??defaultWireStyle,a=portPosition(d,w.from),b=portPosition(d,w.to),curve=w.path==='curved'?wireCurve(d,w):undefined,path=wirePoints(d,w).filter((p,i,l)=>!i||p.x!==l[i-1].x||p.y!==l[i-1].y);
  const segs:Seg[]=curve?[curve]:path.slice(1).map((p,i)=>({a:path[i],b:p}));if(!segs.length)segs.push({a,b});
  // A level or upright connector has no height or width; Visio then gives it a quarter inch around the line.
  const FLAT=24,dx=b.x-a.x,dy=a.y-b.y,thinX=Math.abs(dx)<.01,thinY=Math.abs(dy)<.01,wide=thinX?FLAT:dx,high=thinY?FLAT:dy,to=(p:P)=>({x:thinX?(p.x-a.x+FLAT/2)/FLAT:(p.x-a.x)/wide,y:thinY?(a.y-p.y+FLAT/2)/FLAT:(a.y-p.y)/high});
  const ax=(a.x-of.x)/96,ay=(of.y+of.height-a.y)/96,bx=(b.x-of.x)/96,by=(of.y+of.height-b.y)/96,ends=[w.from,w.to].map(e=>({sheet:this.sheets.get(e.shapeId),k:this.held(d.shapes.find(q=>q.id===e.shapeId)!).findIndex(p=>p.id===e.portId)+1})),glue=(i:number)=>ends[i].sheet===undefined?undefined:`PAR(PNT(Sheet.${ends[i].sheet}!Connections.X${ends[i].k},Sheet.${ends[i].sheet}!Connections.Y${ends[i].k}))`;
  // An end in the open holds on to nothing.
  ends.forEach((e,i)=>e.sheet!==undefined&&this.connects.push(`<Connect FromSheet="${id}" FromCell="${i?'EndX':'BeginX'}" FromPart="${i?12:9}" ToSheet="${e.sheet}" ToCell="Connections.X${e.k}" ToPart="${99+e.k}"/>`));
  let t={cells:'',sections:'',text:''};if(w.label){const at=wireTextPlace(d,w),size=wireText(w),n=textWidth(w.label,size),box=at.level?{x:at.x-n/2,y:at.y-7-size,width:n,height:size*1.2}:{x:at.x+8,y:at.y-size*.6,width:n,height:size*1.2},corner={x:Math.min(a.x,a.x+wide)-(thinX?FLAT/2:0),y:0,width:0,height:0};
   // The box of a connector starts at its first end; its sides may run backwards.
   t=words([{text:w.label,size}],box,at.level?'middle':'start',{...faceOf({...defaultStyle,fontFamily:'inter'}),colour:s.stroke,opacity:s.opacity},{...corner,x:thinX?a.x-FLAT/2:a.x,y:thinY?a.y+FLAT/2:a.y})}
  const kind=w.path==='straight'?cell('ShapeRouteStyle',2)+cell('ConLineRouteExt',1):cell('ShapeRouteStyle',1)+cell('ConLineRouteExt',curve?2:1);
  return this.open('Shape',id,cell('PinX',(ax+bx)/2,'GUARD((BeginX+EndX)/2)')+cell('PinY',(ay+by)/2,'GUARD((BeginY+EndY)/2)')+cell('Width',wide/96,thinX?'GUARD(0.25DL)':'GUARD(EndX-BeginX)')+cell('Height',high/96,thinY?'GUARD(0.25DL)':'GUARD(EndY-BeginY)')+cell('LocPinX',wide/192,'GUARD(Width*0.5)')+cell('LocPinY',high/192,'GUARD(Height*0.5)')+cell('Angle',0,'GUARD(0DA)')+cell('FlipX',0,'GUARD(FALSE)')+cell('FlipY',0,'GUARD(FALSE)')
   +cell('BeginX',ax,glue(0))+cell('BeginY',ay,glue(0))+cell('EndX',bx,glue(1))+cell('EndY',by,glue(1))+cell('ObjType',2)+kind+cell('ConFixedCode',w.path||w.autoRouteClearance!==undefined?0:2)+lineCells(s,s.cap!=='round')+cell('Rounding',curve?0:(s.cornerRadius??0)/96)+cell('FillPattern',0)+headCells('Begin',s.startArrow?s.startHead??PLAIN_HEAD:undefined)+headCells('End',s.endArrow?s.endHead??PLAIN_HEAD:undefined)+t.cells)
   +t.sections+geometry(segs,false,to,0,false,true)+t.text+'</Shape>';
 }
 /** What stands directly in this group: frames behind the wires, the wires that stay inside it, then the parts. */
 private level(list:readonly Shape[],wires:readonly Connector[],path:string,of:Box):string{
  const deep=path?path.split('/').length:0,groups=new Map<string,Shape[]>(),single:Shape[]=[];for(const s of list){const g=s.groupId?.split('/').slice(0,deep+1);if(!g||g.length<=deep){single.push(s);continue}const k=g.join('/');groups.set(k,[...(groups.get(k)??[]),s])}
  const order=new Map(this.seen.map((s,i)=>[s.id,i])),units=[...single.map(s=>({at:order.get(s.id)!,behind:this.back.has(s.id),write:()=>this.part(s,of)})),...[...groups].map(([g,all])=>({at:order.get(all[all.length-1].id)!,behind:all.every(s=>this.back.has(s.id)),write:()=>{
   const id=++this.n,box=solid(union(all.map(shapeBounds))),own=wires.filter(w=>[w.from,w.to].every(e=>all.some(s=>s.id===e.shapeId)));return this.open('Group',id,placed(box,of)+cell('LinePattern',0)+cell('FillPattern',0))+`<Shapes>${this.level(all,own,g,box)}</Shapes></Shape>`}}))].sort((a,b)=>a.at-b.at);
  const here=wires.filter(w=>![...groups.values()].some(all=>[w.from,w.to].every(e=>all.some(s=>s.id===e.shapeId))));
  const low=units.filter(u=>u.behind).map(u=>u.write()).join(''),high=units.filter(u=>!u.behind).map(u=>u.write()).join('');
  // The connectors name the sheets they hold on to, so these are numbered first.
  const top=here.filter(w=>overParts(this.d,w));return low+here.filter(w=>!top.includes(w)).map(w=>this.wire(w,of)).join('')+high+top.map(w=>this.wire(w,of)).join('');
 }
 write():string{
  const paper={x:0,y:0,...paperOf(this.d.page)},ids=new Set(this.seen.map(s=>s.id)),colour=this.d.page?.color;let out='';
  if(colour&&colour.toLowerCase()!=='#ffffff')out+=this.open('Shape',++this.n,placed(paper,paper)+cell('LinePattern',0)+cell('FillForegnd',colour)+cell('FillPattern',1)+cell('LockSelect',1))+geometry([[0,0],[1,0],[1,1],[0,1]].map((p,i,l)=>({a:{x:p[0],y:p[1]},b:{x:l[(i+1)%4][0],y:l[(i+1)%4][1]}})),true,p=>p,0,true,false)+'</Shape>';
  for(const s of this.d.shapes)if(isLoose(s)&&!s.hidden)ids.add(s.id);out+=this.level(this.seen,this.d.connectors.filter(w=>ids.has(w.from.shapeId)&&ids.has(w.to.shapeId)),'',paper);
  return HEAD+`<PageContents xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve">${out?`<Shapes>${out}</Shapes>`:''}${this.connects.length?`<Connects>${this.connects.join('')}</Connects>`:''}</PageContents>`;
 }
}
/** Every kind of picture that Visio can show; others have to be changed before. */
const pictureType=(data:string)=>/^data:image\/png;/.test(data)?'png':/^data:image\/jpeg;/.test(data)?'jpeg':undefined;
const styleSheet=()=>`<StyleSheet ID="0" NameU="No Style" Name="No Style">${cell('EnableLineProps',1)+cell('EnableFillProps',1)+cell('EnableTextProps',1)+cell('LineWeight',.01)+cell('LineColor','#000000')+cell('LinePattern',1)+cell('Rounding',0)+cell('EndArrowSize',2)+cell('BeginArrowSize',2)+cell('BeginArrow',0)+cell('EndArrow',0)+cell('LineCap',0)+cell('LineColorTrans',0)+cell('FillForegnd','#ffffff')+cell('FillBkgnd','#000000')+cell('FillPattern',1)+cell('FillForegndTrans',0)+cell('ShdwPattern',0)+cell('VerticalAlign',1)+cell('TextBkgnd',0)+cell('DefaultTabStop',.5)+cell('TextDirection',0)}${section('Character',row(0,cell('Font','Arial')+cell('Color','#000000')+cell('Style',0)+cell('Case',0)+cell('Pos',0)+cell('FontScale',1)+cell('Size',.1111111)+cell('AsianFont','Microsoft JhengHei')))}${section('Paragraph',row(0,cell('IndFirst',0)+cell('IndLeft',0)+cell('IndRight',0)+cell('SpLine',-1.2)+cell('SpBefore',0)+cell('SpAfter',0)+cell('HorzAlign',1)+cell('Bullet',0)))}</StyleSheet>`;
export interface VisioOut{readonly bytes:Uint8Array;/** What the file does not hold, in words. */readonly notes:readonly string[]}
export function writeVsdx(all:readonly DrawingPage[],only?:string):VisioOut{
 const notes=new Set<string>(),enc=new TextEncoder(),files:{name:string;bytes:Uint8Array}[]=[],put=(name:string,text:string)=>files.push({name,bytes:enc.encode(text)}),fronts=sheetsOf(all);
 const front=only===undefined?fronts:all.filter(p=>p.id===only),pages=[...front,...all.filter(p=>front.some(f=>f.background===p.id)&&!front.includes(p))];if(!pages.length)throw Error('沒有可以輸出的頁面');
 const known=new Map<string,string>(),media=(data:string)=>{const type=pictureType(data);if(!type){notes.add('有圖片的格式 Visio 不支援，沒有寫入');return undefined}let name=known.get(data);if(!name){name=`image${known.size+1}.${type}`;known.set(data,name);files.push({name:'visio/media/'+name,bytes:Uint8Array.from(atob(data.slice(data.indexOf(',')+1)),c=>c.charCodeAt(0))})}return name};
 const names=new Set<string>(),unique=(n:string)=>{const base=n.replace(/[\x00-\x1f]/g,' ').trim()||'頁面';let v=base.slice(0,31),k=2;while(names.has(v.toLowerCase())){const end=' '+k++;v=base.slice(0,31-end.length)+end}names.add(v.toLowerCase());return v};
 let list='';pages.forEach((p,i)=>{
  const d=withDots(p.drawing),back=isBackground(all,p.id),name=unique(p.name),paper=paperOf(d.page),g=gridAt(d.page,1),shown=back?front.find(f=>f.background===p.id)??p:p,fields=back?[shown.name,String(fronts.findIndex(f=>f.id===shown.id)+1),String(fronts.length)]:undefined,w=new PageWriter(d,fields,media),layers=layerNames(d),under=p.background===undefined?-1:pages.findIndex(q=>q.id===p.background);
  if(d.shapes.some(s=>s.hidden))notes.add('隱藏的圖形沒有寫入');
  put(`visio/pages/page${i+1}.xml`,w.write());if(w.pictures.length)put(`visio/pages/_rels/page${i+1}.xml.rels`,HEAD+`<Relationships xmlns="${PACK}/relationships">${w.pictures.map((f,k)=>`<Relationship Id="rId${k+1}" Type="${REL}/image" Target="../media/${f}"/>`).join('')}</Relationships>`);
  list+=`<Page ID="${i}" NameU="${xml(name)}" Name="${xml(name)}"${back?' Background="1"':''}${under>=0?` BackPage="${under}"`:''} ViewScale="-1" ViewCenterX="${inch(paper.width/2)}" ViewCenterY="${inch(paper.height/2)}"><PageSheet LineStyle="0" FillStyle="0" TextStyle="0">${cell('PageWidth',paper.width/96)+cell('PageHeight',paper.height/96)+cell('PageScale',1/25.4,'','MM')+cell('DrawingScale',1/25.4,'','MM')+cell('DrawingSizeType',0)+cell('DrawingScaleType',0)+cell('XGridDensity',g.auto?8:0)+cell('YGridDensity',g.auto?8:0)+cell('XGridSpacing',g.auto?0:g.gap/96)+cell('YGridSpacing',g.auto?0:g.gap/96)+cell('XRulerOrigin',g.x/96)+cell('YRulerOrigin',(paper.height-g.y)/96)+cell('XGridOrigin',g.x/96)+cell('YGridOrigin',(paper.height-g.y)/96)+cell('LineJumpStyle',1)+cell('LineJumpCode',d.page?.flat?0:1)+cell('PrintPageOrientation',paper.width>paper.height?2:1)}${layers.length>1?section('Layer',layers.map((n,k)=>row(k,cell('Name',k?n:'預設圖層')+cell('Color',255)+cell('Status',0)+cell('Visible',1)+cell('Print',1)+cell('Active',0)+cell('Lock',0)+cell('Snap',1)+cell('Glue',1)+cell('NameUniv',k?n:'Default')+cell('ColorTrans',0))).join('')):''}</PageSheet><Rel r:id="rId${i+1}"/></Page>`;
 });
 const rels=(items:readonly (readonly [string,string])[])=>HEAD+`<Relationships xmlns="${PACK}/relationships">${items.map(([type,target],i)=>`<Relationship Id="rId${i+1}" Type="${type}" Target="${target}"/>`).join('')}</Relationships>`;
 put('[Content_Types].xml',HEAD+`<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/${BOOK}" ContentType="application/vnd.ms-visio.drawing.main+xml"/><Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>${pages.map((_,i)=>`<Override PartName="/visio/pages/page${i+1}.xml" ContentType="application/vnd.ms-visio.page+xml"/>`).join('')}<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);
 put('_rels/.rels',rels([[MS+'/document',BOOK],[REL+'/extended-properties','docProps/app.xml']]));put('docProps/app.xml',HEAD+'<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>RF Studio</Application></Properties>');
 put(BOOK,HEAD+`<VisioDocument xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0"><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>34</SnapExtensions><DynamicGridEnabled>1</DynamicGridEnabled></DocumentSettings><StyleSheets>${styleSheet()}</StyleSheets></VisioDocument>`);
 put(BOOK.replace('/','/_rels/')+'.rels',rels([[MS+'/pages','pages/pages.xml']]));put('visio/pages/pages.xml',HEAD+`<Pages xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve">${list}</Pages>`);put('visio/pages/_rels/pages.xml.rels',rels(pages.map((_,i)=>[MS+'/page',`page${i+1}.xml`] as const)));
 // The list of contents comes first in the archive.
 files.sort((a,b)=>Number(b.name.startsWith('['))-Number(a.name.startsWith('[')));return {bytes:writeZip(files),notes:[...notes]};
}
