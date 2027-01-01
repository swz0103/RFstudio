/** Finite Cartesian complex scalars. Fail explicitly on nonrepresentable
 * results rather than silently returning NaN or replacing singular values. */
export interface Complex {readonly re:number;readonly im:number}
export function assertComplex(z:Complex):void{
 if(!z||!Number.isFinite(z.re)||!Number.isFinite(z.im))throw Error('複數必須為有限 RI');
}
function result(re:number,im:number):Complex{
 if(!Number.isFinite(re)||!Number.isFinite(im))throw Error('複數運算超出可表示範圍');
 return {re:re===0?0:re,im:im===0?0:im};
}
export function add(a:Complex,b:Complex):Complex{assertComplex(a);assertComplex(b);return result(a.re+b.re,a.im+b.im);}
export function sub(a:Complex,b:Complex):Complex{assertComplex(a);assertComplex(b);return result(a.re-b.re,a.im-b.im);}
export function scale(a:Complex,s:number):Complex{assertComplex(a);if(!Number.isFinite(s))throw Error('無效比例');return result(a.re*s,a.im*s);}
export function conjugate(a:Complex):Complex{assertComplex(a);return result(a.re,-a.im);}
export function magnitude(a:Complex):number{assertComplex(a);return Math.hypot(a.re,a.im);}
/** Binary-scaled real product. Normalize each component independently:
 * normalizing a whole complex number can erase its smaller component. */
type Product={m:number;e:number};
function exponent(v:number):number{return Math.min(1023,Math.max(-1074,Math.floor(Math.log2(Math.abs(v)))));}
function product(a:number,b:number):Product{
 if(a===0||b===0)return {m:0,e:0};
 const ea=exponent(a),eb=exponent(b);
 return {m:(a/2**ea)*(b/2**eb),e:ea+eb};
}
function sum(a:Product,b:Product):Product{
 if(a.m===0)return b;if(b.m===0)return a;
 const e=Math.max(a.e,b.e);
 return {m:a.m*2**(a.e-e)+b.m*2**(b.e-e),e};
}
/** Rescale without creating an infinite or zero power-of-two factor first. */
function ldexp(x:number,e:number):number{
 if(x===0)return 0;
 while(e>1023){x*=2**1023;e-=1023;if(!Number.isFinite(x))return x;}
 while(e< -1022){x*=2**-1022;e+=1022;if(x===0)return x;}
 return x*2**e;
}
function ordinaryProduct(a:number,b:number,p:number){return a===0||b===0||Number.isFinite(p)&&Math.abs(p)>=2**-1022;}
/** The root in the right half plane; the other one is its negative. */
export function sqrt(z:Complex):Complex{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}}
export function mul(a:Complex,b:Complex):Complex{
 assertComplex(a);assertComplex(b);
 const ac=a.re*b.re,bd=a.im*b.im,ad=a.re*b.im,bc=a.im*b.re;
 const re=ac-bd,im=ad+bc;
 if(Number.isFinite(re)&&Number.isFinite(im)&&ordinaryProduct(a.re,b.re,ac)&&ordinaryProduct(a.im,b.im,bd)&&ordinaryProduct(a.re,b.im,ad)&&ordinaryProduct(a.im,b.re,bc))return result(re,im);
 const r=sum(product(a.re,b.re),product(-a.im,b.im)),i=sum(product(a.re,b.im),product(a.im,b.re));
 return result(ldexp(r.m,r.e),ldexp(i.m,i.e));
}
// With all nonzero components in [2^-250,2^250], Cartesian
// products and their nonzero cancellations remain normal, and final
// quotients remain normal. Power-of-two scaling in the robust path is
// exact in this range. Preserve the robust fallback for extreme values.
const fastMin=2**-250,fastMax=2**250;
function bounded(x:number){const v=Math.abs(x);return v===0||v>=fastMin&&v<=fastMax;}
export function div(a:Complex,b:Complex):Complex{
 assertComplex(a);assertComplex(b);
 if(b.re===0&&b.im===0)throw Error('複數除數為零');
 if(b.im===0)return result(a.re/b.re,a.im/b.re);
 if(b.re===0)return result(a.im/b.im,-a.re/b.im);
 if(bounded(a.re)&&bounded(a.im)&&bounded(b.re)&&bounded(b.im)){
  const d=b.re*b.re+b.im*b.im,r=a.re*b.re+a.im*b.im,i=a.im*b.re-a.re*b.im;
  return result(r/d,i/d);
 }
 // Form Cartesian products as mantissa/exponent pairs, avoiding intermediate
 // squares, products or reciprocals outside the IEEE754 finite range.
 const d=sum(product(b.re,b.re),product(b.im,b.im));
 const r=sum(product(a.re,b.re),product(a.im,b.im)),i=sum(product(a.im,b.re),product(-a.re,b.im));
 return result(ldexp(r.m/d.m,r.e-d.e),ldexp(i.m/d.m,i.e-d.e));
}
