import type {DatasetView} from '../model/dataset';
import {intervalCurveStats} from '../analysis/curve-operations';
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

/** Validate the complete original input without a discarded whole-grid FFT. */
function checkedSpectrumGrid(t:DatasetView,x:number,ys:readonly number[],window:SpectrumWindow,demean:boolean){
 const n=t.rows.length,indices=[x,...ys];
 if(!indices.every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||new Set(indices).size!==indices.length)throw Error('請選擇不同 X/Y 欄位');
 if(!['rectangular','hann'].includes(window)||typeof demean!=='boolean')throw Error('無效 FFT 設定');
 if(n<2||n>131072)throw Error('FFT 支援 2–131072 個完整樣本');
 for(const row of t.rows)if(indices.some(i=>row[i]==null||!Number.isFinite(row[i])))throw Error('FFT 不接受缺漏或非有限值');
 const spacing=(t.rows[n-1][x]!-t.rows[0][x]!)/(n-1);
 if(!Number.isFinite(spacing)||spacing<=0)throw Error('X 必須嚴格遞增且等間距');
 for(let i=1;i<n;i++){const d=t.rows[i][x]!-t.rows[i-1][x]!;if(d<=0||Math.abs(d-spacing)>1e-6*spacing)throw Error('X 非等間距；不自動插值');}
 return spacing;
}

/** Full-record spectra of 1–8 independent channels on one exact X
 * grid. Keep selected column order, all complex DFT, amplitude, phase and
 * density fields, and use distinct labels even for duplicated headers. */
export function worksheetSpectrumMany(t:DatasetView,x:number,ys:readonly number[],window:SpectrumWindow,demean=false){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x))throw Error('請選擇 1–8 個不同 Y 欄位，且不得包含 X 欄');
 checkedSpectrumGrid(t,x,ys,window,demean);
 if(t.rows.length*ys.length>524288)throw Error('多欄 FFT 運算容量超限');
 const channels=ys.map(y=>worksheetSpectrum(t,x,y,window,demean)),first=channels[0];
 const columns=[first.columns[0],...channels.flatMap((ch,i)=>ch.columns.slice(1).map((label,k)=>{const named=k===3&&ys.length>1?'Phase ['+t.columns[ys[i]]+'] (deg)':label;return ys.some((y,j)=>j!==i&&t.columns[y]===t.columns[ys[i]])?named+' [欄 '+(ys[i]+1)+']':named;}))];
 const rows=first.rows.map((r,i)=>[r[0],...channels.flatMap(ch=>ch.rows[i].slice(1))]);
 return {...first,columns,rows,channelColumns:[...ys],channelCount:ys.length};
}

/** Welch mean or bias-corrected median of one-sided periodograms; complete segments only, no padding.
 * Detrend each segment independently; same FFT and window-energy convention
 * as worksheetSpectrum. Reference scipy.signal.welch, average='mean' or 'median'. */
export function worksheetWelch(t:DatasetView,x:number,y:number,window:SpectrumWindow,demean:boolean,length:number,overlap:number,average:WelchAverage='mean'){
 if(average!=='mean'&&average!=='median')throw Error('無效 Welch 平均方式');
 const n=t.rows.length;if(!Number.isSafeInteger(length)||!Number.isSafeInteger(overlap)||length<2||length>n||overlap<0||overlap>=length)throw Error('無效區段長度或重疊點數');
 const spacing=checkedSpectrumGrid(t,x,[y],window,demean);
 const checked={spacing,columns:['Frequency (1 / '+t.columns[x]+')','','','','','PSD ['+t.columns[y]+'² / (1 / '+t.columns[x]+')]']};
 const step=length-overlap,segments=1+Math.floor((n-length)/step);
 if(segments*length>2_000_000)throw Error('Welch 分段運算容量超限');
 const bins=Math.floor(length/2)+1,mean=new Float64Array(bins),samples=average==='median'?Array.from({length:bins},()=>new Float64Array(segments)):undefined;let enbw=0,resolution=0;
 for(let i=0;i<segments;i++){const start=i*step,q=worksheetSpectrum({...t,rows:t.rows.slice(start,start+length)},x,y,window,demean);enbw=q.enbw;resolution=1/(length*checked.spacing);for(let k=0;k<bins;k++){const p=q.rows[k][5]!;if(samples)samples[k][i]=p;else mean[k]+=(p-mean[k])/(i+1);}}
 let medianBias=1;
 if(samples){for(let i=1;i<=Math.floor((segments-1)/2);i++)medianBias+=1/(2*i+1)-1/(2*i);
  for(let k=0;k<bins;k++){const values=samples[k].sort(),mid=Math.floor(segments/2);mean[k]=(segments%2?values[mid]:values[mid-1]/2+values[mid]/2)/medianBias;}
 }
 const rows=Array.from(mean,(v,k)=>[k*resolution,v]);if(rows.some(r=>r.some(v=>!Number.isFinite(v))))throw Error('Welch 結果超出可表示範圍');
 return {columns:[checked.columns[0],checked.columns[5]],rows,missing:0,count:n,segments,length,overlap,average,medianBias,unusedTail:n-((segments-1)*step+length),resolution,enbw};
}

