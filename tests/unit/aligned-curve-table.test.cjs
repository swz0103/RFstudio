const {test}=require('node:test');const assert=require('node:assert/strict');

test('bounded trapezoidal integration clips edges and skips missing intervals',()=>{const {integrateCurve}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=integrateCurve([p(0,0),p(2,2),p(3,NaN),p(4,4),p(6,6)],1,5);assert.equal(q.integral,6);assert.equal(q.covered,2);assert.equal(q.coverage,.5);assert.equal(q.mean,3);});

test('interval statistics use exact continuous linear segment weights',()=>{const {intervalCurveStats}=require('../../build/packages/analysis/curve-operations.js');const q=intervalCurveStats([{x:0,y:0},{x:1,y:1},{x:3,y:3}],0,3);assert.ok(Math.abs(q.mean-1.5)<1e-12);assert.ok(Math.abs(q.rms-Math.sqrt(3))<1e-12);assert.ok(Math.abs(q.std-Math.sqrt(.75))<1e-12);assert.equal(q.min,0);assert.equal(q.max,3);assert.equal(q.coverage,1);});

test('threshold intervals interpolate crossings and do not bridge missing samples',()=>{const {thresholdIntervals}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=thresholdIntervals([p(0,0),p(2,2),p(3,NaN),p(4,2),p(6,0)],0,6,1,'above');assert.deepEqual(q.intervals,[{start:1,end:2,width:1},{start:4,end:5,width:1}]);assert.equal(q.covered,4);assert.equal(q.matched,2);assert.equal(q.fraction,.5);});

test('curve residual uses weighted RMS and refuses incomplete common coverage',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const a=[{x:0,y:0},{x:2,y:2}],b=[{x:0,y:0},{x:1,y:0},{x:2,y:0}];const q=curveResidualAnalysis(a,b,0,2,2);assert.ok(Math.abs(q.stats.rms-2/Math.sqrt(3))<1e-12);assert.equal(q.maxError,2);assert.equal(q.accepted,true);assert.equal(curveResidualAnalysis(a,b,-1,2,2).accepted,false);});

test('residual table includes interpolated requested interval endpoints',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const a=[{x:0,y:0},{x:2,y:2}],b=[{x:0,y:0},{x:2,y:0}];const q=curveResidualAnalysis(a,b,.5,1.5,2);assert.deepEqual(q.residual,[{x:.5,y:.5},{x:1.5,y:1.5}]);});

test('residual compliance counts equality as passing and interpolates violation widths',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y}),a=[p(0,1),p(1,1),p(2,3),p(3,-3),p(4,-1),p(5,-1)],b=[p(0,0),p(5,0)];const q=curveResidualAnalysis(a,b,0,5,1);assert.ok(Math.abs(q.violatedWidth-8/3)<1e-12);assert.ok(Math.abs(q.compliantWidth-7/3)<1e-12);assert.equal(q.worst.x,2);assert.equal(q.accepted,false);const equal=curveResidualAnalysis(b,b,0,5,0);assert.equal(equal.compliantFraction,1);assert.equal(equal.violatedWidth,0);assert.equal(equal.accepted,true);});

