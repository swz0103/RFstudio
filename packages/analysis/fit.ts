import {compileExpression,compileSlopes,expressionNames,linearIn,parseExpression} from './expression';
/** Least-squares fit of y = f(x; parameters).
 * Two published ways down are both gone from every start, and the lower sum of squares counts, because either of them
 * ends in a wrong minimum for some of the problems of NIST StRD that the other one solves:
 * - the Levenberg-Marquardt method with a gain ratio: K. Madsen, H. B. Nielsen, O. Tingleff, Methods for Non-Linear Least
 *   Squares Problems, 2nd ed., DTU 2004, algorithm 3.16;
 * - with a trust region and scaled parameters: J. J. Moré, Lecture Notes in Mathematics 630, 1978, 10.1007/BFb0067700,
 *   algorithms 7.1 and 5.5.
 * Parameters that are plain factors are solved for directly: G. H. Golub, V. Pereyra, SIAM J. Numer. Anal. 10(2), 1973,
 * 10.1137/0710036 (the rest of the parameters alone then decide the minimum).
 * Standard errors come from s²(JᵀJ)⁻¹, the same linearised estimate Origin and SciPy report. */
export interface FitModel{readonly names:readonly string[];readonly value:(x:number,p:ArrayLike<number>)=>number;
 /** Parameters that are plain factors. */readonly linear?:readonly number[];/** Leaves the derivative by each parameter in `out`. */readonly slopes?:(x:number,p:ArrayLike<number>,out:Float64Array)=>void}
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
 const slot=(k:string)=>k==='x'?0:1+names.indexOf(k),f=compileExpression(tree,slot),d=compileSlopes(tree,slot),slots=new Float64Array(names.length+1),slopes=new Float64Array(names.length+1),fill=(x:number,p:ArrayLike<number>)=>{slots[0]=x;for(let i=0;i<names.length;i++)slots[i+1]=p[i];return slots};
 const linear:number[]=[];names.forEach((_,i)=>{if(linearIn(tree,[...linear,i].map(k=>names[k])))linear.push(i)});
 return {names,linear,value:(x,p)=>f(fill(x,p)),slopes:(x,p,out)=>{d(fill(x,p),slopes);for(let i=0;i<names.length;i++)out[i]=slopes[i+1]}};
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
/** Every so many points, so that no more than `most` are left. */
const thinned=(points:Points,most:number)=>{const every=Math.max(1,Math.ceil(points.length/most));return points.filter((_,i)=>i%every===0)};
const PRIMES=[2,3,5,7,11,13,17,19,23];
/** Number `n` of the evenly spread points of Halton, between 0 and 1, for the coordinate `k`. */
export function spreadEvenly(n:number,k:number):number{const b=PRIMES[k%PRIMES.length];let f=1,r=0;for(;n>0;n=Math.floor(n/b)){f/=b;r+=f*(n%b)}return r}
/** Places to start from when nobody gave any: the shape read off the data, and the best of many points spread evenly over
 * all sizes that the parameters may have (J. H. Halton, Numerische Mathematik 2, 1960, 10.1007/BF01386213; S. Kucherenko,
 * Y. Sytsko, Comput. Optim. Appl. 30, 2005, 10.1007/s10589-005-4615-1), each followed some way down. Plain factors are
 * solved for at every one of them, so only the others are searched. This decides where the fit begins, never which of two
 * results is the better one. What was typed for a parameter stays. */
