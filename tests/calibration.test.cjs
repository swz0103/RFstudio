// RF calibration engine: SOL, SOLT (12-term) and T-parameter de-embedding recover a known DUT.
const {test}=require('node:test'),a=require('node:assert/strict');
const E=require('../build/packages/calibration/engine');
const X=require('../build/packages/calibration/complex');
const St=require('../build/packages/calibration/standards');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
const {c,add,sub,mul,div,abs,expj}=X;
const F=Float64Array.from({length:41},(_,k)=>1e8+k*0.5e9); // 0.1–20.1 GHz
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const rc=(m=1)=>c((rnd()*2-1)*m,(rnd()*2-1)*m);
const net=(ports,cells,freq=F)=>{const n=ports*ports,data=new Float64Array(freq.length*n*2);freq.forEach((_,k)=>{const v=cells(k);for(let p=0;p<n;p++){data[2*(k*n+p)]=v[p].re;data[2*(k*n+p)+1]=v[p].im}});return {ports,freqHz:Float64Array.from(freq),data,z0:Array.from({length:ports},()=>({re:50,im:0})),waveDef:'power',mask:new Uint8Array(freq.length*n).fill(1),sourceId:''}};
const named=(name,n)=>({name,net:n});
const g1=(n,k)=>E.sAt(n,k,0,0);
const close=(x,y,tol=1e-9,msg='')=>a.ok(abs(sub(x,y))<=tol,`${msg} |Δ|=${abs(sub(x,y))}`);
// Error terms vary smoothly with frequency so every point is a distinct system.
const oneTerms=k=>({ed:c(.05+.002*k,-.03),es:c(-.1,.08-.001*k),er:mul(c(.9,-.05),expj(-.3*k))});
const dut1=k=>mul(c(.6,0),expj(-.2*k));            // a delay-line reflection
const dut2=k=>{const t=expj(-.15*k);return [c(.1,.05*Math.sin(k)),mul(c(.8,-.1),t),mul(c(.8,-.1),t),c(-.07,.02)]}; // S11,S21,S12,S22

test('SOL with ideal standards recovers the DUT to 1e-9',()=>{
 const m=g=>net(1,k=>[E.measureOnePort(oneTerms(k),g(k))]);
 const r=E.calibrateSol({short:named('s.s1p',m(()=>c(-1))),open:named('o.s1p',m(()=>c(1))),load:named('l.s1p',m(()=>c(0))),dut:named('d.s1p',m(dut1))});
 F.forEach((_,k)=>{close(g1(r.network,k),dut1(k),1e-9,'k='+k);close(r.terms[k].ed,oneTerms(k).ed);close(r.terms[k].er,oneTerms(k).er)});
});

test('SOL honours custom open/short definitions and offset delay',()=>{
 const defs={open:{c0:49.4,c1:-310,c2:23,c3:-0.16,delayPs:12},short:{l0:2.1,l1:-140,l2:9.7,l3:-.12,delayPs:16.5},thruDelayPs:0};
 const m=g=>net(1,k=>[E.measureOnePort(oneTerms(k),g(k))]);
 const short=m(k=>St.shortGamma(defs.short,F[k],50)),open=m(k=>St.openGamma(defs.open,F[k],50)),load=m(()=>c(0)),dut=m(dut1);
 const inp={short:named('s',short),open:named('o',open),load:named('l',load),dut:named('d',dut)};
 const r=E.calibrateSol(inp,{z0:50,defs});
 F.forEach((_,k)=>close(g1(r.network,k),dut1(k)));
 // Ideal definitions now leave a visible error at the top of the band.
 const wrong=E.calibrateSol(inp);a.ok(abs(sub(g1(wrong.network,40),dut1(40)))>1e-3);
 // Non-ideal standard models are physically passive: |Γ| = 1 for lossless open/short.
 a.ok(Math.abs(abs(St.openGamma(defs.open,10e9,50))-1)<1e-12);a.ok(Math.abs(abs(St.shortGamma(defs.short,10e9,50))-1)<1e-12);
});

