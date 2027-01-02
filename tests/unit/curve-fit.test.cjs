/** The fit against the certified answers of NIST, and where a fit has to find its own way in. */
const test=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const root='../../build/packages/analysis/';
const {fitCurve,fitModel,firstGuess,searchStarts,PRESETS}=require(root+'fit.js');
const {parseExpression,compileExpression,compileSlopes,expressionNames,linearIn}=require(root+'expression.js');
const lanczos='b1*exp(-b2*x)+b3*exp(-b4*x)+b5*exp(-b6*x)',gauss='b1*exp(-b2*x)+b3*exp(-(x-b4)^2/b5^2)+b6*exp(-(x-b7)^2/b8^2)',cubics='(b1+b2*x+b3*x^2+b4*x^3)/(1+b5*x+b6*x^2+b7*x^3)',decay='exp(-b1*x)/(b2+b3*x)';
const FORMULA={Misra1a:'b1*(1-exp(-b2*x))',Chwirut1:decay,Chwirut2:decay,Lanczos1:lanczos,Lanczos2:lanczos,Lanczos3:lanczos,Gauss1:gauss,Gauss2:gauss,Gauss3:gauss,DanWood:'b1*x^b2',Misra1b:'b1*(1-(1+b2*x/2)^(-2))',
 Kirby2:'(b1+b2*x+b3*x^2)/(1+b4*x+b5*x^2)',Hahn1:cubics,Thurber:cubics,MGH17:'b1+b2*exp(-x*b4)+b3*exp(-x*b5)',Misra1c:'b1*(1-(1+2*b2*x)^(-0.5))',Misra1d:'b1*b2*x/(1+b2*x)',Roszman1:'b1-b2*x-atan(b3/(x-b4))/pi',
 MGH09:'b1*(x^2+x*b2)/(x^2+x*b3+b4)',BoxBOD:'b1*(1-exp(-b2*x))',Rat42:'b1/(1+exp(b2-b3*x))',MGH10:'b1*exp(b2/(x+b3))',Eckerle4:'(b1/b2)*exp(-0.5*((x-b3)/b2)^2)',Rat43:'b1/((1+exp(b2-b3*x))^(1/b4))',Bennett5:'b1*(b2+x)^(-1/b3)'};
