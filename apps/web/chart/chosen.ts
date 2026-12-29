import type {Plot} from '../../../packages/model/plot';
/** The curves the settings belong to. The one pressed last leads: its settings are the ones shown. */
export class Chosen{
 private ids:string[]=[];
 get lead(){return this.ids.at(-1)??''}
 /** With `more` a curve joins the others, or leaves them when it was there. */
 pick(id:string,more=false){if(!more){this.ids=[id];return}const rest=this.ids.filter(q=>q!==id);this.ids=rest.length===this.ids.length||!rest.length?[...rest,id]:rest}
 has(id:string){return this.ids.includes(id)}
 /** What is on this chart; its first curve when nothing is. */
 on(p:Plot):Plot['traces']{const found=this.ids.flatMap(id=>p.traces.filter(t=>t.id===id));return found.length?found:p.traces.slice(0,1)}
 clear(){this.ids=[]}
}
