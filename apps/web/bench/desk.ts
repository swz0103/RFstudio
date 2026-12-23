import type {Curve,Plot} from '../../../packages/chart/multi';
import {renderPlot} from '../../../packages/chart/multi';
import {transform,defaults} from '../../../packages/chart/settings';
import {act,byId,el,press} from './dom';
import {networkTrace,newPlot,shortName} from './files';
import type {BenchHost} from './host';

/** Corners of the analyser screen in the rendered picture (1800 × 1125), clockwise from top left. */
const SCREEN=[[430.5,210.5],[857.5,210.5],[859.5,411],[449.3,411]] as const,PICTURE=[1800,1125] as const,FACE=[430,202] as const;
const GLOW=['#9ed2ff','#ff9b6a','#86dcb8','#cdb2ff'];
/** CSS matrix that maps a w×h box onto four points: the usual eight-equation homography. */
export function quadTransform(w:number,h:number,q:readonly (readonly [number,number])[]):string{
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q,dx1=x1-x2,dx2=x3-x2,sx=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,sy=y0-y1+y2-y3,det=dx1*dy2-dx2*dy1;
 const g=(sx*dy2-dx2*sy)/det,k=(dx1*sy-sx*dy1)/det,a=x1-x0+g*x1,b=x3-x0+k*x3,d=y1-y0+g*y1,e=y3-y0+k*y3;
 return `matrix3d(${[a/w,d/w,0,g/w,b/h,e/h,0,k/h,0,0,1,0,x0,y0,0,1].map(v=>+v.toFixed(8)).join()})`;
}
function screen(p:Plot|undefined,curves:Curve[]):string{
 const [w,h]=FACE,shown=curves.filter(c=>!c.hidden&&c.axis!=='right').slice(0,4),cfg=p?.settings??defaults();
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;const pts=shown.map(c=>c.points.map(q=>[transform(q.x,cfg.x),transform(q.y,cfg.left)] as const).filter(q=>q.every(Number.isFinite)));
 for(const c of pts)for(const [x,y] of c){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const text=(x:number,y:number,t:string,c='#93a3b1',a='start')=>`<text x="${x}" y="${y}" fill="${c}" text-anchor="${a}" font-size="11" font-weight="600" font-family="Inter,sans-serif">${t.replace(/[&<>]/g,'')}</text>`;
 let grid='';for(let i=0;i<=6;i++)grid+=`M${22+i*(w-44)/6} 26V${h-34}`;for(let i=0;i<=5;i++)grid+=`M22 ${26+i*(h-60)/5}H${w-22}`;
 let body=`<path d="${grid}" stroke="#27313b" stroke-width=".7" fill="none"/>`;
 if(!(x1>x0))return `<svg viewBox="0 0 ${w} ${h}">${body}${text(w/2,h/2,'沒有資料','#7d8c99','middle')}</svg>`;
 if(y1-y0<1e-9){y0-=1;y1+=1}
 pts.forEach((c,i)=>{let d='';for(const [x,y] of c)d+=(d?'L':'M')+(22+(x-x0)/(x1-x0)*(w-44)).toFixed(1)+' '+(30+(y1-y)/(y1-y0)*(h-70)).toFixed(1);body+=`<path d="${d}" fill="none" stroke="${GLOW[i]}" stroke-width="1.5" stroke-linejoin="round"/>`});
 let at=22;for(const [i,c] of shown.entries()){const name=c.name.split(' ')[0].slice(0,10);body+=text(at,17,name,GLOW[i]);at+=name.length*7+14}
 const edge=(v:number)=>String(Number((cfg.x.scale==='log'?10**v:v).toPrecision(4))),unit=/\(([^)]+)\)/.exec(shown[0]?.xLabel??'')?.[1]??'';
 return `<svg viewBox="0 0 ${w} ${h}">${body}${text(22,h-12,edge(x0)+' '+unit)}${text(w-22,h-12,edge(x1)+' '+unit,undefined,'end')}</svg>`;
}
/** Desk: the instrument shows the user's own curve; everything on it opens the matching page. */
export class DeskPage {
 readonly root=el('section','b-page b-desk');private readonly scene=el('div','b-scene');private readonly face=el('div','b-screen');private readonly cards=el('div','b-cards');private stored=false;
 constructor(private readonly host:BenchHost,private readonly go:(page:'cal'|'chart'|'diagram')=>void){
  const spot=(cls:string,label:string,page:'cal'|'chart')=>{const b=act('',()=>go(page),'b-spot '+cls,label);b.append(el('span','',label));return b};
  this.scene.append(el('div','b-picture'),this.face,spot('vna','看圖表','chart'),spot('boards','開始校正','cal'),spot('dut','開始校正','cal'));
  this.root.append(this.scene,this.cards);
  new ResizeObserver(()=>{const k=this.scene.clientWidth/PICTURE[0];if(k)this.face.style.transform=quadTransform(FACE[0],FACE[1],SCREEN.map(([x,y])=>[x*k,y*k] as const))}).observe(this.scene);
  host.hasStored().then(v=>{this.stored=v;this.update()},()=>{});
 }
 private card(name:string,cls:string,content:Element|string,run:()=>void){const b=act('',run,'b-card '+cls,name),d=el('span','b-card-face');if(typeof content==='string')d.innerHTML=content;else d.append(content);b.append(d,el('span','b-card-name',name));return b}
 update(){
  const host=this.host,plots=host.plots(),xy=plots.filter(p=>p.kind==='xy'&&p.traces.length),open=xy.find(p=>p.id===host.plotView())??xy.at(-1),curves=open?host.curves(open):[];
  this.face.innerHTML=screen(open,curves);
  if(!host.sources().length&&!plots.length){
   this.cards.replaceChildren(el('div','b-start',el('h1','','把量測檔拖到這裡'),el('p','','S1P 到 S16P、CSV、TXT、XLSX'),act('匯入量測檔',()=>press('file'),'b-primary'),
    el('div','b-start-more',...(this.stored?[act('繼續上次的工作',()=>press('restoreWorkspace'))]:[]),act('開啟專案',()=>press('openFile')),act('示範資料',()=>press('demo')),act('畫方塊圖',()=>this.go('diagram')))));return;
  }
  const out:HTMLElement[]=[];
  out.push(this.card('圖表','wide',open?renderPlot({...open,settings:{...(open.settings??defaults()),legend:'none',notes:[]}},curves,false,{width:470,height:256}):el('p','','還沒有圖表'),()=>{if(open)host.openPlot(open.id);this.go('chart')}));
  // The Smith card previews reflection before a Smith chart exists; opening it creates the chart.
  let smith=plots.find(p=>p.kind==='smith'&&p.traces.length),made=false;
  if(!smith){const id=open?.traces.find(t=>!t.derivation&&!t.mode.startsWith('table:'))?.sourceId,s=host.sources().find(s=>s.id===id),n=s&&host.parsed(s.id)?.net;if(s&&n){smith=newPlot(host,'smith','史密斯圖 '+shortName(s));for(let i=0;i<Math.min(2,n.ports);i++)smith.traces.push(networkTrace(host,smith,s,i,i));made=true}}
  if(smith){const p=smith;out.push(this.card('史密斯圖','',renderPlot({...p,settings:{...(p.settings??defaults()),legend:'none',smithAppearance:{density:'basic',labels:false,labelSize:9,labelColor:'#737b83',gridColor:'#d3d9de',zColor:'#c3ccd4',yColor:'#c3ccd4',lineWidth:.8}}},host.curves(p),false,{width:320,height:300}),()=>{if(made)host.dispatch({type:'add',plot:p},p.id);else host.openPlot(p.id);this.go('chart')}))}
  const drawing=byId('rfVisioPanel').querySelector<SVGSVGElement>('[data-canvas] svg'),busy=!!drawing?.querySelector('g > *');
  let picture:Element;if(busy&&drawing){const i=el('img');i.alt='';i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(drawing));picture=i}else picture=el('p','','空白');
  out.push(this.card('方塊圖','',picture,()=>this.go('diagram')));
  this.cards.replaceChildren(...out);
 }
}