export function searchStarts(model:FitModel,points:Points,guess:readonly number[],typed:readonly (number|undefined)[]=[]):number[][]{
 const first=guess.map((g,i)=>typed[i]??g),open=model.names.map((_,i)=>i).filter(i=>typed[i]===undefined&&!model.linear?.includes(i)),plain=(model.linear??[]).filter(i=>typed[i]===undefined);if(!open.length)return [first];
 const some=thinned(points,200),lo=points.reduce((m,q)=>Math.min(m,q.x),Infinity),hi=points.reduce((m,q)=>Math.max(m,q.x),-Infinity),wide=hi-lo||Math.abs(hi)||1;
 // A place in the data, or a size of either sign: of x, of one over x, or without a unit.
 const spread=(u:number)=>{if(u<.25)return lo+(hi-lo)*u*4;const v=(u-.25)/.75*6,t=v%2;return (t<1?-1:1)*[wide,1/wide,1][Math.floor(v/2)]*10**(6*(t%1)-3)};
 const use=problem(model,some,model.names.map((_,i)=>i)),found:State[]=[];
 const rate=(p:readonly number[])=>{const q=plain.length?project(model,some,plain,p):p,t=q&&use.at(q);if(t)found.push(t)},low=(a:State,b:State)=>a.s-b.s;
 rate(first);for(let n=1;n<=200*open.length;n++){const p=[...first];open.forEach((j,a)=>{p[j]=spread(spreadEvenly(n,a))});rate(p)}
 const ends=found.sort(low).slice(0,16).flatMap(q=>[damped(use,q,40),bounded(use,q,40)]).sort(low);
 return [first,...ends.filter((q,i)=>!i||q.s>ends[i-1].s*(1+1e-6)).slice(0,2).map(q=>[...q.p])];
}
/** From one start, or the best of several. */
export function fitCurve(model:FitModel,points:Points,start:readonly number[]|readonly (readonly number[])[],fixed:readonly boolean[]=[]):FitResult{
 const free=model.names.map((_,i)=>i).filter(i=>!fixed[i]),k=free.length,n=points.length,starts=(typeof start[0]==='number'||!start.length?[start]:start) as readonly (readonly number[])[];
 if(!k)throw Error('至少要有一個參數不固定');
 if(n<k)throw Error(`有 ${k} 個參數，至少需要 ${k} 個點，現在只有 ${n} 個`);if(n>200000)throw Error('資料點太多');
 if(starts.some(s=>s.length!==model.names.length||!s.every(Number.isFinite)))throw Error('起始值要是數字');
 const plain=free.filter(i=>model.linear?.includes(i)),use=problem(model,points,free),low=(list:State[])=>list.reduce((m:State|undefined,q)=>!m||q.s<m.s?q:m,undefined);
 const down=(way:Problem,p:readonly number[]|undefined,most:number)=>{const q=p&&way.at(p);return q?[q,damped(way,q,most),bounded(way,q,most)]:[]};
 const solved=(some:Points,p:readonly number[])=>plain.length?project(model,some,plain,p):undefined,at=(p:readonly number[]|undefined)=>{const q=p&&use.at(p);return q?[q]:[]};let best:State|undefined;
 // A sum of plain factors has one minimum only, and that is solved for at once.
 if(plain.length===k){best=low(starts.flatMap(p=>[...at(p),...at(solved(points,p))]));if(best)best=low([best,...at(whole(use,best))])}
 else{
  // Of very many points a part shows which start is good, unless the first one fits all of them better; the fit itself always uses them all.
  const few=n>4000?thinned(points,2000):points,rough=n>4000?problem(model,few,free):use,tried=low(starts.flatMap(p=>[...down(rough,p,200),...down(rough,solved(few,p),200)]));
  best=low(down(use,low([...at(tried?.p),...(n>4000?[...at(starts[0]),...at(solved(points,starts[0]))]:[])])?.p,1000));
 }
 if(!best)throw Error('用這組起始值算不出數值，請換起始值或縮小 x 範圍');
 // A width that is squared may come out negative and say the same: then it is the positive one.
 const fitted=best,same=(q:readonly number[])=>points.every(t=>model.value(t.x,q)===model.value(t.x,fitted.p));let p=fitted.p;for(const j of free)if(p[j]<0){const q=p.map((v,i)=>i===j?-v:v);if(same(q))p=q}
 const {s}=best,J=use.slopes(p);if(!J)throw Error('公式在這個範圍算不出數值，請換起始值或縮小 x 範圍');
 const degrees=n-k,inverse=covariance(J),variance=degrees>0?s/degrees:NaN;
 const error=(i:number)=>{const a=free.indexOf(i);if(a<0||!inverse||!(degrees>0))return null;const e=Math.sqrt(inverse[a]*variance);return Number.isFinite(e)?e:null};
 const mean=points.reduce((a,q)=>a+q.y,0)/n,spread=points.reduce((a,q)=>a+(q.y-mean)**2,0);
 return {parameters:model.names.map((name,i)=>({name,value:p[i],error:error(i)})),r2:spread>0?1-s/spread:null,rmse:Math.sqrt(s/n),sse:s,count:n,degrees,converged:settled(J,{...best,p},points,free),degenerate:!inverse,at:x=>model.value(x,p)};
}
const size=(v:ArrayLike<number>)=>{let m=0,s=0;for(let i=0;i<v.length;i++)m=Math.max(m,Math.abs(v[i]));if(!(m>0)||!Number.isFinite(m))return m;for(let i=0;i<v.length;i++)s+=(v[i]/m)**2;return m*Math.sqrt(s)},dot=(a:ArrayLike<number>,b:ArrayLike<number>)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s};
/** A set of parameters, what the data keep over it and the sum of the squares of that. */
interface State{readonly p:readonly number[];readonly r:Float64Array;readonly s:number}
interface Problem{readonly free:readonly number[];readonly at:(p:readonly number[])=>State|undefined;readonly slopes:(p:readonly number[])=>Float64Array[]|null;readonly moved:(p:readonly number[],h:ArrayLike<number>)=>number[]}
function problem(model:FitModel,points:Points,free:readonly number[]):Problem{
 const n=points.length;
 return {free,
  at:p=>{const r=new Float64Array(n);let s=0;for(let i=0;i<n;i++){r[i]=points[i].y-model.value(points[i].x,p);s+=r[i]*r[i]}return Number.isFinite(s)?{p,r,s}:undefined},
  // Where no derivative can be worked out, central differences take its place.
  slopes:p=>{
   const out=free.map(()=>new Float64Array(n)),one=new Float64Array(model.names.length),beside=free.map(j=>{const h=Math.cbrt(Number.EPSILON)*(Math.abs(p[j])||1),a=[...p],b=[...p];a[j]+=h;b[j]-=h;return {a,b,d:a[j]-b[j]}});one.fill(NaN);
   for(let i=0;i<n;i++){const x=points[i].x;model.slopes?.(x,p,one);for(let c=0;c<free.length;c++){let v=one[free[c]];if(!Number.isFinite(v)){const {a,b,d}=beside[c];v=(model.value(x,a)-model.value(x,b))/d;if(!Number.isFinite(v))return null}out[c][i]=v}}
   return out;
  },
  moved:(p,h)=>{const q=[...p];free.forEach((j,a)=>{q[j]+=h[a]});return q}};
}
/** The least sum of squares of any list of differences, by the same two ways down: some rounds from each of the `follow` lowest
 * starts, the best to the end. Without `slopes`, which gives how every difference falls with every parameter, central differences
 * take its place. Nothing when no start gives numbers. */
