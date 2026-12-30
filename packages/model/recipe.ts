/** How a table was worked out from other data of the project, so that it follows when they change. */
/** One curve: two columns of a table, or a parameter of a measurement in a format. */
export type CurveFrom={readonly file:string;readonly x:number;readonly y:number}|{readonly file:string;readonly param:string;readonly mode:string};
interface Work{/** Only this stretch of X; null is open. */readonly from:number|null;readonly to:number|null;readonly a:CurveFrom}
export interface CurveWork extends Work{readonly kind:'curve';readonly op:string;readonly set:Readonly<Record<string,string|number|boolean>>;readonly b?:CurveFrom;/** The same for several files, side by side in one table. */readonly each?:readonly CurveFrom[]}
export interface FitWork extends Work{readonly kind:'fit';readonly model:string;readonly formula:string;readonly start:Readonly<Record<string,number>>}
/** `held`: the numbers were told to stay as they are. */
export interface Recipe{readonly work:CurveWork|FitWork;readonly held?:readonly (readonly (number|null)[])[];/** The program that worked it out first. */readonly by?:string}
/** The files a table was worked out from. */
export const madeFrom=(r:Recipe):readonly string[]=>{const w=r.work;return [...new Set([w.a,...(w.kind==='curve'?[...(w.b?[w.b]:[]),...(w.each??[])]:[])].map(c=>c.file))]};
const short=(v:unknown,most=400):v is string=>typeof v==='string'&&v.length<=most,index=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<100_000,plain=(v:unknown)=>!!v&&typeof v==='object'&&!Array.isArray(v);
const curve=(v:unknown)=>{const c=v as Record<string,unknown>|null;return plain(c)&&short(c!.file,64)&&/^[0-9a-f]{64}$/.test(c!.file as string)&&(index(c!.x)&&index(c!.y)||short(c!.param,12)&&/^\d+,\d+$/.test(c!.param as string)&&short(c!.mode,40))};
export function validateRecipe(raw:unknown):Recipe{
 const r=raw as Recipe|null,w=r?.work as (Omit<CurveWork,'kind'>&Omit<FitWork,'kind'>&{readonly kind:string})|undefined,end=(v:unknown)=>v===null||Number.isFinite(v),fail=():never=>{throw Error('計算結果的紀錄格式錯誤')};
 if(!plain(r)||!plain(w)||!curve(w!.a)||!end(w!.from)||!end(w!.to))return fail();const q=w!;
 if(q.kind==='curve'){if(!short(q.op,20)||!plain(q.set)||Object.keys(q.set).length>30||Object.values(q.set).some(v=>!(short(v)||typeof v==='boolean'||Number.isFinite(v)))||q.b!==undefined&&!curve(q.b)||q.each!==undefined&&(!Array.isArray(q.each)||!q.each.length||q.each.length>256||!q.each.every(curve)))return fail();const {count,window}=q.set;if(Number(count??0)>65536||Number(window??0)>65536)return fail()}
 else if(q.kind!=='fit'||!short(q.model,20)||!short(q.formula)||!plain(q.start)||Object.keys(q.start).length>40||Object.values(q.start).some(v=>!Number.isFinite(v)))return fail();
 if(r!.by!==undefined&&!short(r!.by,80))return fail();
 if(r!.held!==undefined&&(!Array.isArray(r!.held)||r!.held.length>2_000_000||r!.held.some(row=>!Array.isArray(row)||row.length>1000||row.some(v=>v!==null&&!Number.isFinite(v)))))return fail();
 return r!;
}