/** Independent PSD of each selected worksheet channel on the same original X
 * grid, window and segment settings. No cross-power/coherence is implied. */
export function worksheetWelchMany(t:DatasetView,x:number,ys:readonly number[],window:SpectrumWindow,demean:boolean,length:number,overlap:number,average:WelchAverage='mean'){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x))throw Error('請選擇 1–8 個不同 Y 欄位，且不得包含 X 欄');
 if(!Number.isSafeInteger(length)||!Number.isSafeInteger(overlap)||length<2||length>t.rows.length||overlap<0||overlap>=length)throw Error('無效區段長度或重疊點數');
 const segments=1+Math.floor((t.rows.length-length)/(length-overlap));
 if(segments*length*ys.length>4_000_000)throw Error('多欄 Welch 分段運算容量超限');
 const channels=ys.map(y=>worksheetWelch(t,x,y,window,demean,length,overlap,average)),first=channels[0],labels=channels.map(q=>q.columns[1]);
 const columns=[first.columns[0],...labels.map((label,i)=>labels.filter(v=>v===label).length>1?label+' [欄 '+(ys[i]+1)+']':label)];
 const rows=first.rows.map((r,i)=>[r[0],...channels.map(q=>q.rows[i][1])]);
 return {...first,columns,rows,channelColumns:[...ys]};
}

/** Welch cross spectral density and magnitude-squared coherence.
 * CSD convention: conjugate(A) * B, arithmetic mean of paired one-sided
 * modified periodograms. Undefined coherence/phase remains null. */
