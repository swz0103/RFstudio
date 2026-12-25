import {child,children,type XmlNode} from '../format/xml';
/** Colours that a Visio file leaves to its theme. `n` is the quick-style colour number of the shape. */
export interface Theme{fill(colour:number,matrix:number,variant:number,style:number):string|undefined;line(colour:number,matrix:number,variant:number,style:number):string|undefined}
const deep=(n:XmlNode|undefined,name:string):XmlNode|undefined=>{if(!n)return undefined;const own=child(n,name);if(own)return own;for(const c of n.nodes)if(typeof c!=='string'){const f=deep(c,name);if(f)return f}return undefined};
const nodes=(n:XmlNode|undefined)=>(n?.nodes??[]).filter((c):c is XmlNode=>typeof c!=='string');
const rgb=(c:string)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),hex=(v:readonly number[])=>'#'+v.map(x=>Math.min(255,Math.max(0,Math.round(x))).toString(16).padStart(2,'0')).join('');
/** One colour laid over white, for programs that keep opacity per part and not per fill. */
export const onWhite=(c:string,clear:number)=>clear>0?hex(rgb(c).map(v=>v+(255-v)*Math.min(1,clear))):c;
export function themeOf(root:XmlNode):Theme{
 const scheme=deep(root,'clrScheme'),format=deep(root,'fmtScheme'),plain=(n:XmlNode|undefined)=>{const c=child(n,'srgbClr')?.at.val??child(n,'sysClr')?.at.lastClr;return c&&/^[0-9a-f]{6}$/i.test(c)?'#'+c.toLowerCase():undefined};
 const named=(k:string)=>plain(child(scheme,k)),base=['dk1','lt1','accent1','accent2','accent3','accent4','accent5','accent6'],varied=children(deep(root,'variationClrSchemeLst'),'variationClrScheme'),styles=children(deep(root,'variationStyleSchemeLst'),'variationStyleScheme');
 const colour=(n:number,variant:number)=>n>=200?named(base[n-200]??''):n>=100?plain(child(varied[variant]??varied[0],'varColor'+(n-99)))??named('accent1'):named(base[n]??'');
 const paint=(n:XmlNode|undefined,own:string|undefined):string|undefined=>{if(!n)return undefined;const stops=children(child(n,'gsLst'),'gs'),from=n.name==='gradFill'?stops[Math.floor((stops.length-1)/2)]:n,direct=plain(from),s=child(from,'schemeClr'),start=direct??(s?.at.val==='phClr'?own:named(s?.at.val??''));if(!start)return undefined;let v=rgb(start);
  for(const m of nodes(s??child(from,'srgbClr'))){const k=Number(m.at.val)/100000;if(!Number.isFinite(k))continue;if(m.name==='tint')v=v.map(x=>255-(255-x)*k);else if(m.name==='shade'||m.name==='lumMod')v=v.map(x=>x*k);else if(m.name==='lumOff')v=v.map(x=>x+255*k)}return hex(v)};
 const look=(list:XmlNode|undefined,key:'fillIdx'|'lineIdx',matrix:number,style:number):XmlNode|undefined=>{if(matrix<=0)return undefined;const i=matrix>=100?Number(children(styles[style]??styles[0],'varStyle')[matrix-100]?.at[key]??1):matrix;return nodes(list)[i-1]};
 return {fill:(c,m,v,s)=>{const n=look(child(format,'fillStyleLst'),'fillIdx',m,s);return n?.name==='noFill'?'none':paint(n,colour(c,v))??colour(c,v)},line:(c,m,v,s)=>{const n=look(child(format,'lnStyleLst'),'lineIdx',m,s);return paint(child(n,'solidFill')??child(n,'gradFill'),colour(c,v))??colour(c,v)}};
}
