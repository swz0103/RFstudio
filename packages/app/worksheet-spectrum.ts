import type {DatasetView} from '../model/dataset';
export type SpectrumWindow='rectangular'|'hann';
export type WelchAverage='mean'|'median';
/** In-place radix-2 DFT, inverse normalized by N. */
function radix2(re:Float64Array,im:Float64Array,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let size=2;size<=n;size*=2){const half=size/2;for(let j=0;j<half;j++){const a=(inverse?2:-2)*Math.PI*j/size,c=Math.cos(a),s=Math.sin(a);
  for(let i=j;i<n;i+=size){const k=i+half,r=re[k]*c-im[k]*s,v=re[k]*s+im[k]*c;re[k]=re[i]-r;im[k]=im[i]-v;re[i]+=r;im[i]+=v;}
 }}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
/** Bluestein chirp convolution for arbitrary sample count. Internal FFT
 * convolution padding is not signal zero padding: output has exact N bins.
 * DFT convention follows https://docs.scipy.org/doc/scipy/tutorial/fft.html */
function realDft(x:Float64Array){
 const n=x.length;if((n&(n-1))===0){const re=x.slice(),im=new Float64Array(n);radix2(re,im);return {re,im};}
 let m=1;while(m<2*n-1)m*=2;
 const ar=new Float64Array(m),ai=new Float64Array(m),br=new Float64Array(m),bi=new Float64Array(m);
 const chirp=(i:number)=>Math.PI*(i*i%(2*n))/n;
 for(let i=0;i<n;i++){const a=chirp(i),c=Math.cos(a),s=Math.sin(a);ar[i]=x[i]*c;ai[i]=-x[i]*s;br[i]=c;bi[i]=s;if(i){br[m-i]=c;bi[m-i]=s;}}
 radix2(ar,ai);radix2(br,bi);
 for(let i=0;i<m;i++){const r=ar[i]*br[i]-ai[i]*bi[i],v=ar[i]*bi[i]+ai[i]*br[i];ar[i]=r;ai[i]=v;}
 radix2(ar,ai,true);
 const re=new Float64Array(n),im=new Float64Array(n);
 for(let i=0;i<n;i++){const a=chirp(i),c=Math.cos(a),s=Math.sin(a);re[i]=ar[i]*c+ai[i]*s;im[i]=ai[i]*c-ar[i]*s;}
 return {re,im};
}
/** Real-valued one-sided peak amplitude; periodic Hann coherent gain.
 * One-sided periodogram density uses sum(w²), not coherent gain.
 * No interpolation, missing-row removal or external signal padding. */
export function worksheetSpectrum(t:DatasetView,x:number,y:number,window:SpectrumWindow,demean=false){
 if(![x,y].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||x===y)throw Error('請選擇不同 X/Y 欄位');
 if(!['rectangular','hann'].includes(window)||typeof demean!=='boolean')throw Error('無效 FFT 設定');
 const n=t.rows.length;if(n<2||n>131072)throw Error('FFT 支援 2–131072 個完整樣本');
 const a=t.rows.map(r=>r[x]),b=t.rows.map(r=>r[y]);
 if(a.some(v=>v==null||!Number.isFinite(v))||b.some(v=>v==null||!Number.isFinite(v)))throw Error('FFT 不接受缺漏或非有限值');
 const xs=a as number[],ys=b as number[],dt=(xs[n-1]-xs[0])/(n-1);
 if(!Number.isFinite(dt)||dt<=0)throw Error('X 必須嚴格遞增且等間距');
 for(let i=1;i<n;i++){const step=xs[i]-xs[i-1];if(step<=0||Math.abs(step-dt)>1e-6*dt)throw Error('X 非等間距；不自動插值');}
 const resolution=1/(n*dt);if(!Number.isFinite(resolution)||resolution<=0)throw Error('無效頻率間距');
 const scale=ys.reduce((m,v)=>Math.max(m,Math.abs(v)),0)||1;
 const mean=demean?ys.reduce((s,v)=>s+v/scale/n,0):0;
 let weight=0,energy=0;const data=Float64Array.from(ys,(v,i)=>{const w=window==='hann'?.5-.5*Math.cos(2*Math.PI*i/n):1;weight+=w;energy+=w*w;return (v/scale-mean)*w;});
 const {re,im}=realDft(data),rows:(number|null)[][]=[];
 for(let k=0;k<=Math.floor(n/2);k++){
  const r=re[k]*scale,v=k===0||n%2===0&&k===n/2?0:im[k]*scale,m=Math.hypot(re[k],k===0||n%2===0&&k===n/2?0:im[k]),factor=k===0||n%2===0&&k===n/2?1:2,amp=(factor*m/weight)*scale,frequency=k*resolution,phase=m===0?null:Math.atan2(v,r)*180/Math.PI;
  if(![r,v,amp,frequency].every(Number.isFinite)||phase!==null&&!Number.isFinite(phase))throw Error('FFT 結果超出可表示範圍');
  // Standard one-sided periodogram: |DFT|²/(Fs * sum(w²)),
  // doubled only for positive bins other than the Nyquist endpoint.
  const density=(m*scale)**2*(dt/energy)*factor;
  if(!Number.isFinite(density))throw Error('PSD 超出可表示範圍');
  rows.push([frequency,r,v,amp,phase,density]);
 }
 return {columns:['Frequency (1 / '+t.columns[x]+')','DFT real ['+t.columns[y]+']','DFT imag ['+t.columns[y]+']','Peak amplitude ['+t.columns[y]+']','Phase (deg)','PSD ['+t.columns[y]+'² / (1 / '+t.columns[x]+')]'],rows,missing:0,count:n,spacing:dt,resolution,coherentGain:weight/n,enbw:energy/(weight*weight*dt)};
}








