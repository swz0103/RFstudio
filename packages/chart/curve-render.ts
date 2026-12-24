import {svgCoordinate} from './coordinate';
import {downsample,Point} from './xy';
import {TraceStyle,validateTraceStyle} from '../model/trace-style';
export const MAX_SYMBOLS=10000;
export function validatePointCount(points:Point[],style:TraceStyle):void {
 if(style.display!=='points'&&style.display!=='both'||style.pointCount!==undefined)return;
 let count=0;for(const p of points)if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&++count>MAX_SYMBOLS)throw Error('資料點符號超過 10000 個；請使用折線');
}
function pointGlyph(px:number,py:number,r:number,symbol:TraceStyle['symbol']):string {
 const x=svgCoordinate(px),y=svgCoordinate(py);
 if(symbol==='square')return `<rect x="${svgCoordinate(px-r)}" y="${svgCoordinate(py-r)}" width="${2*r}" height="${2*r}"/>`;
 if(symbol==='diamond')return `<path d="M${x} ${svgCoordinate(py-r)}l${r} ${r}l${-r} ${r}l${-r} ${-r}z"/>`;
 return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
}
export function renderLegendSample(x:number,y:number,style:TraceStyle,color:string):string {
 validateTraceStyle(style);const c=/^#[0-9a-f]{6}$/i.test(color)?color:'#315d89';
 const mode=style.display??'line';let out='';
 if(mode==='bars')return `<rect x="${x+2}" y="${y-5}" width="18" height="10" fill="${c}" fill-opacity=".85"/>`;
 if(mode!=='points')out+=`<path d="M${x} ${y}h22" stroke="${c}" stroke-width="${style.width??2}" stroke-dasharray="${style.dash??''}" fill="none"/>`;
 if(mode!=='line')out+=`<g fill="${c}">${pointGlyph(x+11,y,Math.min(style.pointSize??3,6),style.symbol)}</g>`;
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
/** Symbols are exact unless an explicit sample count is requested. */
export function renderCurve(points:Point[],style:TraceStyle,color:string,projectX:(x:number)=>number,projectY:(y:number)=>number,reduce:boolean):string {
 validateTraceStyle(style);validatePointCount(points,style);
 const safeColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#315d89';
 const display=style.display??'line',valid=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
 const drawable=(p:Point)=>Number.isFinite(projectX(p.x))&&Number.isFinite(projectY(p.y));
 let result='';
 if(display!=='points'){
  const selected=reduce?downsample(points,800,drawable):points;
  let d='',open=false;
  for(const p of selected){const x=projectX(p.x),y=projectY(p.y);if(!Number.isFinite(x)||!Number.isFinite(y)){open=false;continue;}d+=(open?'L':'M')+svgCoordinate(x)+' '+svgCoordinate(y);open=true;}
  result+=`<path d="${d}" stroke="${safeColor}" stroke-width="${style.width??1.8}" stroke-dasharray="${style.dash??''}" fill="none"/>`;
 }
 if(display!=='line'||points.length===1){
  let count=0;const r=style.pointSize??3;let glyphs='';
  for(const p of selectedSymbols(points,style.pointCount,style.pointCount===undefined?valid:p=>valid(p)&&drawable(p))){const px=projectX(p.x),py=projectY(p.y);if(!Number.isFinite(px)||!Number.isFinite(py))continue;count++;glyphs+=pointGlyph(px,py,r,style.symbol);
  }
  result+=`<g data-point-symbols="${count}" fill="${safeColor}">${glyphs}</g>`;
 }
 return result;
}