const twelve=k=>({edf:c(.04,.01*k/40),esf:c(-.12,.05),erf:mul(c(.95,.02),expj(-.21*k)),exf:c(0),elf:c(.06,-.03),etf:mul(c(.9,-.04),expj(-.4*k)),
 edr:c(-.03,.02),esr:c(.09,.07),err:mul(c(.92,-.03),expj(-.19*k)),exr:c(0),elr:c(-.05,.04),etr:mul(c(.88,.05),expj(-.38*k))});
const meas2=(s)=>net(2,k=>{const [m11,m21,m12,m22]=E.measureTwelveTerm(twelve(k),s(k));return [m11,m12,m21,m22]});
const refl=g=>k=>[g(k),c(0),c(0),g(k)];

test('SOLT 12-term recovers a 2-port DUT (flush thru)',()=>{
 const r=E.calibrateSolt({short:named('s.s2p',meas2(refl(()=>c(-1)))),open:named('o.s2p',meas2(refl(()=>c(1)))),load:named('l.s2p',meas2(refl(()=>c(0)))),thru:named('t.s2p',meas2(()=>[c(0),c(1),c(1),c(0)])),dut:named('d.s2p',meas2(dut2))});
 F.forEach((_,k)=>{const d=dut2(k);close(E.sAt(r.network,k,0,0),d[0]);close(E.sAt(r.network,k,1,0),d[1]);close(E.sAt(r.network,k,0,1),d[2]);close(E.sAt(r.network,k,1,1),d[3]);
  const t=twelve(k),e=r.terms[k];for(const key of ['edf','esf','erf','elf','etf','edr','esr','err','elr','etr'])close(e[key],t[key],1e-9,key)});
});

test('SOLT with thru delay, isolation and Touchstone round trip',()=>{
 const defs={...St.IDEAL,thruDelayPs:35};
 const tw=k=>({...twelve(k),exf:c(1e-3,2e-4),exr:c(-5e-4,1e-4)});
 const m2=s=>net(2,k=>{const [m11,m21,m12,m22]=E.measureTwelveTerm(tw(k),s(k));return [m11,m12,m21,m22]});
 const thru=k=>{const [,t]=St.thruS(defs,F[k]);return [c(0),t,t,c(0)]};
 // Isolation: both ports terminated in loads, so the measured S21/S12 are the leakage terms.
 const iso=net(2,k=>{const m=E.measureTwelveTerm(tw(k),[c(0),c(0),c(0),c(0)]);return [m[0],m[2],m[1],m[3]]});
 const tx=n=>parseTouchstone('x.s2p',E.toTouchstone(n,['synthetic']));
 const r=E.calibrateSolt({short:named('s',tx(m2(refl(()=>c(-1))))),open:named('o',tx(m2(refl(()=>c(1))))),load:named('l',tx(m2(refl(()=>c(0))))),thru:named('t',tx(m2(thru))),dut:named('d',tx(m2(dut2))),isolation:named('i',tx(iso))},{z0:50,defs});
 // 12 significant digits in the file limit the round trip to ~1e-10.
 F.forEach((_,k)=>{const d=dut2(k);close(E.sAt(r.network,k,1,0),d[1],1e-9);close(E.sAt(r.network,k,0,0),d[0],1e-9);close(E.sAt(r.network,k,0,1),d[2],1e-9)});
 const back=parseTouchstone('r.s2p',E.toTouchstone(r.network));close(E.sAt(back,3,0,1),E.sAt(r.network,3,0,1),1e-11);
});

// Cascade of physical error boxes A (port 1) and B (port 2): an independent way to synthesise data.
const s2t=(s,k)=>E.s2t(s,F[k]),t2s=(t,k)=>E.t2s(t,F[k]);
const boxA=k=>[c(.08,-.02),mul(c(.93,0),expj(-.25*k)),mul(c(.93,0),expj(-.25*k)),c(-.06,.05)];
const boxB=k=>[c(.05,.04),mul(c(.9,.01),expj(-.31*k)),mul(c(.9,.01),expj(-.31*k)),c(.07,-.03)];
const cascade=(s,k)=>t2s(E.tmul(E.tmul(s2t(boxA(k),k),s2t(s,k)),s2t(boxB(k),k)),k);
const asNet=(cells)=>net(2,k=>{const [s11,s21,s12,s22]=cells(k);return [s11,s12,s21,s22]});

