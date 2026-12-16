import type {DatasetView} from '../model/dataset';
/** Ordinary least squares with intercept; centered sums and compensated accumulation.
 * Fit only complete finite pairs, preserve row order and never extrapolate. */
export function fitLinearWorksheet(t:DatasetView,x:number,y:number){
 if(![x,y].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||x===y)throw Error('請選擇不同 X/Y 欄位');
 if((t.rows.length+1)*(t.columns.length+2)>2_000_000)throw Error('擬合工作表超出容量');
 const pairs=t.rows.flatMap(r=>{const a=r[x],b=r[y];return a!=null&&b!=null&&Number.isFinite(a)&&Number.isFinite(b)?[[a,b] as const]:[];});
 const count=pairs.length;if(count<2)throw Error('至少需要兩筆有效配對');
 const sum=(values:Iterable<number>)=>{let s=0,c=0;for(const v of values){const z=v-c,q=s+z;c=(q-s)-z;s=q;}return s;};
 const mx=sum(pairs.map(p=>p[0]/count)),my=sum(pairs.map(p=>p[1]/count));
 const sx=pairs.reduce((m,p)=>Math.max(m,Math.abs(p[0]-mx)),0),sy=pairs.reduce((m,p)=>Math.max(m,Math.abs(p[1]-my)),0);
 if(!Number.isFinite(sx)||!Number.isFinite(sy)||sx===0)throw Error('X 無變化或超出可表示範圍');
 const sxx=sum(pairs.map(p=>((p[0]-mx)/sx)**2)),sxy=sy?sum(pairs.map(p=>(p[0]-mx)/sx*((p[1]-my)/sy))):0;
 const slope=sy?sxy/sxx*(sy/sx):0,intercept=my-slope*mx;
 if(![slope,intercept].every(Number.isFinite))throw Error('擬合係數超出可表示範圍');
 const predict=(a:number)=>my+slope*(a-mx);
 const residuals=pairs.map(p=>p[1]-predict(p[0])),sse=sum(residuals.map(v=>v*v)),sst=sum(pairs.map(p=>(p[1]-my)**2));
 if(!Number.isFinite(sse)||!Number.isFinite(sst))throw Error('殘差統計超出可表示範圍');
 const residualSD=count>2?Math.sqrt(sse/(count-2)):null,rSquared=sst>0?1-sse/sst:null;
 // Standard OLS coefficient errors and one-predictor ANOVA; no claim of
 // independent/homoscedastic residuals unless the user verifies assumptions.
 const slopeSE=residualSD===null?null:residualSD/sx/Math.sqrt(sxx);
 const interceptSE=residualSD===null?null:residualSD*Math.hypot(1/Math.sqrt(count),mx/sx/Math.sqrt(sxx));
 const ssRegression=sy?sum(pairs.map(p=>((predict(p[0])-my)**2))):0;
 const mse=count>2?sse/(count-2):null,fStatistic=mse!==null&&mse>0?ssRegression/mse:null;
 if([slopeSE,interceptSE,ssRegression,fStatistic].some(v=>v!==null&&!Number.isFinite(v)))throw Error('統計值超出可表示範圍');
 const prefix=t.columns[y]+' [OLS a='+intercept.toPrecision(12)+' b='+slope.toPrecision(12)+']',columns=[...t.columns,prefix+' fit',prefix+' residual'];
 if(new Set(columns).size!==columns.length)throw Error('擬合欄名重複');
 const rows=t.rows.map(r=>{const a=r[x],b=r[y];if(a==null||b==null||!Number.isFinite(a)||!Number.isFinite(b))return [...r,null,null];const p=predict(a),e=b-p;if(!Number.isFinite(p)||!Number.isFinite(e))throw Error('無效擬合值');return [...r,p,e];});
 return {columns,rows,missing:t.rows.length-count,count,slope,intercept,rSquared,residualSD,slopeSE,interceptSE,anova:{ssRegression,ssResidual:sse,ssTotal:sst,dfRegression:1,dfResidual:count-2,dfTotal:count-1,mse,fStatistic}};
}