export function leastSquares(differences:(p:readonly number[])=>Float64Array,starts:readonly (readonly number[])[],{slopes,rough=40,most=400,follow=Infinity}:{readonly slopes?:(p:readonly number[])=>Float64Array[];readonly rough?:number;readonly most?:number;readonly follow?:number}={}):{readonly p:readonly number[];readonly sse:number}|undefined{
 const free=starts[0]?.map((_,i)=>i)??[],use:Problem={free,
  at:p=>{const r=differences(p);let s=0;for(const v of r)s+=v*v;return Number.isFinite(s)?{p,r,s}:undefined},
  slopes:p=>{const out=slopes?.(p)??free.map(j=>{const h=Math.cbrt(Number.EPSILON)*(Math.abs(p[j])||1),a=[...p],b=[...p];a[j]+=h;b[j]-=h;const u=differences(a),v=differences(b),d=b[j]-a[j];return u.map((x,i)=>(x-v[i])/d)});return out.every(c=>c.every(Number.isFinite))?out:null},
  moved:(p,h)=>p.map((v,i)=>v+h[i])};
 const down=(q:State,n:number)=>[q,damped(use,q,n),bounded(use,q,n)],order=(a:State,b:State)=>a.s-b.s;
 const first=starts.flatMap(p=>{const q=use.at(p);return q?[q]:[]}).sort(order).slice(0,follow).flatMap(q=>down(q,rough)).sort(order)[0],best=first&&down(first,most).sort(order)[0];return best&&{p:best.p,sse:best.s};
}
/** The same parameters with the plain factors solved for. */
function project(model:FitModel,points:Points,plain:readonly number[],p:readonly number[]):number[]|undefined{
 const n=points.length,zero=[...p];for(const j of plain)zero[j]=0;const rest=new Float64Array(n),ones=plain.map(j=>{const one=[...zero];one[j]=1;return one}),A=plain.map(()=>new Float64Array(n));
 for(let i=0;i<n;i++){const x=points[i].x,base=model.value(x,zero);rest[i]=points[i].y-base;for(let a=0;a<plain.length;a++)A[a][i]=model.value(x,ones[a])-base}
 const h=factors(A,rest);if(!h)return undefined;const out=[...p];plain.forEach((j,a)=>{out[j]=h[a]});return out;
}
/** How much of every column makes up `rest` best, by least squares; both are used up. Nothing when the columns are not independent. */
export function factors(A:Float64Array[],rest:Float64Array):number[]|undefined{
 const scale=A.map(size);if(!scale.every(v=>v>0&&Number.isFinite(v))||!Number.isFinite(size(rest)))return undefined;A.forEach((c,a)=>{for(let i=0;i<c.length;i++)c[i]/=scale[a]});
 const done=reduce(A,rest),h=done&&back(done,rest)?.map((v,a)=>v/scale[a]);return h?.every(Number.isFinite)?h:undefined;
}
/** One undamped step, for the digits that rounding took. */
function whole(use:Problem,q:State):number[]|undefined{const J=use.slopes(q.p),small=J&&triangle(J,q.r),h=small&&step(small,small.R.map(()=>1),0);return h?use.moved(q.p,h.h):undefined}
/** The steps end where they change nothing in the first twelve digits: the published measured problems are certified to eleven. */
const STILL=1e-12;
/** Madsen, Nielsen and Tingleff, algorithm 3.16, with (3.14), (3.15b), (2.21) and τ = 10⁻³. */
function damped(use:Problem,start:State,most:number):State{
 let now=start,J=use.slopes(now.p);if(!J)return now;let mu=1e-3*Math.max(...J.map(c=>dot(c,c))),nu=2,small=triangle(J,now.r);
 for(let round=0;round<most&&small&&mu<Infinity;round++){
  const h=step(small,small.R.map(()=>1),mu);if(!h)break;const at=use.free.map(j=>now.p[j]);if(size(h.h)<=STILL*(size(at)+STILL))break;
  const next=use.at(use.moved(now.p,h.h)),gain=(now.s-(next?.s??Infinity))/predicted(small,h.h,h.h.map(v=>mu*v*v).reduce((a,b)=>a+b,0));
  if(next&&gain>0){const flat=next.s===now.s;now=next;J=use.slopes(now.p);if(!J||flat)break;small=triangle(J,now.r);mu*=Math.max(1/3,1-(2*gain-1)**3);nu=2}else{mu*=nu;nu*=2}
 }
 return now;
}
/** Twice the gain that the linear model foretells: |J h|² + 2 (damping) (Moré 4.3, Madsen et al. p. 25). */
const predicted=(small:Triangle,h:readonly number[],damping:number)=>{let s=0;for(let a=0;a<h.length;a++){let v=0;for(let b=a;b<h.length;b++)v+=small.R[b][a]*h[b];s+=v*v}return s+2*damping};
/** Moré, algorithm 7.1 with (4.5), (6.3) and the parameter of algorithm 5.5; σ = 0.1. */
function bounded(use:Problem,start:State,most:number):State{
 let now=start,J=use.slopes(now.p);if(!J)return now;let small=triangle(J,now.r),d=J.map(c=>size(c)||1),region=0,last=0;
 for(let round=0;round<most&&small;round++){
  const at=size(use.free.map((j,a)=>d[a]*now.p[j]));if(!round)region=100*at||100;
  const {h,length,lambda}=within(small,d,region,last);if(!h)break;last=lambda;if(!round)region=Math.min(region,length);
  const next=use.at(use.moved(now.p,h)),f=Math.sqrt(now.s),fore=predicted(small,h,lambda*length*length),seen=next?now.s-next.s:-Infinity,ratio=fore>0?seen/fore:0;
  if(ratio<=.25){const t=next&&Math.sqrt(next.s)<10*f?next.s<=now.s?.5:(()=>{const g=-(fore-lambda*length*length)/now.s;return .5*g/(g+.5*(1-next.s/now.s))})():.1;region=Math.min(.5,Math.max(.1,t))*region}else if(!lambda||ratio>=.75)region=2*length;
  if(next&&ratio>1e-4){now=next;J=use.slopes(now.p);if(!J)break;small=triangle(J,now.r);d=d.map((v,a)=>Math.max(v,size(J![a])))}
  if(region<=STILL*at||Math.abs(seen)<=STILL*now.s&&fore<=STILL*now.s||!now.s)break;
 }
 return now;
}
/** Moré, algorithm 5.5: the damping whose step is as long as the region allows, within a tenth; none when the full step is. */
function within(small:Triangle,d:readonly number[],region:number,last:number):{h?:number[];length:number;lambda:number}{
 const long=(h:readonly number[])=>size(h.map((v,a)=>v*d[a])),turn=(s:Step)=>{const w=long(s.h),z=forward(s.R,s.h.map((v,a)=>v*d[a]**2/w));return -w*dot(z,z)};
 const full=step(small,d,0);if(full&&long(full.h)<=1.1*region)return {h:full.h,length:long(full.h),lambda:0};
 let low=0,high=size(small.R.map((_,a)=>{let v=0;for(let b=0;b<=a;b++)v+=small.R[a][b]*small.q[b];return v/d[a]}))/region,lambda=last;if(full)low=Math.max(0,-(long(full.h)-region)/turn(full));
 let out:Step|null=null;for(let k=0;k<50;k++){
  if(!(lambda>low&&lambda<high))lambda=Math.max(.001*high,Math.sqrt(low*high));out=step(small,d,lambda);if(!out)return {length:0,lambda};
  const w=long(out.h),over=w-region;if(Math.abs(over)<=.1*region)break;const slope=turn(out);if(over<0)high=lambda;low=Math.max(low,lambda-over/slope);lambda-=(over+region)/region*over/slope;
 }
 return out?{h:out.h,length:long(out.h),lambda}:{length:0,lambda};
}
/** No direction improves the fit any more: what the data keep stands at a right angle to every column. The measure is the
 * relative offset of D. M. Bates and D. G. Watts, Technometrics 23(2), 1981, 10.1080/00401706.1981.10486262, with the limit
 * 10⁻⁵ of R's `nls`. Data that the formula meets exactly leave rounding only. */
