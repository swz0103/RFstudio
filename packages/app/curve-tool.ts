import type {Point} from '../model/point';
import type {DatasetView} from '../model/dataset';
import {curveMath,curveResidualAnalysis,intersections,intervalCurveStats,fitLinearPhaseDelay,integrateCurve,peakRelativeBandwidth,thresholdIntervals,type MathOp} from '../analysis/curve-operations';
import {worksheetBaselineMany,worksheetIntegralMany,worksheetPeaks,worksheetResampleMany,worksheetSmooth,worksheetSpectrum,type SpectrumWindow} from './worksheet-spectrum';
/** The everyday operations on one or two curves. Each answers with curves, the numbers worth reading, and a table. */
export const CURVE_OPS=[['smooth','平滑'],['slope','微分'],['stats','統計'],['integral','積分'],['baseline','扣基線'],['resample','重新取樣'],['spectrum','頻譜'],['peaks','找峰值'],['width','帶寬'],['delay','延遲'],['math','兩條相加減'],['error','兩條比較']] as const;
export type CurveOp=typeof CURVE_OPS[number][0];
export const needsTwo=(op:CurveOp)=>op==='math'||op==='error';
export interface CurveSettings{window:number;bands:string;degree:0|1;count:number;taper:SpectrumWindow;demean:boolean;prominence:number;dips:boolean;edge:'peak'|'below'|'above';level:number;math:MathOp;tolerance:number}
export const curveDefaults:CurveSettings={window:11,bands:'',degree:1,count:201,taper:'hann',demean:true,prominence:1,dips:false,edge:'peak',level:3,math:'sub',tolerance:.1};
export interface NamedCurve{readonly points:readonly Point[];readonly x:string;readonly y:string}
export interface OutCurve{name:string;points:Point[];dots?:boolean;x?:string;y?:string}
export interface CurveAnswer{
 /** What the operation made; drawn over the input unless `apart`. */
 curves:OutCurve[];apart:boolean;head:string;values:[string,number,string][];
 table:{columns:string[];rows:(number|null)[][]};bands:{from:number;to:number}[];lines:number[]}
