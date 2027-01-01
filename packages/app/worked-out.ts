/** Tables that were worked out from other data of the project: done again when those change. */
import {networkTrace} from '../analysis/network-projection';
import {firstGuess,fitCurve,fitModel,searchStarts,PRESETS,type FitResult,type PresetId} from '../analysis/fit';
import {columnTitle,type ParsedView} from '../model/dataset';
import {ownParsed} from '../model/parsed-ownership';
import type {Point} from '../model/point';
import {rfModeLabels,rfModeScale} from '../model/projection-version';
import {madeFrom,type CurveFrom,type FitWork,type Recipe} from '../model/recipe';
import {batchCurves,runBatch} from './curve-batch';
import {runCurve,type CurveOp,type CurveSettings,type NamedCurve} from './curve-tool';
type Mode=Parameters<typeof networkTrace>[3];
/** The curve as it stands now, or why there is none. A missing value is NaN, so nothing is joined across it. */
export function readCurve(d:ParsedView|undefined,c:CurveFrom):{points:Point[];x:string;y:string}|string{
 if(!d)return '讀不到';
 if('param' in c){if(!d.net)return '沒有這個參數';const [i,j]=c.param.split(',').map(Number),mode=c.mode as Mode;if(i>=d.net.ports||j>=d.net.ports)return '沒有這個參數';
  return {points:networkTrace(d.net,i,j,mode,1e9,'engineering-v2').filter(p=>Number.isFinite(p.x)).map(p=>({x:p.x,y:p.y*rfModeScale(mode)})),x:'頻率 (GHz)',y:`S${i+1}${j+1} `+(mode==='db'?'(dB)':rfModeLabels[mode])}}
 const t=d.table;if(!t||c.x>=t.columns.length||c.y>=t.columns.length||c.y<0)return '欄位不同';
 return {points:t.rows.flatMap(r=>r[c.x]!==null?[{x:r[c.x]!,y:r[c.y]??NaN}]:[]),x:columnTitle(t,c.x),y:columnTitle(t,c.y)};
}
/** Fit a formula to the points with a value inside the range. */
export function solveFit(c:NamedCurve,w:Pick<FitWork,'model'|'formula'|'start'|'from'|'to'>):{fit:FitResult;used:Point[]}{
 const used=c.points.filter(p=>Number.isFinite(p.y)&&!(w.from!==null&&p.x<w.from)&&!(w.to!==null&&p.x>w.to)),model=fitModel(w.formula),id:PresetId|'custom'=PRESETS.find(p=>p[0]===w.model)?.[0]??'custom';if(used.length<2)throw Error('範圍內的點不夠');
 return {fit:fitCurve(model,used,searchStarts(model,used,firstGuess(id,model,used),model.names.map(k=>w.start[k]))),used};
}
/** Data, fitted curve and what is left, in rising X. */
export const fitRows=({fit,used}:{fit:FitResult;used:readonly Point[]}):number[][]=>[...used].sort((a,b)=>a.x-b.x).map(p=>[p.x,p.y,fit.at(p.x),p.y-fit.at(p.x)]);
function work(r:Recipe,look:(id:string)=>ParsedView|undefined):readonly (readonly (number|null)[])[]{
 const w=r.work,read=(c:CurveFrom)=>{const v=readCurve(look(c.file),c);if(typeof v==='string')throw Error(v);return v},a=read(w.a);
 if(w.kind==='fit')return fitRows(solveFit(a,w));
 const op=w.op as CurveOp,set=w.set as unknown as CurveSettings,b=w.b?read(w.b):undefined,lo=w.from??NaN,hi=w.to??NaN;
 if(w.each){const lines=runBatch(op,w.each.map((c,i)=>({id:String(i),name:String(i),curve:readCurve(look(c.file),c)})),a,b,set,lo,hi),bad=lines.find(l=>!l.answer);if(bad)throw Error(bad.why);return batchCurves(lines,a).rows}
 return runCurve(op,a,b,set,lo,hi).table.rows;
}
interface Known{readonly inputs:readonly (ParsedView|undefined)[];readonly first:ParsedView;readonly value:ParsedView;readonly why:string}
const known=new WeakMap<Recipe,Known>();
/** `first` is the table as it was added. When it cannot be worked out any more its cells are empty, and `why` says it. */
export function workedOut(first:ParsedView,r:Recipe,look:(id:string)=>ParsedView|undefined):{value:ParsedView;why:string}{
 const t=first.table,inputs=r.held?[]:madeFrom(r).map(look);if(!t||inputs.some(d=>!d))return {value:first,why:''};
 const old=known.get(r);if(old&&old.first===first&&old.inputs.length===inputs.length&&old.inputs.every((d,i)=>d===inputs[i]))return old;
 let rows:readonly (readonly (number|null)[])[],why='';
 try{rows=r.held??work(r,look);if(!rows.length)throw Error('沒有結果');if(rows.some(q=>q.length!==t.columns.length))throw Error('欄數和原本不同')}
 catch(e){const m=(e as Error).message;why=/[\u4e00-\u9fff]/.test(m)?m:'算不出來';rows=t.rows.map(q=>q.map(()=>null))}
 const next={inputs,first,why,value:ownParsed({net:undefined,table:{...(t.name===undefined?{}:{name:t.name}),sourceId:t.sourceId,columns:[...t.columns],rows:rows.map(q=>q.map(v=>v===null||!Number.isFinite(v)?null:v))}})};
 known.set(r,next);return next;
}