export function worksheetCrossSpectrum(t:DatasetView,x:number,a:number,b:number,window:SpectrumWindow,demean:boolean,length:number,overlap:number){
 const n=t.rows.length;if(!Number.isSafeInteger(length)||!Number.isSafeInteger(overlap)||length<2||length>n||overlap<0||overlap>=length)throw Error('無效區段長度或重疊點數');
 const spacing=checkedSpectrumGrid(t,x,[a,b],window,demean),step=length-overlap,segments=1+Math.floor((n-length)/step);
 if(segments<2)throw Error('相干性估計至少需要兩個完整區段');
 if(segments*length>2_000_000)throw Error('互頻譜分段運算容量超限');
 const bins=Math.floor(length/2)+1,pa=new Float64Array(bins),pb=new Float64Array(bins),cr=new Float64Array(bins),ci=new Float64Array(bins);
 const unit=(r:number,i:number)=>{const s=Math.max(Math.abs(r),Math.abs(i));if(!s)return [0,0];const z=Math.hypot(r/s,i/s);return [(r/s)/z,(i/s)/z];};
 for(let s=0;s<segments;s++){
  const start=s*step,segment={...t,rows:t.rows.slice(start,start+length)},p=worksheetSpectrum(segment,x,a,window,demean),q=worksheetSpectrum(segment,x,b,window,demean),old=s/(s+1),weight=1/(s+1);
  for(let k=0;k<bins;k++){
   const A=p.rows[k],B=q.rows[k],u=unit(A[1]!,A[2]!),v=unit(B[1]!,B[2]!),amp=Math.sqrt(A[5]!)*Math.sqrt(B[5]!);
   pa[k]+= (A[5]!-pa[k])/(s+1);pb[k]+=(B[5]!-pb[k])/(s+1);
   cr[k]=cr[k]*old+amp*(u[0]*v[0]+u[1]*v[1])*weight;ci[k]=ci[k]*old+amp*(u[0]*v[1]-u[1]*v[0])*weight;
  }
 }
 const resolution=1/(length*spacing);if(!Number.isFinite(resolution)||resolution<=0)throw Error('無效頻率間距');
 const rows:(number|null)[][]=[];let missing=0;
 for(let k=0;k<bins;k++){
  // Constant detrending with a rectangular window removes DC exactly.
  // Numerical cancellation noise must not create a spurious coherence ratio.
  if(k===0&&demean&&window==='rectangular'){rows.push([0,0,0,0,0,null,null]);missing++;continue;}
  const scale=Math.sqrt(pa[k])*Math.sqrt(pb[k]),re=cr[k],im=ci[k],f=k*resolution;
  if(![scale,re,im,f,pa[k],pb[k]].every(Number.isFinite))throw Error('互頻譜結果超出可表示範圍');
  let coherence:number|null=null;if(scale>0){const v=(re/scale)**2+(im/scale)**2;if(!Number.isFinite(v)||v>1+1e-10)throw Error('相干性超出數值範圍');coherence=Math.min(1,v);}
  const phase=re!==0||im!==0?Math.atan2(im,re)*180/Math.PI:null;
  if(coherence===null)missing++;
  rows.push([f,pa[k],pb[k],re,im,coherence,phase]);
 }
 const freq='1 / '+t.columns[x],aLabel=t.columns[a],bLabel=t.columns[b],cross=aLabel+' × '+bLabel+' / ('+freq+')';
 return {columns:['Frequency ('+freq+')','PSD A ['+aLabel+'² / ('+freq+')]','PSD B ['+bLabel+'² / ('+freq+')]','CSD real ['+cross+']','CSD imag ['+cross+']','Magnitude-squared coherence','CSD phase (deg)'],rows,missing,count:n,segments,length,overlap,resolution,unusedTail:n-((segments-1)*step+length)};
}

/** Welch H1 = Pab/Paa, H2 = Pbb/conj(Pab), A input/B output.
 * Preserve the coherence and original grid; never replace undefined ratios
 * or logarithms with an invented finite value. These are spectral estimates. */
export function worksheetTransferEstimate(t:DatasetView,x:number,a:number,b:number,window:SpectrumWindow,demean:boolean,length:number,overlap:number){
 const q=worksheetCrossSpectrum(t,x,a,b,window,demean,length,overlap);
 const fields=(re:number,im:number): (number|null)[]=>{
  if(!Number.isFinite(re)||!Number.isFinite(im))return [null,null,null,null];
  const m=Math.max(Math.abs(re),Math.abs(im));
  if(!m)return [re,im,null,null];
  return [re,im,20*(Math.log10(m)+Math.log10(Math.hypot(re/m,im/m))),Math.atan2(im,re)*180/Math.PI];
 };
 let missing=0;
 const rows=q.rows.map(([f,pa,pb,re,im,coherence])=>{
  const h1=pa!>0?fields(re!/pa!,im!/pa!):fields(NaN,NaN);
  const m=Math.max(Math.abs(re!),Math.abs(im!));
  let h2=fields(NaN,NaN);
  if(m>0&&pb!>0){const u=re!/m,v=im!/m,d=u*u+v*v,scale=(pb!/m)/d;h2=fields(scale*u,scale*v);}
  if(h1[2]===null||h2[2]===null)missing++;
  return [f,coherence,...h1,...h2];
 });
 const ratio=t.columns[b]+' / '+t.columns[a];
 return {...q,columns:[q.columns[0],q.columns[5],'H1 real ['+ratio+']','H1 imag ['+ratio+']','H1 magnitude (dB re 1 '+ratio+')','H1 phase (deg)','H2 real ['+ratio+']','H2 imag ['+ratio+']','H2 magnitude (dB re 1 '+ratio+')','H2 phase (deg)'],rows,missing};
}

