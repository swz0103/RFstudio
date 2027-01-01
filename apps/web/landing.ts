import type {BenchHost} from './host';
import {hasDrawing} from './recent';

export type WorkPage='cal'|'chart'|'analysis'|'diagram';
const WORK:readonly string[]=['cal','chart','analysis','diagram'],KEY='rf-studio-project-pages',KEPT=40;
type Host=Pick<BenchHost,'sources'|'plots'|'diagram'|'calibration'|'recent'>;
const read=():Record<string,unknown>=>{try{const v=JSON.parse(localStorage.getItem(KEY)??'{}') as unknown;return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}}catch{return {}}};
const holds=(h:Host)=>h.sources().length>0||h.plots().length>0||hasDrawing(h.diagram());
/** Where a project was last worked on, as far as this browser knows. */
export const pageOf=(id:string):WorkPage|undefined=>{const all=read(),was=Object.hasOwn(all,id)?all[id]:undefined;return typeof was==='string'&&WORK.includes(was)?was as WorkPage:undefined};
/** The page a project was last worked on. A preference of this browser: it is not part of the project. */
export class LastPage {
 private noted='';
 constructor(private readonly host:Host){}
 note(page:string){
  const id=this.host.recent.current(),key=id+' '+page;if(key===this.noted||!WORK.includes(page)||!holds(this.host))return;this.noted=key;
  const all=read();delete all[id];all[id]=page;try{localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(Object.entries(all).slice(-KEPT))))}catch{/* preference only */}
 }
 /** Where a project opens: where it was left, else where its content is. */
 get page():WorkPage{
  const h=this.host,all=read(),id=h.recent.current(),was=Object.hasOwn(all,id)?all[id]:undefined;/* Tables had a page of their own once. */if(was==='data')return 'chart';if(typeof was==='string'&&WORK.includes(was))return was as WorkPage;
  return h.plots().length?'chart':hasDrawing(h.diagram())?'diagram':h.calibration()?'cal':'chart';
 }
}
