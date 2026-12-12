import {NetworkView,index} from '../model/network';
import type {Point} from '../model/point';
import {projectComponent,type ProjectionMode,type ProjectionPolicy} from '../rf-core/projection';
export type {Point} from '../model/point';
export function trace(n:NetworkView,i:number,j:number,mode:ProjectionMode,xScale=1,policy:ProjectionPolicy='legacy-v1'):Point[]{if(!Number.isFinite(xScale)||xScale<=0)throw Error('頻率比例錯誤');if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=n.ports||j>=n.ports||!['db','mag','phase','re','im'].includes(mode))throw Error('埠超出範圍');return Array.from(n.freqHz,(x,k)=>{const a=index(n,k,i,j),re=n.data.at(a)!,im=n.data.at(a+1)!;return {x:x/xScale,y:!n.mask.at(a/2)!?NaN:projectComponent(re,im,mode,policy)}})}
/** Reduce valid runs independently; collapse consecutive invalid points to a single break. */
export function downsample(p:Point[],width:number,valid:(q:Point)=>boolean=q=>Number.isFinite(q.x)&&Number.isFinite(q.y)):Point[]{
 if(!Number.isSafeInteger(width)||width<1)throw Error('降採樣寬度錯誤');
 if(p.length<=width*4)return p;
 const out:Point[]=[];const step=Math.ceil(p.length/width);
 let i=0;
 while(i<p.length){
  if(!valid(p[i])){out.push(p[i++]);while(i<p.length&&!valid(p[i]))i++;continue;}
  const start=i;while(i<p.length&&valid(p[i]))i++;
  for(let a=start;a<i;a+=step){const b=Math.min(i,a+step);let lo=a,hi=a;for(let k=a+1;k<b;k++){if(p[k].y<p[lo].y)lo=k;if(p[k].y>p[hi].y)hi=k;}for(const k of [...new Set([a,lo,hi,b-1])].sort((a,b)=>a-b))out.push(p[k]);}
 }
 return out;
}
export function svg(p:Point[],mode:string,xLabel="頻率 (GHz)",xScale=1e9,yLabel?:string):string {const w=900,h=480,l=76,r=22,t=24,b=56;let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;for(const q of p){if((Number.isFinite(q.y)&&Number.isFinite(q.x))){xmin=Math.min(xmin,q.x);xmax=Math.max(xmax,q.x);ymin=Math.min(ymin,q.y);ymax=Math.max(ymax,q.y)}}if(!Number.isFinite(ymin))return '<svg viewBox="0 0 900 480"><text x="450" y="240" text-anchor="middle">無有限數值可繪製</text></svg>';if(xmin===xmax){xmin-=1;xmax+=1}if(ymin===ymax){ymin-=1;ymax+=1}const pad=(ymax-ymin)*.06;ymin-=pad;ymax+=pad;const X=(x:number)=>l+(x-xmin)/(xmax-xmin)*(w-l-r),Y=(y:number)=>h-b-(y-ymin)/(ymax-ymin)*(h-t-b);let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="Arial,sans-serif" font-size="12" fill="#43586e"><rect width="900" height="480" fill="white"/>`;for(let k=0;k<=5;k++){const x=l+k*(w-l-r)/5,y=t+k*(h-t-b)/5;s+=`<path d="M${x} ${t}V${h-b} M${l} ${y}H${w-r}" stroke="#dce3eb"/><text x="${x}" y="${h-b+20}" text-anchor="middle">${Number(((xmin+(xmax-xmin)*k/5)/xScale).toPrecision(5))}</text><text x="${l-9}" y="${y+4}" text-anchor="end">${Number((ymax-(ymax-ymin)*k/5).toPrecision(5))}</text>`}let d='',open=false;for(const q of downsample(p,800)){if(!(Number.isFinite(q.y)&&Number.isFinite(q.x))){open=false;continue}d+=(open?'L':'M')+X(q.x).toFixed(2)+' '+Y(q.y).toFixed(2);open=true}s+=`<path d="M${l} ${t}V${h-b}H${w-r}" stroke="#72879b" fill="none"/><path d="${d}" stroke="#315d89" stroke-width="1.7" fill="none"/><text x="450" y="466" text-anchor="middle">${escapeText(xLabel)}</text><text transform="translate(16 230) rotate(-90)" text-anchor="middle">${escapeText(yLabel??(({db:'幅度 (dB)',mag:'幅度',phase:'相位 (°)',re:'實部',im:'虛部'} as Record<string,string>)[mode]??''))}</text></svg>`;return s}

function escapeText(s:string){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
