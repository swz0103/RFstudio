import type {CurveDoubt} from '../model/network';
import {svgCoordinate} from './coordinate';
import {thin,Point} from './xy';
import {TraceStyle,validateTraceStyle} from '../model/trace-style';
export const MAX_SYMBOLS=10000;
export function validatePointCount(points:Point[],style:TraceStyle):void {
 if(style.display!=='points'&&style.display!=='both'||style.pointCount!==undefined)return;
 let count=0;for(const p of points)if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&++count>MAX_SYMBOLS)throw Error('資料點符號超過 10000 個；請使用折線');
}
export function pointGlyph(px:number,py:number,r:number,symbol:TraceStyle['symbol']):string {
 const x=svgCoordinate(px),y=svgCoordinate(py);
 if(symbol==='square')return `<rect x="${svgCoordinate(px-r)}" y="${svgCoordinate(py-r)}" width="${2*r}" height="${2*r}"/>`;
 if(symbol==='diamond')return `<path d="M${x} ${svgCoordinate(py-r)}l${r} ${r}l${-r} ${r}l${-r} ${-r}z"/>`;
 const line=(...at:number[][])=>at.map(([dx,dy],i)=>(i?'L':'M')+svgCoordinate(px+dx*r)+' '+svgCoordinate(py+dy*r)).join('');
 if(symbol==='triangle')return `<path d="${line([0,-1.15],[1,.65],[-1,.65])}Z"/>`;
 if(symbol==='down')return `<path d="${line([0,1.15],[1,-.65],[-1,-.65])}Z"/>`;
 if(symbol==='left')return `<path d="${line([-1.15,0],[.65,-1],[.65,1])}Z"/>`;
 if(symbol==='right')return `<path d="${line([1.15,0],[-.65,-1],[-.65,1])}Z"/>`;
 const ring=(n:number,far:number,near=far)=>line(...Array.from({length:near===far?n:2*n},(_,i)=>{const a=-Math.PI/2+i*Math.PI/(near===far?n/2:n),q=i%2&&near!==far?near:far;return [Math.cos(a)*q,Math.sin(a)*q]}));
 if(symbol==='pentagon'||symbol==='hexagon')return `<path d="${ring(symbol==='pentagon'?5:6,1.1)}Z"/>`;
 if(symbol==='star')return `<path d="${ring(5,1.3,.55)}Z"/>`;
 if(symbol==='cross')return `<path d="${line([-.85,-.85],[.85,.85])}${line([-.85,.85],[.85,-.85])}"/>`;
 if(symbol==='plus')return `<path d="${line([-1.1,0],[1.1,0])}${line([0,-1.1],[0,1.1])}"/>`;
 return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
}
/** Paint of a group of symbols: crosses are strokes, and a hollow symbol hides the line behind it. */
const symbolPaint=(style:TraceStyle,color:string)=>style.symbol==='cross'||style.symbol==='plus'?`fill="none" stroke="${style.pointEdge??color}" stroke-width="1.4"`:style.hollow?`fill="#ffffff" stroke="${style.pointEdge??color}" stroke-width="1.4"`:`fill="${style.pointFill??color}"${style.pointEdge?` stroke="${style.pointEdge}" stroke-width="1.4"`:''}`;
export function renderLegendSample(x:number,y:number,style:TraceStyle,color:string,k=1):string {
 validateTraceStyle(style);const wide=Number((22*k).toFixed(1)),c=/^#[0-9a-f]{6}$/i.test(color)?color:'#315d89';
 const mode=style.display??'line';let out='';
 if(mode==='bars')return `<rect x="${x+2}" y="${y-5*k}" width="${wide-4}" height="${10*k}" fill="${c}" fill-opacity=".85"/>`;
 if(mode!=='points')out+=`<path d="M${x} ${y}h${wide}" stroke="${c}" stroke-width="${style.width??2}" stroke-dasharray="${style.dash??''}" fill="none"/>`;
 if(mode!=='line')out+=`<g ${symbolPaint(style,c)}>${pointGlyph(x+wide/2,y,Math.min(style.pointSize??3,6),style.symbol)}</g>`;
 return out;
}
/** Explicit sample count uses V0.49's evenly spaced valid-sample indices.
 * Two passes avoid copying a potentially large array. Never modifies source or markers. */
