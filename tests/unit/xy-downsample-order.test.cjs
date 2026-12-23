const test=require('node:test'),assert=require('node:assert/strict');
const {downsample}=require('../../build/packages/chart/xy');
// Frozen previous software behavior, not RF calibration accuracy evidence.
function previous(p,width,valid=q=>Number.isFinite(q.x)&&Number.isFinite(q.y)){
 if(p.length<=width*4)return p;const out=[],step=Math.ceil(p.length/width);let i=0;
 while(i<p.length){if(!valid(p[i])){out.push(p[i++]);while(i<p.length&&!valid(p[i]))i++;continue;}
 const start=i;while(i<p.length&&valid(p[i]))i++;
 for(let a=start;a<i;a+=step){const b=Math.min(i,a+step);let lo=a,hi=a;for(let k=a+1;k<b;k++){if(p[k].y<p[lo].y)lo=k;if(p[k].y>p[hi].y)hi=k;}for(const k of [...new Set([a,lo,hi,b-1])].sort((a,b)=>a-b))out.push(p[k]);}}
 return out;
}
test('downsample preserves exact old object order, extrema, ties and gaps',()=>{
 for(const size of [1,19,3210,10000,100000]){
  for(const style of ['flat','up','down','oscillating','gaps']){
   const p=Array.from({length:size},(_,i)=>({x:i,y:style==='flat'?1:style==='up'?i:style==='down'?-i:style==='gaps'&&i%29<3?NaN:Math.sin(i*.013)+Math.cos(i*.4)}));
   for(const width of [1,3,200,800])for(const valid of [undefined,q=>Number.isFinite(q.y)&&q.x%17!==0]){
    const a=downsample(p,width,valid),b=previous(p,width,valid);assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert.equal(a[i],b[i]);
   }
  }
 }
});