/** Local maxima with SciPy-compatible flat-top midpoint and prominence.
 * Width is measured at half prominence by linear interpolation in X.
 * Missing values are rejected, never silently bridged. */
export function worksheetPeaks(t:DatasetView,x:number,y:number,minProminence=0){
 if(![x,y].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||x===y||!Number.isFinite(minProminence)||minProminence<0)throw Error('無效峰值設定');
 const n=t.rows.length;if(n<3||n>131072)throw Error('峰值分析支援 3–131072 筆');
 const xs=t.rows.map(r=>r[x]),ys=t.rows.map(r=>r[y]);
 if(xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&v<=xs[i-1]!)||ys.some(v=>v==null||!Number.isFinite(v)))throw Error('峰值分析需要完整且遞增 X 資料');
 const a=xs as number[],b=ys as number[],rows:number[][]=[];
 let work=0;
 for(let i=1;i<n-1;i++){
  if(b[i]<=b[i-1])continue;
  let j=i;while(j+1<n&&b[j+1]===b[i])j++;
  if(j===n-1||b[j+1]>=b[i]){i=j;continue;}
  const k=Math.floor((i+j)/2),h=b[k];let l=k,r=k,lb=k,rb=k;
  while(l>0&&b[l-1]<=h){if(++work>5000000)throw Error('峰值搜尋容量超限');l--;if(b[l]<b[lb])lb=l;}
  while(r<n-1&&b[r+1]<=h){if(++work>5000000)throw Error('峰值搜尋容量超限');r++;if(b[r]<b[rb])rb=r;}
  const prominence=h-Math.max(b[lb],b[rb]);if(prominence>=minProminence){
   const level=h-prominence/2;let u=k,v=k;
   while(u>lb&&b[u]>level)u--;while(v<rb&&b[v]>level)v++;
   const left=b[u]===level||u===k?a[u]:a[u]+(a[u+1]-a[u])*(level-b[u])/(b[u+1]-b[u]);
   const right=b[v]===level||v===k?a[v]:a[v-1]+(a[v]-a[v-1])*(level-b[v-1])/(b[v]-b[v-1]);
   const row=[a[k],h,prominence,right-left,left,right];if(!row.every(Number.isFinite))throw Error('峰值結果超出可表示範圍');rows.push(row);
  }i=j;
 }
 return {columns:[t.columns[x],t.columns[y],'Prominence','Half-prominence width','Left X','Right X'],rows,missing:0};
}


/** Local polynomial least squares, degree 2, evaluated at the current X.
 * Shift the full odd window at boundaries (no invented padding).
 * Uneven increasing X is supported. Preserve source, reject missing values.
 */