export function* selectedSymbols(points:readonly Point[],count:number|undefined,valid:(p:Point)=>boolean):Generator<Point>{
 if(count===undefined){for(const p of points)if(valid(p))yield p;return;}
 if(!Number.isSafeInteger(count)||count<1||count>MAX_SYMBOLS)throw Error('指定資料點數錯誤');
 let n=0;for(const p of points)if(valid(p))n++;
 const k=Math.min(n,count);if(!k)return;
 const target=(i:number)=>k===1?Math.floor((n-1)/2):Math.round(i*(n-1)/(k-1));
 let i=0,j=0;for(const p of points){if(!valid(p))continue;if(i===target(j)){yield p;if(++j===k)return;}i++;}
}
/** The trusted line and the rest. A step between two points is only trusted when both are, and never across a hole. */
function split(points:readonly Point[],{pale,breaks}:CurveDoubt):{sure:Point[];pale:Point[]}{
 const hole={x:NaN,y:NaN},at=new Set(breaks),sure:Point[]=[],rest:Point[]=[];
 points.forEach((p,k)=>{
  if(at.has(k)){sure.push(hole);if(rest.length)rest.push(hole)}
  if(!pale[k]){sure.push(p);if(k&&pale[k-1]&&!at.has(k))rest.push(p,hole);return}
  if(k&&!pale[k-1]&&!at.has(k))rest.push(points[k-1]);sure.push(hole);rest.push(p);
 });
 return {sure,pale:rest};
}
/** With a `frame`, a long line keeps what can be seen between its sides. Symbols are exact unless an explicit sample count is requested. */
export function renderCurve(points:Point[],style:TraceStyle,color:string,projectX:(x:number)=>number,projectY:(y:number)=>number,frame?:{readonly left:number;readonly right:number;readonly column?:number},doubt?:CurveDoubt):string {
 validateTraceStyle(style);validatePointCount(points,style);
 const safeColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#315d89';
 const display=style.display??'line',valid=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
 const drawable=(p:Point)=>Number.isFinite(projectX(p.x))&&Number.isFinite(projectY(p.y));
 let result='',fewer=false;
 if(display!=='points'){
  const trace=(list:readonly Point[])=>{
   const selected=frame?thin(list,projectX,p=>Number.isFinite(projectY(p.y)),frame.left,frame.right,frame.column):list;let d='',open=false;if(selected!==list)fewer=true;
   for(const p of selected){const x=projectX(p.x),y=projectY(p.y);if(!Number.isFinite(x)||!Number.isFinite(y)){open=false;continue;}d+=(open?'L':'M')+svgCoordinate(x)+' '+svgCoordinate(y);open=true;}
   return d;
  };
  // With fewer points a turn is sharper than it was: only a round corner reaches as far as the many small ones did.
  const paint=(d:string,dash:string,more='')=>`<path d="${d}" stroke="${safeColor}" stroke-width="${style.width??1.8}" stroke-dasharray="${dash}" fill="none"${fewer?' stroke-linejoin="round"':''}${more}/>`,parts=doubt&&split(points,doubt);
  result+=paint(trace(parts?parts.sure:points),style.dash??'');if(parts?.pale.length)result+=paint(trace(parts.pale),'2.5 3',' stroke-opacity=".5" data-doubtful="true"');
 }
 if(display!=='line'||points.length===1){
  let count=0;const r=style.pointSize??3;let glyphs='';
  for(const p of selectedSymbols(points,style.pointCount,style.pointCount===undefined?valid:p=>valid(p)&&drawable(p))){const px=projectX(p.x),py=projectY(p.y);if(!Number.isFinite(px)||!Number.isFinite(py))continue;count++;glyphs+=pointGlyph(px,py,r,style.symbol);
  }
  result+=`<g data-point-symbols="${count}" ${symbolPaint(style,safeColor)}>${glyphs}</g>`;
 }
 return result;
}
