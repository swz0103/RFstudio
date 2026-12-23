const assert=require('node:assert/strict');const {test}=require('node:test');
const {worksheetSpectrum}=require('../../build/packages/app/worksheet-spectrum.js');
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b);
test('SciPy documented odd-length FFT example matches real and imaginary coefficients',()=>{
 const t={columns:['s','V'],rows:[1,2,1,-1,1.5].map((v,i)=>[i,v])},q=worksheetSpectrum(t,0,1,'rectangular');
 const expected=[[4.5,0],[2.08155948,-1.65109876],[-1.83155948,1.60822041]];
 assert.equal(q.rows.length,3);q.rows.forEach((r,i)=>{near(r[1],expected[i][0]);near(r[2],expected[i][1]);near(r[0],i/5);});
 near(q.rows[0][3],.9);near(q.rows[2][3],2*Math.hypot(...expected[2])/5);
});
test('NIST Misra1a observed volumes in record order agree with independently computed scipy.fft.rfft',()=>{
 // This is a transform comparison of observed values indexed by record;
 // NOT a physical time-domain spectrum of the pressure-volume experiment.
 const ys=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78];
 const expected=[[606.77,0],[-27.669281887855682,166.28349768185166],[-32.230655968558125,85.54380894257363],[-36.15922400582099,51.668352086409676],[-39.419388975940535,29.90325460887015],[-39.29149410632331,17.41024242692891],[-39.61995505550134,5.780671707816495],[-37.01000000000005,0]];
 const t={columns:['record','volume'],rows:ys.map((v,i)=>[i,v])},before=JSON.stringify(t),q=worksheetSpectrum(t,0,1,'rectangular');
 assert.equal(q.rows.length,8);q.rows.forEach((r,i)=>{near(r[1],expected[i][0],1e-10);near(r[2],expected[i][1],1e-10);});
 near(q.rows[7][3],37.01/14);assert.equal(JSON.stringify(t),before);
});
test('radix-2 and Hann amplitude normalization, invalid grid refusal (software boundary only)',()=>{
 const t={columns:['s','V'],rows:Array.from({length:8},(_,i)=>[i/8,2+Math.cos(2*Math.PI*i/8)])};
 const q=worksheetSpectrum(t,0,1,'rectangular',true);near(q.rows[1][3],1);near(q.rows[0][3],0);
 const h=worksheetSpectrum(t,0,1,'hann',true);near(h.coherentGain,.5);near(h.rows[1][3],1);
 assert.throws(()=>worksheetSpectrum({...t,rows:[[0,1],[1,2],[3,4]]},0,1,'rectangular'),/等間距/);
 assert.throws(()=>worksheetSpectrum({...t,rows:[[0,1],[1,null]]},0,1,'rectangular'),/缺漏/);
});

test('SciPy periodogram of NIST observed volume records, periodic Hann and constant detrending',()=>{
 const ys=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78];
 const expected=[36.4566267,1465.58167,52.3013494,3.50256112,2.32025036,.0227093284,1.02009305,.324374542];
 const q=worksheetSpectrum({columns:['record','volume'],rows:ys.map((v,i)=>[i,v])},0,1,'hann',true);
 q.rows.forEach((r,i)=>near(r[5],expected[i],Math.max(1e-8,expected[i]*1e-7)));
 near(q.enbw,1.5/14);assert.equal(q.missing,0);
});

test('Welch agrees with scipy.signal.welch on NIST Misra1a observed records',()=>{
 const {worksheetWelch}=require('../../build/packages/app/worksheet-spectrum.js');
 const y=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78],t={columns:['record','volume'],rows:y.map((v,i)=>[i,v])};
 const expected=[23.999794444444557,125.88381111111117,5.130748148148139,.2242129629629622],q=worksheetWelch(t,0,1,'hann',true,6,3);assert.equal(q.segments,3);assert.equal(q.unusedTail,2);q.rows.forEach((r,i)=>{near(r[0],i/6,1e-12);near(r[1],expected[i],1e-10);});
 const rect=worksheetWelch(t,0,1,'rectangular',true,6,3);rect.rows.forEach((r,i)=>near(r[1],[0,321.405,111.53131111111111,41.31613333333334][i],1e-10));assert.throws(()=>worksheetWelch(t,0,1,'hann',true,6,6));
});

