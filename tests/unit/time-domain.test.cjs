const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {bandpassTime,gateBandpass,timeAt,lowpassTime}=require('../../build/packages/analysis/time-domain');
// Software boundary checks only; physical/numerical accuracy evidence is external measured data.
function trace(){return parseTouchstone('bounds.s1p','# Hz S RI R 50\n1 1 0\n2 1 0\n3 1 0\n4 1 0');}
test('time-domain refuses nonuniform grids and masked measurements without filling',()=>{
 const n=trace();n.freqHz[2]=3.1;assert.throws(()=>bandpassTime(n,0,0),/Uniform/);
 const m=trace();m.mask[2]=0;assert.throws(()=>bandpassTime(m,0,0),/invalid measurement/);
 assert.throws(()=>bandpassTime(trace(),1,0),/selection/);
});
test('time-domain preserves original buffers and rejects invalid gate windows',()=>{
 const n=trace(),before=JSON.stringify([...n.data]),r=bandpassTime(n,0,0);
 assert.equal(JSON.stringify([...n.data]),before);assert.equal(r.fftPoints,4);
 assert.throws(()=>timeAt(r,4),/index/);
 assert.throws(()=>gateBandpass(r,{startSeconds:-1,stopSeconds:0,taperSeconds:0}),/Invalid gate/);
 assert.throws(()=>gateBandpass(r,{startSeconds:.01,stopSeconds:.02,taperSeconds:0}),/no retained/);
 assert.throws(()=>gateBandpass(bandpassTime(n,0,0,'hann'),{startSeconds:-.2,stopSeconds:.2,taperSeconds:0}),/window/);
});

test('lowpass explicitly requires DC provenance and refuses an incompatible imaginary DC',()=>{
 const n=trace();assert.throws(()=>lowpassTime(n,0,0),/explicit real DC/);
 const supplied=lowpassTime(n,0,0,'rectangular',.5);assert.equal(supplied.dcSource,'user-supplied');assert.equal(supplied.dc,.5);
 const m=trace();m.freqHz.set([0,1,2,3]);assert.equal(lowpassTime(m,0,0).dcSource,'file');
 assert.throws(()=>lowpassTime(m,0,0,'rectangular',.5),/file DC/);
 m.data[1]=.1;assert.throws(()=>lowpassTime(m,0,0),/DC must be real/);
 m.data[1]=1e-16;assert.equal(lowpassTime(m,0,0).dcImaginaryResidual,1e-16);
});
