const {test}=require('node:test');const assert=require('node:assert/strict');const {alignedCurveTable}=require('../../build/packages/analysis/curve-operations.js');
test('cross-source aligned table preserves union knots and invalid gaps',()=>{const p=(x,y)=>({x,y}),a=[p(0,0),p(2,2),p(4,4)],b=[p(1,10),p(2,NaN),p(3,30)];assert.deepEqual(alignedCurveTable(a,b,'X','Y').rows,[[1,1,10],[2,2,null],[3,3,30]]);assert.throws(()=>alignedCurveTable(a,[p(5,1)],'X','Y'),/No common/);});

test('exact alignment uses measured common knots only',()=>{const p=(x,y)=>({x,y}),a=[p(0,0),p(2,2),p(4,4)],b=[p(1,10),p(2,20),p(3,30)];assert.deepEqual(alignedCurveTable(a,b,'X','Y','exact').rows,[[2,2,20]]);});

test('bounded trapezoidal integration clips edges and skips missing intervals',()=>{const {integrateCurve}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=integrateCurve([p(0,0),p(2,2),p(3,NaN),p(4,4),p(6,6)],1,5);assert.equal(q.integral,6);assert.equal(q.covered,2);assert.equal(q.coverage,.5);assert.equal(q.mean,3);});

test('cumulative integral table preserves explicit gaps and final coverage',()=>{const {cumulativeIntegralTable}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=cumulativeIntegralTable([p(0,0),p(2,2),p(3,NaN),p(4,4),p(6,6)],1,5,'X','Y');assert.equal(q.integral,6);assert.equal(q.covered,2);assert.equal(q.missing,2);assert.deepEqual(q.rows.map(r=>r[2]),[1.5,null,null,4.5]);assert.deepEqual(q.rows.map(r=>r[3]),[1.5,null,null,6]);assert.equal(q.coverage,.5);});

test('integration retains subnormal constant ordinates over a wide interval',()=>{const {integrateCurve,cumulativeIntegralTable}=require('../../build/packages/analysis/curve-operations.js');const points=Object.freeze([Object.freeze({x:0,y:Number.MIN_VALUE}),Object.freeze({x:1e300,y:Number.MIN_VALUE})]);const expected=Number.MIN_VALUE*1e300;assert.equal(integrateCurve(points,0,1e300).integral,expected);assert.equal(cumulativeIntegralTable(points,0,1e300,'X','Y').integral,expected);});

test('interval statistics use exact continuous linear segment weights',()=>{const {intervalCurveStats}=require('../../build/packages/analysis/curve-operations.js');const q=intervalCurveStats([{x:0,y:0},{x:1,y:1},{x:3,y:3}],0,3);assert.ok(Math.abs(q.mean-1.5)<1e-12);assert.ok(Math.abs(q.rms-Math.sqrt(3))<1e-12);assert.ok(Math.abs(q.std-Math.sqrt(.75))<1e-12);assert.equal(q.min,0);assert.equal(q.max,3);assert.equal(q.coverage,1);});

test('threshold intervals interpolate crossings and do not bridge missing samples',()=>{const {thresholdIntervals}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=thresholdIntervals([p(0,0),p(2,2),p(3,NaN),p(4,2),p(6,0)],0,6,1,'above');assert.deepEqual(q.intervals,[{start:1,end:2,width:1},{start:4,end:5,width:1}]);assert.equal(q.covered,4);assert.equal(q.matched,2);assert.equal(q.fraction,.5);});

test('simultaneous limits intersect actual valid intervals on different grids',()=>{const {simultaneousThresholdIntervals}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=simultaneousThresholdIntervals([p(0,0),p(4,4)],[p(0,4),p(2,2),p(4,0)],0,4,{level:1,direction:'above'},{level:1,direction:'above'});assert.deepEqual(q.intervals,[{start:1,end:3,width:2}]);assert.equal(q.coverage,1);assert.equal(q.matched,2);});