test('peak prominence and interpolated widths match documented SciPy peak_widths example',()=>{const {worksheetPeaks}=require('../../build/packages/app/worksheet-spectrum.js');const t={columns:['x','y'],rows:[0,1,0,3,1,0,2,0].map((v,i)=>[i,v])};const q=worksheetPeaks(t,0,1,1.5);assert.equal(q.rows.length,2);assert.deepEqual(q.rows.map(r=>r.slice(0,3)),[[3,3,3],[6,2,2]]);near(q.rows[0][3],1.25);near(q.rows[1][3],1);assert.throws(()=>worksheetPeaks({...t,rows:[[0,1],[1,null],[2,1]]},0,1),/完整/);});

test('local quadratic smoothing reproduces quadratics including unequal X and boundaries',()=>{const {worksheetSmooth}=require('../../build/packages/app/worksheet-spectrum.js');const t={columns:['x','y'],rows:[0,1,1.5,3,7,9,10].map(x=>[x,2+3*x-0.1*x*x])},q=worksheetSmooth(t,0,1,5);for(const r of q.rows){assert.ok(Math.abs(r[1]-r[2])<1e-10);}assert.equal(q.rows.length,t.rows.length);assert.throws(()=>worksheetSmooth(t,0,1,4));});

test('local polynomial first and second derivatives preserve physical X scale and boundary alignment',()=>{const {worksheetSmooth}=require('../../build/packages/app/worksheet-spectrum.js');const t={columns:['s','V'],rows:[0,1,1.5,3,7,9,10].map(x=>[x,2+3*x-.1*x*x])},q=worksheetSmooth(t,0,1,5);assert.equal(q.columns.length,6);for(const r of q.rows){near(r[4],3-.2*r[0],1e-10);near(r[5],-.2,1e-10);}assert.equal(q.rows.length,t.rows.length);});

test('local polynomial smooth and derivatives match SciPy savgol_filter on observed NIST Misra1a volumes in record order',()=>{const {worksheetSmooth}=require('../../build/packages/app/worksheet-spectrum.js');const y=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78],q=worksheetSmooth({columns:['record','volume'],rows:y.map((v,i)=>[i,v])},0,1,5);const ref=[[10.288571428571421,14.08371428571428,18.567428571428557,23.647999999999982,29.68028571428569,35.06771428571426,39.97799999999997,45.160285714285685,50.23628571428568,55.52657142857139,60.45371428571424,67.31628571428567,74.4211428571428,82.15171428571418],[3.450857142857145,4.139428571428573,4.8280000000000065,5.257000000000007,5.541000000000009,5.21900000000001,5.194000000000011,5.048000000000011,5.2210000000000125,5.341000000000015,6.077000000000018,6.792000000000018,7.417714285714256,8.043428571428533],[.6885714285714273,.6885714285714273,.6885714285714224,.6299999999999919,-.3442857142857214,-.35571428571429564,.09999999999998899,.005714285714267575,.09571428571427099,.08142857142855675,1.2842857142856907,.6257142857142561,.6257142857142767,.6257142857142767]];q.rows.forEach((r,i)=>[2,4,5].forEach((k,j)=>near(r[k],ref[j][i],1e-10)));});


test('bias-corrected median Welch matches independent SciPy on NIST Misra1a records',()=>{
 const {worksheetWelch}=require('../../build/packages/app/worksheet-spectrum.js');
 const y=[10.07, 14.73, 17.94, 23.93, 29.61, 35.18, 40.02, 44.82, 50.76, 55.05, 61.01, 66.4, 75.47, 81.78],t={columns:['record','volume'],rows:y.map((v,i)=>[i,v])};
 {const q=worksheetWelch(t,0,1,'hann',true,6,3,'median');assert.equal(q.segments,3);assert.equal(q.average,'median');const expected=[31.23240333333356, 150.3357266666668, 4.830726666666662, 0.29601333333333646];q.rows.forEach((r,i)=>{near(r[0],i/6,1e-12);near(r[1],expected[i],1e-10);});}
 {const q=worksheetWelch(t,0,1,'hann',true,5,2,'median');assert.equal(q.segments,4);assert.equal(q.average,'median');const expected=[28.743590136952044, 89.28467930220451, 3.9805496487425938];q.rows.forEach((r,i)=>{near(r[0],i/5,1e-12);near(r[1],expected[i],1e-10);});}
 {const q=worksheetWelch(t,0,1,'hann',true,14,0,'median');assert.equal(q.segments,1);assert.equal(q.average,'median');const expected=[36.45662667569621, 1465.5816674493362, 52.30134936864055, 3.5025611176095848, 2.3202503620592076, 0.022709328406672495, 1.020093053830821, 0.324374542463668];q.rows.forEach((r,i)=>{near(r[0],i/14,1e-12);near(r[1],expected[i],1e-10);});}
 {const q=worksheetWelch(t,0,1,'hann',true,4,2,'median');assert.equal(q.segments,6);assert.equal(q.average,'median');const expected=[23.799542553191557, 64.06840957446813, 0.32419148936170067];q.rows.forEach((r,i)=>{near(r[0],i/4,1e-12);near(r[1],expected[i],1e-10);});}
 assert.throws(()=>worksheetWelch(t,0,1,'hann',true,6,3,'invalid'),/平均方式/);
});

