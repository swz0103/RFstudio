/**
 * Vector-diagram stencil: basic shapes and RF block symbols. Original artwork, drawn in the
 * shape's own unrotated box (0..w × 0..h). Connection points are normalised to that box and
 * carry the outward direction a connector leaves them in.
 */
export type Dir='left'|'right'|'up'|'down';
export interface CatalogPoint{x:number;y:number;dir:Dir}
export interface ShapeStyle{fill:string;stroke:string;strokeWidth:number}
export interface ShapeDef{
 label:string;category:'basic'|'rf';w:number;h:number;
 /** Where the label sits: inside the shape (boxes) or under the symbol (schematic style). */
 text:'center'|'below';defaultText:string;
 fill:string;stroke:string;
 points:CatalogPoint[];
 draw:(w:number,h:number,s:ShapeStyle)=>string;
}
const n=(v:number)=>Number(v.toFixed(2));
const attrs=(s:ShapeStyle,fill=true)=>`fill="${fill?s.fill:'none'}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"`;
const line=(s:ShapeStyle)=>`fill="none" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`;
const four:CatalogPoint[]=[{x:.5,y:0,dir:'up'},{x:1,y:.5,dir:'right'},{x:.5,y:1,dir:'down'},{x:0,y:.5,dir:'left'}];
/** A sine-ish wave from (x0,y) across width `len`, amplitude `a`. */
const wave=(x0:number,y:number,len:number,a:number)=>`M${n(x0)} ${n(y)}c${n(len/6)} ${n(-a*1.3)} ${n(len/3)} ${n(-a*1.3)} ${n(len/2)} 0s${n(len/3)} ${n(a*1.3)} ${n(len/2)} 0`;

