const test=require('node:test');
const assert=require('node:assert/strict');
const {characterizeLine,slopePermittivity}=require('../../build/packages/analysis/line-sweep.js');
const C0=299792458,TAU=2*Math.PI;
/** S-parameters of lines from γ and Z at every frequency; `end` is added to both reflections, as a calibration leaves it behind. */
function network(freq,length,gamma,impedance,end=()=>[0,0]){
 const data=new Float64Array(freq.length*8),mul=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],div=(a,b)=>{const d=b[0]**2+b[1]**2;return [(a[0]*b[0]+a[1]*b[1])/d,(a[1]*b[0]-a[0]*b[1])/d]};
 freq.forEach((f,i)=>{const g=gamma(f),z=impedance(f),r=div([z[0]-50,z[1]],[z[0]+50,z[1]]),e=Math.exp(-g[0]*length),p=[e*Math.cos(g[1]*length),-e*Math.sin(g[1]*length)],r2=mul(r,r),p2=mul(p,p),k=mul(r2,p2),den=[1-k[0],-k[1]],s11=div(mul(r,[1-p2[0],-p2[1]]),den),s21=div(mul(p,[1-r2[0],-r2[1]]),den),q=end(f);
  data.set([s11[0]+q[0],s11[1]+q[1],...s21,...s21,s11[0]+q[0],s11[1]+q[1]],i*8)});
 return {ports:2,freqHz:Float64Array.from(freq),data,z0:[{re:50,im:0},{re:50,im:0}],waveDef:'power',mask:new Uint8Array(freq.length*4).fill(1),sourceId:'synthetic'};
}
const matched=(freq,length,velocity)=>network(freq,length,f=>[0,TAU*f/velocity],()=>[50,0]);
const median=v=>{const a=[...v].sort((x,y)=>x-y);return a[a.length>>1]};
test('sweep preserves grid, resolves wraps and answers at a half wave',()=>{
 const v=2e8,length=.04,freq=[1e9,2.5e9,3e9,6e9,9e9],input={longer:matched(freq,length,v),lengthM:length,calibratedEnds:true,permittivity:(C0/v)**2};
 const {rows,law}=characterizeLine(input);assert.deepEqual(rows.map(x=>x.frequencyHz),freq);
 rows.forEach((r,i)=>{assert.equal(r.status,'ok',r.diagnostic);assert.ok(Math.abs(r.gammaPerM.im-TAU*freq[i]/v)<1e-8);assert.ok(Math.abs(r.line.ohms.re-50)<1e-8);assert.ok(Math.abs(r.line.capacitance-1/(50*v))<1e-20)});
 assert.equal(rows[1].seenOhms,undefined);assert.ok(Math.abs(law.lossTangent)<1e-9&&law.misfit<1e-9);
 // Steps of more than half a turn need the permittivity; with a denser grid the phase itself tells.
 const dense=Array.from({length:91},(_,i)=>1e9+i*1e8),all=matched(dense,length,v);assert.ok(Math.abs(slopePermittivity(all,undefined,length)-(C0/v)**2)<1e-9);
 assert.ok(characterizeLine({...input,longer:all,permittivity:undefined}).rows.every(r=>r.status==='ok'&&Math.abs(r.effectivePermittivity-(C0/v)**2)<1e-9));
 assert.throws(()=>characterizeLine({...input,shorter:{network:matched([1e9],.01,v),lengthM:.01}}),/grid/);
 assert.throws(()=>characterizeLine({...input,lengthM:0}),/line length/);assert.throws(()=>characterizeLine({...input,shorter:{network:input.longer,lengthM:.05}}),/line length/);
 assert.throws(()=>characterizeLine({...input,longer:matched(dense,length,-v),permittivity:undefined}),/相位沒有隨頻率落後/);
 assert.equal(characterizeLine({...input,longer:matched([0,1e9],length,v)}).rows[0].diagnostic,'頻率 0 沒有波長');
 assert.ok(characterizeLine({...input,calibratedEnds:false}).rows.every(r=>!r.line&&!r.seenOhms));
});
test('a lossy dielectric and leftover reflections: the law of all frequencies beats each one alone',()=>{
 // Skin effect in series, a dielectric of constant loss angle in parallel; the truth is known at every frequency.
 const delta=.018,kappa=2*Math.atan(delta)/Math.PI,c1=115e-12,l0=300e-9,freq=Array.from({length:400},(_,i)=>1e8+i*5e7);
 const constants=f=>{const w=TAU*f,size=c1*(f/1e9)**-kappa,y=[w*size*Math.sin(kappa*Math.PI/2),w*size*Math.cos(kappa*Math.PI/2)],r=8*Math.sqrt(f/1e9),z=[r,w*l0+r];return {y,z}};
 const root=([a,b])=>{const m=Math.hypot(a,b),t=Math.atan2(b,a)/2;return [Math.sqrt(m)*Math.cos(t),Math.sqrt(m)*Math.sin(t)]},times=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],over=(a,b)=>{const d=b[0]**2+b[1]**2;return [(a[0]*b[0]+a[1]*b[1])/d,(a[1]*b[0]-a[0]*b[1])/d]};
 const gamma=f=>{const q=constants(f);return root(times(q.z,q.y))},ohms=f=>{const q=constants(f);return root(over(q.z,q.y))},far=(a,f)=>{const z=ohms(f);return Math.hypot(a.re-z[0],a.im-z[1])/Math.hypot(...z)};
 const clean=characterizeLine({longer:network(freq,.05,gamma,ohms),lengthM:.05,calibratedEnds:true});
 assert.ok(Math.abs(clean.law.lossTangent-delta)<1e-9);assert.ok(Math.abs(clean.law.capacitance-c1*Math.cos(kappa*Math.PI/2))<1e-20);
 for(const r of clean.rows){const q=constants(r.frequencyHz);assert.ok(far(r.line.ohms,r.frequencyHz)<1e-9);assert.ok(Math.abs(r.line.resistance/q.z[0]-1)<1e-6&&Math.abs(r.line.conductance/q.y[0]-1)<1e-6)}
 const end=f=>[.01*Math.cos(f*4e-10+1),-.01*Math.sin(f*4e-10+1)],real=characterizeLine({longer:network(freq,.05,gamma,ohms,end),lengthM:.05,calibratedEnds:true}).rows,all=median(real.map(r=>far(r.line.ohms,r.frequencyHz))),each=median(real.map(r=>far(r.seenOhms,r.frequencyHz)));
 assert.ok(all<.004&&all<each/3,`${all} ${each}`);assert.ok(Math.max(...real.map(r=>far(r.line.ohms,r.frequencyHz)))<.02);assert.ok(Math.max(...real.map(r=>far(r.seenOhms,r.frequencyHz)))>.1);
});