function settled(J:readonly Float64Array[],{p,r}:State,points:Points,free:readonly number[]):boolean{
 const n=r.length,k=J.length,norms=J.map(size),b=Float64Array.from(r),A=J.flatMap((c,a)=>norms[a]>0?[c.map(v=>v/norms[a])]:[]);if(!reduce(A,b))return false;
 const along=size(b.subarray(0,A.length)),across=size(b.subarray(A.length)),rounding=n*Number.EPSILON*(size(points.map(q=>q.y))+free.reduce((s,j,a)=>s+Math.abs(p[j])*norms[a],0));
 return along/Math.sqrt(k)<=1e-5*across/Math.sqrt(Math.max(1,n-k))||along<=rounding;
}
/** The columns as a triangle and the residual seen in it: every step of one point needs no more than these. */
interface Triangle{/** Columns. */readonly R:readonly Float64Array[];readonly q:Float64Array}
function triangle(J:readonly Float64Array[],r:Float64Array):Triangle|null{
 const A=J.map(c=>c.slice()),b=r.slice(),k=J.length,n=r.length,diagonal:number[]=[];
 for(let a=0;a<k;a++){const v=house(A[a],a);diagonal.push(v?v.alpha:0);if(v)for(const t of [...A.slice(a+1),b])mirror(v,t,a)}
 return {R:A.map((c,a)=>{const out=new Float64Array(k);out.set(c.subarray(0,Math.min(a,n)));if(a<n)out[a]=diagonal[a];return out}),q:b.slice(0,k)};
}
interface Step{readonly h:number[];/** Columns of the damped triangle. */readonly R:readonly Float64Array[]}
/** Least squares of R h = q with √λ D h = 0 below it (Moré 3.2); nothing when that has no single answer. */
function step({R,q}:Triangle,d:readonly number[],lambda:number):Step|null{
 const k=R.length,root=Math.sqrt(lambda),A=R.map((c,a)=>{const v=new Float64Array(2*k);v.set(c);v[k+a]=root*d[a];return v}),b=new Float64Array(2*k);b.set(q);const done=reduce(A,b);if(!done)return null;const {diagonal}=done;
 const T=A.map((c,a)=>{const v=c.slice(0,k);v[a]=diagonal[a];return v}),h=back({A:T,diagonal},b);return h&&{h,R:T};
}
/** Solves Rᵀ z = v. */
const forward=(R:readonly Float64Array[],v:readonly number[])=>{const z:number[]=[];for(let a=0;a<v.length;a++){let s=v[a];for(let b=0;b<a;b++)s-=R[a][b]*z[b];z.push(s/R[a][a])}return z};
function back(R:{readonly A:readonly Float64Array[];readonly diagonal:readonly number[]},b:ArrayLike<number>):number[]|null{
 const k=R.diagonal.length,out=new Array<number>(k).fill(0);for(let a=k-1;a>=0;a--){let v=b[a];for(let j=a+1;j<k;j++)v-=R.A[j][a]*out[j];out[a]=v/R.diagonal[a]}
 return out.every(Number.isFinite)?out:null;
}
/** Householder's reflection that leaves of a column nothing below place `a`. */
interface Mirror{readonly v:Float64Array;readonly vv:number;readonly alpha:number}
function house(c:Float64Array,a:number):Mirror|null{
 const v=c.slice(a),norm=size(v);if(!(norm>0)||!Number.isFinite(norm))return null;const alpha=v[0]>0?-norm:norm;v[0]-=alpha;return {v,vv:dot(v,v),alpha};
}
function mirror({v,vv}:Mirror,t:Float64Array,a:number){let d=0;for(let i=0;i<v.length;i++)d+=v[i]*t[a+i];d*=2/vv;for(let i=0;i<v.length;i++)t[a+i]-=d*v[i]}
/** QR of the columns, in place; `b` goes along. Nothing when one of them holds nothing new. */
function reduce(A:Float64Array[],b?:Float64Array):{A:Float64Array[];diagonal:number[]}|null{
 const diagonal:number[]=[];for(let a=0;a<A.length;a++){const m=house(A[a],a);if(!m)return null;for(const t of [...A.slice(a+1),...(b?[b]:[])])mirror(m,t,a);diagonal.push(m.alpha)}
 return {A,diagonal};
}
/** Diagonal of (JᵀJ)⁻¹, or null when the columns are not independent: QR with the largest remaining column first
 * (P. Businger, G. H. Golub, Numerische Mathematik 7, 1965, 10.1007/BF01436084), and rounding as the limit for what is left. */
