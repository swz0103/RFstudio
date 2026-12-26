import {type Drawing,type PartParams,type ShapeStyle,type WireStyle,defaultStyle,defaultWireStyle,styleShapes,styleWire} from "./drawing";
export interface TextHit{readonly kind:"shape"|"wire";readonly id:string}
/** Everything written on a page that contains the text, whatever its case. */
export function findText(d:Drawing,query:string):TextHit[]{
 const q=query.toLocaleLowerCase();if(!q)return [];const has=(t:string|undefined)=>!!t&&t.toLocaleLowerCase().includes(q);
 return [...d.shapes.filter(s=>!s.hidden&&(has(s.label)||has(s.params?.value))).map(s=>({kind:"shape" as const,id:s.id})),...d.connectors.filter(w=>has(w.label)).map(w=>({kind:"wire" as const,id:w.id}))];
}
/** Replace in all found places, or only in `only`. Locked parts keep their text. */
export function replaceText(d:Drawing,query:string,by:string,only?:TextHit):{drawing:Drawing;count:number}{
 if(!query)return {drawing:d,count:0};const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"giu");let count=0;
 const swap=(t:string,limit:number)=>{const n=t.replace(pattern,()=>by);if(n.length>limit)throw Error("取代後的文字太長");return n};
 const hits=new Set((only?[only]:findText(d,query)).map(h=>h.kind+h.id));
 const drawing={...d,shapes:d.shapes.map(s=>{if(!hits.has("shape"+s.id)||s.locked)return s;const value=s.params?.value,n={...s,label:swap(s.label,2000),...(value===undefined?{}:{params:{...s.params,value:swap(value,80)}})};if(n.label===s.label&&n.params?.value===value)return s;count++;return n}),connectors:d.connectors.map(w=>{if(!hits.has("wire"+w.id)||!w.label)return w;const label=swap(w.label,200);if(label===w.label)return w;count++;const n={...w,label};if(!label.trim())delete (n as {label?:string}).label;return n})};
 return count?{drawing,count}:{drawing:d,count:0};
}
export type Look={shape:ShapeStyle;wire?:undefined}|{shape?:undefined;wire:WireStyle};
/** The look of one object, ready to be painted on others. A part gives a wire its colour and line, and the other way round. */
export function pickLook(d:Drawing,at:TextHit):Look|undefined{
 if(at.kind==="shape"){const s=d.shapes.find(s=>s.id===at.id);return s&&{shape:{...defaultStyle,...s.style}}}
 const w=d.connectors.find(w=>w.id===at.id);return w&&{wire:{...defaultWireStyle,...w.style}};
}
export function paintLook(d:Drawing,look:Look,to:readonly TextHit[]):Drawing{
 let next=d;for(const t of to){
  if(t.kind==="shape"){if(d.shapes.find(s=>s.id===t.id)?.locked)continue;const s=look.shape??{stroke:look.wire.stroke,strokeWidth:look.wire.strokeWidth,lineType:look.wire.lineType,opacity:look.wire.opacity};next=styleShapes(next,[t.id],s)}
  else {const w=look.wire??{stroke:look.shape.stroke,strokeWidth:look.shape.strokeWidth,lineType:look.shape.lineType,opacity:look.shape.opacity};next=styleWire(next,t.id,w)}
 }return next;
}
const num=(v:number)=>String(+v.toPrecision(6)).replace("-","−");
/** The recorded numbers as they are printed under a part's name. */
export function paramText(p:PartParams|undefined):string{
 if(!p)return "";
 return [p.value,p.freqGHz===undefined?"":p.freqGHz!==0&&p.freqGHz<1?num(p.freqGHz*1000)+" MHz":num(p.freqGHz)+" GHz",p.gainDb===undefined?"":(p.gainDb>0?"+":"")+num(p.gainDb)+" dB"+(p.atGHz===undefined?"":" @ "+num(p.atGHz)+" GHz"),p.nfDb===undefined?"":"NF "+num(p.nfDb)+" dB",p.oip3Dbm===undefined?"":"OIP3 "+num(p.oip3Dbm)+" dBm",p.powerDbm===undefined?"":num(p.powerDbm)+" dBm"].filter(Boolean).join(" · ");
}
