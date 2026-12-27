import {smithAppearanceDefaults,validateSmithAppearance,type SmithAppearance} from '../model/smith-appearance';
import type {Appearance} from '../model/appearance';
import {validateAppearance,chartFontStack} from '../model/appearance';
// Port of frozen V0.49 grid; deterministic label width approximation for non-DOM rendering.
type GridMode = "z"|"y"|"zy";
type Pair = [number,number];
type Edges = Record<string,Pair[]>;
interface GridStyle {smithDensity:string;smithGridWidth:number;smithGridColor:string;smithLabelSize:number;rfGrid:GridMode;grid:boolean;smithZColor:string;smithYColor:string;smithLabels:boolean;fontFamily:string;smithLabelColor:string;axisColor?:string}
const esc=(s:string)=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
function smithGridSVG(s:GridStyle,cx:number,cy:number,R:number){
 const dense=s.smithDensity==='dense';
 const X=(v:number)=>cx+v*R,Y=(v:number)=>cy-v*R,baseLW=s.smithGridWidth,color=s.smithGridColor,fs=Math.min(s.smithLabelSize,Math.max(8,R/10));
 const signs=s.rfGrid==='zy'?[1,-1]:[s.rfGrid==='y'?-1:1];
 const majorVals=new Set([.2,.5,1,2,5,10,20]);
 let out=`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${s.axisColor??color}" stroke-width="${(baseLW*1.2).toFixed(2)}"/>`;
 if(!s.grid)return out;
 function point(r:number,x:number,sign:number):Pair{const d=(r+1)*(r+1)+x*x;return [X(sign*((r*r+x*x-1)/d)),Y(sign*(2*x/d))];}
 function arc(p0:Pair,p1:Pair,rad:number,sweep:number){return `M${p0[0].toFixed(3)} ${p0[1].toFixed(3)} A${rad.toFixed(3)} ${rad.toFixed(3)} 0 0 ${sweep} ${p1[0].toFixed(3)} ${p1[1].toFixed(3)}`;}
 function ticks(a:number,b:number,step:number){const n=Math.round((b-a)/step);let arr=[];for(let i=0;i<=n;i++)arr.push(+((a+i*step).toFixed(8)));return arr;}
 function addEdge(map:Edges,key:number,a:number,b:number){if(key===0)return;const k=String(key);(map[k]||(map[k]=[])).push([a,b]);}
 function mergeIntervals(spans:Pair[]):Pair[]{spans=[...spans].sort((u,v)=>u[0]-v[0]);let out:Pair[]=[];for(const [a,b] of spans){if(!out.length||a>out[out.length-1][1]+1e-8)out.push([a,b]);else out[out.length-1][1]=Math.max(out[out.length-1][1],b);}return out;}
 const rEdges:Edges={},xEdges:Edges={};
 if(dense){
   const levels=[0,1,2,5], steps=[.1,.2,1];
   for(let i=0;i<3;i++)for(let j=0;j<3;j++){
     const k=Math.max(i,j);
     const rs=ticks(levels[i],levels[i+1],Math.min(steps[k],levels[i+1]-levels[i]));
     const xs=ticks(levels[j],levels[j+1],Math.min(steps[k],levels[j+1]-levels[j]));
     for(const r of rs)addEdge(rEdges,r,xs[0],xs[xs.length-1]);
     for(const x of xs)addEdge(xEdges,x,rs[0],rs[rs.length-1]);
   }
 }
 // The main circles are whole, so that they all meet at the open end. The arcs stop at a circle before they crowd there.
 for(const r of majorVals)addEdge(rEdges,r,0,1e7);
 for(const [x,end] of [[.2,2],[.5,5],[1,5],[2,10],[5,20],[10,20],[20,50]] as Pair[])addEdge(xEdges,x,0,end);
 out+='<g clip-path="url(#rfUnit)" fill="none">';
 for(const sign of signs){
   const col=s.rfGrid==='zy'?(sign===1?s.smithZColor:s.smithYColor):color;
   for(const [key,spans] of Object.entries(rEdges)){
     const r=+key, major=majorVals.has(r), sw=(baseLW*(major?1.0:.58)).toFixed(2);
     for(const [a,b] of mergeIntervals(spans)){
       const rad=R/(1+r);
       for(const q of [-1,1]) out+=`<path d="${arc(point(r,q*a,sign),point(r,q*b,sign),rad,q>0?1:0)}" stroke="${col}" stroke-width="${sw}"/>`;
     }
   }
   for(const [key,spans] of Object.entries(xEdges)){
     const x=+key, major=majorVals.has(x), sw=(baseLW*(major?0.98:.56)).toFixed(2);
     for(const [a,b] of mergeIntervals(spans)){
       const rad=R/x;
       for(const q of [-1,1]) out+=`<path d="${arc(point(a,q*x,sign),point(b,q*x,sign),rad,q>0?0:1)}" stroke="${col}" stroke-width="${sw}"/>`;
     }
   }
 }
 out+=`<path d="M${X(-1).toFixed(3)} ${cy.toFixed(3)}H${X(1).toFixed(3)}" stroke="${s.axisColor??color}" stroke-width="${baseLW.toFixed(2)}"/></g>`;
 if(!s.smithLabels)return out;
 const sign=signs[0];
 const rLabels=dense?[.1,.2,.3,.4,.5,.6,.7,.8,.9,1,1.2,1.4,1.6,1.8,2,3,4,5,10,20]:[.2,.5,1,2,5,10,20];
 const xLabels=rLabels;
 // Reserve a small clearance around each rotated label. Search actual grid geometry,
 // not just angular spacing. Keep resistance labels above/below the real axis.
 const samples:Pair[]=[];
 for(const sg of signs){
   for(const [key,spans] of Object.entries(rEdges))for(const [a,b] of mergeIntervals(spans))for(const q of [-1,1]){
     const r=+key, t0=Math.atan(a/(1+r)), t1=Math.atan(b/(1+r));
     const n=Math.max(2,Math.ceil(2*R/(1+r)*(t1-t0)/.9));
     for(let i=0;i<=n;i++)samples.push(point(r,q*(1+r)*Math.tan(t0+(t1-t0)*i/n),sg));
   }
   for(const [key,spans] of Object.entries(xEdges))for(const [a,b] of mergeIntervals(spans))for(const q of [-1,1]){
     const x=+key,t0=Math.atan((a+1)/x),t1=Math.atan((b+1)/x),n=Math.max(2,Math.ceil(2*R/x*(t1-t0)/.9));
     for(let i=0;i<=n;i++)samples.push(point(x*Math.tan(t0+(t1-t0)*i/n)-1,q*x,sg));
   }
 }
 const placed:Label[]=[];
 const width=(t:string)=>t.length*fs*(s.fontFamily==='monospace'?.65:.60);
 type Label=ReturnType<typeof make>;
 function make(t:string,x:number,y:number,deg:number,axis?:{value:number;sign:number;side:number}){const rad=deg*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad),w=width(t)/2+1.15,h=fs*.55+1.15;
   const corners=[[-w,-h],[-w,h],[w,h],[w,-h]].map(([u,v])=>[x+co*u-si*v,y+si*u+co*v]);
   return {t,x,y,deg,axis,co,si,w,h,corners,box:[Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))]};}
 function fits(c:Label){return c.corners.every(p=>Math.hypot(p[0]-cx,p[1]-cy)<R-baseLW-1)&&!(c.box[1]<cy+baseLW&&c.box[3]>cy-baseLW)&&!placed.some(p=>c.box[0]<p.box[2]+.5&&c.box[2]>p.box[0]-.5&&c.box[1]<p.box[3]+.5&&c.box[3]>p.box[1]-.5);}
 function hits(c:Label){let n=0;for(const [x,y] of samples){if(x<c.box[0]||x>c.box[2]||y<c.box[1]||y>c.box[3])continue;const dx=x-c.x,dy=y-c.y;if(Math.abs(dx*c.co+dy*c.si)<=c.w&&Math.abs(-dx*c.si+dy*c.co)<=c.h)n++;}return n;}
 function choose(candidates:Label[]){let best:Label|null=null,score=Infinity;for(let i=0;i<candidates.length;i++){const c=candidates[i];if(!fits(c))continue;const n=hits(c);const sc=n*10+i*.1;if(sc<score){best=c;score=sc;}if(n===0)break;}if(best)placed.push(best);}
 // Mixed mode uses a single neutral impedance scale.
 const mixed=s.rfGrid==='zy';
 const labelSigns=[sign];
 const ordered=(xs:number[])=>[...xs].sort((a,b)=>Number(majorVals.has(b))-Number(majorVals.has(a))||a-b);
 // The real-axis intersection is the physical coordinate of a normalized r/g tick.
 // Never move it along X to avoid collisions. Place labels horizontally in two
 // rows, link them to the true intersection, and omit only lower-priority ticks.
 // Combined Z+Y keeps a single impedance scale, not a misleading second scale.
 for(const sg of labelSigns){
   const priority=[1,.2,.5,2,5,10,20];
   const rr=[...priority.filter(v=>rLabels.includes(v)),...rLabels.filter(v=>!priority.includes(v))];
   for(const r of rr){
     const t=String(r),p=point(r,0,sg),offset=fs*.55+baseLW+4;
     for(const side of [-1,1]){
       const candidate=make(t,p[0],cy+side*offset,0,{value:r,sign:sg,side});
       if(fits(candidate)){placed.push(candidate);break;}
     }
   }
 }
 for(const sg of labelSigns){
   const xx=mixed?(dense?[1,.2,.5,2,5,10,.1,.3,.4,.6,.8,1.4,1.8,3]:[1,.2,.5,2,5,10]):ordered(xLabels);
   for(const xVal of xx)for(const q of [1,-1]){
     const t=(q<0?'−':'')+xVal,p=point(0,q*xVal,sg),ang=Math.atan2(p[1]-cy,p[0]-cx);let deg=ang*180/Math.PI; if(q*sg<0)deg-=180;
     const inset=width(t)/2+baseLW+2.8+0,off=fs*.48+baseLW+1.7,c=[];
     for(const extra of (mixed?[0,1.5,3]:[0,1.5,3,5,7]))for(const side of [q*sg,-q*sg])for(const deep of (mixed?[0,1]:[0,2,4])){
       const rad=R-inset-deep,shift=side*(off+extra);
       c.push({...make(t,cx+rad*Math.cos(ang)-shift*Math.sin(ang),cy+rad*Math.sin(ang)+shift*Math.cos(ang),deg)});
     }choose(c);
   }
 }
 // Clear only the tiny label footprint in the grid layer (never in data traces).
 // The background stroke is a safety margin for dense cells or larger user fonts.
 const labelMask=`<defs><mask id="smithLabelClear" maskUnits="userSpaceOnUse" x="${cx-R-2}" y="${cy-R-2}" width="${2*R+4}" height="${2*R+4}"><rect x="${cx-R-2}" y="${cy-R-2}" width="${2*R+4}" height="${2*R+4}" fill="white"/>${placed.map(c=>`<rect x="${-c.w}" y="${-c.h}" width="${2*c.w}" height="${2*c.h}" transform="translate(${c.x} ${c.y}) rotate(${c.deg})" fill="black"/>`).join('')}</mask></defs>`;
 out=labelMask+out.replace('<g clip-path="url(#rfUnit)" fill="none">','<g clip-path="url(#rfUnit)" mask="url(#smithLabelClear)" fill="none">');
 out+=`<g clip-path="url(#rfUnit)" font-family="${esc(s.fontFamily)}" font-size="${fs}" font-weight="normal" fill="${s.smithLabelColor}">`;
 for(const c of placed){
   if(c.axis){const end=c.y-c.axis.side*(fs*.55+1.15);out+=`<path class="smith-axis-tick" d="M${c.x.toFixed(3)} ${cy.toFixed(3)}V${end.toFixed(3)}" stroke="${s.smithLabelColor}" stroke-width="${baseLW}" fill="none"/>`;}
   out+=`<text class="smith-tick-label${c.axis?' smith-axis-label':''}"${c.axis?` data-grid-value="${c.axis.value}" data-grid-sign="${c.axis.sign}"`:''} fill="${s.smithLabelColor}" text-anchor="middle" dominant-baseline="central" transform="translate(${c.x.toFixed(3)} ${c.y.toFixed(3)}) rotate(${c.deg.toFixed(2)})">${c.t}</text>`;
 }
 return out+'</g>';
}
export function smithGrid(grid:GridMode,cx:number,cy:number,R:number,appearance?:Appearance,style?:SmithAppearance){
 if(appearance!==undefined)validateAppearance(appearance);
 const a=style??smithAppearanceDefaults(appearance);validateSmithAppearance(a);
 const fonts:Partial<Record<string,string>>={sans:'Arial',serif:'Georgia',mono:'monospace'};
 return `<defs><clipPath id="rfUnit"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>`+smithGridSVG({smithDensity:a.density,smithGridWidth:a.lineWidth,smithGridColor:a.gridColor,smithLabelSize:a.labelSize,rfGrid:grid,grid:appearance?.grid??true,smithZColor:a.zColor,smithYColor:a.yColor,smithLabels:a.labels,fontFamily:appearance?(fonts[appearance.font]??chartFontStack(appearance.font)):"Arial",smithLabelColor:a.labelColor,axisColor:appearance?.axisColor},cx,cy,R);
}
