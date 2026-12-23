import type {Curve,Plot} from '../../../packages/chart/multi';
import {complexTrace,renderPlot} from '../../../packages/chart/multi';
import type {Source} from '../../../packages/model/source';
import {act,byId,el,glyph,press} from './dom';
import {describe,networkTrace,newPlot,shortName} from './files';
import type {BenchHost} from './host';

const svg=(w:number,h:number,body:string)=>`<svg viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
/** Shown until the user has a diagram: antenna, filter, amplifier, mixer with its oscillator. */
const CHAIN=svg(240,120,`<g stroke="#171c21" stroke-width="1.6"><path d="M22 22v32M10 22l12 14 12-14M22 54h22M84 54h22M142 54h24M194 54h36M180 68v14"/><rect x="44" y="38" width="40" height="32" rx="3" fill="#fff"/><path d="M52 60c7 0 5-13 12-13s5 13 12 13" stroke="#1c6fe0"/><path d="M106 34v40l36-20z" fill="#fff"/><circle cx="180" cy="54" r="14" fill="#fff"/><path d="M170 44l20 20M190 44l-20 20"/><circle cx="180" cy="96" r="14" fill="#fff"/><path d="M172 96c3-8 6-8 8 0s5 8 8 0" stroke="#e2622a"/></g>`);
/** Shown until there is something to analyse: a pass band with its two edge markers. */
const BAND=svg(240,120,`<path d="M20 10v92h206" stroke="#59636d" stroke-width="1.4"/><path d="M24 94c34-4 40-66 62-70 12-2 20 4 34 2s24-6 36 0c20 8 26 62 66 68" stroke="#1c6fe0" stroke-width="2"/><path d="M76 34v68M166 34v68" stroke="#e2622a" stroke-width="1.3" stroke-dasharray="3 4"/><circle cx="76" cy="34" r="4" fill="#fff" stroke="#e2622a" stroke-width="1.8"/><circle cx="166" cy="34" r="4" fill="#fff" stroke="#e2622a" stroke-width="1.8"/>`);
/** The drawing cut to its contents, without selection handles. */
function thumbnail(drawing:SVGSVGElement):HTMLImageElement{
 const copy=drawing.cloneNode(true) as SVGSVGElement,body=copy.querySelector<SVGGElement>(':scope > g')!;
 for(const n of Array.from(copy.children))if(n!==body&&!/^(defs|style)$/i.test(n.tagName))n.remove();
 const stage=el('div');stage.style.cssText='position:fixed;left:-9999px;top:0;visibility:hidden';stage.append(copy);document.body.append(stage);
 const b=body.getBBox();stage.remove();if(b.width>0&&b.height>0){const w=Math.max(200,b.width+24),h=Math.max(130,b.height+24);copy.setAttribute('viewBox',`${b.x+b.width/2-w/2} ${b.y+b.height/2-h/2} ${w} ${h}`);copy.setAttribute('width',String(w*2));copy.setAttribute('height',String(h*2));copy.removeAttribute('style')}
 const i=el('img');i.alt='';i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));return i;
}
const TABS=4;
/** Desk: the current chart, the user's files, and one door to each part of the workbench. */
export class DeskPage {
 readonly root=el('section','b-page b-desk');private readonly tabs=el('div','b-desk-tabs');private readonly face=el('div','b-desk-face');private readonly tray=el('div','b-tray');private readonly cards=el('div','b-cards');private stored=false;
 constructor(private readonly host:BenchHost,private readonly go:(page:'cal'|'chart'|'data'|'analysis'|'diagram')=>void,private readonly openFile:(id:string)=>void){
  this.root.append(el('div','b-desk-main',this.tabs,this.face,this.tray),this.cards);
  let timer=0;new ResizeObserver(()=>{clearTimeout(timer);timer=window.setTimeout(()=>{if(this.root.clientWidth)this.update()},80)}).observe(this.root);
  host.hasStored().then(v=>{this.stored=v;this.update()},()=>{});
 }
 private door(name:string,note:string,content:Element|string,page:'cal'|'data'|'analysis'|'diagram'){
  const b=act('',()=>this.go(page),'b-card',name),d=el('span','b-card-face');if(typeof content==='string')d.innerHTML=content;else d.append(content);
  b.append(d,el('span','b-card-name',name),el('span','b-card-note',note));return b;
 }
 update(){
  const host=this.host,plots=host.plots(),files=host.sources(),current=plots.find(p=>p.id===host.plotView())??plots.at(-1),curves=current?host.curves(current):[];
  const drawing=byId('rfVisioPanel').querySelector<SVGSVGElement>('[data-canvas] svg');let picture:Element|undefined;
  if(drawing?.querySelector('g > *')){picture=thumbnail(drawing)}
  this.cards.replaceChildren(
   this.door('校正板','SOLT、TRL、四埠',el('span','b-boards'),'cal'),
   this.door('分析','時域、濾波器、材料',(current?.kind==='xy'&&this.facts(curves))||BAND,'analysis'),
   this.door('資料表','數值、運算',this.sheet(files.at(-1)),'data'),
   this.door('方塊圖','系統架構、電路',picture??CHAIN,'diagram'));
  const item=(icon:string,name:string,note:string,run:()=>void)=>{const b=act('',run,'b-tray-item',name);b.append(glyph(icon),el('span','b-tray-name',name),el('span','b-tray-note',note));return b};
  if(!files.length&&!plots.length){
   this.tabs.replaceChildren();
   this.face.replaceChildren(el('div','b-start',glyph('M12 15V4M8 8l4-4 4 4M4 14v5h16v-5'),el('h1','','把量測檔拖到這裡'),el('p','','S1P 到 S16P、CSV、TXT、XLSX'),act('匯入量測檔',()=>press('file'),'b-primary')));
   this.tray.replaceChildren(...(this.stored?[item('M4 12a8 8 0 1 0 3-6M4 4v4h4M12 8v5l3 2','繼續上次','還原這台電腦存的工作',()=>press('restoreWorkspace'))]:[]),item('M3 6h6l2 2h10v11H3z','開啟專案','.rfproject 檔',()=>press('openFile')),item('M3 3v18h18M6 15l4-6 4 4 5-8','示範資料','先看看長什麼樣',()=>press('demo')));return;
  }
  this.showChart(current,curves);
  const room=innerWidth>1200?5:4,shown=files.slice(-room).reverse();
  this.tray.replaceChildren(...shown.map(s=>{const b=act('',()=>this.openFile(s.id),'b-tray-item',shortName(s)),line=this.spark(s);if(line)b.append(line);b.append(el('span','b-tray-name',shortName(s)),el('span','b-tray-note',describe(host,s).split('　').slice(0,2).join('　')));return b}),
   files.length>room?item('M6 12h.01M12 12h.01M18 12h.01',`全部 ${files.length} 個`,'打開資料表',()=>this.openFile(files.at(-1)!.id)):item('plus','匯入','加入更多檔案',()=>press('file')));
 }
 private showChart(p:Plot|undefined,curves:Curve[]){
  const host=this.host,plots=host.plots(),near=plots.slice(0,TABS);if(p&&!near.some(q=>q.id===p.id))near[TABS-1]=p;
  const tab=(name:string,on:boolean,run:()=>void)=>{const b=act(name,run,'b-tab');b.setAttribute('aria-pressed',String(on));return b};
  // Reflection of the current file is one click away even before a Smith chart exists.
  const id=p?.traces.find(t=>!t.derivation&&!t.mode.startsWith('table:'))?.sourceId,s=host.sources().find(s=>s.id===id),n=s&&host.parsed(s.id)?.net;
  const smith=s&&n&&!plots.some(p=>p.kind==='smith')?tab('史密斯圖',false,()=>{const q=newPlot(host,'smith','史密斯圖 '+shortName(s));for(let i=0;i<Math.min(2,n.ports);i++)q.traces.push(networkTrace(host,q,s,i,i));host.dispatch({type:'add',plot:q},q.id)}):null;
  this.tabs.replaceChildren(...near.map(q=>tab(q.title,q.id===p?.id,()=>host.openPlot(q.id))),...(smith?[smith]:[]),...(plots.length>TABS?[tab(`全部 ${plots.length} 張`,false,()=>this.go('chart'))]:[]),el('span','b-spacer'),act('打開圖表',()=>this.go('chart'),'b-link b-blue'));
  const open=act('',()=>{if(p)host.openPlot(p.id);this.go('chart')},'b-desk-open',p?'打開 '+p.title:'打開圖表');
  if(!p||!curves.length)open.append(el('span','b-note','這張圖還沒有曲線'));
  else{const w=this.face.clientWidth,h=innerWidth<=900?Math.round(w*.72):this.face.clientHeight;open.innerHTML=renderPlot({...p,id:p.id+'-desk',aspectRatio:undefined},curves,false,{width:w,height:h})}
  this.face.replaceChildren(open);
 }
 /** The first rows of the newest file, as numbers. */
 private sheet(s:Source|undefined):HTMLElement{
  const d=s&&this.host.parsed(s.id),n=(v:number)=>Number.isFinite(v)?String(Number(v.toPrecision(4))):'';let head=['GHz','S11','S21'],rows:string[][]=[['1','',''],['2','',''],['3','',''],['4','',''],['5','','']];
  if(d?.net){const {net}=d,cols=net.ports>1?[[0,0],[1,0]]:[[0,0]],z=cols.map(([i,j])=>complexTrace(net,i,j));head=['GHz',...cols.map(([i,j])=>`S${i+1}${j+1} dB`)];rows=Array.from({length:Math.min(5,net.freqHz.length)},(_,k)=>[n(net.freqHz.at(k)!/1e9),...z.map(c=>n(20*Math.log10(Math.hypot(c[k].x,c[k].y))))])}
  else if(d){head=d.table.columns.slice(0,3);rows=d.table.rows.slice(0,5).map(r=>r.slice(0,3).map(v=>typeof v==='number'?n(v):String(v??'')))}
  return el('span','b-mini',...[head,...rows].map(r=>el('span','',...r.map(v=>el('span','',v)))));
 }
 /** Highest and lowest value of each curve, read from the samples themselves. */
 private facts(curves:readonly Curve[]):HTMLElement|null{
  const box=el('div','b-facts');const n=(v:number)=>String(Number(v.toPrecision(4))).replace('-','−');
  for(const c of curves.filter(c=>!c.hidden).slice(0,2)){
   let hi:Curve['points'][number]|undefined,lo:typeof hi;for(const q of c.points)if(Number.isFinite(q.x)&&Number.isFinite(q.y)){if(!hi||q.y>hi.y)hi=q;if(!lo||q.y<lo.y)lo=q}
   if(!hi||!lo)continue;const x=/\(([^)]+)\)/.exec(c.xLabel??'')?.[1]??'',y=/\(([^)]+)\)/.exec(c.yLabel??'')?.[1]??'',title=el('b','',c.name.split(' ')[0]);title.style.color=c.color;
   box.append(el('div','',title,...([['▲',hi],['▼',lo]] as const).map(([m,q])=>el('span','',el('i','',m),`${n(q.y)} ${y}`,el('small','',`${n(q.x)} ${x}`)))));
  }
  return box.childElementCount?box:null;
 }
 private readonly sparks=new Map<string,string>();
 /** One quiet line per file: S21, or S11 for a one-port, or the first data column. */
 private spark(s:Source):Element|null{
  let d=this.sparks.get(s.id);
  if(d===undefined){
   d='';const data=this.host.parsed(s.id),ys:number[]=[];
   if(data?.net){const n=data.net,q=complexTrace(n,n.ports>1?1:0,0);for(const v of q)ys.push(20*Math.log10(Math.hypot(v.x,v.y)))}
   else if(data)for(const r of data.table.rows.slice(0,5000))ys.push(Number(r[1]));
   const good=ys.filter(Number.isFinite),lo=good.reduce((a,b)=>Math.min(a,b),Infinity),hi=good.reduce((a,b)=>Math.max(a,b),-Infinity),step=Math.max(1,Math.floor(ys.length/150));
   if(good.length>1){let pen='M';for(let i=0;i<ys.length;i+=step){if(!Number.isFinite(ys[i])){pen='M';continue}d+=`${pen}${(i/(ys.length-1)*120).toFixed(1)} ${(hi>lo?3+(hi-ys[i])/(hi-lo)*34:20).toFixed(1)}`;pen='L'}}
   this.sparks.set(s.id,d);
  }
  if(!d)return null;const g=glyph(d);g.setAttribute('viewBox','0 0 120 40');g.setAttribute('preserveAspectRatio','none');g.setAttribute('class','b-spark');return g;
 }
}