test('Welch validates unused tail without transforming it (software boundary)',()=>{
 const {worksheetWelch}=require('../../build/packages/app/worksheet-spectrum.js');
 const t={columns:['s','V'],rows:[[0,1],[1,2],[2,1],[3,2],[4,1e200]]};
 const q=worksheetWelch(t,0,1,'rectangular',false,2,0,'median');
 assert.equal(q.unusedTail,1);assert.equal(q.segments,2);near(q.rows[0][1],4.5);near(q.rows[1][1],.5);
 assert.throws(()=>worksheetWelch({...t,rows:[...t.rows.slice(0,4),[4,null]]},0,1,'rectangular',false,2,0),/缺漏/);
});


test('multi-column Welch returns one aligned grid and distinct PSD channels atomically',()=>{
 const {worksheetWelch,worksheetWelchMany}=require('../../build/packages/app/worksheet-spectrum.js');
 const observed=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78];
 // Reuse the public measured series to test column orchestration, not a new physical accuracy claim.
 const t={columns:['record','volume','volume'],rows:observed.map((v,i)=>[i,v,v])},q=worksheetWelchMany(t,0,[2,1],'hann',true,6,3,'median'),single=worksheetWelch(t,0,1,'hann',true,6,3,'median');
 assert.deepEqual(q.channelColumns,[2,1]);assert.notEqual(q.columns[1],q.columns[2]);
 q.rows.forEach((r,i)=>assert.deepEqual(r,[single.rows[i][0],single.rows[i][1],single.rows[i][1]]));
 assert.throws(()=>worksheetWelchMany(t,0,[1,1],'hann',true,6,3),/不同/);
 assert.throws(()=>worksheetWelchMany({...t,rows:t.rows.map((r,i)=>i===2?[r[0],r[1],null]:r)},0,[1,2],'hann',true,6,3),/缺漏/);
});

test('cross spectral density and coherence match independent SciPy on measured W-band SnP record pairs',()=>{
 const {worksheetCrossSpectrum}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map((l,i)=>{const v=l.trim().split(/\s+/).map(Number);return [i,v[1],v[3]];});
 const t={columns:['record','Re S11','Re S21'],rows};for(const c of ref.cases){const q=worksheetCrossSpectrum(t,0,1,2,c.window,true,c.length,c.overlap);assert.equal(q.rows.length,c.rows.length);q.rows.forEach((r,i)=>{if(i===0&&c.window==='rectangular'){assert.deepEqual(r,[0,0,0,0,0,null,null]);return;}c.rows[i].forEach((v,k)=>near(r[k],v,Math.max(1e-11,Math.abs(v)*1e-9)));});assert.equal(q.missing,c.window==='rectangular'?1:0);}
 // Zero power is undefined coherence, never 0 or 1; software contract only.
 const zero={...t,rows:rows.map(r=>[r[0],0,r[2]])},q=worksheetCrossSpectrum(zero,0,1,2,'hann',true,32,16);
 assert.equal(q.missing,q.rows.length);assert.ok(q.rows.every(r=>r[5]===null&&r[6]===null));
 assert.throws(()=>worksheetCrossSpectrum(t,0,1,2,'hann',true,128,0),/兩個/);
 assert.throws(()=>worksheetCrossSpectrum(t,0,1,1,'hann',true,32,16),/不同/);
});

