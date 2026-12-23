import type {DatasetView} from '../model/dataset';
/** Separable nonlinear least squares y=A(1-exp(-kx)).
 * For fixed positive k, eliminate A by exact scalar least squares (variable
 * projection); scan bounded log(k), refine the best bracket with golden
 * section. SSE is always in the original Y domain, not transformed data.
 * NIST Misra1a: https://www.itl.nist.gov/div898/strd/nls/data/misra1a.shtml
 * A finite search candidate, not a generic nonlinear solver/global certificate. */
export function fitSaturationWorksheet(t:DatasetView,x:number,y:number,min:number,max:number){
 if(![x,y].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||x===y)throw Error('請選擇不同 X/Y 欄位');
 if(![min,max].every(Number.isFinite)||min<=0||min>=max)throw Error('速率界限須為正且遞增');
 if((t.rows.length+1)*(t.columns.length+2)>2_000_000)throw Error('擬合工作表超出容量');
 const pairs=t.rows.flatMap(r=>{const a=r[x],b=r[y];return a!=null&&b!=null&&Number.isFinite(a)&&Number.isFinite(b)?[[a,b] as const]:[];});
 if(pairs.length<3||pairs.some(p=>p[0]<0)||new Set(pairs.map(p=>p[0])).size<3)throw Error('至少三筆不同的非負 X 有效配對');
 if(pairs.length>20000)throw Error('非線性擬合容量超限；請選較小工作表，不自動抽樣');
 const count=pairs.length,lo=Math.log(min),hi=Math.log(max),sy=pairs.reduce((m,p)=>Math.max(m,Math.abs(p[1])),0);
 if(!(sy>0))throw Error('全零 Y 無法識別速率');
 const sum=(vs:Iterable<number>)=>{let s=0,c=0;for(const v of vs){const a=v-c,b=s+a;c=(b-s)-a;s=b;}return s;};
 const evaluate=(log:number)=>{const rate=Math.exp(log),g=pairs.map(p=>-Math.expm1(-rate*p[0])),den=sum(g.map(v=>v*v));if(!(den>0))return {log,rate,amplitude:NaN,loss:Infinity};const a=sum(g.map((v,i)=>v*(pairs[i][1]/sy)))/den,loss=sum(g.map((v,i)=>(pairs[i][1]/sy-a*v)**2));return {log,rate,amplitude:a*sy,loss:Number.isFinite(a*sy)&&Number.isFinite(loss)?loss:Infinity};};
 const grid=Array.from({length:65},(_,i)=>evaluate(lo+(hi-lo)*i/64));let idx=0;for(let i=1;i<grid.length;i++)if(grid[i].loss<grid[idx].loss)idx=i;
 let best=grid[idx];if(!Number.isFinite(best.loss))throw Error('無有效模型候選');
 let a=grid[Math.max(0,idx-1)].log,b=grid[Math.min(64,idx+1)].log;
 const r=(Math.sqrt(5)-1)/2;let u=evaluate(b-r*(b-a)),v=evaluate(a+r*(b-a));
 for(let i=0;i<100&&b-a>1e-12;i++){if(u.loss<=v.loss){b=v.log;v=u;u=evaluate(b-r*(b-a));}else{a=u.log;u=v;v=evaluate(a+r*(b-a));}}
 for(const q of [u,v,evaluate((a+b)/2)])if(q.loss<best.loss)best=q;
 const amplitude=best.amplitude,rate=best.rate,sse=best.loss*sy*sy,residualSD=Math.sqrt(sse/(count-2));
 if(![amplitude,rate,sse,residualSD].every(Number.isFinite))throw Error('擬合結果超出可表示範圍');
 const boundary=Math.min(best.log-lo,hi-best.log)<=Math.max(1e-8,(hi-lo)*1e-6);
 // Local linearized covariance sigma^2 (J^T J)^-1 in original parameter
 // units. Orthogonalize scaled columns rather than subtract nearly equal
 // Gram determinants. Boundary-constrained and rank-deficient fits have no
 // reported unconstrained standard errors.
 let amplitudeSE:number|null=null,rateSE:number|null=null,parameterCorrelation:number|null=null;
 if(!boundary){
  const g=pairs.map(p=>-Math.expm1(-rate*p[0])),h=pairs.map(p=>{const z=rate*p[0];return Number.isFinite(z)?amplitude*(p[0]*Math.exp(-z)):0;});
  const norm=(a:number[])=>a.reduce((n,v)=>Math.hypot(n,v),0),ng=norm(g),nh=norm(h);
  if(Number.isFinite(ng)&&Number.isFinite(nh)&&ng>0&&nh>0){
   const u=g.map(v=>v/ng),w=h.map(v=>v/nh),rho=Math.max(-1,Math.min(1,sum(u.map((v,i)=>v*w[i])))),orth=norm(w.map((v,i)=>v-rho*u[i]));
   if(orth>1e-10){const sa=residualSD/ng/orth,sk=residualSD/nh/orth;if([sa,sk].every(Number.isFinite)){amplitudeSE=sa;rateSE=sk;parameterCorrelation=-rho;}}
  }
 }
 const prefix=t.columns[y]+' [saturation A='+amplitude.toPrecision(12)+' k='+rate.toPrecision(12)+']',columns=[...t.columns,prefix+' fit',prefix+' residual'];
 if(new Set(columns).size!==columns.length)throw Error('擬合欄名重複');
 const rows=t.rows.map(r=>{const a=r[x],b=r[y];if(a==null||b==null||!Number.isFinite(a)||!Number.isFinite(b))return [...r,null,null];const p=amplitude*(-Math.expm1(-rate*a)),e=b-p;if(!Number.isFinite(p)||!Number.isFinite(e))throw Error('無效擬合值');return [...r,p,e];});
 return {columns,rows,missing:t.rows.length-count,count,amplitude,rate,sse,residualSD,boundary,amplitudeSE,rateSE,parameterCorrelation};
}
