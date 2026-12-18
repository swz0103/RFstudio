const assert=require('node:assert/strict');const {test}=require('node:test');
const {worksheetSpectrum}=require('../build/packages/app/worksheet-spectrum.js');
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
 const {worksheetWelch}=require('../build/packages/app/worksheet-spectrum.js');
 const y=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78],t={columns:['record','volume'],rows:y.map((v,i)=>[i,v])};
 const expected=[23.999794444444557,125.88381111111117,5.130748148148139,.2242129629629622],q=worksheetWelch(t,0,1,'hann',true,6,3);assert.equal(q.segments,3);assert.equal(q.unusedTail,2);q.rows.forEach((r,i)=>{near(r[0],i/6,1e-12);near(r[1],expected[i],1e-10);});
 const rect=worksheetWelch(t,0,1,'rectangular',true,6,3);rect.rows.forEach((r,i)=>near(r[1],[0,321.405,111.53131111111111,41.31613333333334][i],1e-10));assert.throws(()=>worksheetWelch(t,0,1,'hann',true,6,6));
});

test('peak prominence and interpolated widths match documented SciPy peak_widths example',()=>{const {worksheetPeaks}=require('../build/packages/app/worksheet-spectrum.js');const t={columns:['x','y'],rows:[0,1,0,3,1,0,2,0].map((v,i)=>[i,v])};const q=worksheetPeaks(t,0,1,1.5);assert.equal(q.rows.length,2);assert.deepEqual(q.rows.map(r=>r.slice(0,3)),[[3,3,3],[6,2,2]]);near(q.rows[0][3],1.25);near(q.rows[1][3],1);assert.throws(()=>worksheetPeaks({...t,rows:[[0,1],[1,null],[2,1]]},0,1),/完整/);});

test('local quadratic smoothing reproduces quadratics including unequal X and boundaries',()=>{const {worksheetSmooth}=require('../build/packages/app/worksheet-spectrum.js');const t={columns:['x','y'],rows:[0,1,1.5,3,7,9,10].map(x=>[x,2+3*x-0.1*x*x])},q=worksheetSmooth(t,0,1,5);for(const r of q.rows){assert.ok(Math.abs(r[1]-r[2])<1e-10);}assert.equal(q.rows.length,t.rows.length);assert.throws(()=>worksheetSmooth(t,0,1,4));});

test('local polynomial first and second derivatives preserve physical X scale and boundary alignment',()=>{const {worksheetSmooth}=require('../build/packages/app/worksheet-spectrum.js');const t={columns:['s','V'],rows:[0,1,1.5,3,7,9,10].map(x=>[x,2+3*x-.1*x*x])},q=worksheetSmooth(t,0,1,5);assert.equal(q.columns.length,6);for(const r of q.rows){near(r[4],3-.2*r[0],1e-10);near(r[5],-.2,1e-10);}assert.equal(q.rows.length,t.rows.length);});