test('H1/H2 spectral estimates match independent SciPy Welch/CSD of measured W-band record pairs',()=>{
 const {worksheetTransferEstimate}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map((l,i)=>{const v=l.trim().split(/\s+/).map(Number);return [i,v[1],v[3]];});
 const t={columns:['record','Re S11','Re S21'],rows};
 for(const c of ref.cases){const q=worksheetTransferEstimate(t,0,1,2,c.window,true,c.length,c.overlap);
  assert.equal(q.columns.length,10);assert.equal(q.rows.length,c.transferRows.length);
  q.rows.forEach((r,i)=>c.transferRows[i].forEach((v,k)=>{if(v===null)assert.equal(r[k],null);else if(k===5||k===9){const d=(r[k]-v)*Math.PI/180;near(Math.atan2(Math.sin(d),Math.cos(d)),0,1e-8);}else near(r[k],v,Math.max(1e-10,Math.abs(v)*1e-8));}));
  assert.equal(q.missing,c.window==='rectangular'?1:0);
 }
 // Undefined and zero estimates remain distinguishable (software contract).
 const noA={...t,rows:rows.map(r=>[r[0],0,r[2]])},qa=worksheetTransferEstimate(noA,0,1,2,'hann',true,32,16);
 assert.ok(qa.rows.every(r=>r.slice(1).every(v=>v===null)));
 const noB={...t,rows:rows.map(r=>[r[0],r[1],0])},qb=worksheetTransferEstimate(noB,0,1,2,'hann',true,32,16);
 assert.ok(qb.rows.every(r=>r[1]===null&&r[2]===0&&r[3]===0&&r.slice(4).every(v=>v===null)));
});

test('linear signed-lag correlation matches independent SciPy direct correlation of measured W-band pairs',()=>{
 const {worksheetCrossCorrelation}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map((l,i)=>{const v=l.trim().split(/\s+/).map(Number);return [i,v[1],v[3]];});
 const t={columns:['record','Re S11','Re S21'],rows},before=JSON.stringify(t);
 for(const c of ref.correlationCases){const q=worksheetCrossCorrelation(t,0,1,2,c.demean,c.maxLag);assert.equal(q.rows.length,c.rows.length);q.rows.forEach((r,i)=>c.rows[i].forEach((v,k)=>near(r[k],v,Math.max(1e-10,Math.abs(v)*1e-9))));assert.equal(q.missing,0);}
 assert.equal(JSON.stringify(t),before);
 const q=worksheetCrossCorrelation({...t,rows:rows.map(r=>[r[0],1,r[2]])},0,1,2,true,32);
 assert.ok(q.rows.every(r=>r[3]===0&&r[4]===null));assert.equal(q.missing,65);
 assert.throws(()=>worksheetCrossCorrelation(t,0,1,2,true,128),/最大延遲/);
 assert.throws(()=>worksheetCrossCorrelation(t,0,1,1,true,32),/不同/);
});

test('multi-column full-record FFT matches independent SciPy complex rfft and periodogram on measured W-band pairs',()=>{
 const {worksheetSpectrumMany}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map((l,i)=>{const v=l.trim().split(/\s+/).map(Number);return [i,v[1],v[3]];});
 for(const c of ref.fftCases){const t={columns:['record','Re S11','Re S21'],rows:rows.slice(0,c.count)},before=JSON.stringify(t),q=worksheetSpectrumMany(t,0,[1,2],c.window,c.demean);
  assert.equal(q.channelCount,2);assert.equal(q.columns.length,11);assert.equal(new Set(q.columns).size,11);assert.equal(q.rows.length,c.rows.length);
  q.rows.forEach((r,i)=>c.rows[i].forEach((v,k)=>{if(v===null)return;if(k===4||k===9){const d=(r[k]-v)*Math.PI/180;near(Math.atan2(Math.sin(d),Math.cos(d)),0,1e-8);}else near(r[k],v,Math.max(1e-10,Math.abs(v)*1e-9));}));
  assert.equal(JSON.stringify(t),before);
  const reverse=worksheetSpectrumMany({...t,columns:['record','same','same']},0,[2,1],c.window,c.demean);
  assert.equal(new Set(reverse.columns).size,11);assert.deepEqual(reverse.rows[0].slice(1,6),q.rows[0].slice(6));assert.deepEqual(reverse.channelColumns,[2,1]);
  assert.throws(()=>worksheetSpectrumMany(t,0,[1,1],c.window,c.demean),/不同/);
  assert.throws(()=>worksheetSpectrumMany({...t,rows:t.rows.map((r,i)=>i===2?[r[0],r[1],null]:r)},0,[1,2],c.window,c.demean),/缺漏/);
 }
});