/** "8.2 GHz" from "頻率 (GHz)"; a name without a unit has none. */
export const unitOf=(name:string)=>/[(（[]([^()（）[\]]+)[)）\]]\s*$/.exec(name)?.[1]??'';
const product=(y:string,x:string)=>[unitOf(y),unitOf(x)].filter(Boolean).join('·'),ratio=(y:string,x:string)=>unitOf(x)?`${unitOf(y)||'1'}/${unitOf(x)}`:unitOf(y);
/** Points in rising X. A sweep measured downwards is turned round; a repeated X has no single value. */
export function rising(points:readonly Point[]):Point[]{
 const p=points.filter(q=>Number.isFinite(q.x));if(p.length>1&&p[0].x>p[p.length-1].x)p.reverse();
 for(let i=1;i<p.length;i++)if(!(p[i].x>p[i-1].x))throw Error('X 要一路變大，不能重複或來回');
 return p;
}
/** "0-1, 8~10" → pairs. Negative numbers are allowed: "-2~-1". */
export function parseBands(text:string):[number,number][]{
 return text.split(/[,，;；、]/).map(t=>t.trim()).filter(Boolean).map(t=>{
  const m=/^([-−]?[\d.]+(?:e[-+]?\d+)?)\s*(?:~|–|—|到|\.\.|-)\s*([-−]?[\d.]+(?:e[-+]?\d+)?)$/i.exec(t),a=Number(m?.[1].replace('−','-')),b=Number(m?.[2].replace('−','-'));
  if(!m||!(a<b))throw Error(`「${t}」不是範圍，請寫成 1~2`);return [a,b];});
}
const sheet=(p:readonly Point[]):DatasetView=>({columns:['x','y'],rows:p.map(q=>[q.x,Number.isFinite(q.y)?q.y:null]),sourceId:''});
const pick=(rows:readonly (readonly (number|null)[])[],x:number,y:number):Point[]=>rows.map(r=>({x:r[x]!,y:r[y]??NaN}));
const whole=(p:readonly Point[])=>{if(p.some(q=>!Number.isFinite(q.y)))throw Error('範圍內有缺值；請縮小範圍，或先補上')};
/** A mean that is only rounding noise beside the curve's own size is zero. */
const tidy=(v:number,size:number)=>Math.abs(v)<=1e-12*size?0:v;
const nul=(v:number)=>Number.isFinite(v)?v:null;
export function runCurve(op:CurveOp,a:NamedCurve,b:NamedCurve|undefined,s:CurveSettings,from=NaN,to=NaN):CurveAnswer{
 const cut=(c:NamedCurve)=>rising(c.points).filter(p=>!(p.x<from)&&!(p.x>to)),p=cut(a);
 // A quantity such as group delay has no value at the ends of a sweep; those points are left out, a hole in the middle is not.
 if(!needsTwo(op)&&op!=='integral'&&op!=='stats'){while(p.length&&!Number.isFinite(p[0].y))p.shift();while(p.length&&!Number.isFinite(p[p.length-1].y))p.pop()}
 if(p.length<2)throw Error('範圍內的點不夠');
 const lo=p[0].x,hi=p[p.length-1].x,ux=unitOf(a.x),uy=unitOf(a.y),answer=(head:string,o:Partial<CurveAnswer>):CurveAnswer=>({curves:[],apart:false,head,values:[],table:{columns:[],rows:[]},bands:[],lines:[],...o});
 const both=(name:string,out:Point[],unit=a.y)=>({columns:[a.x,a.y,name===a.y?name+' 2':name+(unit!==a.y&&unitOf(unit)&&!unitOf(name)?` (${unitOf(unit)})`:'')],rows:out.map((q,i)=>[q.x,nul(p[i].y),nul(q.y)])});
 if(op==='smooth'||op==='slope'){
  whole(p);if(p.length<5)throw Error('至少要 5 點');const window=Math.min(s.window,p.length-(p.length%2?0:1)),r=worksheetSmooth(sheet(p),0,1,window);
  if(op==='smooth'){const out=pick(r.rows,0,2),rest=Math.sqrt(r.rows.reduce((t,q)=>t+q[3]!**2/r.rows.length,0));return answer(`平滑，視窗 ${window} 點`,{curves:[{name:'平滑',points:out}],values:[['拿掉的雜訊 (RMS)',rest,uy]],table:both('平滑',out)})}
  const out=pick(r.rows,0,4),unit=ratio(a.y,a.x),top=out.reduce((m,q)=>Math.abs(q.y)>Math.abs(m.y)?q:m),y=`斜率${unit?` (${unit})`:''}`;
  return answer('斜率',{apart:true,curves:[{name:'斜率',points:out,y}],values:[['最陡處',top.x,ux],['最陡斜率',top.y,unit]],table:both(y,out,y)});
 }
 if(op==='stats'){
  const r=intervalCurveStats(p,lo,hi),good=p.filter(q=>Number.isFinite(q.y)),low=good.reduce((m,q)=>q.y<m.y?q:m),high=good.reduce((m,q)=>q.y>m.y?q:m);
  // The curve is weighted by its distance in X; the points count alike, as in a spreadsheet. A sweep with uneven steps gives two different numbers.
  const mean=good.reduce((t,q)=>t+q.y/good.length,0),spread=Math.sqrt(good.reduce((t,q)=>t+(q.y-mean)**2/Math.max(1,good.length-1),0));
  return answer('統計',{values:[['曲線平均',r.mean,uy],['曲線標準差',r.std,uy],['最大',high.y,uy],['最大處',high.x,ux],['最小',low.y,uy],['最小處',low.x,ux],['有效點數',good.length,''],['各點平均',mean,uy],['各點標準差',spread,uy]],lines:[r.mean],table:{columns:['曲線平均','曲線標準差','最大','最大處','最小','最小處','有效點數','各點平均','各點標準差'],rows:[[r.mean,r.std,high.y,high.x,low.y,low.x,good.length,mean,spread]]}});
 }
 if(op==='integral'){
  if(/dB|°/.test(uy))throw Error('dB 和相位不能直接積分；請改選線性的數值');
  const r=worksheetIntegralMany(sheet(p),0,[1],lo,hi),sum=integrateCurve(p,lo,hi),out=pick(r.rows,0,2),unit=product(a.y,a.x),y=`累積積分${unit?` (${unit})`:''}`;
  return answer('積分',{apart:true,curves:[{name:'累積積分',points:out,y}],values:[['面積',sum.integral,unit],['曲線平均',sum.mean,uy],...(sum.coverage<.999999?[['有數據的比例',sum.coverage*100,'%'] as [string,number,string]]:[])],table:both(y,out,y)});
 }
 if(op==='baseline'){
  const w=(hi-lo)*.1,bands=s.bands.trim()?parseBands(s.bands):[[lo,lo+w],[hi-w,hi]] as [number,number][],r=worksheetBaselineMany(sheet(p),0,[1],bands,s.degree),m=r.metrics[0];
  const base=pick(r.rows,0,2),out=pick(r.rows,0,3);return answer('扣掉基線',{curves:[{name:'基線',points:base},{name:'扣除後',points:out}],values:[['基線起點',base[0].y,uy],['基線終點',base[base.length-1].y,uy],['參考段誤差 (RMS)',m.rms,uy]],bands:bands.map(([f,t])=>({from:f,to:t})),table:{columns:[a.x,a.y,'基線','扣除後'],rows:r.rows.map(q=>q.slice(0,4))}});
 }
 if(op==='resample'){
  if(/°/.test(uy)&&!/展開/.test(a.y))throw Error('相位要先展開才能內插');
  const r=worksheetResampleMany(sheet(p),0,[1],s.count),out=pick(r.rows,0,1);return answer(`${out.length} 點，等間距`,{curves:[{name:'重新取樣',points:out,dots:out.length<=400}],values:[['原本點數',p.length,''],['間距',r.step,ux]],table:{columns:[a.x,a.y],rows:r.rows}});
 }
 if(op==='spectrum'){
  whole(p);const r=worksheetSpectrum(sheet(p),0,1,s.taper,s.demean),x=ux?`頻率 (1/${ux})`:'頻率 (1/X)',out=pick(r.rows,0,3),y='幅度'+(uy?` (${uy})`:''),top=out.slice(1).reduce((m,q)=>q.y>m.y?q:m,out[1]);
  return answer('頻譜',{apart:true,curves:[{name:'頻譜',points:out,x,y}],values:[['最強成分',top.x,'1/'+(ux||'X')],['它的週期',1/top.x,ux],['它的幅度',top.y,uy],['頻率解析度',r.resolution,'1/'+(ux||'X')]],table:{columns:[x,y,'相位 (°)'],rows:r.rows.map(q=>[q[0],q[3],q[4]])}});
 }
 if(op==='peaks'){
  whole(p);const k=s.dips?-1:1,r=worksheetPeaks(sheet(p.map(q=>({x:q.x,y:k*q.y}))),0,1,s.prominence),rows=r.rows.map(q=>[q[0],k*q[1],q[2],q[3]]),what=s.dips?'谷':'峰',best=rows.length?rows.reduce((m,q)=>k*q[1]>k*m[1]?q:m):undefined;
  return answer(rows.length?`${rows.length} 個${what}`:`沒有找到${what}`,{curves:rows.length?[{name:what,points:rows.map(q=>({x:q[0],y:q[1]})),dots:true}]:[],values:best?[[s.dips?'最低處':'最高處',best[0],ux],['數值',best[1],uy]]:[],table:{columns:[a.x,a.y,s.dips?'深度':'高度','半高寬'+(ux?` (${ux})`:'')],rows}});
 }
 if(op==='width'){
  const r=s.edge==='peak'?peakRelativeBandwidth(p,lo,hi,s.level):undefined,line=r?r.level:s.level,all=r?r.bands:thresholdIntervals(p,lo,hi,s.level,s.edge as 'above'|'below').intervals,main=r?r.bands.find(q=>q.containsPeak):all.reduce<typeof all[number]|undefined>((m,q)=>!m||q.width>m.width?q:m,undefined);
  const open=main&&(main.start<=lo||main.end>=hi),mid=main?(main.start+main.end)/2:0;
  return answer(main?open?'範圍碰到邊界，實際更寬':all.length>1?`${all.length} 段，列出${r?'主峰那段':'最寬的一段'}`:'帶寬':'沒有符合的範圍',{values:main?[['帶寬',main.width,ux],['下緣',main.start,ux],['上緣',main.end,ux],['中心',mid,ux],...(mid?[['相對帶寬',main.width/Math.abs(mid)*100,'%'] as [string,number,string]]:[]),...(r?[['峰值',r.peak.y,uy],['峰值位置',r.peak.x,ux]] as [string,number,string][]:[])]:[],bands:all.map(q=>({from:q.start,to:q.end})),lines:[line],table:{columns:['起點','終點','寬度'].map(n=>n+(ux?` (${ux})`:'')),rows:all.map(q=>[q.start,q.end,q.width])}});
 }
 if(op==='delay'){
  if(ux!=='GHz'||!/展開相位/.test(a.y))throw Error('延遲要用 S 參數檔算');whole(p);const r=fitLinearPhaseDelay(p,lo,hi),out=r.rows.map(q=>({x:q.x,y:q.fittedDeg}));
  return answer('延遲',{curves:[{name:'直線相位',points:out}],values:[['延遲',r.delayPs,'ps'],['最大相位偏離',r.maxResidualDeg,'°'],['相位偏離 (RMS)',r.rmsResidualDeg,'°']],table:{columns:[a.x,a.y,'直線相位 (°)','偏離 (°)'],rows:r.rows.map(q=>[q.x,q.observedDeg,q.fittedDeg,q.residualDeg])}});
 }
 if(!b)throw Error('請選第二條曲線');if(unitOf(b.x)!==ux)throw Error('兩條曲線的 X 單位不同');const q=cut(b);if(!q.length||q[0].x>hi||q[q.length-1].x<lo)throw Error('兩條曲線的 X 範圍沒有重疊');
 if((op==='error'||s.math==='add'||s.math==='sub')&&uy!==unitOf(b.y))throw Error('兩條曲線的單位不同');
 if(op==='math'){
  const out=curveMath(p,q,s.math),sign={add:'A + B',sub:'A − B',mul:'A × B',div:'A ÷ B'}[s.math],same=s.math==='add'||s.math==='sub',u=same?uy:s.math==='div'&&uy===unitOf(b.y)?'':s.math==='div'?`${uy||'1'}/${unitOf(b.y)||'1'}`:[uy,unitOf(b.y)].filter(Boolean).join('·'),good=out.filter(v=>Number.isFinite(v.y));if(!good.length)throw Error('沒有可以計算的點');
  if((s.math==='mul'||s.math==='div')&&/dB|°/.test(uy+unitOf(b.y)))throw Error('dB 和相位不能乘除；相減就是比值');
  const y=sign+(u?` (${u})`:''),mean=tidy(good.reduce((t,v)=>t+v.y/good.length,0),good.reduce((m,v)=>Math.max(m,Math.abs(v.y)),0));return answer(sign,{apart:true,curves:[{name:sign,points:out,y}],values:[['平均',mean,u],['最小',good.reduce((m,v)=>Math.min(m,v.y),Infinity),u],['最大',good.reduce((m,v)=>Math.max(m,v.y),-Infinity),u]],table:{columns:[a.x,y],rows:out.map(v=>[v.x,nul(v.y)])}});
 }
 const l=Math.max(lo,q[0].x),h=Math.min(hi,q[q.length-1].x),r=curveResidualAnalysis(p,q,l,h,s.tolerance),meet=intersections(p,q).points,y='差距 A − B'+(uy?` (${uy})`:'');
 return answer(r.accepted?'在容許範圍內':'超出容許範圍',{apart:true,curves:[{name:'A − B',points:r.residual,y}],lines:[s.tolerance,-s.tolerance],bands:[...r.positiveLimitIntervals,...r.negativeLimitIntervals].map(v=>({from:v.start,to:v.end})),values:[['最大差距',r.maxError,uy],['差最多處',r.worst.x,ux],['平均差',tidy(r.stats.mean,r.maxError),uy],['差距 (RMS)',r.stats.rms,uy],['合格的範圍',r.compliantFraction*100,'%'],...(meet.length&&meet.length<=6?meet.map((v,i)=>[meet.length>1?`交點 ${i+1}`:'交點',v.x,ux] as [string,number,string]):meet.length?[['交點數',meet.length,''] as [string,number,string]]:[])],table:{columns:[a.x,y],rows:r.residual.map(v=>[v.x,nul(v.y)])}});
}
