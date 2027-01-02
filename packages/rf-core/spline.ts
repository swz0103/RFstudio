/** Cubic spline through all points with the not-a-knot condition, as `scipy.interpolate.interp1d(kind="cubic")`. */
export function spline(x:ArrayLike<number>,y:ArrayLike<number>):(at:number)=>number{
 const n=x.length;if(n<4)throw Error('頻率點太少');const h=Array.from({length:n-1},(_,i)=>x[i+1]-x[i]),d=h.map((v,i)=>(y[i+1]-y[i])/v);
 // Slopes at the inner points; the first and last equations have the end slopes eliminated.
 const lo=new Float64Array(n),mid=new Float64Array(n),up=new Float64Array(n),r=new Float64Array(n);
 for(let i=1;i<n-1;i++){lo[i]=h[i];mid[i]=2*(h[i-1]+h[i]);up[i]=h[i-1];r[i]=3*(h[i]*d[i-1]+h[i-1]*d[i])}
 const a=h[0]+h[1],b=h[n-2]+h[n-3];mid[0]=h[1];up[0]=a;r[0]=((h[0]+2*a)*h[1]*d[0]+h[0]**2*d[1])/a;mid[n-1]=h[n-3];lo[n-1]=b;r[n-1]=(h[n-2]**2*d[n-3]+(2*b+h[n-2])*h[n-3]*d[n-2])/b;
 for(let i=1;i<n;i++){const w=lo[i]/mid[i-1];mid[i]-=w*up[i-1];r[i]-=w*r[i-1]}
 const s=new Float64Array(n);s[n-1]=r[n-1]/mid[n-1];for(let i=n-2;i>=0;i--)s[i]=(r[i]-up[i]*s[i+1])/mid[i];
 return at=>{let k=0,e=n-2;while(k<e){const m=(k+e+1)>>1;if(x[m]<=at)k=m;else e=m-1}const t=at-x[k],c2=(3*d[k]-2*s[k]-s[k+1])/h[k],c3=(s[k]+s[k+1]-2*d[k])/h[k]**2;return y[k]+t*(s[k]+t*(c2+t*c3))};
}