test('multi-channel peaks and physical GHz half-prominence widths agree with SciPy on original measured W-band knots',()=>{
 const {worksheetPeaksMany}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map(l=>{const r=l.trim().split(/\s+/).map(Number);return [r[0],r[1],r[3]];});
 const t={columns:['GHz','ReS11','ReS21'],rows},before=JSON.stringify(t),c=ref.peakCase,q=worksheetPeaksMany(t,0,[1,2],c.prominence);
 assert.equal(q.columns.length,12);assert.equal(new Set(q.columns).size,12);assert.equal(q.totalPeaks,c.channels.reduce((a,b)=>a+b.length,0));
 for(let i=0;i<2;i++){assert.equal(q.channels[i].result.rows.length,c.channels[i].length);c.channels[i].forEach((r,k)=>r.forEach((v,j)=>near(q.rows[k][6*i+j],v,1e-10)));for(let k=c.channels[i].length;k<q.rows.length;k++)assert.deepEqual(q.rows[k].slice(6*i,6*i+6),Array(6).fill(null));}
 assert.equal(JSON.stringify(t),before);const reverse=worksheetPeaksMany({...t,columns:['GHz','dup','dup']},0,[2,1],.1);assert.equal(new Set(reverse.columns).size,12);assert.deepEqual(reverse.rows[0].slice(0,6),q.rows[0].slice(6));
 assert.throws(()=>worksheetPeaksMany({...t,rows:t.rows.map((r,i)=>i===5?[r[0],r[1],null]:r)},0,[1,2],.1),/完整/);
 assert.throws(()=>worksheetPeaksMany(t,0,[1,1],.1),/不同/);
 const empty=worksheetPeaksMany({...t,rows:t.rows.map(r=>[r[0],r[1],0])},0,[1,2],.1);assert.ok(empty.rows.length>0);assert.ok(empty.rows.every(r=>r.slice(6).every(v=>v===null)));
});

test('multi-column shared local QR agrees with SciPy LAPACK on original W-band GHz knots',()=>{
 const {worksheetSmoothMany,worksheetSmooth}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-cross-spectrum-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map(l=>{const a=l.trim().split(/\s+/).map(Number);return [a[0],a[1],a[3]];});
 const t={columns:['GHz','ReS11','ReS21'],rows},before=JSON.stringify(t),c=ref.smoothCase,q=worksheetSmoothMany(t,0,[1,2],c.window);
 assert.equal(q.columns.length,11);assert.equal(new Set(q.columns).size,11);assert.equal(q.rows.length,c.rows.length);assert.deepEqual(q.channelColumns,[1,2]);q.rows.forEach((r,i)=>r.forEach((v,k)=>near(v,c.rows[i][k],Math.max(1e-9,Math.abs(c.rows[i][k])*1e-10))));
 assert.equal(JSON.stringify(t),before);for(let j=0;j<2;j++){const single=worksheetSmooth(t,0,j+1,c.window);assert.deepEqual(single.rows,q.rows.map(r=>[r[0],...r.slice(1+j*5,6+j*5)]));}
 const reverse=worksheetSmoothMany({...t,columns:['GHz','dup','dup']},0,[2,1],c.window);assert.equal(new Set(reverse.columns).size,11);assert.deepEqual(reverse.rows[0].slice(1,6),q.rows[0].slice(6));
 assert.throws(()=>worksheetSmoothMany({...t,rows:t.rows.map((r,i)=>i===4?[r[0],r[1],null]:r)},0,[1,2],c.window),/完整/);
 assert.throws(()=>worksheetSmoothMany(t,0,[1,1],c.window),/不同/);
});


test('multi-column integral matches independent SciPy cumulative_trapezoid on public measured W-band original GHz knots',()=>{
 const {worksheetIntegralMany}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-integral-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map(l=>{const a=l.trim().split(/\s+/).map(Number);return [a[0],a[1],a[3]];});
 const t={columns:['GHz','ReS11','ReS21'],rows},before=JSON.stringify(t),lo=rows[0][0],hi=rows.at(-1)[0],q=worksheetIntegralMany(t,0,[1,2],lo,hi);
 assert.deepEqual(q.coverage,[1,1]);assert.deepEqual(q.segments,[1,1]);assert.equal(JSON.stringify(t),before);
 q.rows.forEach((r,i)=>{const a=ref.rows[i];[r[0],r[1],r[2],r[4],r[5]].forEach((v,j)=>near(v,a[j],1e-12));assert.equal(r[3],1);assert.equal(r[6],1);});
 const masked={...t,rows:rows.map((r,i)=>i===30?[r[0],null,r[2]]:r)},m=worksheetIntegralMany(masked,0,[1,2],lo,hi);
 assert.deepEqual(m.rows[30].slice(1,4),[null,null,null]);assert.equal(m.rows[31][2],0);assert.equal(m.rows[31][3],2);m.rows.forEach((r,i)=>near(r[5],ref.rows[i][4],1e-12));assert.ok(m.coverage[0]<1);assert.equal(m.coverage[1],1);
 assert.throws(()=>worksheetIntegralMany({...t,columns:['GHz','dB','volts']},0,[1],lo,hi),/線性/);assert.throws(()=>worksheetIntegralMany(t,0,[1,1],lo,hi),/不同/);
 const sub=worksheetIntegralMany(t,0,[1],lo+.01,hi-.01);assert.equal(sub.rows[0][2],0);assert.ok(sub.actualRange[0]>lo);
});