test('curve residual uses weighted RMS and refuses incomplete common coverage',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const a=[{x:0,y:0},{x:2,y:2}],b=[{x:0,y:0},{x:1,y:0},{x:2,y:0}];const q=curveResidualAnalysis(a,b,0,2,2);assert.ok(Math.abs(q.stats.rms-2/Math.sqrt(3))<1e-12);assert.equal(q.maxError,2);assert.equal(q.accepted,true);assert.equal(curveResidualAnalysis(a,b,-1,2,2).accepted,false);});

test('residual table includes interpolated requested interval endpoints',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const a=[{x:0,y:0},{x:2,y:2}],b=[{x:0,y:0},{x:2,y:0}];const q=curveResidualAnalysis(a,b,.5,1.5,2);assert.deepEqual(q.residual,[{x:.5,y:.5},{x:1.5,y:1.5}]);});

test('residual compliance counts equality as passing and interpolates violation widths',()=>{const {curveResidualAnalysis}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y}),a=[p(0,1),p(1,1),p(2,3),p(3,-3),p(4,-1),p(5,-1)],b=[p(0,0),p(5,0)];const q=curveResidualAnalysis(a,b,0,5,1);assert.ok(Math.abs(q.violatedWidth-8/3)<1e-12);assert.ok(Math.abs(q.compliantWidth-7/3)<1e-12);assert.equal(q.worst.x,2);assert.equal(q.accepted,false);const equal=curveResidualAnalysis(b,b,0,5,0);assert.equal(equal.compliantFraction,1);assert.equal(equal.violatedWidth,0);assert.equal(equal.accepted,true);});