/** Linear (not circular) cross-correlation R_AB[k]=sum A[i] B[i+k].
 * Computational FFT padding prevents wraparound; it adds no observations.
 * Normalized value uses full-record energy, not per-lag Pearson correlation.
 * Positive lag means B is later than A only for an actual time sequence. */
export function worksheetCrossCorrelation(t:DatasetView,x:number,a:number,b:number,demean:boolean,maxLag:number){
 const n=t.rows.length,spacing=checkedSpectrumGrid(t,x,[a,b],'rectangular',demean);
 if(!Number.isSafeInteger(maxLag)||maxLag<0||maxLag>=n)throw Error('最大延遲須為 0 至樣本數減 1 的整數');
 let m=1;while(m<2*n-1)m*=2;
 const build=(col:number)=>{
  const scale=t.rows.reduce((q,r)=>Math.max(q,Math.abs(r[col]!)),0)||1;
  const mean=demean?t.rows.reduce((q,r)=>q+(r[col]!/scale)/n,0):0;
  const re=new Float64Array(m),im=new Float64Array(m);let energy=0;
  for(let i=0;i<n;i++){const v=t.rows[i][col]!/scale-mean;re[i]=v;energy+=v*v;}
  // Constant series: avoid turning mean summation roundoff into a ratio.
  if(demean&&t.rows.every(r=>r[col]===t.rows[0][col])){re.fill(0);energy=0;}
  radix2(re,im);return {re,im,energy,scale};
 };
 const A=build(a),B=build(b),den=Math.sqrt(A.energy)*Math.sqrt(B.energy);
 for(let i=0;i<m;i++){const re=A.re[i]*B.re[i]+A.im[i]*B.im[i],im=A.re[i]*B.im[i]-A.im[i]*B.re[i];A.re[i]=re;A.im[i]=im;}
 radix2(A.re,A.im,true);
 const rows:(number|null)[][]=[];let missing=0;
 for(let k=-maxLag;k<=maxLag;k++){
  const sample=A.re[k<0?m+k:k],raw=(sample*Math.min(A.scale,B.scale))*Math.max(A.scale,B.scale),lag=k*spacing;
  if(!Number.isFinite(raw)||!Number.isFinite(lag))throw Error('互相關超出可表示範圍');
  let normalized:number|null=null;if(den>0){const v=sample/den;if(!Number.isFinite(v)||Math.abs(v)>1+1e-10)throw Error('互相關超出數值範圍');normalized=Math.max(-1,Math.min(1,v));}
  if(normalized===null)missing++;
  rows.push([k,lag,n-Math.abs(k),raw,normalized]);
 }
 return {columns:['Lag (samples)','Lag ['+t.columns[x]+']','Overlap samples','Cross-correlation sum ['+t.columns[a]+' × '+t.columns[b]+']','Energy-normalized cross-correlation'],rows,missing,count:n,spacing,maxLag,demean};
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

/** Each selected trace has its own extrema and peak count. Results are
 * aligned by peak ordinal, NOT by X; missing ranks are blank, never zero.
 * Widths are interpolated in the original X unit (including uneven X). */
export function worksheetPeaksMany(t:DatasetView,x:number,ys:readonly number[],minProminence=0){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(t.rows.length*ys.length>524288)throw Error('多欄峰值分析容量超限');
 const channels=ys.map(y=>({column:y,name:t.columns[y],result:worksheetPeaks(t,x,y,minProminence)}));
 const count=Math.max(...channels.map(c=>c.result.rows.length));
 if(channels.length===1)return {...channels[0].result,channels,channelColumns:[...ys],totalPeaks:count};
 const columns=channels.flatMap(c=>{const name=c.name+' [欄 '+(c.column+1)+']';return ['Peak '+t.columns[x]+' - '+name,'Peak value - '+name,'Prominence - '+name,'Half-prominence width ('+t.columns[x]+') - '+name,'Left '+t.columns[x]+' - '+name,'Right '+t.columns[x]+' - '+name];});
 const rows=Array.from({length:count},(_,i)=>channels.flatMap(c=>c.result.rows[i]??[null,null,null,null,null,null]));
 return {columns,rows,missing:0,channels,channelColumns:[...ys],totalPeaks:channels.reduce((n,c)=>n+c.result.rows.length,0)};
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


/** Compare explicit bands on multiple measured worksheet channels. Exact
 * piecewise-linear X-weighted statistics, clipped at requested boundaries,
 * no extrapolation or bridging invalid adjacent samples. Reuses the same
 * mature interval statistic kernel as individual Data Plot curves.
 */
export function worksheetBandStatsMany(t:DatasetView,x:number,ys:readonly number[],bands:readonly BaselineBand[]){
 if(ys.length<1||ys.length>8||new Set(ys).size!==ys.length||ys.includes(x)||![x,...ys].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length))throw Error('請選擇 1–8 個不同 Y 欄且不得包含 X 欄');
 if(ys.some(y=>/相位|phase|°/i.test(t.columns[y])))throw Error('相位須先轉為適當連續工程量');
 const n=t.rows.length,xs=t.rows.map(r=>r[x]);
 if(n<2||n*ys.length>524288||xs.some((v,i)=>v==null||!Number.isFinite(v)||i>0&&!(v!>xs[i-1]!)))throw Error('需要有限且嚴格遞增 X，並符合運算容量');
 if(!bands.length||bands.length>16||bands.some(b=>b.length!==2||!b.every(Number.isFinite)||b[0]>=b[1]||b[0]<xs[0]!||b[1]>xs[n-1]!||!Number.isFinite(b[1]-b[0])))throw Error('需要 1–16 個原始 X 範圍內的有效頻段');
 if(new Set(bands.map(b=>b.join(','))).size!==bands.length)throw Error('不可重複頻段');
 const lower=(value:number)=>{let a=0,b=n;while(a<b){const m=(a+b)>>>1;if(xs[m]!<value)a=m+1;else b=m;}return a;};
 const spans=bands.map(([lo,hi])=>{const i=lower(lo),j=lower(hi);return {lo,hi,start:xs[i]===lo?i:i-1,end:j+1};});
 if(spans.reduce((sum,s)=>sum+s.end-s.start,0)*ys.length>4_000_000)throw Error('頻段分析超過運算容量');
 const channels=ys.map(y=>t.rows.map((r,i)=>{const v=r[y];if(v!=null&&!Number.isFinite(v))throw Error('Y 欄含非有限值');return {x:xs[i]!,y:v??NaN};}));
 const rows=spans.map(s=>{
  const r:(number|null)[]=[s.lo,s.hi];
  for(const ch of channels){
   const p=ch.slice(s.start,s.end);
   // Empty coverage is a valid missing result, not zero-valued statistics.
   const available=p.some((q,i)=>i>0&&Number.isFinite(q.y)&&Number.isFinite(p[i-1].y)&&Math.min(q.x,s.hi)>Math.max(p[i-1].x,s.lo));
   if(!available){r.push(null,null,null,null,null,0,0,0);continue;}
   const m=intervalCurveStats(p,s.lo,s.hi);
   r.push(m.min,m.max,m.mean,m.rms,m.std,m.covered,m.coverage,m.segments);
  }
  return r;
 });
 const columns=[t.columns[x]+' 起點',t.columns[x]+' 終點',...ys.flatMap(y=>{const name=t.columns[y]+' [欄 '+(y+1)+']';return ['最小值','最大值','X 加權平均','RMS','標準差','有效寬度 '+t.columns[x],'有效覆蓋比例','有效原始線段'].map(metric=>name+' '+metric);})];
 if(new Set(columns).size!==columns.length)throw Error('輸出欄名衝突');
 return {columns,rows,missing:rows.reduce((sum,r)=>sum+r.filter(v=>v===null).length,0),channelColumns:[...ys],bands:[...bands]};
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
