/** In-place radix-2 DFT, inverse normalized by N: h[n]=sum S[k] exp(+j2pi kn/N)/N, S[k]=sum h[n] exp(-j2pi kn/N).
 * Cooley/Tukey (1965), DOI 10.1090/S0025-5718-1965-0178586-1. */
export function radix2(re:Float64Array,im:Float64Array,inverse=false){
 const n=re.length;if(n!==im.length||n<1||(n&(n-1))!==0)throw Error('Invalid FFT size');
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let size=2;size<=n;size*=2){const half=size/2;for(let j=0;j<half;j++){const a=(inverse?2:-2)*Math.PI*j/size,c=Math.cos(a),s=Math.sin(a);
  for(let i=j;i<n;i+=size){const k=i+half,r=re[k]*c-im[k]*s,v=re[k]*s+im[k]*c;re[k]=re[i]-r;im[k]=im[i]-v;re[i]+=r;im[i]+=v;}
 }}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
/** DFT of any length: Bluestein chirp convolution, whose padding is internal, so the output has exactly N bins.
 * Convention follows https://docs.scipy.org/doc/scipy/tutorial/fft.html */
export function dft(x:Float64Array,y:Float64Array=new Float64Array(x.length)){
 const n=x.length;if((n&(n-1))===0){const re=x.slice(),im=y.slice();radix2(re,im);return {re,im};}
 let m=1;while(m<2*n-1)m*=2;
 const ar=new Float64Array(m),ai=new Float64Array(m),br=new Float64Array(m),bi=new Float64Array(m);
 const chirp=(i:number)=>Math.PI*(i*i%(2*n))/n;
 for(let i=0;i<n;i++){const a=chirp(i),c=Math.cos(a),s=Math.sin(a);ar[i]=x[i]*c+y[i]*s;ai[i]=y[i]*c-x[i]*s;br[i]=c;bi[i]=s;if(i){br[m-i]=c;bi[m-i]=s;}}
 radix2(ar,ai);radix2(br,bi);
 for(let i=0;i<m;i++){const r=ar[i]*br[i]-ai[i]*bi[i],v=ar[i]*bi[i]+ai[i]*br[i];ar[i]=r;ai[i]=v;}
 radix2(ar,ai,true);
 const re=new Float64Array(n),im=new Float64Array(n);
 for(let i=0;i<n;i++){const a=chirp(i),c=Math.cos(a),s=Math.sin(a);re[i]=ar[i]*c+ai[i]*s;im[i]=ai[i]*c-ar[i]*s;}
 return {re,im};
}
