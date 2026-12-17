import type {DatasetView} from '../model/dataset';
/** Quadratic least squares in a centered, scaled coordinate. Householder QR
 * avoids squaring the condition number through normal equations. Report
 * coefficients and covariance in the user's original X units. */
export function fitQuadraticWorksheet(t:DatasetView,x:number,y:number){
 if(![x,y].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||x===y)throw Error('請選擇不同 X/Y 欄位');
 if((t.rows.length+1)*(t.columns.length+2)>2_000_000)throw Error('擬合工作表超出容量');
 const pairs=t.rows.flatMap(r=>{const a=r[x],b=r[y];return a!=null&&b!=null&&Number.isFinite(a)&&Number.isFinite(b)?[[a,b] as const]:[];});
 const count=pairs.length;if(count<3)throw Error('二次擬合至少需要三筆有效配對');
 const sum=(values:Iterable<number>)=>{let s=0,c=0;for(const v of values){const z=v-c,q=s+z;c=(q-s)-z;s=q;}return s;};
 const mx=sum(pairs.map(p=>p[0]/count)),my=sum(pairs.map(p=>p[1]/count)),sx=pairs.reduce((m,p)=>Math.max(m,Math.abs(p[0]-mx)),0);
 if(![mx,my,sx].every(Number.isFinite)||sx<=0)throw Error('X 無變化或超出可表示範圍');
 const A=[new Float64Array(count).fill(1),Float64Array.from(pairs,p=>(p[0]-mx)/sx),Float64Array.from(pairs,p=>((p[0]-mx)/sx)**2)],b=Float64Array.from(pairs,p=>p[1]-my);
 const norm=(a:Float64Array,k:number)=>{let n=0;for(let i=k;i<a.length;i++)n=Math.hypot(n,a[i]);return n;};
 for(let k=0;k<3;k++){
  const n=norm(A[k],k);if(!Number.isFinite(n)||n<=1e-12*Math.sqrt(count))throw Error('二次設計矩陣秩不足或病態');
  const v=A[k].slice(k),alpha=v[0]>=0?-n:n;v[0]-=alpha;const vn=norm(v,0);
  for(let i=0;i<v.length;i++)v[i]/=vn;
  const reflect=(column:Float64Array)=>{let dot=0;for(let i=k;i<count;i++)dot+=v[i-k]*column[i];for(let i=k;i<count;i++)column[i]-=2*v[i-k]*dot;};
  for(let j=k+1;j<3;j++)reflect(A[j]);reflect(b);A[k][k]=alpha;A[k].fill(0,k+1);
 }
 const solve=(rhs:readonly number[])=>{const q=[0,0,0];for(let i=2;i>=0;i--){let v=rhs[i];for(let j=i+1;j<3;j++)v-=A[j][i]*q[j];q[i]=v/A[i][i];}return q;};
 const [u,v,w]=solve(Array.from(b.slice(0,3))),shift=mx/sx;
 const transform=(q:readonly number[])=>[q[0]-shift*q[1]+shift*shift*q[2],(q[1]-2*shift*q[2])/sx,q[2]/sx/sx];
 const [a0,slope,curvature]=transform([u,v,w]),intercept=my+a0;
 if(![intercept,slope,curvature].every(Number.isFinite))throw Error('擬合係數超出可表示範圍');
 const predict=(a:number)=>{const z=(a-mx)/sx;return my+u+z*(v+z*w);};
 const sse=sum(pairs.map(p=>(p[1]-predict(p[0]))**2)),sst=sum(pairs.map(p=>(p[1]-my)**2)),ssRegression=sum(pairs.map(p=>(predict(p[0])-my)**2));
 const dfResidual=count-3,mse=dfResidual>0?sse/dfResidual:null,residualSD=mse===null?null:Math.sqrt(mse),rSquared=sst>0?1-sse/sst:null;
 const covColumns=[0,1,2].map(j=>transform(solve([0,1,2].map(i=>i===j?1:0))));
 const se=(i:number)=>residualSD===null?null:residualSD*Math.hypot(...covColumns.map(c=>c[i]));
 const interceptSE=se(0),slopeSE=se(1),curvatureSE=se(2),fStatistic=mse!==null&&mse>0?ssRegression/2/mse:null;
 if([sse,sst,ssRegression,residualSD,rSquared,interceptSE,slopeSE,curvatureSE,fStatistic].some(v=>v!==null&&!Number.isFinite(v)))throw Error('統計值超出可表示範圍');
 const prefix=t.columns[y]+' [QR quadratic a='+intercept.toPrecision(12)+' b='+slope.toPrecision(12)+' c='+curvature.toPrecision(12)+']',columns=[...t.columns,prefix+' fit',prefix+' residual'];
 if(new Set(columns).size!==columns.length)throw Error('擬合欄名重複');
 const rows=t.rows.map(r=>{const a=r[x],b=r[y];if(a==null||b==null||!Number.isFinite(a)||!Number.isFinite(b))return [...r,null,null];const p=predict(a),e=b-p;if(!Number.isFinite(p)||!Number.isFinite(e))throw Error('無效擬合值');return [...r,p,e];});
 return {columns,rows,missing:t.rows.length-count,count,intercept,slope,curvature,interceptSE,slopeSE,curvatureSE,residualSD,rSquared,anova:{ssRegression,ssResidual:sse,ssTotal:sst,dfRegression:2,dfResidual,dfTotal:count-1,mse,fStatistic}};
}
