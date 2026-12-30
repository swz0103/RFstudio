/** Where the names of things are written. */
import {plainText} from "../format/rich-text";
import {type CaptionPlace,type Drawing,type Shape,defaultStyle,shapeBounds,shapePorts,transformPoint,wirePoints} from "./drawing";
import {isLoose} from "./junction";
import {paramText} from "./text";
import {holdsText,partsWidth,textLines} from "./wrap";
export interface Box{x:number;y:number;width:number;height:number}
export const textWidth=(t:string,size:number)=>partsWidth([{text:plainText(t),level:0}],size);
/** A socket on the face of an instrument, not on its edge. */
export const inFront=(p:{readonly x:number;readonly y:number})=>p.x>0&&p.x<1&&p.y>0&&p.y<1;
/** Two numbers to a line, so that what stands under a part is not wider than the space it has. */
const pairs=(t:string)=>{const p=t.split(" · ").filter(Boolean),out:string[]=[];for(let i=0;i<p.length;i+=2)out.push(p.slice(i,i+2).join(" · "));return out};
const INSIDE=new Set(["annotation","block","rectangle","ellipse"]);
export interface Caption{readonly lines:readonly {readonly text:string;readonly x:number;readonly y:number;readonly size:number;readonly soft:boolean}[];readonly anchor:"start"|"middle"|"end";readonly box:Box}
/** Where the name and the numbers of a part are written: below it, above when a wire can leave downwards, beside it
 * when wires can leave both ways. `corner`: at the top left within a frame. */
export function caption(s:Shape,place:CaptionPlace|undefined=s.caption,corner=false):Caption{
 const a=s.style??defaultStyle,b=shapeBounds(s),size=a.fontSize,small=Math.max(6,size-2),text=textLines(s),side=place?.side,info=s.params?.hidden?[]:pairs(paramText(s.params)),step=size*1.3,inside=side?side==="inside":INSIDE.has(s.kind)&&!s.glyph&&!s.rings&&!s.bare;
 const ends=shapePorts(s).map(p=>transformPoint(s,p.x*s.width,p.y*s.height)),middle=(v:number,from:number,size:number)=>v>from+1&&v<from+size-1,down=side?side==="above":!s.ports&&shapePorts(s).some(inFront)||ends.some(c=>Math.abs(c.y-b.y-b.height)<1e-6&&middle(c.x,b.x,b.width)),up=ends.some(c=>Math.abs(c.y-b.y)<1e-6&&middle(c.x,b.x,b.width)),beside=side?side==="left"||side==="right":!inside&&down&&up&&!ends.some(c=>Math.abs(c.x-b.x-b.width)<1e-6);
 const anchor=side==="left"?"end" as const:corner||beside||a.textAlign==="left"?"start" as const:a.textAlign==="right"?"end" as const:"middle" as const;
 const x=(place?.dx??0)+(side==="left"?b.x-8:beside?b.x+b.width+8:anchor==="start"?b.x:anchor==="end"?b.x+b.width:b.x+b.width/2),tall=text.length*step+info.length*small*1.35;
 let y=(place?.dy??0)+(corner?b.y+5:inside||beside?b.y+(b.height-tall)/2:down?b.y-6-tall:b.y+b.height+4);const top=y;
 const lines:{text:string;x:number;y:number;size:number;soft:boolean}[]=[],pad=inside&&anchor!=="middle"?anchor==="start"?8:-8:0;for(const t of text){lines.push({text:t,x:x+pad,y:y+size,size,soft:false});y+=step}
 for(const t of info){lines.push({text:t,x:x+pad,y:y+small,size:small,soft:true});y+=small*1.3}
 const wide=Math.max(24,...lines.map(l=>textWidth(l.text,l.size)*(a.bold?1.06:1)));
 return {lines,anchor,box:{x:anchor==="start"?x+pad:anchor==="end"?x+pad-wide:x-wide/2,y:top,width:wide,height:Math.max(tall,step)}};
}
const within=(a:Box,b:Box)=>a.x>=b.x-1&&a.y>=b.y-1&&a.x+a.width<=b.x+b.width+1&&a.y+a.height<=b.y+b.height+1;
const shared=(a:Box,b:Box)=>{const x=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),y=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);return x>1&&y>1?x*y:0};
const SIDES=["right","left","above","below"] as const,known=new WeakMap<Drawing,Map<string,Caption>>();
/** The names that do not stand at their usual place: that of a frame with parts in it goes to its upper left corner, and one
 * that would cover a neighbour, a line or another name goes to a side that is free. A place chosen by hand is kept. */
function moved(d:Drawing):Map<string,Caption>{
 const old=known.get(d);if(old)return old;const out=new Map<string,Caption>();known.set(d,out);const seen=d.shapes.filter(s=>!s.hidden&&!isLoose(s)),named=seen.filter(s=>s.kind!=="annotation"&&(s.label||s.params));if(!named.length)return out;
 const boxes=seen.map(s=>({s,b:shapeBounds(s)})),free=(s:Shape)=>!s.caption?.side&&!s.caption?.dx&&!s.caption?.dy,waiting:{s:Shape;b:Box;c:Caption}[]=[],names:Box[]=[];
 for(const s of named){const c=caption(s);if(!c.lines.length)continue;const b=shapeBounds(s);
  if(!free(s)){names.push(c.box);continue}
  if(holdsText(s)){if(boxes.some(o=>o.s!==s&&o.s.kind!=="annotation"&&within(o.b,b)&&(o.b.width<b.width-2||o.b.height<b.height-2)))out.set(s.id,s.kind==="ellipse"?caption(s,{side:"above"}):caption(s,undefined,true));continue}
  waiting.push({s,b,c})}
 if(!waiting.length)return out;
 const lines=d.connectors.flatMap(w=>w.path==="curved"||w.cable?[]:wirePoints(d,w).slice(0,-1).map((p,i,_,q=wirePoints(d,w)[i+1])=>({x:Math.min(p.x,q.x)-1.5,y:Math.min(p.y,q.y)-1.5,width:Math.abs(p.x-q.x)+3,height:Math.abs(p.y-q.y)+3})));
 for(const {s,b,c} of waiting){
  // What the name lies in, a frame or a plain area, is no neighbour.
  const near=boxes.filter(o=>o.s!==s&&!within(b,o.b)).map(o=>o.b),cost=(q:Box)=>near.reduce((n,o)=>n+shared(q,o)*2,0)+names.reduce((n,o)=>n+shared(q,o)*3,0)+lines.reduce((n,o)=>n+shared(q,o)*4,0);
  let best=c,least=cost(c.box);if(least)for(const side of SIDES){const n=caption(s,{...s.caption,side}),v=cost(n.box)+4;if(v<least){least=v;best=n}}
  if(best!==c)out.set(s.id,best);names.push(best.box);
 }
 return out;
}
/** The name of a part as it stands in this drawing. */
export const captionOf=(d:Drawing,s:Shape):Caption=>moved(d).get(s.id)??caption(s);
