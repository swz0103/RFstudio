/** Compact result chart for the calibration page: |S| in dB versus frequency, drawn at its display size. */
import type {Network} from '../../packages/model/network';
import {index} from '../../packages/model/network';
export function niceTicks(min:number,max:number,count=5):number[]{
 if(!(max-min>1e-6*Math.max(1,Math.abs(min)))){const d=Math.max(1,Math.abs(min)*.1);min-=d;max+=d}
 const raw=(max-min)/count,mag=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(m=>m*mag).find(s=>s>=raw)!;
 const out:number[]=[];for(let v=Math.ceil(min/step)*step;v<=max+step*1e-9;v+=step)out.push(+v.toPrecision(12));return out;
}
const COLORS=['#1f5fa8','#d1495b','#2e9d5b','#c98a1b'];
export function resultChart(n:Network,W=340,H=210):string{
 const params=n.ports===1?[[0,0]]:[[0,0],[1,0],[0,1],[1,1]];
 const f=Array.from(n.freqHz,x=>x/1e9);
 const series=params.map(([i,j])=>f.map((_,k)=>{const p=index(n,k,i,j);return 20*Math.log10(Math.hypot(n.data[p],n.data[p+1]))}));
 const ys=series.flat().filter(Number.isFinite);let y0=Math.min(...ys),y1=Math.max(...ys);if(!ys.length){y0=-1;y1=1}
 const yt=niceTicks(y0,y1,4),xt=niceTicks(f[0],f[f.length-1],5);
 y0=Math.min(y0,yt[0]);y1=Math.max(y1,yt[yt.length-1]);
 const L=40,R=10,T=24,B=28,x0=f[0],x1=f[f.length-1]>f[0]?f[f.length-1]:f[0]+1;
 const X=(x:number)=>L+(x-x0)/(x1-x0)*(W-L-R),Y=(y:number)=>T+(y1-y)/((y1-y0)||1)*(H-T-B);
 const fmt=(v:number)=>String(+v.toPrecision(4));
 let s=`<svg class="cal-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="校正結果 |S| (dB)" xmlns="http://www.w3.org/2000/svg">`;
 s+=`<rect x="${L}" y="${T}" width="${W-L-R}" height="${H-T-B}" class="plot-bg"/>`;
 for(const v of yt){if(v<y0||v>y1)continue;const y=Y(v).toFixed(1);s+=`<path class="gridline" d="M${L} ${y}H${W-R}"/><text class="tick" x="${L-5}" y="${+y+3.5}" text-anchor="end">${fmt(v)}</text>`}
 for(const v of xt){if(v<x0||v>x1)continue;const x=X(v).toFixed(1);s+=`<path class="gridline" d="M${x} ${T}V${H-B}"/><text class="tick" x="${x}" y="${H-B+14}" text-anchor="middle">${fmt(v)}</text>`}
 s+=`<path class="frame" d="M${L} ${T}V${H-B}H${W-R}"/><text class="axis" x="${W-R}" y="${H-3}" text-anchor="end">GHz</text><text class="axis" x="${L-8}" y="${T-11}" text-anchor="end">dB</text>`;
 series.forEach((ys,q)=>{let d='',pen=false;ys.forEach((y,k)=>{if(!Number.isFinite(y)){pen=false;return}d+=(pen?'L':'M')+X(f[k]).toFixed(1)+' '+Y(y).toFixed(1);pen=true});
  s+=`<path class="curve" d="${d}" stroke="${COLORS[q]}"${q===2?' stroke-dasharray="5 3"':''}/>`});
 params.forEach(([i,j],q)=>{const x=L+6+q*52;s+=`<path d="M${x} ${T-9}h12" stroke="${COLORS[q]}" stroke-width="2"${q===2?' stroke-dasharray="4 2"':''}/><text class="legend" x="${x+16}" y="${T-5.5}">S${i+1}${j+1}</text>`});
 return s+'</svg>';
}
