import type {DrawingBook} from '../../packages/rf-visio/book';
/** 今天 14:20, 昨天, or a date. */
export function when(at:number,now=Date.now()):string{
 const d=new Date(at),day=(t:number)=>{const x=new Date(t);x.setHours(0,0,0,0);return x.getTime()},gap=Math.round((day(now)-day(at))/864e5);
 return gap===0?'今天 '+d.toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false}):gap===1?'昨天':`${d.getFullYear()===new Date(now).getFullYear()?'':d.getFullYear()+'/'}${d.getMonth()+1}/${d.getDate()}`;
}
export const hasDrawing=(book:DrawingBook|undefined):book is DrawingBook=>!!book?.pages.some(p=>p.drawing.shapes.length);