function covariance(J:readonly Float64Array[]):number[]|null{
 const k=J.length,n=J[0].length,norms=J.map(size);if(norms.some(v=>!(v>0)||!Number.isFinite(v))||n<k)return null;
 const A=J.map((c,a)=>c.map(v=>v/norms[a])),order=J.map((_,a)=>a),R:number[]=[];
 for(let a=0;a<k;a++){
  let most=a;const left=A.map((c,j)=>j<a?0:size(c.subarray(a)));for(let j=a+1;j<k;j++)if(left[j]>left[most])most=j;[A[a],A[most]]=[A[most],A[a]];[order[a],order[most]]=[order[most],order[a]];
  const m=house(A[a],a);if(!m||Math.abs(m.alpha)<=n*Number.EPSILON*Math.abs(R[0]??m.alpha))return null;for(const t of A.slice(a+1))mirror(m,t,a);R.push(m.alpha);
 }
 const out=new Array<number>(k).fill(0);
 for(let c=0;c<k;c++){const x=new Array<number>(k).fill(0);for(let a=c;a>=0;a--){let v=a===c?1:0;for(let j=a+1;j<=c;j++)v-=A[j][a]*x[j];x[a]=v/R[a];out[a]+=x[a]*x[a]}}
 const sorted=new Array<number>(k);order.forEach((j,a)=>{sorted[j]=out[a]/norms[j]**2});return sorted;
}
