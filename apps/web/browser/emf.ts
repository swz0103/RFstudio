import {dashed,Emf,type Figure,type Pt,type Rgb} from '../../../packages/format/emf';
import {readPath} from '../../../packages/rf-visio/contours';
/** The drawing with a font every Office has: Inter lives in the browser only, and a metafile cannot carry it. */
export const officeFonts=(svg:string)=>svg.replace(/<style>[\s\S]*?<\/style>/g,'').replace(/font-family="Inter,\s*/g,'font-family="');
const GENERIC:Record<string,string>={'sans-serif':'Arial',serif:'Times New Roman',monospace:'Courier New',inter:'Arial'},ASIAN=/[\u2e80-\ud7ff\ud800-\udfff\uf900-\ufaff\ufe30-\uffef]/,WHITE:Rgb=[255,255,255],MOST=2400;
const ownAsian=(font:string)=>/jhenghei|mingliu|kai|[\u2e80-\ud7ff]/i.test(font);
function paint(v:string):{rgb:Rgb;a:number}|undefined{const m=/^rgba?\(([^)]*)\)/.exec(v),n=m?.[1].split(/[\s,/]+/).map(Number);return n&&n.length>=3&&n.every(Number.isFinite)?{rgb:[Math.round(n[0]),Math.round(n[1]),Math.round(n[2])],a:n[3]??1}:undefined}
const over=(c:Rgb,a:number):Rgb=>a>=1?c:[0,1,2].map(i=>Math.round(c[i]*a+255*(1-a))) as unknown as Rgb;
const num=(e:Element,n:string,d=0)=>{const v=parseFloat(e.getAttribute(n)??'');return Number.isFinite(v)?v:d};
/** Any basic shape as a path. */
function outline(e:Element):string{
 const n=(k:string)=>num(e,k);
 switch(e.tagName){
  case 'path':return e.getAttribute('d')??'';
  case 'line':return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
  case 'polyline':case 'polygon':{const p=(e.getAttribute('points')??'').trim();return p?`M${p}${e.tagName==='polygon'?'Z':''}`:''}
  case 'circle':case 'ellipse':{const x=n('cx'),y=n('cy'),r=n('r')||n('rx'),q=n('r')||n('ry');return r>0&&q>0?`M${x+r} ${y}A${r} ${q} 0 0 1 ${x} ${y+q}A${r} ${q} 0 0 1 ${x-r} ${y}A${r} ${q} 0 0 1 ${x} ${y-q}A${r} ${q} 0 0 1 ${x+r} ${y}Z`:''}
  case 'rect':{const x=n('x'),y=n('y'),w=n('width'),h=n('height');if(!(w>0&&h>0))return '';const r=Math.min(num(e,'rx',n('ry')),w/2),q=Math.min(num(e,'ry',n('rx')),h/2);
   return r>0&&q>0?`M${x+r} ${y}H${x+w-r}A${r} ${q} 0 0 1 ${x+w} ${y+q}V${y+h-q}A${r} ${q} 0 0 1 ${x+w-r} ${y+h}H${x+r}A${r} ${q} 0 0 1 ${x} ${y+h-q}V${y+q}A${r} ${q} 0 0 1 ${x+r} ${y}Z`:`M${x} ${y}H${x+w}V${y+h}H${x}Z`}
  default:return '';
 }
}
const place=(m:DOMMatrix,p:Pt):Pt=>({x:m.a*p.x+m.c*p.y+m.e,y:m.b*p.x+m.d*p.y+m.f}),scale=(m:DOMMatrix)=>Math.sqrt(Math.abs(m.a*m.d-m.b*m.c));
const figures=(d:string,m:DOMMatrix):Figure[]=>readPath(d).map(q=>({from:place(m,q.segs[0].a),to:q.segs.map(s=>({p:place(m,s.b),c:s.c?[place(m,s.c[0]),place(m,s.c[1])] as const:undefined})),closed:q.closed}));
/** A dot is a line shorter than one unit; a pen of a metafile needs a real step. */
const visible=(list:readonly Figure[])=>list.map(f=>f.to.every(s=>!s.c&&Math.abs(s.p.x-f.from.x)<1&&Math.abs(s.p.y-f.from.y)<1)?{...f,to:[{p:{x:f.from.x+1,y:f.from.y}}]}:f);
/** The letters of a text that take part in its layout, each with the element that gives its look. */
function letters(t:SVGTextContentElement):{c:string;by:Element}[]{
 const all:{c:string;by:Element}[]=[],walk=document.createTreeWalker(t,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode())for(const c of (n.nodeValue??'').split(''))all.push({c:/\s/.test(c)&&c!=='\u00a0'?' ':c,by:n.parentElement!});
 const n=t.getNumberOfChars();if(all.length===n)return all;const kept=all.filter((q,i)=>q.c!==' '||i>0&&all[i-1].c!==' ');while(kept.length>n&&kept[kept.length-1].c===' ')kept.pop();return kept.slice(0,n);
}
function write(out:Emf,t:SVGTextContentElement,m:DOMMatrix,opacity:number){
 const css=getComputedStyle(t);if(!t.getNumberOfChars())return;
 if(css.stroke!=='none'&&css.paintOrder.startsWith('stroke')){const b=t.getBBox();out.fill(figures(`M${b.x} ${b.y}h${b.width}v${b.height}h${-b.width}Z`,m),paint(css.stroke)?.rgb??WHITE)}
 const list=letters(t),k=scale(m),look=list.map(q=>{const s=getComputedStyle(q.by),first=s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g,''),font=GENERIC[first.toLowerCase()]??first,ink=paint(s.fill);return {font:ASIAN.test(q.c)&&!ownAsian(font)?'Microsoft JhengHei':font,size:parseFloat(s.fontSize)*k,weight:Number(s.fontWeight)||400,italic:s.fontStyle!=='normal',ink,alpha:(ink?.a??0)*Number(s.fillOpacity)*opacity}});
 const at=list.map((_,i)=>place(m,t.getStartPositionOfChar(i)));
 for(let i=0;i<list.length;){
  const q=look[i],same=(j:number)=>{const o=look[j],turn=t.getRotationOfChar(j)-t.getRotationOfChar(i);return o.font===q.font&&o.size===q.size&&o.weight===q.weight&&o.italic===q.italic&&Math.abs(turn)<.1};
  const base=t.getRotationOfChar(i)*Math.PI/180,way=place(m,{x:Math.cos(base),y:Math.sin(base)}),o=place(m,{x:0,y:0}),dir=Math.atan2(way.y-o.y,way.x-o.x),along=(p:Pt)=>(p.x-at[i].x)*Math.cos(dir)+(p.y-at[i].y)*Math.sin(dir),aside=(p:Pt)=>Math.abs((p.y-at[i].y)*Math.cos(dir)-(p.x-at[i].x)*Math.sin(dir));
  let end=i+1;while(end<list.length&&same(end)&&aside(at[end])<q.size*.02&&along(at[end])>=along(at[end-1])-.01)end++;
  const stop=along(place(m,t.getEndPositionOfChar(end-1))),steps=list.slice(i,end).map((_,j)=>(i+j+1<end?along(at[i+j+1]):stop)-along(at[i+j]));
  if(q.ink&&q.alpha>0)out.text({text:list.slice(i,end).map(v=>v.c).join(''),at:at[i],steps,size:q.size,font:q.font,weight:q.weight,italic:q.italic,color:over(q.ink.rgb,q.alpha),turn:-dir*180/Math.PI});
  i=end;
 }
}
/** Pictures are drawn as they stand on the page, turned ones inside their frame. */
async function picture(out:Emf,e:SVGImageElement,m:DOMMatrix,opacity:number){
 const w=num(e,'width'),h=num(e,'height');if(!(w>0&&h>0))return;const image=new Image();image.src=e.getAttribute('href')??'';await image.decode();
 const c=[{x:0,y:0},{x:w,y:0},{x:0,y:h},{x:w,y:h}].map(p=>place(m,{x:p.x+num(e,'x'),y:p.y+num(e,'y')})),x=Math.min(...c.map(p=>p.x)),y=Math.min(...c.map(p=>p.y)),W=Math.max(...c.map(p=>p.x))-x,H=Math.max(...c.map(p=>p.y))-y;if(!(W>0&&H>0))return;
 const fine=Math.min(MOST/Math.max(W,H),Math.max(1/3,Math.max(image.naturalWidth/(w*scale(m)),image.naturalHeight/(h*scale(m))))),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(W*fine));canvas.height=Math.max(1,Math.round(H*fine));
 const pen=canvas.getContext('2d');if(!pen)throw Error('無法建立圖片');const fx=canvas.width/W,fy=canvas.height/H;pen.globalAlpha=opacity;pen.setTransform(m.a*fx,m.b*fy,m.c*fx,m.d*fy,(m.e-x)*fx,(m.f-y)*fy);pen.drawImage(image,num(e,'x'),num(e,'y'),w,h);out.image(x,y,W,H,canvas.width,canvas.height,pen.getImageData(0,0,canvas.width,canvas.height).data);
}
/** A drawing as a metafile of this size: lines stay lines and text stays text. */
export async function emfOf(source:string,widthMm:number,heightMm:number):Promise<Uint8Array<ArrayBuffer>>{
 // Its own small tree keeps the look of the page away from the drawing while the browser lays the text out.
 const host=document.createElement('div'),room=host.attachShadow({mode:'open'}),parsed=new DOMParser().parseFromString(officeFonts(source),'image/svg+xml').documentElement;if(parsed.tagName!=='svg')throw Error('SVG 無效');
 const root=document.importNode(parsed,true) as unknown as SVGSVGElement,box=(root.getAttribute('viewBox')??'').split(/[\s,]+/).map(Number);if(box.length!==4||!box.every(Number.isFinite)||!(box[2]>0&&box[3]>0))throw Error('SVG 尺寸無效');
 host.style.cssText=`all:initial;position:fixed;left:0;top:0;width:${box[2]}px;height:${box[3]}px;visibility:hidden;pointer-events:none`;root.setAttribute('width',String(box[2]));root.setAttribute('height',String(box[3]));root.style.display='block';
 for(const t of Array.from(root.querySelectorAll('[dominant-baseline]'))){t.removeAttribute('dominant-baseline');t.setAttribute('dy','.35em')}
 room.append(root);document.body.append(host);
 try{
  const out=new Emf(widthMm*100,heightMm*100),W=widthMm*100/box[2],H=heightMm*100/box[3],home=root.getScreenCTM();if(!home)throw Error('SVG 無法排版');const back=DOMMatrix.fromMatrix(home).inverse(),sheet=new DOMMatrix([W,0,0,H,-box[0]*W,-box[1]*H]);
  const spot=(e:SVGGraphicsElement)=>{const c=e.getScreenCTM();return c?sheet.multiply(back.multiply(DOMMatrix.fromMatrix(c))):undefined};
  const visit=async(e:Element,opacity:number,clips:readonly (readonly Figure[])[]):Promise<void>=>{
   if(['defs','clipPath','style','title','desc','metadata'].includes(e.tagName))return;const css=getComputedStyle(e);if(css.display==='none')return;const a=opacity*Number(css.opacity),m=spot(e as SVGGraphicsElement);if(!(a>0)||!m)return;
   const name=/^url\(#(.+)\)$/.exec(e.getAttribute('clip-path')??'')?.[1],cut=name?Array.from(root.querySelectorAll('clipPath')).find(c=>c.id===name):undefined,within=cut?[...clips,Array.from(cut.children).flatMap(c=>figures(outline(c),m))]:clips;
   if(e.tagName==='g'||e.tagName==='svg'||e.tagName==='a'){for(const c of Array.from(e.children))await visit(c,a,within);return}
   if(e.tagName==='text'){out.inside(within,()=>write(out,e as SVGTextContentElement,m,a));return}
   if(e.tagName==='image'){await picture(out,e as SVGImageElement,m,a);return}
   const d=outline(e);if(!d)return;const shape=figures(d,m);if(!shape.length)return;
   const fill=paint(css.fill),line=paint(css.stroke),fa=(fill?.a??0)*Number(css.fillOpacity)*a,la=(line?.a??0)*Number(css.strokeOpacity)*a,k=scale(m),wide=parseFloat(css.strokeWidth)*k,dash=css.strokeDasharray==='none'?[]:css.strokeDasharray.split(/[\s,]+/).map(v=>parseFloat(v)*k);
   out.inside(within,()=>{
    // A see-through white, as behind a legend, covers what is below; colours let it show.
    if(fill&&fa>0&&!['line','polyline'].includes(e.tagName)){const pale=fill.rgb.every(v=>v>=250);out.fill(shape,fill.rgb,css.fillRule==='evenodd',pale&&fa>=.5?1:fa)}
    if(line&&la>0&&wide>0)out.stroke(visible(dash.length?dashed(shape,dash):shape),{color:over(line.rgb,la),width:wide,cap:css.strokeLinecap as 'butt',join:css.strokeLinejoin==='round'||css.strokeLinejoin==='bevel'?css.strokeLinejoin:'miter'});
   });
  };
  await visit(root,1,[]);return out.bytes();
 }finally{host.remove()}
}
