/** How a line is drawn anywhere on a chart, and the checks its parts share. */
export interface LineLook{color:string;width:number;dash:string}
export const lineDashes=['','5 3','1 3','8 3 1 3'] as const;
export const isColor=(v:unknown):v is string=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
/** Strokes and gaps in turn, such as `5 3`; empty is a solid line. */
export function isDash(v:unknown):v is string{
 if(v==='')return true;if(typeof v!=='string'||!/^\d{1,3}(\.\d{1,2})?( \d{1,3}(\.\d{1,2})?){1,7}$/.test(v))return false;const n=v.split(' ').map(Number);return n.length%2===0&&n.every(q=>q<=100)&&n.some((q,i)=>i%2===0&&q>0)&&n.some((q,i)=>i%2===1&&q>0);
}
export const isLineWidth=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=.1&&v<=10;
