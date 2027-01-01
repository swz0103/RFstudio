/** Two-sided coverage factor of Student's distribution: a value lies within ±t standard deviations of the mean with probability `level`,
 * when the deviation was estimated with `freedom` degrees of freedom (JCGM 100:2008, G.3.2 and table G.2). The probability is the finite
 * sum for whole degrees of freedom of M. Abramowitz and I. A. Stegun, Handbook of Mathematical Functions, NBS AMS 55, 1964, eqs. 26.7.3
 * and 26.7.4; the factor follows by halving the interval of the angle atan(t / √freedom). */
export function studentFactor(freedom:number,level=.9545):number{
 if(!Number.isInteger(freedom)||freedom<1||!(level>0&&level<1))throw Error('自由度要是 1 以上的整數，機率在 0 與 1 之間');
 const inside=(angle:number):number=>{
  const c=Math.cos(angle),s=Math.sin(angle),odd=freedom%2===1;let sum=0,term=odd?c:1;
  for(let k=odd?3:2;k<=freedom;k+=2){sum+=term;term*=c*c*(k-1)/k}
  return odd?2/Math.PI*(angle+s*sum):s*sum;
 };
 let low=0,high=Math.PI/2;for(let i=0;i<100&&low<high;i++){const m=(low+high)/2;if(m===low||m===high)break;if(inside(m)<level)low=m;else high=m}
 return Math.sqrt(freedom)*Math.tan((low+high)/2);
}
