/** Direct search for a minimum without derivatives: J. A. Nelder and R. Mead, The Computer Journal 7(4), 1965, pp. 308-313,
 * 10.1093/comjnl/7.4.308, with their coefficients 1, 1/2 and 2. The first simplex is the start and one step along every axis.
 * It finds a minimum near the start, not the lowest of all. */
export function nelderMead(f:(x:readonly number[])=>number,start:readonly number[],step:number,evaluations:number):{x:number[];value:number}{
 const n=start.length,value=(x:readonly number[])=>{const v=f(x);return Number.isNaN(v)?Infinity:v};let used=0;
 const point=(x:number[])=>{used++;return {x,value:value(x)}},s=[point([...start]),...start.map((_,i)=>point(start.map((v,k)=>k===i?v+step:v)))];
 for(;;){
  s.sort((a,b)=>a.value-b.value);const worst=s[n];
  // Corners of the same value may still lie far apart, on both sides of a valley: only a simplex that has also shrunk to the last digits is done.
  if(used>=evaluations||!(worst.value-s[0].value>1e-14*Math.abs(s[0].value))&&s.every(p=>p.x.every((v,k)=>Math.abs(v-s[0].x[k])<=1e-12*Math.max(1,Math.abs(v)))))return s[0];
  const middle=start.map((_,k)=>s.slice(0,n).reduce((t,p)=>t+p.x[k],0)/n),along=(t:number)=>point(middle.map((m,k)=>m+t*(worst.x[k]-m))),back=along(-1);
  if(back.value<s[0].value){const far=along(-2);s[n]=far.value<s[0].value?far:back;continue}
  if(back.value<s[n-1].value){s[n]=back;continue}
  if(back.value<worst.value)s[n]=back;const inside=s[n],near=point(middle.map((m,k)=>m+.5*(inside.x[k]-m)));
  if(near.value<=inside.value){s[n]=near;continue}
  for(let i=1;i<=n;i++)s[i]=point(s[i].x.map((v,k)=>(v+s[0].x[k])/2));
 }
}