export function worksheetSmoothMany(t:DatasetView,x:number,ys:readonly number[],window:number){
 const n=t.rows.length;
 if(!Number.isInteger(window)||window<5||window%2===0||window>101||window>n||n*window>10_000_000)throw Error('視窗須為 5–101 的奇數，且不超過資料長度或運算容量');
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x)||![x,...ys].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(n*window*ys.length>20_000_000||n*ys.length>524288)throw Error('多欄平滑運算容量超限');
 const xs=t.rows.map(r=>r[x]),channels=ys.map(y=>t.rows.map(r=>r[y]));
 if(xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&!(v!>xs[i-1]!))||channels.some(a=>a.some(v=>v==null||!Number.isFinite(v))))throw Error('平滑需要完整有限資料及嚴格遞增 X');
 const rows:number[][]=[];
 for(let i=0;i<n;i++){
  const start=Math.max(0,Math.min(n-window,i-Math.floor(window/2))),center=xs[i]!,scale=Math.max(Math.abs(xs[start]!-center),Math.abs(xs[start+window-1]!-center));if(!(scale>0)||!Number.isFinite(scale))throw Error('無效 X 尺度');
  // Shared QR factorization of the original X window, reused by all channels.
  const cols=[new Float64Array(window).fill(1),Float64Array.from({length:window},(_,j)=>(xs[start+j]!-center)/scale),new Float64Array(window)];for(let j=0;j<window;j++)cols[2][j]=cols[1][j]**2;
  const dot=(a:Float64Array,b:Float64Array)=>a.reduce((s,v,j)=>s+v*b[j],0),R=Array.from({length:3},()=>[0,0,0]),Q:Float64Array[]=[];
  for(let k=0;k<3;k++){const a=cols[k];for(let pass=0;pass<2;pass++)for(let j=0;j<k;j++){const v=dot(Q[j],a);R[j][k]+=v;for(let m=0;m<window;m++)a[m]-=v*Q[j][m];}const norm=Math.sqrt(dot(a,a));if(!(norm>1e-10))throw Error('局部多項式秩不足');R[k][k]=norm;Q.push(a.map(v=>v/norm));}
  const r=[center];
  for(const values of channels){
   const base=values[i]!,v=Float64Array.from({length:window},(_,j)=>values[start+j]!-base),beta=[0,0,0];for(let k=2;k>=0;k--){let b=dot(Q[k],v);for(let j=k+1;j<3;j++)b-=R[k][j]*beta[j];beta[k]=b/R[k][k];}
   const fitted=base+beta[0],first=beta[1]/scale,second=(2*beta[2]/scale)/scale;if(![fitted,first,second,base-fitted].every(Number.isFinite))throw Error('平滑或微分結果超出數值範圍');r.push(base,fitted,base-fitted,first,second);
  }
  rows.push(r);
 }
 const columns=[t.columns[x],...ys.flatMap(y=>{
  const name=t.columns[y],tag=ys.length>1?name+' [欄 '+(y+1)+']':name;
  return [tag,tag+' 平滑 (二次, '+window+')',ys.length===1?'殘差':tag+' 殘差',tag+' 一階微分 / '+t.columns[x],tag+' 二階微分 / '+t.columns[x]+'²'];
 })];
 // For multi-channel outputs avoid ambiguity even with duplicate user labels.
 if(new Set(columns).size!==columns.length&&ys.length>1)throw Error('輸出欄名衝突；請重新命名 X 欄');
 return {columns,rows,missing:0,channelColumns:[...ys]};
}
/** Backward-compatible single-channel result. */
export function worksheetSmooth(t:DatasetView,x:number,y:number,window:number){
 const {channelColumns,...result}=worksheetSmoothMany(t,x,[y],window);return result;
}


/** Cumulative trapezoidal integration on original increasing knots.
 * Missing Y terminates only that channel's segment. Never bridge a gap.
 * Bounds select real samples (no invented endpoints); each segment starts at 0.
 */
