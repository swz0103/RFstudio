import {compileExpression,expressionNames,parseExpression} from './expression';
/** Least-squares fit of y = f(x; parameters), by Levenberg–Marquardt with MINPACK-style scaling.
 * Standard errors come from s²(JᵀJ)⁻¹, the same linearised estimate Origin and SciPy report. */
export interface FitModel{readonly names:readonly string[];readonly value:(x:number,p:ArrayLike<number>)=>number}
export interface FitParameter{readonly name:string;readonly value:number;readonly error:number|null}
export interface FitResult{readonly parameters:readonly FitParameter[];readonly r2:number|null;readonly rmse:number;readonly sse:number;readonly count:number;readonly degrees:number;
 /** False when the search stopped before settling; the numbers are then only the best found. */
 readonly converged:boolean;
 /** Parameters the data cannot tell apart, so no error can be given. */
 readonly degenerate:boolean;readonly at:(x:number)=>number}
export const PRESETS=[
 ['line','直線','a + b*x'],['parabola','二次','a + b*x + c*x^2'],['cubic','三次','a + b*x + c*x^2 + d*x^3'],
 ['exp','指數衰減','y0 + A*exp(-x/t)'],['rise','指數飽和','A*(1 - exp(-k*x))'],['power','冪次','a*x^b'],
 ['gauss','高斯峰','y0 + A*exp(-((x - xc)/w)^2/2)'],['lorentz','勞倫茲峰','y0 + A/(1 + ((x - xc)/w)^2)'],['loss','線損','a*sqrt(x) + b*x'],['log','對數','a + b*ln(x)'],
] as const;
export type PresetId=typeof PRESETS[number][0];
export function fitModel(formula:string):FitModel{
 const tree=parseExpression(formula.replace(/^\s*y\s*=/,'')),all=expressionNames(tree);
 if(!all.includes('x'))throw Error('公式裡要有 x');
 const names=all.filter(n=>n!=='x');if(!names.length)throw Error('公式裡沒有要求解的參數');if(names.length>8)throw Error('最多 8 個參數');
 const f=compileExpression(tree,n=>n==='x'?0:1+names.indexOf(n)),slots=new Float64Array(names.length+1);
 return {names,value:(x,p)=>{slots[0]=x;for(let i=0;i<names.length;i++)slots[i+1]=p[i];return f(slots)}};
}
type Points=readonly {readonly x:number;readonly y:number}[];
/** Starting values read off the data for the built-in shapes; a custom formula starts from 1. */
export function firstGuess(id:PresetId|'custom',model:FitModel,points:Points):number[]{
 const p=[...points].sort((a,b)=>a.x-b.x),n=p.length,ys=p.map(q=>q.y),lo=ys.reduce((a,b)=>Math.min(a,b)),hi=ys.reduce((a,b)=>Math.max(a,b)),span=(p[n-1].x-p[0].x)||1;
 const by=(v:Record<string,number>)=>model.names.map(k=>Number.isFinite(v[k])?v[k]:1);
 if(id==='exp'){const end=ys[n-1],a0=ys[0]-end;return by({y0:end,A:a0||1,t:span/3})}
 if(id==='rise'){const end=ys[n-1];return by({A:end||1,k:3/span})}
 if(id==='gauss'||id==='lorentz'){
  const base=(ys[0]+ys[n-1])/2,down=base-lo>hi-base,top=down?lo:hi,at=ys.indexOf(top),half=(base+top)/2,past=(v:number)=>down?v<half:v>half;
  let a=at,b=at;while(a>0&&past(ys[a]))a--;while(b<n-1&&past(ys[b]))b++;return by({y0:base,A:top-base||1,xc:p[at].x,w:(p[b].x-p[a].x)/(id==='gauss'?2.355:2)||span/10})}
 if(id==='power'){const q=p.filter(v=>v.x>0&&v.y!==0&&Math.sign(v.y)===Math.sign(ys[n-1]));if(q.length>1){const a=q[0],b=q[q.length-1],e=Math.log(b.y/a.y)/Math.log(b.x/a.x);return by({a:b.y/b.x**e,b:e})}}
 return model.names.map(()=>1);
}
export function fitCurve(model:FitModel,points:Points,start:readonly number[],fixed:readonly boolean[]=[]):FitResult{
 const free=model.names.map((_,i)=>i).filter(i=>!fixed[i]),k=free.length,n=points.length;
 if(!k)throw Error('至少要有一個參數不固定');
 if(n<k)throw Error(`有 ${k} 個參數，至少需要 ${k} 個點，現在只有 ${n} 個`);if(n>200000)throw Error('資料點太多');
 if(start.length!==model.names.length||!start.every(Number.isFinite))throw Error('起始值要是數字');
 const residual=(q:readonly number[])=>{const r=new Float64Array(n);for(let i=0;i<n;i++)r[i]=points[i].y-model.value(points[i].x,q);return r};
 const total=(r:Float64Array)=>{let s=0;for(const v of r)s+=v*v;return s};
 let p=[...start],r=residual(p),s=total(r);
 if(!Number.isFinite(s))throw Error('用這組起始值算不出數值，請換起始值或縮小 x 範圍');
 // Central differences: the error of the derivative stays far below the tolerance of the fit.
 const jacobian=(q:readonly number[])=>free.map(j=>{const h=Math.cbrt(Number.EPSILON)*(Math.abs(q[j])||1),a=[...q],b=[...q];a[j]+=h;b[j]-=h;const d=a[j]-b[j],c=new Float64Array(n);for(let i=0;i<n;i++)c[i]=(model.value(points[i].x,a)-model.value(points[i].x,b))/d;return c});
 const scale=new Float64Array(k);let mu=1e-3,converged=false,J=jacobian(p);
 for(let round=0;round<500;round++){
  if(J.some(c=>c.some(v=>!Number.isFinite(v))))throw Error('公式在這個範圍算不出數值，請換起始值或縮小 x 範圍');
  J.forEach((c,a)=>{scale[a]=Math.max(scale[a],Math.sqrt(total(c)))});
  let moved=false;
  for(let tries=0;tries<40;tries++){
   const step=solve(J,r,scale,mu);if(!step){mu*=10;continue}
   const next=[...p];free.forEach((j,a)=>{next[j]+=step[a]});
   const rn=residual(next),sn=total(rn),small=free.every((j,a)=>Math.abs(step[a])<=1e-10*(Math.abs(p[j])+1e-10));
   if(Number.isFinite(sn)&&sn<=s){converged=small||s-sn<=1e-15*s;p=next;r=rn;s=sn;mu=Math.max(mu/10,1e-14);moved=true;break}
   if(small){converged=true;break}
   mu*=tries<2?4:10;
  }
  if(converged||!moved){converged=converged||s===0;if(!moved&&!converged)converged=stationary(J,r,s);break}
  J=jacobian(p);
 }
 J=jacobian(p);const degrees=n-k,inverse=covariance(J),variance=degrees>0?s/degrees:NaN;
 const error=(i:number)=>{const a=free.indexOf(i);if(a<0||!inverse||!(degrees>0))return null;const e=Math.sqrt(inverse[a]*variance);return Number.isFinite(e)?e:null};
 const mean=points.reduce((a,q)=>a+q.y,0)/n,spread=points.reduce((a,q)=>a+(q.y-mean)**2,0),done=p;
 return {parameters:model.names.map((name,i)=>({name,value:done[i],error:error(i)})),r2:spread>0?1-s/spread:null,rmse:Math.sqrt(s/n),sse:s,count:n,degrees,converged,degenerate:!inverse,at:x=>model.value(x,done)};
}
/** No direction improves the fit any more: the residual is orthogonal to every column. */
const stationary=(J:readonly Float64Array[],r:Float64Array,s:number)=>J.every(c=>{let d=0,m=0;for(let i=0;i<r.length;i++){d+=c[i]*r[i];m+=c[i]*c[i]}return Math.abs(d)<=1e-6*Math.sqrt(m*s)+Number.MIN_VALUE});
/** Householder QR of the damped system; forming JᵀJ would lose half of the digits. */
function solve(J:readonly Float64Array[],r:Float64Array,scale:Float64Array,mu:number):number[]|null{
 const k=J.length,n=r.length,root=Math.sqrt(mu),A=J.map((c,a)=>{const v=new Float64Array(n+k);v.set(c);v[n+a]=root*(scale[a]||1);return v}),b=new Float64Array(n+k);b.set(r);
 const R=reduce(A,b);if(!R)return null;
 const out=new Array<number>(k).fill(0);for(let a=k-1;a>=0;a--){let v=b[a];for(let j=a+1;j<k;j++)v-=A[j][a]*out[j];out[a]=v/R[a]}
 return out.every(Number.isFinite)?out:null;
}
function reduce(A:Float64Array[],b?:Float64Array):number[]|null{
 const k=A.length,m=A[0].length,diagonal:number[]=[];
 for(let a=0;a<k;a++){
  const c=A[a];let norm=0;for(let i=a;i<m;i++)norm=Math.hypot(norm,c[i]);if(!(norm>0)||!Number.isFinite(norm))return null;
  const alpha=c[a]>0?-norm:norm,v=c.slice(a);v[0]-=alpha;let vv=0;for(const q of v)vv+=q*q;
  for(const t of [...A.slice(a+1),...(b?[b]:[])]){let d=0;for(let i=0;i<v.length;i++)d+=v[i]*t[a+i];d*=2/vv;for(let i=0;i<v.length;i++)t[a+i]-=d*v[i]}
  diagonal.push(alpha);
 }
 return diagonal;
}
/** Diagonal of (JᵀJ)⁻¹ from the triangular factor, or null when the columns are not independent. */
function covariance(J:readonly Float64Array[]):number[]|null{
 const k=J.length,norms=J.map(c=>{let v=0;for(const q of c)v=Math.hypot(v,q);return v});if(norms.some(v=>!(v>0)||!Number.isFinite(v))||J[0].length<k)return null;
 const A=J.map((c,a)=>c.map(v=>v/norms[a])),R=reduce(A);if(!R||R.some(v=>Math.abs(v)<1e-9))return null;
 const out=new Array<number>(k).fill(0);
 for(let c=0;c<k;c++){const x=new Array<number>(k).fill(0);for(let a=c;a>=0;a--){let v=a===c?1:0;for(let j=a+1;j<=c;j++)v-=A[j][a]*x[j];x[a]=v/R[a];out[a]+=x[a]*x[a]}}
 return out.map((v,a)=>v/norms[a]**2);
}
