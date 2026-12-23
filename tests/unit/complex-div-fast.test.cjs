const test=require('node:test'),assert=require('node:assert/strict');
const {div}=require('../../build/packages/rf-core/complex');

function exponent(v){return Math.min(1023,Math.max(-1074,Math.floor(Math.log2(Math.abs(v)))));}
function product(a,b){
 if(a===0||b===0)return {m:0,e:0};
 const ea=exponent(a),eb=exponent(b);
 return {m:(a/2**ea)*(b/2**eb),e:ea+eb};
}
function sum(a,b){
 if(a.m===0)return b;if(b.m===0)return a;
 const e=Math.max(a.e,b.e);
 return {m:a.m*2**(a.e-e)+b.m*2**(b.e-e),e};
}
/** Rescale without creating an infinite or zero power-of-two factor first. */
function ldexp(x,e){
 if(x===0)return 0;
 while(e>1023){x*=2**1023;e-=1023;if(!Number.isFinite(x))return x;}
 while(e< -1022){x*=2**-1022;e+=1022;if(x===0)return x;}
 return x*2**e;
}

function reference(a,b){if(b.im===0)return clean(a.re/b.re,a.im/b.re);if(b.re===0)return clean(a.im/b.im,-a.re/b.im);const d=sum(product(b.re,b.re),product(b.im,b.im)),r=sum(product(a.re,b.re),product(a.im,b.im)),i=sum(product(a.im,b.re),product(-a.re,b.im));return clean(ldexp(r.m/d.m,r.e-d.e),ldexp(i.m/d.m,i.e-d.e));}
function clean(re,im){return {re:re===0?0:re,im:im===0?0:im};}
test('bounded complex division is bit-identical to frozen scaled reference',()=>{
 let state=123456789;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32;};
 const val=()=> (rand()*2-1)*2**Math.floor(rand()*500-250);
 for(let i=0;i<100000;i++){const a={re:val(),im:val()},b={re:val(),im:val()};assert.deepEqual(div(a,b),reference(a,b));}
 for(const x of [2**-250,2**250,2**-251,2**251,1e-300,1e300,Number.MIN_VALUE,Number.MAX_VALUE]){
  const a={re:x,im:x},b={re:x,im:-x};assert.deepEqual(div(a,b),reference(a,b));
 }
});