export function worksheetIntegralMany(t:DatasetView,x:number,ys:readonly number[],lo:number,hi:number){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x)||![x,...ys].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(ys.some(i=>/dB|相位|phase|°/i.test(t.columns[i])))throw Error('請先轉換為線性工程量再積分');
 const xs=t.rows.map(r=>r[x]);
 if(xs.length<2||xs.length*ys.length>524288||xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&!(v!>xs[i-1]!)))throw Error('積分需要有限且嚴格遞增 X，並符合運算容量');
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(lo<hi)||lo<xs[0]!||hi>xs[xs.length-1]!)throw Error('積分範圍須在原始 X 內');
 const selected=t.rows.filter(r=>r[x]!>=lo&&r[x]!<=hi);if(selected.length<2)throw Error('範圍內至少需要兩個原始頻點');
 const state=ys.map(()=>({prev:null as number|null,sum:0,comp:0,segment:0,coverage:0}));
 const rows:(number|null)[][]=[];let previousX=selected[0][x]!;
 for(const r of selected){
  const currentX=r[x]!,row:(number|null)[]=[currentX];
  for(let j=0;j<ys.length;j++){
   const value=r[ys[j]],s=state[j];
   if(value==null){s.prev=null;row.push(null,null,null);continue;}
   if(!Number.isFinite(value))throw Error('Y 欄含非有限數值');
   if(s.prev===null){s.sum=0;s.comp=0;s.segment++;}
   else{
    const dx=currentX-previousX,area=(s.prev/2+value/2)*dx;
    // Compensated summation for long sweeps and signed cancellation.
    const term=area-s.comp,next=s.sum+term;s.comp=(next-s.sum)-term;s.sum=next;s.coverage+=dx;
    if(![dx,area,s.sum,s.coverage].every(Number.isFinite))throw Error('積分結果超出數值範圍');
   }
   s.prev=value;row.push(value,s.sum,s.segment);
  }
  rows.push(row);previousX=currentX;
 }
 const columns=[t.columns[x],...ys.flatMap(y=>{const name=t.columns[y]+' [欄 '+(y+1)+']';return [name,name+' 分段積分 × '+t.columns[x],name+' 區段'];})];
 if(new Set(columns).size!==columns.length)throw Error('輸出欄名衝突');
 return {columns,rows,missing:rows.reduce((n,r)=>n+r.filter(v=>v===null).length,0),channelColumns:[...ys],
  coverage:state.map(s=>s.coverage/(selected[selected.length-1][x]!-selected[0][x]!)),segments:state.map(s=>s.segment),
  actualRange:[selected[0][x]!,selected[selected.length-1][x]!]};
}


export type BaselineBand=readonly [number,number];
/** Fit each channel only on its finite original reference knots.
 * Constant or centered/scaled linear least squares; never change or interpolate
 * the observed X/Y data. Outside-reference model values are explicitly marked.
 */
export function worksheetBaselineMany(t:DatasetView,x:number,ys:readonly number[],bands:readonly BaselineBand[],degree:0|1){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x)||![x,...ys].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(degree!==0&&degree!==1)throw Error('無效基線模型');
 const xs=t.rows.map(r=>r[x]);if(xs.length<3||xs.length*ys.length>524288||xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&!(v!>xs[i-1]!)))throw Error('需要有限且嚴格遞增 X，並符合運算容量');
 if(!bands.length||bands.length>8||bands.some(b=>b.length!==2||!b.every(Number.isFinite)||b[0]>=b[1]||b[0]<xs[0]!||b[1]>xs[xs.length-1]!))throw Error('需要 1–8 個原始 X 範圍內的參考頻段');
 const sorted=[...bands].sort((a,b)=>a[0]-b[0]);if(sorted.some((b,i)=>i>0&&b[0]<=sorted[i-1][1]))throw Error('參考頻段不可相交或重疊');
 const train=xs.map(v=>sorted.some(([lo,hi])=>v!>=lo&&v!<=hi));
 const metrics=ys.map(y=>{
  const selected=t.rows.flatMap((r,i)=>train[i]&&r[y]!=null?[i]:[]);
  if(t.rows.some(r=>r[y]!=null&&!Number.isFinite(r[y])))throw Error('Y 欄含非有限值');
  if(selected.length<(degree===1?3:2))throw Error('各欄參考有效點不足');
  const lo=xs[selected[0]]!,hi=xs[selected[selected.length-1]]!,origin=lo+(hi-lo)/2,scale=(hi-lo)/2;
  if(!(scale>0)||!Number.isFinite(scale))throw Error('參考 X 尺度無效');
  const coord=(i:number)=>(xs[i]!-origin)/scale;
  const first=t.rows[selected[0]][y]!,meanV=first+selected.reduce((sum,i)=>sum+(t.rows[i][y]!-first)/selected.length,0);
  const meanU=selected.reduce((sum,i)=>sum+coord(i)/selected.length,0);
  let suu=0,suv=0;for(const i of selected){const u=coord(i)-meanU;suu+=u*u;suv+=u*(t.rows[i][y]!-meanV);}
  if(degree===1&&(!(suu>1e-12)||!Number.isFinite(suu)))throw Error('線性基線參考矩陣秩不足');
  const slope=degree===1?suv/suu:0,offset=meanV-slope*meanU;
  const predict=(i:number)=>offset+slope*coord(i);
  const rms=Math.sqrt(selected.reduce((sum,i)=>sum+(t.rows[i][y]!-predict(i))**2/selected.length,0));
  if(![meanV,slope,offset,rms,slope/scale].every(Number.isFinite))throw Error('基線結果超出數值範圍');
  return {y,fitPoints:selected.length,lo,hi,origin,scale,offset,slope:slope/scale,rms,predict};
 });
 const rows=t.rows.map((r,i)=>{const row:(number|null)[]=[r[x]!];for(const m of metrics){
  const raw=r[m.y];if(raw==null){row.push(null,null,null,null);continue;}
  const model=m.predict(i),corrected=raw-model,region=train[i]?1:xs[i]!<m.lo||xs[i]!>m.hi?2:0;
  if(!Number.isFinite(model)||!Number.isFinite(corrected))throw Error('基線預測超出數值範圍');row.push(raw,model,corrected,region);
 }return row;});
 const columns=[t.columns[x],...ys.flatMap(y=>{const name=t.columns[y]+' [欄 '+(y+1)+']';return [name,name+' 模型基線',name+' 扣除基線',name+' 區域 (1=參考,0=內插,2=外推)'];})];
 if(new Set(columns).size!==columns.length)throw Error('輸出欄名衝突');
 return {columns,rows,missing:rows.reduce((n,r)=>n+r.filter(v=>v===null).length,0),channelColumns:[...ys],metrics:metrics.map(({predict,...m})=>m),bands:sorted,degree};
}