test('de-embedding (T-parameters) recovers the DUT; SOLT agrees on cascade-built data',()=>{
 const r=E.deembed({fixtureA:named('a.s2p',asNet(boxA)),fixtureB:named('b.s2p',asNet(boxB)),dut:named('m.s2p',asNet(k=>cascade(dut2(k),k)))});
 F.forEach((_,k)=>{const d=dut2(k);for(const [i,j,p] of [[0,0,0],[1,0,1],[0,1,2],[1,1,3]])close(E.sAt(r.network,k,i,j),d[p],1e-9,'deembed')});
 // One-port de-embedding behind fixture A.
 const g=k=>{const A=boxA(k),G=dut1(k);return add(A[0],div(mul(mul(A[1],A[2]),G),sub(c(1),mul(A[3],G))))};
 const r1=E.deembed({fixtureA:named('a.s2p',asNet(boxA)),dut:named('m.s1p',net(1,k=>[g(k)]))});F.forEach((_,k)=>close(g1(r1.network,k),dut1(k)));
 // Reflection standards behind the boxes: port 1 sees A, port 2 sees B reversed.
 const reflect=G=>k=>{const A=boxA(k),B=boxB(k);return [add(A[0],div(mul(mul(A[1],A[2]),G),sub(c(1),mul(A[3],G)))),c(0),c(0),add(B[3],div(mul(mul(B[1],B[2]),G),sub(c(1),mul(B[0],G))))]};
 const s=E.calibrateSolt({short:named('s',asNet(reflect(c(-1)))),open:named('o',asNet(reflect(c(1)))),load:named('l',asNet(reflect(c(0)))),thru:named('t',asNet(k=>cascade([c(0),c(1),c(1),c(0)],k))),dut:named('d',asNet(k=>cascade(dut2(k),k)))});
 F.forEach((_,k)=>{const d=dut2(k);close(E.sAt(s.network,k,1,0),d[1]);close(E.sAt(s.network,k,1,1),d[3])});
});

test('grid mismatch, wrong port counts and ill-conditioned frequencies are reported clearly',()=>{
 const one=(f=F)=>net(1,()=>[c(.1)],f);
 const F2=Float64Array.from(F,(v,k)=>k===5?v+1e3:v);
 a.throws(()=>E.calibrateSol({short:named('s.s1p',one()),open:named('o.s1p',one()),load:named('l.s1p',one(F2)),dut:named('d.s1p',one())}),e=>/頻率格點不符/.test(e.message)&&/l\.s1p/.test(e.message)&&/第 6 點/.test(e.message));
 a.throws(()=>E.calibrateSol({short:named('s.s1p',one()),open:named('o.s1p',one(F.slice(0,10))),load:named('l.s1p',one()),dut:named('d.s1p',one())}),/頻率點數不符：「o\.s1p」有 10 點/);
 a.throws(()=>E.calibrateSol({short:named('s.s2p',net(2,()=>[c(0),c(0),c(0),c(0)])),open:named('o',one()),load:named('l',one()),dut:named('d',one())}),/「Short」需要 1 埠.*s\.s2p/);
 // Open measured identical to short at one frequency → that frequency is named.
 const sh=net(1,k=>[E.measureOnePort(oneTerms(k),c(-1))]),op=net(1,k=>[k===12?E.measureOnePort(oneTerms(k),c(-1)):E.measureOnePort(oneTerms(k),c(1))]),ld=net(1,k=>[E.measureOnePort(oneTerms(k),c(0))]);
 a.throws(()=>E.calibrateSol({short:named('s',sh),open:named('o',op),load:named('l',ld),dut:named('d',ld)}),e=>e instanceof E.CalibrationError&&e.freqHz===F[12]&&/6\.1 GHz 條件不良/.test(e.message));
 a.throws(()=>E.calibrateSol({short:named('s',sh),open:named('o',sh),load:named('l',ld),dut:named('d',ld)},{z0:-1,defs:St.IDEAL}),/Z0/);
 a.throws(()=>E.deembed({fixtureA:named('a',asNet(boxA)),dut:named('m',asNet(boxA))}),/夾具 B/);
});
