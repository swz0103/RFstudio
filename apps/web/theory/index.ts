import {PAPERS,type Paper} from './papers';
import {model,sol,solt} from './chapters/basics';
import {lrm,lrrm} from './chapters/reflects';
import {mtrl,trl} from './chapters/lines';
import {adapter,compare,deembed,pads,part} from './chapters/after';
import {pieces,type Block,type Chapter,type ChapterId} from './types';
const papers:Chapter={id:'papers',name:'文獻',icon:'book',words:'論文 IEEE DOI 出處 參考資料',lead:'每一章的公式和做法從哪裡來。作者、標題、頁碼都和出版社的紀錄核對過；點 DOI 會打開出版社的頁面。',papers:[],sections:[]};
/** The chapters as the ribbon shows them. */
export const GROUPS:readonly {readonly name:string;readonly chapters:readonly Chapter[]}[]=[
 {name:'共同基礎',chapters:[model]},{name:'校正方法',chapters:[sol,solt,lrm,lrrm,trl,mtrl,deembed]},{name:'校正之後',chapters:[adapter,pads,part]},{name:'判斷',chapters:[compare]},{name:'出處',chapters:[papers]}];
export const CHAPTERS:readonly Chapter[]=GROUPS.flatMap(g=>g.chapters);
export const chapterOf=(id:ChapterId):Chapter=>CHAPTERS.find(c=>c.id===id)!;
/** Papers by what they are about, with the chapters that name them. */
export function literature():{readonly about:Paper['about'];readonly papers:readonly {readonly paper:Paper;readonly chapters:readonly Chapter[]}[]}[]{
 const all=Object.entries(PAPERS) as [keyof typeof PAPERS,Paper][];return [...new Set(all.map(([,q])=>q.about))].map(about=>({about,papers:all.filter(([,q])=>q.about===about).map(([id,paper])=>({paper,chapters:CHAPTERS.filter(c=>c.papers.includes(id))}))}));
}
/** Every text of a chapter that may hold formulas or papers. */
export function textsOf(c:Chapter):string[]{
 const block=(b:Block):string[]=>'p' in b?[b.p]:'why' in b?b.body.flatMap(block):'head' in b?[...b.head,...b.rows.flat()]:[];
 return [c.lead,...c.sections.flatMap(s=>[...s.body.flatMap(block),...(s.side??[]).flatMap(q=>q==='files'?[]:[q.title,...q.rows.flat(),q.foot??''])])];
}
/** Every formula, for the build to set: those in a line of text, and those that stand by themselves. */
export function formulas():{readonly text:readonly string[];readonly display:readonly string[]}{
 const display=new Set<string>(),text=new Set<string>(),block=(b:Block)=>{if('tex' in b)display.add(b.tex);else if('why' in b)b.body.forEach(block)},inline=(t:string)=>{for(const q of pieces(t))if('tex' in q)text.add(q.tex);else if('strong' in q)for(const s of q.strong)if('tex' in s)text.add(s.tex)};
 for(const c of CHAPTERS){c.sections.forEach(s=>s.body.forEach(block));textsOf(c).forEach(inline)}return {text:[...text],display:[...display]};
}
