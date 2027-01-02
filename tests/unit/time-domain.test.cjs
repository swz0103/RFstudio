// Time domain against exact cases: single paths, and lossless lines one after the other, whose impedance is known.
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('../../build/packages/analysis/time-domain'),{parseTouchstone}=require('../../build/packages/parsers/touchstone');
const C=(re,im=0)=>({re,im}),mul=(a,b)=>C(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re),add=(a,b)=>C(a.re+b.re,a.im+b.im),div=(a,b)=>{const d=b.re**2+b.im**2;return C((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d)},size=v=>Math.hypot(v.re,v.im),off=(a,b)=>Math.hypot(a.re-b.re,a.im-b.im);
const net=(f,...s)=>{const p=Math.sqrt(s.length);return {ports:p,waveDef:'power',freqHz:Float64Array.from(f),data:Float64Array.from(f.flatMap(h=>s.flatMap(g=>{const v=g(h);return [v.re,v.im]}))),mask:new Uint8Array(f.length*p*p).fill(1),z0:Array(p).fill(C(50)),sourceId:'t'}};
const grid=(a,b,n)=>Array.from({length:n},(_,k)=>a+(b-a)*k/(n-1)),path=(t,s=1)=>h=>C(s*Math.cos(2*Math.PI*h*t),-s*Math.sin(2*Math.PI*h*t)),sum=(...p)=>h=>p.reduce((v,g)=>add(v,g(h)),C(0));
/** Reflection of lines one after the other into 50 ohm; each is [ohm, seconds one way]. */
const lines=parts=>h=>{let z=C(50);for(const [o,t] of [...parts].reverse()){const j=C(0,Math.tan(2*Math.PI*h*t));z=mul(C(o),div(add(z,mul(C(o),j)),add(C(o),mul(z,j))))}return div(add(z,C(-50)),add(z,C(50)))};
const even=(f,g,low)=>T.evenTrace(net(f,g),0,0,low),board=[[50,.2e-9],[75,.3e-9],[30,.25e-9],[50,.1e-9]],middles=[[.2,50],[.7,75],[1.25,30],[1.8,50]];
const peak=r=>r.impulse.reduce((b,v,i)=>size(v)>b.v?{v:size(v),t:T.timeAt(r,i)}:b,{v:0,t:0});
const reading=(r,ns)=>r.peeled.ohms[r.peeled.timeSeconds.findIndex(t=>t>=ns*1e-9)];

test('a path of strength one reads one, and the windows are as wide and as quiet as stated',()=>{
 const t=even(grid(2e9,8e9,601),path(1.2345e-9),false);
 for(const [name,w] of Object.entries(T.TIME_WINDOWS)){
  const r=T.bandpassTime(t,name),m=r.impulse.map(size),top=peak(r),at=m.indexOf(top.v),half=top.v*Math.SQRT1_2;
  assert.ok(Math.abs(top.v-1)<.007,name+top.v);assert.ok(Math.abs(top.t-1.2345e-9)<=r.timeStepSeconds,name);
  let a=at,b=at;while(m[a]>half)a--;while(m[b]>half)b++;const width=(b-(half-m[b])/(m[b-1]-m[b])-a-(half-m[a])/(m[a+1]-m[a]))*r.timeStepSeconds*6e9;assert.ok(Math.abs(width-w.width)<.01,name+width);
  let k=at;while(m[k+1]<m[k])k++;let lobe=0;for(;k<m.length;k++)lobe=Math.max(lobe,m[k]);assert.ok(Math.abs(20*Math.log10(lobe/top.v)-w.lobes)<.5,name+lobe);
 }
});
test('a gate keeps one of two paths over the whole band, ends included, and does not change the file',()=>{
 const f=grid(2e9,8e9,601),one=path(1e-9,.5),n=net(f,sum(one,path(4e-9,.4))),before=[...n.data],t=T.evenTrace(n,0,0,false),gate={startSeconds:0,stopSeconds:2e-9,taperSeconds:.2e-9},r=T.gateBandpass(t,T.beyondBand(t),gate);
 assert.deepEqual([...n.data],before);assert.ok(Math.max(...f.map((h,k)=>off(r.value[k],one(h))))<5e-4);
 const wide=T.beyondBand(t);for(const bad of [{...gate,stopSeconds:-1e-9},{...gate,taperSeconds:-1},{...gate,taperSeconds:1.1e-9},{...gate,stopSeconds:1e-7},{...gate,startSeconds:NaN}])assert.throws(()=>T.gateBandpass(t,wide,bad),/Invalid gate/);
 assert.throws(()=>T.gateBandpass(t,wide,{startSeconds:1e-15,stopSeconds:2e-15,taperSeconds:0}),/no retained/);assert.throws(()=>T.timeAt(T.bandpassTime(t),1e9),/index/);
});
test('a reflection behind another one gets back what the one in front kept away',()=>{
 // Exact sum of all reflections between two lossless steps.
 const f=grid(2e9,8e9,601),a=.5,b=.8,g=h=>{const z=path(3e-9)(h);return mul(path(1e-9)(h),div(add(C(a),mul(C(b),z)),add(C(1),mul(C(a*b),z))))},t=even(f,g,false),wide=T.beyondBand(t),cut=(x,y)=>T.gateBandpass(t,wide,{startSeconds:x,stopSeconds:y,taperSeconds:.3e-9}).value,behind=cut(3.2e-9,4.8e-9),mean=v=>v.reduce((s,q)=>s+size(q),0)/v.length;
 assert.ok(Math.abs(mean(behind)-b*(1-a*a))<2e-3);assert.ok(Math.abs(mean(T.unmasked(behind,cut(.2e-9,1.8e-9)))-b)<3e-3);
 assert.ok(Number.isNaN(T.unmasked([C(1)],[C(1)])[0].re));
});
test('points at unlike distances are moved to even ones, and the delay up to which that holds is given',()=>{
 const f=grid(1e9,9e9,401).map((h,k)=>h+4e6*Math.sin(k)),g=sum(path(.5e-9,.6),path(2e-9,.3)),n=net(f,g),t=T.evenTrace(n,0,0,false),gap=Math.max(...f.slice(1).map((h,k)=>h-f[k]));
 assert.ok(Math.abs(t.reachSeconds-.25/gap)<1e-15);assert.ok(Math.max(...Array.from(t.re,(re,k)=>off(C(re,t.im[k]),g((t.firstBin+k)*t.stepHz))))<1e-3);
 const cut=T.gateBandpass(t,T.beyondBand(t),{startSeconds:-.5e-9,stopSeconds:1.2e-9,taperSeconds:.2e-9}).value,back=T.atFile(n,t,cut);assert.equal(back.length,f.length);assert.ok(Math.max(...f.map((h,k)=>off(back[k],path(.5e-9,.6)(h))))<4e-3);
 // Frequencies written with few digits are even ones.
 const short=grid(1e7,2e10,1999).map(h=>Number(h.toPrecision(7)));assert.equal(even(short,path(1e-10),false).reachSeconds,undefined);
});
test('the impedance along lossless lines is exact, with and without the lowest frequencies',()=>{
 const step=1e7,all=Array.from({length:2000},(_,k)=>(k+1)*step),check=(f,limit,typed)=>{const t=even(f,lines(board),true),r=T.lowpassTime(t,true,50,'none',typed);for(const [ns,ohm] of middles)assert.ok(Math.abs(reading(r,ns)-ohm)<limit,`${f[0]} ${ns} ${reading(r,ns)}`);return r};
 const whole=check(all,1e-9);assert.equal(whole.dcSource,'predicted');assert.ok(Math.abs(whole.dc)<1e-9);assert.equal(whole.reachSeconds,undefined);
 assert.equal(check([0,...all],1e-9).dcSource,'file');assert.equal(check(all,1e-9,0).dcSource,'typed');
 check(all.slice(19),.001);const high=check(all.slice(99),1.5);assert.equal(high.measuredFromHz,1e9);assert.equal(high.peeled.timeSeconds.length,high.peeled.ohms.length);
 // Without the earlier reflections taken off, the same place reads wrong by ohms.
 const seen=whole.apparentOhms[whole.timeSeconds.findIndex(t=>t>=1.25e-9)];assert.ok(Math.abs(seen-30)>1,String(seen));
 // A file that starts off the grid of its own steps is moved.
 const moved=check(grid(1.3e7,2e10,2000),.3);assert.ok(moved.reachSeconds>0);
});
test('what cannot be worked out is refused, nothing missing is filled in silently',()=>{
 const trace=()=>parseTouchstone('bounds.s1p','# Hz S RI R 50\n1 1 0\n2 1 0\n3 1 0\n4 1 0'),m=trace();m.mask[2]=0;assert.throws(()=>T.evenTrace(m,0,0,false),/invalid measurement/);assert.throws(()=>T.evenTrace(trace(),1,0,false),/selection/);
 const far=even(grid(5e9,2e10,1501),path(1e-10),true);assert.equal(T.reachesZero(far),false);assert.throws(()=>T.lowpassTime(far,true,50),/close to 0 Hz/);assert.throws(()=>T.lowpassTime(even(grid(1e9,8e9,402),path(1e-10),false),true,50),/close to 0 Hz/);
 const zero=trace();zero.freqHz.set([0,1,2,3]);assert.equal(T.lowpassTime(T.evenTrace(zero,0,0,true),false,50).dcSource,'file');zero.data[1]=.1;assert.throws(()=>T.lowpassTime(T.evenTrace(zero,0,0,true),false,50),/DC must be real/);
 const t=T.evenTrace(trace(),0,0,true);assert.throws(()=>T.lowpassTime(t,true,0),/positive real/);assert.throws(()=>T.lowpassTime(t,true,50,'none',NaN),/DC/);assert.equal(T.lowpassTime(t,false,50).peeled,undefined);
 // More comes back than went in: the impedance ends there.
 const loud=T.lowpassTime(even(Array.from({length:200},(_,k)=>(k+1)*1e8),path(1e-9,1.2),true),true,50);assert.equal(loud.peeled.ohms.at(-1),null);assert.ok(loud.peeled.ohms[0]>0);
});