test('relative dB peak bandwidth interpolates both crossings, calculates Q, and refuses truncated edges',()=>{const {peakRelativeBandwidth}=require('../../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y}),data=[p(1,-6),p(2,0),p(4,-6)];const q=peakRelativeBandwidth(data,1,4,3);assert.equal(q.level,-3);assert.equal(q.bands.length,1);assert.deepEqual(q.bands[0],{start:1.5,end:3,width:1.5,center:2.25,leftBounded:true,rightBounded:true,complete:true,containsPeak:true,q:1.5});const cut=peakRelativeBandwidth(data,2,4,3);assert.equal(cut.bands[0].complete,false);assert.equal(cut.bands[0].q,null);const gap=peakRelativeBandwidth([p(1,-6),p(2,0),p(3,NaN),p(4,0),p(5,-6)],1,5,3);assert.equal(gap.completeCoverage,false);assert.equal(gap.bands.length,2);assert.ok(gap.bands.every(b=>!b.complete));});
test('relative bandwidth on public measured scikit-rf mismatched line agrees with direct segment oracle',()=>{const fs=require('node:fs'),path=require('node:path');const {parseTouchstone}=require('../../build/packages/parsers/touchstone');const {sampleScattering}=require('../../build/packages/rf-core/network-matrix');const {peakRelativeBandwidth}=require('../../build/packages/analysis/curve-operations.js');const n=parseTouchstone('mismatched line.s2p',fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl/mismatched line.s2p'),'utf8'));const pts=Array.from(n.freqHz,(x,i)=>{const s=sampleScattering(n,i).value[1][0];return {x:x/1e9,y:20*Math.log10(Math.hypot(s.re,s.im))}});const peak=Math.max(...pts.map(p=>p.y)),level=peak-3;let width=0;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],dx=b.x-a.x;if(a.y>=level&&b.y>=level)width+=dx;else if((a.y>=level)!==(b.y>=level)){const f=(level-a.y)/(b.y-a.y);width+=dx*(a.y>=level?f:1-f);}}const q=peakRelativeBandwidth(pts,pts[0].x,pts.at(-1).x,3);assert.ok(Math.abs(q.totalWidth-width)<1e-9);assert.equal(q.peak.y,peak);assert.equal(q.completeCoverage,true);});

test('variable specification mask solves crossings across unequal grids and refuses uncovered/inverted bounds',()=>{
 const {curveLimitMask}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const signal=[p(0,0),p(2,4),p(4,0)],lower=[p(0,-1),p(4,-1)],upper=[p(0,1),p(1,2),p(4,2)];
 const q=curveLimitMask(signal,lower,upper,0,4);assert.equal(q.accepted,false);assert.deepEqual(q.intervals,[{start:0,end:1,width:1},{start:3,end:4,width:1}]);assert.equal(q.violatedWidth,2);assert.equal(q.coverage,1);
 const pass=curveLimitMask([p(0,1),p(4,1)],lower,upper,0,4);assert.equal(pass.accepted,true);
 const gap=curveLimitMask([p(0,1),p(1,1),p(2,NaN),p(3,1),p(4,1)],lower,upper,0,4);assert.equal(gap.accepted,false);assert.equal(gap.unobservedWidth,2);assert.equal(gap.violatedWidth,0);
 const cut=curveLimitMask([p(1,1),p(4,1)],lower,upper,0,4);assert.equal(cut.accepted,false);assert.equal(cut.unobservedWidth,1);
 assert.throws(()=>curveLimitMask(signal,upper,lower,0,4),/crosses/);
});

test('mask classifies all disjoint violations and gaps, with worst signed margin and exact partial-band crossings',()=>{
 const {curveLimitMask}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const s=[p(0,-2),p(2,2),p(4,2),p(5,NaN),p(6,0),p(8,0)];
 const q=curveLimitMask(s,[p(0,-1),p(8,-1)],[p(0,1),p(8,1)],0,8);
 assert.deepEqual(q.spans,[{start:0,end:.5,width:.5,state:'below'},{start:.5,end:1.5,width:1,state:'pass'},{start:1.5,end:4,width:2.5,state:'above'},{start:4,end:6,width:2,state:'unobserved'},{start:6,end:8,width:2,state:'pass'}]);
 assert.equal(q.belowWidth,.5);assert.equal(q.aboveWidth,2.5);assert.equal(q.unobservedWidth,2);assert.equal(q.worst.margin,-1);assert.equal(q.worst.x,0);assert.equal(q.accepted,false);
 const none=curveLimitMask([p(10,0),p(11,0)],[p(0,-1),p(8,-1)],[p(0,1),p(8,1)],0,8);assert.equal(none.coverage,0);assert.equal(none.worst,null);assert.equal(none.accepted,false);
});

test('ensemble computes pointwise sample statistics with exact grid or bounded interpolation and explicit contributor counts',()=>{
 const {ensembleCurveStats}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const runs=[[p(0,1),p(1,2),p(2,3),p(3,NaN),p(4,4)],[p(0,2),p(2,4),p(4,6)],[p(0,3),p(2,5),p(4,7)]];
 const exact=ensembleCurveStats(runs,0,4,'exact');assert.equal(exact.rows[1].count,1);assert.equal(exact.rows[1].mean,null);assert.equal(exact.completeRows,3);
 const q=ensembleCurveStats(runs,0,4,'linear');assert.deepEqual(q.rows[1],{x:1,count:3,min:2,max:4,mean:3,std:1});assert.equal(q.rows[3].count,2);assert.equal(q.rows[3].mean,null);
 const partial=ensembleCurveStats(runs,0,4,'linear',2);assert.equal(partial.rows[3].count,2);assert.equal(partial.rows[3].mean,5.5);assert.ok(Math.abs(partial.rows[3].std-Math.sqrt(.5))<1e-12);
 const noExtrapolate=ensembleCurveStats(runs,0,6,'linear',2);assert.equal(noExtrapolate.rows.at(-1).count,0);assert.equal(noExtrapolate.rows.at(-1).max,null);
 assert.throws(()=>ensembleCurveStats(runs,0,4,'exact',1),/Invalid/);
});

test('repeatability gives peak-to-peak and refuses incomplete rows without extrapolation',()=>{
 const {ensembleRepeatability}=require('../../build/packages/analysis/curve-operations.js');
 const p=(x,y)=>({x,y}),a=[p(0,1),p(1,3),p(2,4)],b=[p(0,2),p(1,1),p(2,4)],c=[p(0,1.5),p(2,4)];
 const q=ensembleRepeatability([a,b,c],0,2,'exact',1);
 assert.deepEqual(q.rows.map(r=>[r.spread,r.state]),[[1,'pass'],[2,'unobserved'],[0,'pass']]);
 assert.equal(q.accepted,false);assert.equal(q.worst.x,0);
 const linear=ensembleRepeatability([a,b,c],0,2,'linear',1);
 assert.equal(linear.fail,1);assert.equal(linear.worst.x,1);assert.equal(linear.worst.spread,2);
 assert.equal(ensembleRepeatability([a,b],0,2,'exact',2).accepted,true);
});
test('repeatability on two actual publicly measured TRL line networks matches direct exact-grid spread',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
 const {sampleScattering}=require('../../build/packages/rf-core/network-matrix');
 const {ensembleRepeatability}=require('../../build/packages/analysis/curve-operations.js');
 const pts=['line.s2p','mismatched line.s2p'].map(name=>{
  const n=parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8'));
  return Array.from(n.freqHz,(x,i)=>{const s=sampleScattering(n,i).value[1][0];return {x,y:20*Math.log10(Math.hypot(s.re,s.im))}});
 });
 const a=new Map(pts[0].map(p=>[p.x,p.y])),b=new Map(pts[1].map(p=>[p.x,p.y]));
 const lo=Math.max(pts[0][0].x,pts[1][0].x),hi=Math.min(pts[0].at(-1).x,pts[1].at(-1).x),q=ensembleRepeatability(pts,lo,hi,'exact',1);
 const expected=[...a].filter(([x])=>x>=lo&&x<=hi&&b.has(x)).map(([x,y])=>Math.abs(y-b.get(x)));
 assert.ok(expected.length>10);assert.equal(q.pass+q.fail,expected.length);
 assert.ok(Math.abs(q.worst.spread-Math.max(...expected))<1e-10);
 assert.equal(q.fail,expected.filter(x=>x>1).length);
});

test('continuous ensemble tolerance solves both crossings without assuming endpoint failures imply failure throughout',()=>{
 const {ensembleRepeatabilityBandwidth}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const q=ensembleRepeatabilityBandwidth([[p(0,-2),p(4,2)],[p(0,2),p(4,-2)],[p(0,0),p(4,0)]],0,4,1);
 assert.deepEqual(q.spans,[{start:0,end:1.5,width:1.5,state:'fail'},{start:1.5,end:2.5,width:1,state:'pass'},{start:2.5,end:4,width:1.5,state:'fail'}]);
 assert.equal(q.worst.spread,4);assert.equal(q.passWidth,1);assert.equal(q.coverage,1);assert.equal(q.accepted,false);
 const gap=ensembleRepeatabilityBandwidth([[p(0,0),p(1,0),p(2,NaN),p(3,0),p(4,0)],[p(0,0),p(4,0)]],0,4,0);
 assert.equal(gap.unobservedWidth,2);assert.equal(gap.passWidth,2);assert.equal(gap.accepted,false);
 assert.equal(ensembleRepeatabilityBandwidth([[p(0,1),p(4,1)],[p(0,0),p(4,0)]],0,4,1).accepted,true);
});
test('continuous ensemble bandwidth on public measured TRL traces follows independent segment intersections',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix');
 const {ensembleRepeatabilityBandwidth}=require('../../build/packages/analysis/curve-operations.js');
 const pts=['line.s2p','mismatched line.s2p'].map(name=>{const n=parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8'));return Array.from(n.freqHz,(x,i)=>{const v=sampleScattering(n,i).value[1][0];return {x:x/1e9,y:20*Math.log10(Math.hypot(v.re,v.im))}});});
 assert.deepEqual(pts[0].map(p=>p.x),pts[1].map(p=>p.x));const tolerance=.5,a=pts[0],b=pts[1];let pass=0;
 for(let i=1;i<a.length;i++){const d0=a[i-1].y-b[i-1].y,d1=a[i].y-b[i].y,dx=a[i].x-a[i-1].x;if(d0===d1){if(Math.abs(d0)<=tolerance)pass+=dx;continue;}
  const t=[(-tolerance-d0)/(d1-d0),(tolerance-d0)/(d1-d0)].sort((x,y)=>x-y);pass+=Math.max(0,Math.min(1,t[1])-Math.max(0,t[0]))*dx;}
 const q=ensembleRepeatabilityBandwidth(pts,a[0].x,a.at(-1).x,tolerance);
 assert.ok(Math.abs(q.passWidth-pass)<1e-9);assert.equal(q.unobservedWidth,0);assert.ok(Math.abs(q.passWidth+q.failWidth-(a.at(-1).x-a[0].x))<1e-9);
});

test('filter band compliance distinguishes failure, incomplete and equality at limits (logic only)',()=>{
 const {filterBandCompliance}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const pts=[p(0,-30),p(1,-20),p(2,-2),p(3,-1),p(4,-2),p(5,-20),p(6,-30)],lim={minimumPassDb:-2,maximumRippleDb:1,maximumStopDb:-20},pass={start:2,end:4},stops=[{start:0,end:1},{start:5,end:6}];
 const q=filterBandCompliance(pts,pass,stops,lim);assert.equal(q.verdict,'PASS');assert.equal(q.bands[0].rippleDb,1);assert.equal(q.bands[1].violatedWidth,0);
 assert.equal(filterBandCompliance(pts,pass,stops,{...lim,maximumRippleDb:.5}).verdict,'FAIL');
 assert.equal(filterBandCompliance(pts,pass,[{start:-1,end:1}],lim).verdict,'INCOMPLETE');
 assert.equal(filterBandCompliance(pts,pass,[{start:10,end:12}],lim).bands[1].minDb,null);
 const gap=pts.map(v=>v.x===3?p(3,NaN):v);assert.equal(filterBandCompliance(gap,pass,stops,lim).verdict,'INCOMPLETE');
 assert.throws(()=>filterBandCompliance(pts,pass,[{start:3,end:5}],lim),/overlap/);
 const clipped=filterBandCompliance(pts,pass,[{start:0,end:1.5}],lim);assert.equal(clipped.verdict,'FAIL');assert.ok(Math.abs(clipped.bands[1].violatedWidth-.5)<1e-12);
});
test('multi-band extrema and limit crossings agree with independent calculation on public measured mismatched line S21 (not a filter qualification)',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix'),{filterBandCompliance}=require('../../build/packages/analysis/curve-operations.js');
 const n=parseTouchstone('mismatched line.s2p',fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl/mismatched line.s2p'),'utf8'));
 const points=Array.from(n.freqHz,(x,i)=>{const s=sampleScattering(n,i).value[1][0];return {x:x/1e9,y:20*Math.log10(Math.hypot(s.re,s.im))}}),N=points.length,idx=[0,Math.floor(N/4),Math.floor(N/3),Math.floor(2*N/3),Math.floor(3*N/4),N-1],ranges=[[idx[2],idx[3]],[idx[0],idx[1]],[idx[4],idx[5]]],band=([i,j])=>({start:points[i].x,end:points[j].x}),lims={minimumPassDb:-1,maximumRippleDb:1,maximumStopDb:-2};
 const q=filterBandCompliance(points,band(ranges[0]),ranges.slice(1).map(band),lims);
 for(const [k,[i,j]] of ranges.entries()){const arr=points.slice(i,j+1),y=arr.map(p=>p.y),b=q.bands[k],level=k===0?lims.minimumPassDb:lims.maximumStopDb;assert.equal(b.minDb,Math.min(...y));assert.equal(b.maxDb,Math.max(...y));assert.equal(b.coverage,1);let expected=0;
  for(let m=1;m<arr.length;m++){const a=arr[m-1],z=arr[m],v=k===0?level-a.y:a.y-level,w=k===0?level-z.y:z.y-level,dx=z.x-a.x;if(v>0&&w>0)expected+=dx;else if((v>0)!==(w>0))expected+=dx*Math.max(v,w)/Math.abs(v-w);}
  assert.ok(Math.abs(expected-b.violatedWidth)<1e-9);assert.ok(b.violatedWidth>0&&b.violatedWidth<b.end-b.start);}
});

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

test('phase matching solves circular turning points rather than joining wrapped endpoints (logic only)',()=>{
 const {phaseMatchCompliance}=require('../../build/packages/analysis/curve-operations.js'),p=(x,y)=>({x,y});
 const a=[p(1,170),p(3,190)],b=[p(1,0),p(3,0)],q=phaseMatchCompliance(a,b,1,3,175);assert.equal(q.maxErrorDeg,180);assert.equal(q.verdict,'FAIL');assert.deepEqual(q.violations,[{start:1.5,end:2.5,width:1}]);assert.deepEqual(q.error,[p(1,170),p(2,180),p(3,170)]);
 const turn=phaseMatchCompliance([p(1,350),p(3,370)],b,1,3,5);assert.deepEqual(turn.violations,[{start:1,end:1.5,width:.5},{start:2.5,end:3,width:.5}]);assert.equal(turn.maxErrorDeg,10);
 const gap=phaseMatchCompliance([p(1,0),p(2,0),p(3,NaN),p(4,0),p(5,0)],[p(1,0),p(5,0)],1,5,2);assert.equal(gap.verdict,'INCOMPLETE');assert.equal(gap.coverage,.5);
 assert.equal(phaseMatchCompliance([p(1,360),p(3,360)],b,1,3,0).verdict,'PASS');
});
test('public measured W-band line S21 phase match agrees with independent quadrature and wrapped complex difference at original knots',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix'),{unwrapDegrees}=require('../../build/packages/rf-core/phase'),{phaseMatchCompliance}=require('../../build/packages/analysis/curve-operations.js');
 const read=name=>{const n=parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8'));return {f:Array.from(n.freqHz,x=>x/1e9),z:Array.from(n.freqHz,(_,i)=>sampleScattering(n,i).value[1][0])};};
 const a=read('line.s2p'),b=read('mismatched line.s2p');assert.deepEqual(a.f,b.f);const phase=n=>unwrapDegrees(n.z.map(z=>Math.atan2(z.im,z.re)*180/Math.PI)),pa=phase(a),pb=phase(b),points=(n,y)=>n.f.map((x,i)=>({x,y:y[i]}));
 const lo=a.f[0],hi=a.f.at(-1),limit=30,q=phaseMatchCompliance(points(a,pa),points(b,pb),lo,hi,limit),byX=new Map(q.error.map(p=>[p.x,p.y]));
 for(let i=0;i<a.f.length;i++){const x=a.z[i],y=b.z[i],expected=Math.abs(Math.atan2(x.im*y.re-x.re*y.im,x.re*y.re+x.im*y.im)*180/Math.PI);assert.ok(Math.abs(byX.get(a.f[i])-expected)<1e-8);}
 // Independent midpoint numerical integration with dense substeps verifies
 // violating bandwidth and RMS, not an assertion of physical filter specs.
 let width=0,sum=0;for(let i=1;i<a.f.length;i++){const step=(a.f[i]-a.f[i-1])/300;for(let k=0;k<300;k++){const t=(k+.5)/300,rad=((pa[i-1]-pb[i-1])*(1-t)+(pa[i]-pb[i])*t)*Math.PI/180,e=Math.abs(Math.atan2(Math.sin(rad),Math.cos(rad))*180/Math.PI);if(e>limit)width+=step;sum+=step*e*e;}}
 assert.ok(Math.abs(q.violatedWidth-width)<.01);assert.ok(Math.abs(q.rmsErrorDeg-Math.sqrt(sum/(hi-lo)))<.001);assert.equal(q.complete,true);
});

test('frequency weighted power average of public measured W-band line matches independent numerical integration',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix'),{bandPowerAverage}=require('../../build/packages/analysis/curve-operations.js');
 const name='line.s2p',n=parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8'));
 const p=Array.from(n.freqHz,(x,i)=>{const z=sampleScattering(n,i).value[1][0];return {x:x/1e9,y:20*Math.log10(Math.hypot(z.re,z.im))};});
 const lo=80,hi=100,q=bandPowerAverage(p,lo,hi);let power=0;
 for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x)continue;const step=(y-x)/500;for(let j=0;j<500;j++){const t=(x+(j+.5)*step-a.x)/(b.x-a.x);power+=step*10**(((1-t)*a.y+t*b.y)/10);}}
 assert.equal(q.complete,true);assert.equal(q.coverage,1);assert.ok(Math.abs(q.linearPowerRatio-power/(hi-lo))<1e-8);
 assert.ok(Math.abs(q.averageDb-10*Math.log10(power/(hi-lo)))<1e-7);
 console.log('Measured S21 band power ratio',q.linearPowerRatio,'dB',q.averageDb);
 const gap=bandPowerAverage([{x:1,y:0},{x:2,y:0},{x:3,y:NaN},{x:4,y:-10},{x:5,y:-10}],1,5);assert.equal(gap.complete,false);assert.equal(gap.coverage,.5);assert.ok(Math.abs(gap.linearPowerRatio-.55)<1e-12);
});

test('complex match compares measured W-band line S21 against independently computed complex, amplitude and phase differences',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix'),{complexMatchComparison}=require('../../build/packages/analysis/complex-comparison');
 const read=name=>({...parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8')),sourceId:name});
 const a=read('line.s2p'),b=read('mismatched line.s2p'),q=complexMatchComparison(a,b,1,0,80e9,100e9,{complex:.2,amplitudeDb:1,phaseDeg:30});let max=0,mean=0,amp=0,phase=0,count=0;
 for(let i=0;i<a.freqHz.length;i++){const f=a.freqHz[i];if(f<80e9||f>100e9)continue;const x=sampleScattering(a,i).value[1][0],y=sampleScattering(b,i).value[1][0],d=Math.hypot(x.re-y.re,x.im-y.im),ap=10*Math.log10((x.re*x.re+x.im*x.im)/(y.re*y.re+y.im*y.im)),ph=Math.atan2(x.im*y.re-x.re*y.im,x.re*y.re+x.im*y.im)*180/Math.PI;
  const r=q.rows[count++];assert.equal(r.frequencyHz,f);assert.ok(Math.abs(r.complexDelta-d)<1e-12&&Math.abs(r.amplitudeDeltaDb-ap)<1e-10&&Math.abs(r.phaseDeltaDeg-ph)<1e-10);max=Math.max(max,d);amp=Math.max(amp,Math.abs(ap));phase=Math.max(phase,Math.abs(ph));mean+=d*d;
 }
 assert.equal(q.complete,true);assert.equal(q.valid,count);assert.equal(q.verdict,'FAIL');assert.ok(Math.abs(q.maxComplex-max)<1e-12&&Math.abs(q.maxAmplitudeDb-amp)<1e-10&&Math.abs(q.maxPhaseDeg-phase)<1e-10&&Math.abs(q.rmsComplex-Math.sqrt(mean/count))<1e-12);
 const sparse={...b,freqHz:b.freqHz.slice(1),data:b.data.slice(8),mask:b.mask.slice(4)};
 const missing=complexMatchComparison(a,sparse,1,0,a.freqHz[0],a.freqHz.at(-1),{complex:10,amplitudeDb:100,phaseDeg:180});assert.equal(missing.verdict,'INCOMPLETE');assert.equal(missing.rows[0].status,'missing');
 console.log('Measured complex match',JSON.stringify({points:q.valid,max:q.maxComplex,rms:q.rmsComplex,amplitudeDb:q.maxAmplitudeDb,phaseDeg:q.maxPhaseDeg,passed:q.passed}));
});

 test('band power segment dB remains finite across extreme dynamic range',()=>{
 const {bandPowerAverage}=require('../../build/packages/analysis/curve-operations.js');
 const q=bandPowerAverage([{x:0,y:0},{x:1,y:0},{x:2,y:NaN},{x:3,y:-4000},{x:4,y:-4000}],0,4);
 assert.equal(q.rows[1].meanDb,-4000);assert.equal(q.coverage,.5);assert.ok(Math.abs(q.averageDb-10*Math.log10(.5))<1e-12);
 });

test('full measured two-port complex matrix comparison retains every channel and exposes incomplete knots',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone'),{complexMatrixMatchComparison}=require('../../build/packages/analysis/complex-comparison'),{sampleScattering}=require('../../build/packages/rf-core/network-matrix');
 const read=name=>({...parseTouchstone(name,fs.readFileSync(path.join(__dirname,'../fixtures/public-skrf-trl',name),'utf8')),sourceId:name});
 const a=read('line.s2p'),b=read('mismatched line.s2p'),limits={complex:.2,amplitudeDb:1,phaseDeg:30},q=complexMatrixMatchComparison(a,b,80e9,100e9,limits);
 assert.equal(q.elements,4);assert.equal(q.complete,true);assert.equal(q.verdict,'FAIL');assert.equal(q.total,4*q.knots.length);assert.equal(q.coverage,1);
 let j=0,fail=0,max=0;
 for(let i=0;i<a.freqHz.length;i++){const f=a.freqHz[i];if(f<80e9||f>100e9)continue;const x=sampleScattering(a,i).value,y=sampleScattering(b,i).value;let worst=0;
  for(let r=0;r<2;r++)for(let c=0;c<2;c++){const u=x[r][c],v=y[r][c],delta=Math.hypot(u.re-v.re,u.im-v.im),amp=10*Math.log10((u.re*u.re+u.im*u.im)/(v.re*v.re+v.im*v.im)),phase=Math.atan2(u.im*v.re-u.re*v.im,u.re*v.re+u.im*v.im)*180/Math.PI;
   const actual=q.comparisons[r*2+c].rows[j];assert.equal(actual.frequencyHz,f);assert.ok(Math.abs(actual.complexDelta-delta)<1e-12);assert.ok(Math.abs(actual.amplitudeDeltaDb-amp)<1e-10);assert.ok(Math.abs(actual.phaseDeltaDeg-phase)<1e-10);
   if(delta>limits.complex||Math.abs(amp)>limits.amplitudeDb||Math.abs(phase)>limits.phaseDeg)fail++;worst=Math.max(worst,delta);
  }assert.ok(Math.abs(q.knots[j++].maxComplex-worst)<1e-12);max=Math.max(max,worst);
 }assert.equal(q.failed,fail);assert.equal(q.knots.length,j);
 const k=a.freqHz.findIndex(f=>f>=80e9),mask=b.mask.slice();mask[k*4]=0;
 const partial=complexMatrixMatchComparison(a,{...b,mask},80e9,100e9,limits);assert.equal(partial.verdict,'INCOMPLETE');assert.equal(partial.knots[0].maxComplex,null);assert.equal(partial.knots[0].valid,3);assert.equal(partial.total-partial.valid,1);assert.ok(partial.failed>0);
 console.log('Measured full matrix',JSON.stringify({points:j,elements:q.elements,observations:q.total,failed:fail,maxComplex:max}));
});