test('relative dB peak bandwidth interpolates both crossings, calculates Q, and refuses truncated edges',()=>{const {peakRelativeBandwidth}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y}),data=[p(1,-6),p(2,0),p(4,-6)];const q=peakRelativeBandwidth(data,1,4,3);assert.equal(q.level,-3);assert.equal(q.bands.length,1);assert.deepEqual(q.bands[0],{start:1.5,end:3,width:1.5,center:2.25,leftBounded:true,rightBounded:true,complete:true,containsPeak:true,q:1.5});const cut=peakRelativeBandwidth(data,2,4,3);assert.equal(cut.bands[0].complete,false);assert.equal(cut.bands[0].q,null);const gap=peakRelativeBandwidth([p(1,-6),p(2,0),p(3,NaN),p(4,0),p(5,-6)],1,5,3);assert.equal(gap.completeCoverage,false);assert.equal(gap.bands.length,2);assert.ok(gap.bands.every(b=>!b.complete));});
test('relative bandwidth on public measured scikit-rf mismatched line agrees with direct segment oracle',()=>{const fs=require('node:fs'),path=require('node:path');const {parseTouchstone}=require('../../build/packages/parsers/touchstone');const {sampleScattering}=require('../../build/packages/rf-core/network-matrix');const {peakRelativeBandwidth}=require('../../build/packages/analysis/curve-operations.js');const n=parseTouchstone('mismatched line.s2p',fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl/mismatched line.s2p'),'utf8'));const pts=Array.from(n.freqHz,(x,i)=>{const s=sampleScattering(n,i).value[1][0];return {x:x/1e9,y:20*Math.log10(Math.hypot(s.re,s.im))}});const peak=Math.max(...pts.map(p=>p.y)),level=peak-3;let width=0;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],dx=b.x-a.x;if(a.y>=level&&b.y>=level)width+=dx;else if((a.y>=level)!==(b.y>=level)){const f=(level-a.y)/(b.y-a.y);width+=dx*(a.y>=level?f:1-f);}}const q=peakRelativeBandwidth(pts,pts[0].x,pts.at(-1).x,3);assert.ok(Math.abs(q.totalWidth-width)<1e-9);assert.equal(q.peak.y,peak);assert.equal(q.completeCoverage,true);});

test('electrical delay fit uses continuous nonuniform grid weights, refuses gaps and out-of-range data (logic only)',()=>{
 const {fitLinearPhaseDelay}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const points=[p(1,10),p(2,-26),p(2.1,-29.6),p(4,-98)];
 const q=fitLinearPhaseDelay(points,1.5,3.5);assert.ok(Math.abs(q.delayPs-100)<1e-10);assert.ok(q.rmsResidualDeg<1e-10);assert.equal(q.rows[0].x,1.5);assert.equal(q.rows.at(-1).x,3.5);
 assert.throws(()=>fitLinearPhaseDelay(points,0,3),/continuous|coverage/);assert.throws(()=>fitLinearPhaseDelay([p(1,10),p(2,NaN),p(3,10),p(4,20)],1,4),/continuous/);
});
test('electrical delay on public measured TRL mismatched line matches independent Gauss quadrature of original complex phase',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix'),{fitLinearPhaseDelay}=require('../../build/packages/analysis/curve-operations.js'),{unwrapDegrees}=require('../../build/packages/rf-core/phase');
 const n=parseTouchstone('mismatched line.s2p',fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl/mismatched line.s2p'),'utf8'));
 const f=Array.from(n.freqHz,x=>x/1e9),complex=Array.from(n.freqHz,(_,i)=>sampleScattering(n,i).value[1][0]),phase=unwrapDegrees(complex.map(z=>Math.atan2(z.im,z.re)*180/Math.PI));
 const i0=8,i1=f.length-9,lo=f[i0],hi=f[i1],mid=(lo+hi)/2,W=hi-lo,independent=[Math.atan2(complex[0].im,complex[0].re)*180/Math.PI];
 for(let i=1;i<f.length;i++){const a=complex[i-1],b=complex[i];independent.push(independent.at(-1)+Math.atan2(b.im*a.re-b.re*a.im,b.re*a.re+b.im*a.im)*180/Math.PI);}
 // Two-point Gauss-Legendre quadrature independently integrates phase and
 // x*phase exactly for every piecewise-linear segment.
 let sy=0,sxy=0,sxx=0;const quadrature=[];
 for(let i=i0+1;i<=i1;i++){const a=f[i-1],b=f[i],w=(b-a)/2;for(const g of [-1/Math.sqrt(3),1/Math.sqrt(3)]){const t=(g+1)/2,x=a+(b-a)*t-mid,y=independent[i-1]*(1-t)+independent[i]*t;sy+=w*y;sxy+=w*x*y;sxx+=w*x*x;quadrature.push([w,x,y]);}}
 const slope=sxy/sxx,center=sy/W,rms=Math.sqrt(quadrature.reduce((acc,[w,x,y])=>acc+w*(y-center-slope*x)**2,0)/W);
 const q=fitLinearPhaseDelay(f.map((x,i)=>({x,y:phase[i]})),lo,hi);assert.ok(Math.abs(q.delayPs+slope*1000/360)<1e-8);assert.ok(Math.abs(q.rmsResidualDeg-rms)<1e-8);
 assert.ok(q.maxResidualDeg>0&&q.rmsResidualDeg>0);
});