test('multi-channel baseline correction matches public W-band measured data and independent SciPy LAPACK on disjoint original reference bands',()=>{
 const {worksheetBaselineMany}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-baseline-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map(l=>{const a=l.trim().split(/\s+/).map(Number);return [a[0],a[1],a[3]];});
 const t={columns:['GHz','ReS11','ReS21'],rows},before=JSON.stringify(t);
 for(const degree of [0,1]){const q=worksheetBaselineMany(t,0,[1,2],ref.bands,degree),c=ref.cases[degree];assert.equal(q.columns.length,9);q.rows.forEach((r,i)=>r.forEach((v,j)=>near(v,c.rows[i][j],1e-11)));q.metrics.forEach((m,j)=>{assert.equal(m.fitPoints,c.metrics[j].fitPoints);near(m.rms,c.metrics[j].rms,1e-12);near(m.slope,c.metrics[j].slope,1e-12);});}
 assert.equal(JSON.stringify(t),before);
 const missing=worksheetBaselineMany({...t,rows:t.rows.map((r,i)=>i===10?[r[0],null,r[2]]:r)},0,[1,2],ref.bands,1);assert.deepEqual(missing.rows[10].slice(1,5),[null,null,null,null]);assert.equal(missing.metrics[0].fitPoints,ref.cases[1].metrics[0].fitPoints-1);near(missing.metrics[1].slope,ref.cases[1].metrics[1].slope,1e-12);
 assert.throws(()=>worksheetBaselineMany(t,0,[1],[[rows[0][0],rows[1][0]]],1),/有效點不足/);assert.throws(()=>worksheetBaselineMany(t,0,[1],[ref.bands[0],ref.bands[0]],0),/重疊/);
});


test('multi-channel multi-band X-weighted statistics agree with independent SciPy quadrature on original measured W-band data',()=>{
 const {worksheetBandStatsMany}=require('../../build/packages/app/worksheet-spectrum.js'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const ref=require('../fixtures/worksheet-band-stats-reference.json'),raw=fs.readFileSync(path.join(__dirname,'../fixtures',ref.source));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),ref.sha256);
 const rows=raw.toString().split(/\r?\n/).filter(l=>/^\s*\d/.test(l)).slice(0,ref.recordCount).map(l=>{const a=l.trim().split(/\s+/).map(Number);return [a[0],a[1],a[3]];});
 const t={columns:['GHz','ReS11','ReS21'],rows},before=JSON.stringify(t);
 for(const [name,table] of [['regular',t],['masked',{...t,rows:rows.map((r,i)=>i>=10&&i<15?[r[0],null,r[2]]:r)}],['empty',{...t,rows:rows.map(r=>[r[0],null,r[2]])}]]){
  const q=worksheetBandStatsMany(table,0,[1,2],ref.bands);assert.equal(q.columns.length,18);assert.equal(q.rows.length,3);
  q.rows.forEach((r,i)=>r.forEach((v,j)=>{const expected=ref[name][i][j];if(expected===null)assert.equal(v,null);else near(v,expected,1e-11);}));
 }
 assert.equal(JSON.stringify(t),before);assert.throws(()=>worksheetBandStatsMany(t,0,[1],[ref.bands[0],ref.bands[0]]),/重複/);assert.throws(()=>worksheetBandStatsMany({...t,columns:['GHz','phase','y']},0,[1],ref.bands),/相位/);
 assert.throws(()=>worksheetBandStatsMany(t,0,[1],[[rows[0][0]-1,rows[1][0]]]),/範圍/);
});
