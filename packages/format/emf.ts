/** Enhanced metafile: the vector picture that Office before 2019 can place, where SVG is unknown. One unit is 0.01 mm. */
export interface Pt{readonly x:number;readonly y:number}
/** One outline: where it starts, then lines, or curves with two control points. */
export interface Figure{readonly from:Pt;readonly to:readonly {readonly p:Pt;readonly c?:readonly [Pt,Pt]|undefined}[];readonly closed:boolean}
export type Rgb=readonly [number,number,number];
export interface Ink{readonly color:Rgb;readonly width:number;readonly cap:'butt'|'round'|'square';readonly join:'miter'|'round'|'bevel'}
export interface Letters{readonly text:string;readonly at:Pt;/** Way to the next letter, one number for every UTF-16 unit. */readonly steps:readonly number[];readonly size:number;readonly font:string;readonly weight:number;readonly italic:boolean;readonly color:Rgb;/** Degrees, counterclockwise. */readonly turn:number}
const PEN=1,BRUSH=1,FONT=1,STOCK=0x80000000,NO_BRUSH=STOCK+5,NO_PEN=STOCK+8,SYSTEM_FONT=STOCK+13;
const CAP={butt:0x200,round:0,square:0x100},JOIN={miter:0x2000,round:0,bevel:0x1000};
const whole=(v:number)=>{if(!Number.isFinite(v)||Math.abs(v)>0x7ffffff)throw Error('圖的座標無效');return Math.round(v)};
const colour=([r,g,b]:Rgb)=>r|g<<8|b<<16;
export class Emf{
 private readonly parts:Uint8Array<ArrayBuffer>[]=[];private readonly box:number[];
 constructor(private readonly width:number,private readonly height:number){
  if(!(width>=1&&height>=1&&width<=1e6&&height<=1e6))throw Error('圖的大小無效');this.width=whole(width);this.height=whole(height);this.box=[0,0,this.width,this.height];
  this.rec(18,1);this.rec(22,24);this.rec(21,4);this.rec(58,4);
 }
 /** A record of whole numbers, with bytes behind them when it carries a picture or text. */
 private rec(type:number,...values:number[]){this.raw(type,values)}
 private raw(type:number,values:readonly number[],tail?:Uint8Array){
  const size=8+values.length*4+Math.ceil((tail?.length??0)/4)*4,out=new Uint8Array(size),v=new DataView(out.buffer);v.setUint32(0,type,true);v.setUint32(4,size,true);values.forEach((n,i)=>v.setInt32(8+i*4,n|0,true));if(tail)out.set(tail,8+values.length*4);this.parts.push(out);
 }
 private points(type:number,list:readonly Pt[]){this.rec(type,...this.box,list.length,...list.flatMap(p=>[whole(p.x),whole(p.y)]))}
 private path(figures:readonly Figure[]){
  this.rec(59);
  for(const f of figures){this.rec(27,whole(f.from.x),whole(f.from.y));let line:Pt[]=[],curve:Pt[]=[];
   const flush=()=>{if(line.length)this.points(6,line);if(curve.length)this.points(5,curve);line=[];curve=[]};
   for(const s of f.to){if(s.c){if(line.length)flush();curve.push(...s.c,s.p)}else{if(curve.length)flush();line.push(s.p)}if(line.length+curve.length>4000)flush()}
   flush();if(f.closed)this.rec(61)}
  this.rec(60);
 }
 fill(figures:readonly Figure[],color:Rgb,evenOdd=false,opacity=1){
  if(!figures.length||opacity<=0)return;this.rec(19,evenOdd?1:2);
  if(opacity<1){ // One pixel of the colour, spread over the shape: what lies below stays visible.
   this.rec(33);this.path(figures);this.rec(67,1);const dib=bitmap(1,1,Uint8Array.of(...color,255)),at=108;
   this.raw(114,[...this.box,0,0,this.width,this.height,Math.round(opacity*255)<<16,0,0,ONE,0,0,ONE,0,0,0xffffff,0,at,40,at+40,dib.length-40,1,1],dib);this.rec(34,-1);return}
  this.rec(39,BRUSH,0,colour(color),0);this.rec(37,BRUSH);this.rec(37,NO_PEN);this.path(figures);this.rec(62,...this.box);this.rec(37,NO_BRUSH);this.rec(40,BRUSH);
 }
 stroke(figures:readonly Figure[],ink:Ink){
  if(!figures.length||!(ink.width>0))return;
  this.rec(95,PEN,0,0,0,0,0x10000|CAP[ink.cap]|JOIN[ink.join],Math.max(1,whole(ink.width)),0,colour(ink.color),0,0);
  this.rec(37,PEN);this.path(figures);this.rec(64,...this.box);this.rec(37,NO_PEN);this.rec(40,PEN);
 }
 /** Draws only inside the figures, until the work is done. */
 inside(clips:readonly (readonly Figure[])[],work:()=>void){if(!clips.length)return work();this.rec(33);this.rec(19,2);for(const c of clips){this.path(c);this.rec(67,1)}work();this.rec(34,-1)}
 text(t:Letters){
  const n=t.text.length;if(!n)return;if(t.steps.length!==n)throw Error('文字間距數目不符');
  const face=new Uint8Array(320),v=new DataView(face.buffer),turn=Math.round(t.turn*10);v.setInt32(0,-Math.max(1,whole(t.size)),true);v.setInt32(8,turn,true);v.setInt32(12,turn,true);v.setInt32(16,t.weight,true);face[20]=t.italic?1:0;face[23]=1;face[26]=4;[...t.font.slice(0,31)].forEach((c,i)=>v.setUint16(28+i*2,c.charCodeAt(0),true));
  this.raw(82,[FONT],face);this.rec(37,FONT);this.rec(24,colour(t.color));
  const letters=Math.ceil(n/2)*4,tail=new Uint8Array(letters+n*4),w=new DataView(tail.buffer);for(let i=0;i<n;i++)w.setUint16(i*2,t.text.charCodeAt(i),true);let sum=0,put=0;t.steps.forEach((s,i)=>{sum+=s;const to=whole(sum);w.setUint32(letters+i*4,Math.max(0,to-put),true);put=to});
  this.raw(84,[...this.box,1,ONE,ONE,whole(t.at.x),whole(t.at.y),n,76,0,0,0,-1,-1,76+letters],tail);this.rec(37,SYSTEM_FONT);this.rec(40,FONT);
 }
 /** A picture without transparency; `rgba` is laid on white. */
 image(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8Array|Uint8ClampedArray){const dib=bitmap(cols,rows,rgba),at=80;this.raw(81,[...this.box,whole(x),whole(y),0,0,cols,rows,at,40,at+40,dib.length-40,0,0xcc0020,whole(w),whole(h)],dib)}
 bytes():Uint8Array<ArrayBuffer>{
  const name='RF Studio\0\0',head=new Uint8Array(108+Math.ceil(name.length/2)*4),v=new DataView(head.buffer),end=new Uint8Array(20),e=new DataView(end.buffer);e.setUint32(0,14,true);e.setUint32(4,20,true);e.setUint32(12,16,true);e.setUint32(16,20,true);
  const all=[head,...this.parts,end],size=all.reduce((n,p)=>n+p.length,0);
  // The reference device has 100 dots a millimetre, so that dots, units and the frame are the same numbers.
  [1,head.length,...this.box,...this.box,0x464d4520,0x10000,size,all.length,2,name.length,108,0,32000,24000,320,240,0,0,0,320000,240000].forEach((n,i)=>v.setUint32(i*4,n,true));for(let i=0;i<name.length;i++)v.setUint16(108+i*2,name.charCodeAt(i),true);
  const out=new Uint8Array(size);let at=0;for(const p of all){out.set(p,at);at+=p.length}return out;
 }
}
/** The bits of 1.0 as a 32-bit float. */
const ONE=0x3f800000;
/** A bitmap header and rows from the bottom up, 24 bits a dot. */
function bitmap(cols:number,rows:number,rgba:Uint8Array|Uint8ClampedArray):Uint8Array{
 if(!(cols>0&&rows>0)||rgba.length!==cols*rows*4)throw Error('圖片資料長度不符');const line=Math.ceil(cols*3/4)*4,out=new Uint8Array(40+line*rows),v=new DataView(out.buffer);v.setUint32(0,40,true);v.setInt32(4,cols,true);v.setInt32(8,rows,true);v.setUint16(12,1,true);v.setUint16(14,24,true);v.setUint32(20,line*rows,true);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const i=(y*cols+x)*4,o=40+(rows-1-y)*line+x*3,a=rgba[i+3]/255;for(let k=0;k<3;k++)out[o+k]=Math.round(rgba[i+2-k]*a+255*(1-a))}
 return out;
}
/** Cuts outlines into dashes, because not every program follows the dashes of a pen. */
export function dashed(figures:readonly Figure[],pattern:readonly number[]):Figure[]{
 const list=pattern.length%2?[...pattern,...pattern]:pattern,sum=list.reduce((a,b)=>a+b,0);if(!list.length||!(sum>0)||list.some(v=>!(v>=0)))return [...figures];const out:Figure[]=[];
 for(const f of figures){
  const pts:Pt[]=[f.from];for(const s of f.to){const a=pts[pts.length-1];if(s.c)for(let i=1;i<=24;i++){const t=i/24,u=1-t,[c,d]=s.c,at=(k:'x'|'y')=>u*u*u*a[k]+3*u*u*t*c[k]+3*u*t*t*d[k]+t*t*t*s.p[k];pts.push({x:at('x'),y:at('y')})}else pts.push(s.p)}
  if(f.closed)pts.push(f.from);let k=0,left=list[0],from:Pt|undefined=pts[0],to:{p:Pt}[]=[];const end=()=>{if(from&&to.length)out.push({from,to,closed:false});to=[]};
  for(let i=1;i<pts.length;i++){let a=pts[i-1];const b=pts[i];let l=Math.hypot(b.x-a.x,b.y-a.y);
   while(l>left){const t=left/l,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};if(from){to.push({p});end();from=undefined}else from=p;l-=left;a=p;k=(k+1)%list.length;left=list[k]}
   left-=l;if(from&&l>0)to.push({p:b})}
  end();
 }
 return out;
}
