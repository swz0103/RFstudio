/** How the parts of the library are described and drawn. No DOM. */
export type Port={id:string;x:number;y:number};
/** Subjects of the library, in the order they are shown. */
export type SymbolGroup='儀器'|'探針與治具'|'接頭與線材'|'天線'|'放大器'|'變頻與訊號源'|'濾波器'|'開關與控制'|'分路與耦合'|'被動元件'|'電晶體'|'電源與偏壓'|'類比與數位'|'微帶與佈局'|'圖形';
/** Letters inside a symbol. They stay upright and readable when the symbol is turned or mirrored. */
export interface Mark{readonly text:string;readonly x:number;readonly y:number;readonly size:number}
export interface SymbolSpec{
 readonly name:string;readonly group:SymbolGroup;readonly ports:readonly Port[];readonly width:number;readonly height:number;
 /** SVG shapes in a 100×100 box. They take the fill and line of the part unless they say fill="none", "currentColor" (its line
  * colour), "tone" or "shade" (its fill with a little line colour in it), or stroke="fine" or "hair" (thinner lines). */
 readonly glyph:string;readonly marks?:readonly Mark[];
 /** How a signal passes: allowed pairs of ports, from input to output. Empty for ends of a chain. */
 readonly through?:readonly (readonly [string,string])[];
 /** Loses signal and adds no noise of its own beyond that loss, so its noise figure equals its loss. */
 readonly passive?:boolean;
 /** Other words people search for. */
 readonly words?:string;
 /** Length and height are pulled one by one; other parts keep their proportions. */
 readonly stretch?:boolean;
 /** Still drawn where a drawing has it, but no longer offered: another part does the same. */
 readonly retired?:boolean;
}
/** Sizes are given in whole mm, chosen so that every port lies on a whole mm too. */
export const MM=96/25.4;
export const L:Port={id:'in',x:0,y:.5},R:Port={id:'out',x:1,y:.5},two=[L,R] as const;
export const at=(v:Partial<SymbolSpec>&Pick<SymbolSpec,'name'|'group'|'glyph'>):SymbolSpec=>({ports:two,...v,width:(v.width??16)*MM,height:(v.height??16)*MM});
export const both=[['in','out'],['out','in']] as const;
/** What a shape is painted with: plain part, thin line, thin line and light or darker tone, the line colour, or no fill. */
export type Paint='part'|'thin'|'white'|'tone'|'shade'|'ink'|'open'|'hair';
const PAINT:Readonly<Record<Paint,string>>={part:'',thin:' fill="none" stroke="fine"',white:' stroke="fine"',tone:' fill="tone" stroke="fine"',shade:' fill="shade" stroke="fine"',ink:' fill="currentColor" stroke="fine"',open:' fill="none"',hair:' fill="none" stroke="hair"'};
export interface Pen{r(x:number,y:number,w:number,h:number,paint?:Paint,round?:number):string;c(x:number,y:number,r:number,paint?:Paint):string;p(d:string,paint?:Paint):string}
/** A part drawn in millimetres: `width` and `height` are its size. */
export function draw(width:number,height:number,make:(q:Pen)=>readonly string[]):{width:number;height:number;glyph:string}{
 const n=(v:number)=>String(+v.toFixed(3)),x=(v:number)=>n(v/width*100),y=(v:number)=>n(v/height*100),least=Math.min(width,height);
 const q:Pen={r:(a,b,w,h,paint='part',round=0)=>`<rect x="${x(a)}" y="${y(b)}" width="${x(w)}" height="${y(h)}"${round?` rx="${n(round/least*100)}"`:''}${PAINT[paint]}/>`,c:(a,b,r,paint='part')=>`<ellipse cx="${x(a)}" cy="${y(b)}" rx="${x(r)}" ry="${y(r)}"${PAINT[paint]}/>`,
  p:(d,paint='open')=>{let out='';for(const m of d.matchAll(/([MLHVCSQAZ])([^MLHVCSQAZ]*)/g)){const c=m[1]!,v=(m[2]!.match(/-?\d*\.?\d+/g)??[]).map(Number);out+=c+v.map((k,i)=>c==='H'?x(k):c==='V'?y(k):c==='A'?(i%7===0||i%7===5?x(k):i%7===1||i%7===6?y(k):n(k)):i%2?y(k):x(k)).join(' ')}return `<path d="${out}"${PAINT[paint]}/>`}};
 return {width,height,glyph:make(q).join('')};
}
export const blend=(a:string,b:string,t:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
/** The colours and the thin line of a part that has this look. */
export function painted(a:{readonly stroke:string;readonly strokeWidth:number;readonly fill:string}){const mix=(t:number)=>a.fill==='none'?'none':blend(a.fill,a.stroke,t);return {tone:mix(.075),shade:mix(.24),pale:blend(a.fill==='none'?'#ffffff':a.fill,a.stroke,.32),hair:Math.max(.25,+(a.strokeWidth*.35).toFixed(3)),fine:Math.max(.25,+(a.strokeWidth*.55).toFixed(3))}}
/** A glyph with those written in. */
export function dressed(glyph:string,a:Parameters<typeof painted>[0]):string{if(!/"(tone|shade|fine|hair)"/.test(glyph))return glyph;const q=painted(a);return glyph.replace(/fill="(tone|shade)"/g,(_,k:'tone'|'shade')=>`fill="${q[k]}"`).replace(/stroke="fine"/g,`stroke-width="${q.fine}"`).replace(/stroke="hair"/g,`stroke="${q.pale}" stroke-width="${q.hair}"`)}