/** Uniform grid in physical X. Preserve exact knots, never bridge a gap. */
export type ResampleOptions={start?:number;end?:number;step?:number;flags?:boolean};
export function worksheetResampleMany(t:DatasetView,x:number,ys:readonly number[],count:number,options:ResampleOptions={}){
 if(!ys.length||ys.length>8||new Set([x,...ys]).size!==ys.length+1||![x,...ys].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(ys.some(y=>/相位|phase|°/i.test(t.columns[y])))throw Error('相位須先轉為連續工程量');
 const xs=t.rows.map(r=>r[x]),n=xs.length;
 if(n<2||xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&v<=xs[i-1]!))throw Error('需要有限且嚴格遞增 X');
 const lo=options.start??xs[0]!,hi=options.end??xs[n-1]!;
 if(!(lo>=xs[0]!&&hi<=xs[n-1]!&&lo<hi&&Number.isFinite(hi-lo)))throw Error('起訖 X 須遞增並位於原始資料範圍內');
 if(options.step!==undefined){
  const intervals=(hi-lo)/options.step,rounded=Math.round(intervals);
  if(!Number.isFinite(intervals)||rounded<1||Math.abs(intervals-rounded)>1e-10*Math.max(1,rounded))throw Error('正步進須能整除所選 X 範圍，或改用點數');
  count=rounded+1;
 }
 if(!Number.isSafeInteger(count)||count<2||count>65536)throw Error('點數須為 2–65536 的整數');
 const step=(hi-lo)/(count-1);
 const columns=[x,...ys].map(k=>t.columns[k]),stats=ys.map(()=>({original:0,interpolated:0,missing:0}));
 if(options.flags)columns.push(...ys.map(y=>t.columns[y]+' 狀態 [0缺值 1原值 2內插]'));
 if(new Set(columns).size!==columns.length)throw Error('輸出欄名重複');
 const rows:(number|null)[][]=[];let j=0,missing=0,last=-Infinity;
 for(let i=0;i<count;i++){
  const v=i===count-1?hi:lo+i*step;
  if(!(v>last&&v<=hi))throw Error('X 間距超出數值精度');
  last=v;
  while(xs[j]!<v)j++;
  const row:(number|null)[]=[v];
  const flags:number[]=[];
  for(const y of ys){
   const b=t.rows[j][y];let value=b;
   if(xs[j]!==v){
    const a=t.rows[j-1][y],w=(v-xs[j-1]!)/(xs[j]!-xs[j-1]!);
    value=a==null||b==null?null:(1-w)*a+w*b;
   }
   const s=stats[flags.length];
   if(value==null||!Number.isFinite(value)){missing++;s.missing++;row.push(null);flags.push(0);}
   else{
    row.push(value);
    if(xs[j]===v){s.original++;flags.push(1);}else{s.interpolated++;flags.push(2);}
   }
  }
  if(options.flags)row.push(...flags);
  rows.push(row);
 }
 return {columns,stats,step,rows,missing,channelColumns:[...ys]};
}