export const SHAPES={
 rect:{label:'矩形',category:'basic',w:120,h:70,text:'center',defaultText:'',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" ${attrs(s)}/>`},
 rounded:{label:'圓角矩形',category:'basic',w:120,h:70,text:'center',defaultText:'',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>{const r=n(Math.min(w,h)*.18);return `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" rx="${r}" ry="${r}" ${attrs(s)}/>`}},
 ellipse:{label:'橢圓',category:'basic',w:100,h:70,text:'center',defaultText:'',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>`<ellipse cx="${n(w/2)}" cy="${n(h/2)}" rx="${n(w/2)}" ry="${n(h/2)}" ${attrs(s)}/>`},
 text:{label:'文字',category:'basic',w:100,h:30,text:'center',defaultText:'文字',fill:'none',stroke:'none',points:four,
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="${s.fill==='none'?'transparent':s.fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"/>`},
 arrow:{label:'箭頭線',category:'basic',w:120,h:20,text:'below',defaultText:'',fill:'#2f3b4c',stroke:'#2f3b4c',points:[{x:0,y:.5,dir:'left'},{x:1,y:.5,dir:'right'}],
  draw:(w,h,s)=>{const head=Math.min(14,w*.3),hh=Math.min(h/2,6);const fill=s.fill==='none'?s.stroke:s.fill;return `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="transparent" stroke="none"/><path d="M0 ${n(h/2)}H${n(w-head)}" ${line(s)}/><path d="M${n(w-head)} ${n(h/2-hh)}L${n(w)} ${n(h/2)}L${n(w-head)} ${n(h/2+hh)}Z" fill="${fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"/>`}},
 amplifier:{label:'放大器',category:'rf',w:60,h:60,text:'below',defaultText:'LNA',fill:'#ffffff',stroke:'#2f3b4c',
  points:[{x:0,y:.5,dir:'left'},{x:1,y:.5,dir:'right'},{x:.5,y:.25,dir:'up'},{x:.5,y:.75,dir:'down'}],
  draw:(w,h,s)=>`<path d="M0 0L${n(w)} ${n(h/2)}L0 ${n(h)}Z" ${attrs(s)} stroke-linejoin="round"/>`},
 filter:{label:'濾波器',category:'rf',w:60,h:60,text:'below',defaultText:'BPF',fill:'#ffffff',stroke:'#2f3b4c',points:[{x:0,y:.5,dir:'left'},{x:1,y:.5,dir:'right'}],
  draw:(w,h,s)=>{const len=w*.52,x0=(w-len)/2,a=h*.06;const slash=(y:number)=>`<path d="M${n(w*.36)} ${n(y+h*.08)}L${n(w*.64)} ${n(y-h*.08)}" ${line(s)}/>`;
   return `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" ${attrs(s)}/>`+[.27,.5,.73].map(f=>`<path d="${wave(x0,h*f,len,a)}" ${line(s)}/>`).join('')+slash(h*.27)+slash(h*.73)}},
 mixer:{label:'混頻器',category:'rf',w:50,h:50,text:'below',defaultText:'MIX',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>{const rx=w/2,ry=h/2,c=Math.SQRT1_2;return `<ellipse cx="${n(rx)}" cy="${n(ry)}" rx="${n(rx)}" ry="${n(ry)}" ${attrs(s)}/><path d="M${n(rx-rx*c)} ${n(ry-ry*c)}L${n(rx+rx*c)} ${n(ry+ry*c)}M${n(rx+rx*c)} ${n(ry-ry*c)}L${n(rx-rx*c)} ${n(ry+ry*c)}" ${line(s)}/>`}},
 attenuator:{label:'衰減器',category:'rf',w:60,h:40,text:'below',defaultText:'ATT',fill:'#ffffff',stroke:'#2f3b4c',points:[{x:0,y:.5,dir:'left'},{x:1,y:.5,dir:'right'}],
  draw:(w,h,s)=>{const y=h/2,a=h*.18,x0=w*.18,x1=w*.82,k=6,step=(x1-x0)/k;let d=`M0 ${n(y)}H${n(x0)}`;for(let i=0;i<k;i++)d+=`L${n(x0+step*(i+.5))} ${n(y+(i%2?a:-a))}`;d+=`L${n(x1)} ${n(y)}H${n(w)}`;
   return `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" ${attrs(s)}/><path d="${d}" ${line(s)}/>`}},
 antenna:{label:'天線',category:'rf',w:40,h:60,text:'below',defaultText:'ANT',fill:'#ffffff',stroke:'#2f3b4c',points:[{x:.5,y:1,dir:'down'}],
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="transparent" stroke="none"/><path d="M0 0H${n(w)}L${n(w/2)} ${n(h*.45)}Z" ${attrs(s)} stroke-linejoin="round"/><path d="M${n(w/2)} 0V${n(h)}" ${line(s)}/>`},
 switch:{label:'開關',category:'rf',w:60,h:50,text:'below',defaultText:'SW',fill:'#ffffff',stroke:'#2f3b4c',
  points:[{x:0,y:.5,dir:'left'},{x:1,y:.2,dir:'right'},{x:1,y:.8,dir:'right'}],
  draw:(w,h,s)=>{const r=Math.max(2,Math.min(w,h)*.06),ax=w*.22,bx=w*.78;const dot=(x:number,y:number)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${attrs(s)}/>`;
   return `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="transparent" stroke="none"/><path d="M0 ${n(h/2)}H${n(ax-r)}M${n(bx+r)} ${n(h*.2)}H${n(w)}M${n(bx+r)} ${n(h*.8)}H${n(w)}M${n(ax+r*.7)} ${n(h/2-r*.7)}L${n(bx-r*.4)} ${n(h*.24+r)}" ${line(s)}/>`+dot(ax,h/2)+dot(bx,h*.2)+dot(bx,h*.8)}},
 coupler:{label:'耦合器',category:'rf',w:80,h:50,text:'below',defaultText:'CPL',fill:'#ffffff',stroke:'#2f3b4c',
  points:[{x:0,y:.3,dir:'left'},{x:1,y:.3,dir:'right'},{x:.2,y:1,dir:'down'},{x:.8,y:1,dir:'down'}],
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" ${attrs(s)}/><path d="M0 ${n(h*.3)}H${n(w)}M${n(w*.2)} ${n(h)}V${n(h*.62)}H${n(w*.8)}V${n(h)}" ${line(s)}/>`},
 splitter:{label:'功率分配器',category:'rf',w:60,h:50,text:'below',defaultText:'DIV',fill:'#ffffff',stroke:'#2f3b4c',
  points:[{x:0,y:.5,dir:'left'},{x:1,y:.25,dir:'right'},{x:1,y:.75,dir:'right'}],
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" ${attrs(s)}/><path d="M0 ${n(h/2)}H${n(w*.35)}L${n(w*.65)} ${n(h*.25)}H${n(w)}M${n(w*.35)} ${n(h/2)}L${n(w*.65)} ${n(h*.75)}H${n(w)}" ${line(s)}/><circle cx="${n(w*.35)}" cy="${n(h/2)}" r="${n(Math.max(1.5,Math.min(w,h)*.04))}" fill="${s.stroke}" stroke="none"/>`},
 oscillator:{label:'振盪器',category:'rf',w:50,h:50,text:'below',defaultText:'LO',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>`<ellipse cx="${n(w/2)}" cy="${n(h/2)}" rx="${n(w/2)}" ry="${n(h/2)}" ${attrs(s)}/><path d="${wave(w*.22,h/2,w*.56,h*.12)}" ${line(s)}/>`},
 port:{label:'埠／接頭',category:'rf',w:24,h:24,text:'below',defaultText:'P1',fill:'#ffffff',stroke:'#2f3b4c',points:four,
  draw:(w,h,s)=>`<ellipse cx="${n(w/2)}" cy="${n(h/2)}" rx="${n(w/2)}" ry="${n(h/2)}" ${attrs(s)}/><ellipse cx="${n(w/2)}" cy="${n(h/2)}" rx="${n(w*.18)}" ry="${n(h*.18)}" fill="${s.stroke}" stroke="none"/>`},
 ground:{label:'接地',category:'rf',w:30,h:30,text:'below',defaultText:'',fill:'none',stroke:'#2f3b4c',points:[{x:.5,y:0,dir:'up'}],
  draw:(w,h,s)=>`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="transparent" stroke="none"/><path d="M${n(w/2)} 0V${n(h*.42)}M0 ${n(h*.42)}H${n(w)}M${n(w*.18)} ${n(h*.66)}H${n(w*.82)}M${n(w*.36)} ${n(h*.9)}H${n(w*.64)}" ${line(s)}/>`},
} satisfies Record<string,ShapeDef>;
export type ShapeType=keyof typeof SHAPES;
export const SHAPE_TYPES=Object.keys(SHAPES) as ShapeType[];
export const isShapeType=(v:unknown):v is ShapeType=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(SHAPES,v);
export const shapeDef=(t:ShapeType):ShapeDef=>SHAPES[t];
