import {children,child,type XmlNode} from '../format/xml';
/** What a shape on a Visio page says itself, and what it takes from its master and from the style sheets. */
export interface Sheet{readonly node:XmlNode;readonly base?:Sheet|undefined;readonly styles:Styles;readonly cells:ReadonlyMap<string,XmlNode>}
export type Styles=ReadonlyMap<string,Sheet>;
const cellsOf=(n:XmlNode)=>new Map(children(n,'Cell').map(c=>[c.at.N??'',c] as const));
export const sheetOf=(node:XmlNode,styles:Styles,base?:Sheet):Sheet=>({node,base,styles,cells:cellsOf(node)});
const STYLE_OF:[RegExp,string][]=[[/^(Line|Rounding|BeginArrow|EndArrow)/,'LineStyle'],[/^Fill/,'FillStyle'],[/./,'TextStyle']];
const real=(c:XmlNode|undefined)=>c?.at.V!==undefined&&c.at.V!==''&&c.at.V!=='Themed'?c.at.V:undefined;
/** The written value of a cell. A colour that only the theme knows is left out, so the caller's default holds. */
export function cell(s:Sheet|undefined,name:string,depth=0):string|undefined{
 if(!s||depth>40)return undefined;const own=s.cells.get(name);
 if(own&&own.at.F!=='Inh'){if(own.at.V==='Themed')return undefined;const v=real(own);if(v!==undefined)return v}
 const kept=real(own);if(kept!==undefined)return kept;
 const above=cell(s.base,name,depth+1);if(above!==undefined)return above;
 const id=s.node.at[STYLE_OF.find(([r])=>r.test(name))![1]];return id===undefined||s.node.name==='StyleSheet'&&id===s.node.at.ID?undefined:cell(s.styles.get(id),name,depth+1);
}
export const num=(s:Sheet|undefined,name:string,start=0):number=>{const v=Number(cell(s,name));return cell(s,name)===undefined||!Number.isFinite(v)?start:v};
export interface GeometryRow{readonly type:string;readonly cells:ReadonlyMap<string,XmlNode>}
export interface Section{readonly cells:ReadonlyMap<string,XmlNode>;readonly rows:readonly GeometryRow[]}
/** Sections of one kind; rows of the shape replace those of its master one cell at a time. */
export function sections(s:Sheet|undefined,name:string):Map<string,Section>{
 if(!s)return new Map();const out=sections(s.base,name);
 for(const q of children(s.node,'Section')){if(q.at.N!==name)continue;const key=q.at.IX??'0';if(q.at.Del==='1'){out.delete(key);continue}
  const old=out.get(key),rows=new Map((old?.rows??[]).map((r,i)=>[(r as GeometryRow&{ix?:string}).ix??String(i),r] as const));
  for(const r of children(q,'Row')){const ix=r.at.IX??r.at.N??String(rows.size);if(r.at.Del==='1'){rows.delete(ix);continue}const before=rows.get(ix);
   rows.set(ix,{type:r.at.T??before?.type??'',cells:new Map([...(before&&(!r.at.T||r.at.T===before.type)?before.cells:[]),...cellsOf(r)]),ix} as GeometryRow)}
  out.set(key,{cells:new Map([...(old?.cells??[]),...cellsOf(q)]),rows:[...rows].sort((a,b)=>Number(a[0])-Number(b[0])).map(r=>r[1])});
 }
 return out;
}
/** The text of a shape: its own, or that of the master it was dropped from. */
export function textNode(s:Sheet|undefined):XmlNode|undefined{return s?child(s.node,'Text')??textNode(s.base):undefined}
/** The run of text properties that most of the text wears. */
export function mainRow(s:Sheet):string{const n=new Map<string,number>();let row='0';for(const c of textNode(s)?.nodes??[])if(typeof c==='string')n.set(row,(n.get(row)??0)+c.trim().length);else if(c.name==='cp')row=c.at.IX??'0';return [...n].sort((a,b)=>b[1]-a[1])[0]?.[0]??'0'}
/** One row of a text property section, then the style sheets. */
export function textCell(s:Sheet,section:'Character'|'Paragraph',name:string,row='0'):string|undefined{
 for(let q:Sheet|undefined=s,n=0;q&&n<40;q=q.base,n++){const rows=sections(q,section).get('0')?.rows,v=real((rows?.[Number(row)]??rows?.[0])?.cells.get(name));if(v!==undefined)return v;
  for(let id=q.node.at.TextStyle,m=0;id!==undefined&&m<40;m++){const t:Sheet|undefined=q.styles.get(id);if(!t)break;const w=real(sections(t,section).get('0')?.rows[0]?.cells.get(name));if(w!==undefined)return w;if(t.node.at.TextStyle===id)break;id=t.node.at.TextStyle}}
 return undefined;
}