function read(name){
 const lines=readFileSync(join(__dirname,'../fixtures/strd',name+'.dat'),'utf8').split(/\r?\n/),p=[];let sse;
 for(const l of lines){const m=/^\s*b\d\s*=\s*(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/.exec(l),s=/Residual Sum of Squares:\s+(\S+)/.exec(l);if(m)p.push({starts:[+m[1],+m[2]],value:+m[3],error:+m[4]});if(s)sse=+s[1]}
 const from=lines.findLastIndex(l=>/^Data:/.test(l));return {p,sse,rows:lines.slice(from+1).map(l=>l.trim().split(/\s+/).map(Number)).filter(r=>r.length>1&&r.every(Number.isFinite))};
}
/** Two of the problems are no formula of one x, or have more parameters than a formula may have. They go in as functions. */
const turn=2*Math.PI,ENSO=(x,p)=>p[0]+p[1]*Math.cos(turn*x/12)+p[2]*Math.sin(turn*x/12)+p[4]*Math.cos(turn*x/p[3])+p[5]*Math.sin(turn*x/p[3])+p[7]*Math.cos(turn*x/p[6])+p[8]*Math.sin(turn*x/p[6]);
function problem(name){
 const d=read(name);if(name==='Nelson')return {...d,points:d.rows.map((r,i)=>({x:i,y:Math.log(r[0])})),model:{names:['b1','b2','b3'],value:(i,p)=>p[0]-p[1]*d.rows[i][1]*Math.exp(-p[2]*d.rows[i][2])}};
 const points=d.rows.map(r=>({x:r[1],y:r[0]}));return {...d,points,model:name==='ENSO'?{names:d.p.map((_,i)=>'b'+(i+1)),value:ENSO}:fitModel(FORMULA[name])};
}
/** How many digits agree, as NIST counts them. */
const digits=(a,b)=>Math.min(15,-Math.log10(Math.abs(a-b)/Math.abs(b)||1e-15)),certified=(d,f)=>f.parameters.map(q=>({...q,to:d.p[Number(q.name.slice(1))-1]}));
for(const name of [...Object.keys(FORMULA),'Nelson','ENSO'])test(`NIST ${name}: the certified answer from both published starts`,()=>{
 const d=problem(name);assert.equal(d.p.length,d.model.names.length);
 for(const s of [0,1]){
  const f=fitCurve(d.model,d.points,d.model.names.map(n=>d.p[Number(n.slice(1))-1].starts[s]));assert.ok(f.converged&&!f.degenerate,`start ${s+1}`);
  for(const q of certified(d,f))assert.ok(digits(q.value,q.to.value)>6.4,`start ${s+1} ${q.name} ${q.value} for ${q.to.value}`);
  // The residuals of Lanczos1 are rounding alone (1e-25): three digits are all that a double has of them.
  for(const q of certified(d,f))assert.ok(digits(q.error,q.to.error)>(name==='Lanczos1'?2:6.4),`start ${s+1} error of ${q.name}`);
 }
});
for(const name of Object.keys(FORMULA))test(`NIST ${name}: the same sum of squares without any start`,()=>{
 const d=problem(name),f=fitCurve(d.model,d.points,searchStarts(d.model,d.points,firstGuess('custom',d.model,d.points)));assert.ok(f.converged);assert.ok(f.sse<d.sse*1.0001,`${f.sse} for ${d.sse}`);
});
test('a growing exponential, a peak at the edge and data far from zero are found without a start',()=>{
 // Each of these ended in a wrong minimum while the fit knew one start only.
 const cases=[['exp',[2,.3,-.5],0,2],['exp',[2,-3,-.8],0,2],['exp',[1,5*Math.exp(10/.3),.3],10,12],['exp',[-40,8,3e9],1e9,2e10],['gauss',[1,4,.2,1],0,10],['gauss',[-2,-5,9.9,.7],0,10],['lorentz',[-40,30,5.3e9,4e7],0,1e10]];
 for(const [id,truth,lo,hi] of cases){
  const m=fitModel(PRESETS.find(p=>p[0]===id)[2]),clean=Array.from({length:101},(_,i)=>{const x=lo+(hi-lo)*i/100;return {x,y:m.value(x,truth)}}),span=Math.max(...clean.map(p=>p.y))-Math.min(...clean.map(p=>p.y)),points=clean.map((p,i)=>({x:p.x,y:p.y+.02*span*Math.sin(37.1*i*i+i)}));
  const best=fitCurve(m,points,truth),f=fitCurve(m,points,searchStarts(m,points,firstGuess(id,m,points)));assert.ok(f.converged,id);assert.ok(f.sse<=best.sse*(1+1e-9),`${id} ${truth}: ${f.sse} for ${best.sse}`);
 }
});
test('what was typed as a start stays, and a width is given as a positive number',()=>{
 const m=fitModel('A*exp(-((x-c)/w)^2)'),points=Array.from({length:81},(_,i)=>{const x=i/10;return {x,y:m.value(x,[1,2,.4])+m.value(x,[.9,6,.4])}}),guess=firstGuess('custom',m,points);
 const at=c=>{const s=searchStarts(m,points,guess,[undefined,c,.5]);assert.ok(s[0][1]===c);return fitCurve(m,points,s).parameters.map(p=>p.value)};assert.ok(Math.abs(at(5.9)[1]-6)<.01);assert.ok(Math.abs(at(2.1)[1]-2)<.01);
 assert.ok(fitCurve(m,points,[1,2,-.5]).parameters[2].value>0);
});
test('a sum of plain factors is solved for at once',()=>{
 const t=parseExpression('a*sqrt(x)+b*x+c'),names=expressionNames(t).filter(n=>n!=='x');assert.ok(linearIn(t,names));for(const s of ['a*b*x','a*exp(b*x)','x/a','a^2+x'])assert.ok(!linearIn(parseExpression(s),['a','b']),s);assert.ok(linearIn(parseExpression('a*exp(b*x)'),['a']));
 const points=Array.from({length:5000},(_,i)=>({x:i+1,y:3*Math.sqrt(i+1)-.25*(i+1)+7})),f=fitCurve(fitModel('a*sqrt(x)+b*x+c'),points,[1,1,1]);f.parameters.forEach((p,i)=>assert.ok(Math.abs(p.value-[3,-.25,7][i])<1e-9));assert.ok(f.converged);
});
test('slopes of every function agree with differences',()=>{
 const check=(s,at)=>{const t=parseExpression(s),names=expressionNames(t),slot=n=>names.indexOf(n),f=compileExpression(t,slot),d=compileSlopes(t,slot),out=new Float64Array(names.length);assert.equal(d(at,out),f(at),s);
  names.forEach((_,i)=>{const h=1e-5*Math.max(1,Math.abs(at[i])),a=[...at],b=[...at];a[i]+=h;b[i]-=h;const want=(f(a)-f(b))/(2*h);assert.ok(Math.abs(out[i]-want)<=1e-7*(1+Math.abs(want)),`${s} by ${names[i]}: ${out[i]} for ${want}`)})};
 for(const f of ['sin','cos','tan','asin','acos','atan','sinh','cosh','tanh','exp','ln','log','log10','log2','sqrt','abs','sign','round','floor','ceil'])check(`b*${f}(a*b)`,[.63,.71]);
 for(const s of ['atan2(a,b)','pow(a,b)','a^b','a^3','2^a','min(a,b)*a','max(a,b)*b','a/b-b/a','-(a-b)*-a','a*a*b+3'])check(s,[1.3,.7].slice(0,expressionNames(parseExpression(s)).length));
 // At zero the power rule must not turn into "not a number".
 const t=parseExpression('a^b'),d=compileSlopes(t,n=>'ab'.indexOf(n)),out=new Float64Array(2);assert.equal(d([0,2],out),0);assert.deepEqual([...out],[0,0]);
});
