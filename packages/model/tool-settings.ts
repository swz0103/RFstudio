/** What the user set in the analysis tools. It belongs to the project, so that the same project gives the same
 * answer on another computer. Numbers are kept as typed; an empty text means "not given". */
export interface LimitRow{param:string;side:'max'|'min';db:string;from:string;to:string}
/** `files` are judged together, `shown` is the one on the picture. */
export interface ReportWords{title:string;operator:string;note:string}
export interface LimitSettings{rows:LimitRow[];files:string[];shown:string;/** What was written on the report. */report?:ReportWords;/** Expanded uncertainty of a reading in dB, as typed. Nothing, or left empty, when it does not count. */uncertainty?:string;/** Repeated measurements of one part that tell it instead. */repeats?:string[]}
export interface BudgetRow{name:string;gain:string;nf:string;oip3:string}
export interface BudgetSettings{stages:BudgetRow[];bandwidth:string;temperature:string;/** Return loss of every port between the stages, in dB. Nothing, or left empty, when they count as matched. */loss?:string}
export interface LineSettings{kind:'microstrip'|'stripline'|'cpwg';ohms:string;width:string;er:string;height:string;thickness:string;gap:string;freq:string;/** The one typed last decides. */from:'ohms'|'width';/** Stripline: from the copper to the nearer plane. Nothing, or left empty, when it is in the middle. */near?:string}
/** That a stripline can be off the middle came with project format 13: an older program would take it as centred. */
export const usesOffsetLine=(t:ToolSettings|undefined):boolean=>!!t?.line?.near?.trim();
/** So did the return loss between the stages of a chain. */
export const usesPortLoss=(t:ToolSettings|undefined):boolean=>!!t?.budget?.loss?.trim();
/** And the uncertainty of a specification: an older program would call a part good that is not surely good. */
export const usesUncertainty=(t:ToolSettings|undefined):boolean=>!!(t?.limits?.uncertainty?.trim()||t?.limits?.repeats?.length);
export interface MatchSettings{from:'typed'|'file';r:string;x:string;f:string;z0:string;sections:'1'|'2';lo:string;hi:string;limit:string;mid:string;ql:string;qc:string;tol:string}
export type CurveOpName='smooth'|'slope'|'stats'|'integral'|'baseline'|'resample'|'spectrum'|'peaks'|'width'|'delay'|'math'|'error';
export interface CurveToolSettings{op:CurveOpName;window:number;bands:string;degree:0|1;count:number;taper:'hann'|'rectangular';demean:boolean;prominence:number;dips:boolean;edge:'peak'|'below'|'above';level:number;math:'sub'|'add'|'mul'|'div';tolerance:number}
export interface FitSettings{model:string;formula:string}
export interface ToolSettings{limits?:LimitSettings;budget?:BudgetSettings;line?:LineSettings;match?:MatchSettings;curve?:CurveToolSettings;fit?:FitSettings}
export const TOOL_LIMITS={rows:200,stages:100,text:80,name:200,formula:400} as const;
const OPS:readonly CurveOpName[]=['smooth','slope','stats','integral','baseline','resample','spectrum','peaks','width','delay','math','error'];
const bad=():never=>{throw Error('分析工具的設定格式錯誤')};
const tooLong=(most:number):never=>{throw Error(`文字太長，最多 ${most} 個字`)};
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad();
const text=(v:unknown,most:number=TOOL_LIMITS.text):string=>typeof v!=='string'?bad():v.length<=most?v:tooLong(most);
const one=<T extends string|number>(v:unknown,all:readonly T[]):T=>all.includes(v as T)?v as T:bad();
const flag=(v:unknown):boolean=>typeof v==='boolean'?v:bad();
const amount=(v:unknown,ok:(n:number)=>boolean=()=>true):number=>typeof v==='number'&&Number.isFinite(v)&&ok(v)?v:bad();
const list=<T>(v:unknown,most:number,read:(q:unknown)=>T):T[]=>Array.isArray(v)&&v.length<=most?v.map(read):bad();
const file=(v:unknown)=>text(v,64);
const words=(v:Record<string,unknown>):ReportWords=>({title:text(v.title,TOOL_LIMITS.name),operator:text(v.operator),note:text(v.note,1000)});
const READ:{readonly [K in keyof ToolSettings]-?:(v:Record<string,unknown>)=>NonNullable<ToolSettings[K]>}={
 limits:v=>({rows:list(v.rows,TOOL_LIMITS.rows,q=>{const r=object(q),param=text(r.param);if(!/^\d{1,2},\d{1,2}$/.test(param))bad();return {param,side:one(r.side,['max','min'] as const),db:text(r.db),from:text(r.from),to:text(r.to)}}),files:list(v.files,256,file),shown:file(v.shown),...(v.report===undefined?{}:{report:words(object(v.report))}),...(v.uncertainty===undefined?{}:{uncertainty:text(v.uncertainty)}),...(v.repeats===undefined?{}:{repeats:list(v.repeats,256,file)})}),
 budget:v=>({stages:list(v.stages,TOOL_LIMITS.stages,q=>{const r=object(q);return {name:text(r.name,TOOL_LIMITS.name),gain:text(r.gain),nf:text(r.nf),oip3:text(r.oip3)}}),bandwidth:text(v.bandwidth),temperature:text(v.temperature),...(v.loss===undefined?{}:{loss:text(v.loss)})}),
 line:v=>({kind:one(v.kind,['microstrip','stripline','cpwg'] as const),ohms:text(v.ohms),width:text(v.width),er:text(v.er),height:text(v.height),thickness:text(v.thickness),gap:text(v.gap),freq:text(v.freq),from:one(v.from,['ohms','width'] as const),...(v.near===undefined?{}:{near:text(v.near)})}),
 match:v=>({from:one(v.from,['typed','file'] as const),r:text(v.r),x:text(v.x),f:text(v.f),z0:text(v.z0),sections:one(v.sections,['1','2'] as const),lo:text(v.lo),hi:text(v.hi),limit:text(v.limit),mid:text(v.mid),ql:text(v.ql),qc:text(v.qc),tol:text(v.tol)}),
 curve:v=>({op:one(v.op,OPS),window:amount(v.window,n=>Number.isInteger(n)&&n%2===1&&n>=5&&n<=101),bands:text(v.bands,TOOL_LIMITS.formula),degree:one(v.degree,[0,1] as const),count:amount(v.count,n=>Number.isInteger(n)&&n>=2&&n<=65536),taper:one(v.taper,['hann','rectangular'] as const),demean:flag(v.demean),prominence:amount(v.prominence,n=>n>=0),dips:flag(v.dips),edge:one(v.edge,['peak','below','above'] as const),level:amount(v.level),math:one(v.math,['sub','add','mul','div'] as const),tolerance:amount(v.tolerance,n=>n>=0)}),
 fit:v=>{const model=text(v.model,20);if(!/^[a-z0-9-]+$/i.test(model))bad();return {model,formula:text(v.formula,TOOL_LIMITS.formula)}},
};
/** Reads stored settings. Anything unexpected is an error: a changed specification must never pass unnoticed.
 * With `ids`, every file that is named has to be there. */
export function parseTools(raw:unknown,ids?:ReadonlySet<string>):ToolSettings{
 const a=object(raw),out:Record<string,unknown>={};
 for(const [k,v] of Object.entries(a)){if(!Object.hasOwn(READ,k))bad();out[k]=READ[k as keyof ToolSettings](object(v))}
 const t=out as ToolSettings;if(ids&&t.limits&&[...t.limits.files,...(t.limits.repeats??[]),...(t.limits.shown?[t.limits.shown]:[])].some(id=>!ids.has(id)))bad();
 return t;
}
/** What a project file holds: nothing when no tool was used, and no file that was removed. */
export function storedTools(t:ToolSettings|undefined,ids:ReadonlySet<string>):ToolSettings|undefined{
 if(!t||!Object.keys(t).length)return undefined;const l=t.limits;
 return parseTools(l?{...t,limits:{...l,files:l.files.filter(id=>ids.has(id)),...(l.repeats?{repeats:l.repeats.filter(id=>ids.has(id))}:{}),shown:ids.has(l.shown)?l.shown:''}}:t,ids);
}
