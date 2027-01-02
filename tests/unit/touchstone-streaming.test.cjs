'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone,checkedNetworkCount}=require('../../build/packages/parsers/touchstone');
const {LIMITS}=require('../../build/packages/model/source-policy');
test('streamed tokens preserve comments, CRLF, BOM, Unicode whitespace and records split across lines',()=>{
 const n=parseTouchstone('fixture.s2p','\ufeff! comment\r\n# GHz S RI R 75\r\n1D0 .1 -0 ! partial\r\n.8 0\u00a0.02 0\r\n.2 0\n2 .3 0 .4 0 .05 0 .6 0','fixture');
 assert.deepEqual(Array.from(n.freqHz),[1e9,2e9]);assert.deepEqual(Array.from(n.data),[.1,-0,.02,0,.8,0,.2,0,.3,0,.05,0,.4,0,.6,0]);
 assert.equal(n.sourceId,'fixture');assert.deepEqual(Array.from(n.mask),Array(8).fill(1));assert.deepEqual(n.z0,[{re:75,im:0},{re:75,im:0}]);
});
test('Touchstone 2.0 records and both two-port orders produce the same exact matrix',()=>{
 const base='[Version] 2.0\n# MHz S RI R 50\n[Number of Ports] 2\n[Number of Frequencies] 2\n[Reference] 75 75\n[Two-Port Data Order] ';
 const suffix='[Network Data]\n';
 const a=parseTouchstone('a.ts',base+'21_12\n'+suffix+'1 .1 0\n.8 0 .02 0 .2 0\n2 .3 0 .4 0 .05 0 .6 0\n[End]\n! end comment');
 const b=parseTouchstone('a.ts',base+'12_21\n'+suffix+'1 .1 0 .02 0 .8 0 .2 0\n2 .3 0 .05 0 .4 0 .6 0\n[End]');
 assert.deepEqual(a,b);assert.deepEqual(Array.from(a.freqHz),[1e6,2e6]);
});
test('a long physical line with multiple frequency records is not treated as one record',()=>{
 const count=15000,body=Array.from({length:count},(_,i)=>i+' .3 .4').join(' ');
 const n=parseTouchstone('long.s1p','# Hz S RI R 50\n'+body);assert.equal(n.freqHz.length,count);assert.equal(n.freqHz.at(-1),count-1);assert.equal(n.data.at(-2),.3);assert.equal(n.data.at(-1),.4);
});
test('preflight rejects incomplete, noninteger and over-budget matrix sizes before allocation',()=>{
 const p=16,width=1+2*p*p,max=Math.floor((LIMITS.parsedBytes-48*p-256)/(8+17*p*p));
 assert.equal(checkedNetworkCount(p,max*width),max);
 assert.throws(()=>checkedNetworkCount(p,(max+1)*width),/容量/);
 for(const v of [0,-1,width+1,NaN,Infinity,1.5])assert.throws(()=>checkedNetworkCount(p,v));
 assert.throws(()=>checkedNetworkCount(17,579));
});
test('direct decoder rejects invalid numeric and late data rather than returning a valid prefix',()=>{
 for(const bad of ['1 .1 0\n2 .2','1 .1 0\n2 NaN 0','1 .1 0\n2 1e999 0','1 .1 0\n1 .2 0','1 .1 0\n# RI\n2 .2 0'])assert.throws(()=>parseTouchstone('a.s1p','# Hz S RI\n'+bad));
 assert.throws(()=>parseTouchstone('a.s1p','# Hz S MA\n1 -1 0'),/幅度是負的/);
 assert.throws(()=>parseTouchstone('a.s1p','# Hz S DB\n1 10000 0'),/溢位/);
});
test('a one-port file named .s2p, and the other way round, are read by their columns',()=>{
 const rows=(n,row)=>'# GHz S RI R 50\n'+Array.from({length:n},(_,k)=>row(k+1)).join('\n')+'\n',one=k=>`${k} .${k%9+1} -.2`,two=k=>`${k} .${k%9+1} -.2 .5 0 .4 0 .3 .1`,read=(name,text)=>{const notes=[],n=parseTouchstone(name,text,'',notes);return {n,notes}};
 // 36 numbers are also four rows of nine: this file used to come in as four wrong points.
 for(const count of [12,13]){const {n,notes}=read('a.s2p',rows(count,one)),want=parseTouchstone('a.s1p',rows(count,one));assert.equal(n.ports,1);assert.deepEqual([...n.freqHz],[...want.freqHz]);assert.deepEqual([...n.data],[...want.data]);assert.match(notes.join(),/檔名是 \.s2p，內容是一埠/)}
 const back=read('a.s1p',rows(12,two));assert.equal(back.n.ports,2);assert.deepEqual([...back.n.data],[...parseTouchstone('a.s2p',rows(12,two)).data]);assert.match(back.notes.join(),/內容是二埠/);
 // From high to low is a frequency column too.
 assert.equal(read('a.s2p',rows(12,k=>one(13-k))).n.ports,1);
 // Points wrapped over several rows, or several in one row, stay what the name says.
 const wrapped=k=>`${k} .1 -.2\n.5 0 .4\n0 .3 .1`;for(const count of [1,4]){const {n,notes}=read('a.s2p',rows(count,wrapped));assert.equal(n.ports,2);assert.equal(n.freqHz.length,count);assert.deepEqual(notes,[])}
 const packed=read('a.s1p',rows(4,k=>[3*k-2,3*k-1,3*k].map(one).join(' ')));assert.equal(packed.n.ports,1);assert.equal(packed.n.freqHz.length,12);
 assert.throws(()=>parseTouchstone('a.s2p',rows(12,k=>`${k} .1 -.2 .3 .4`)));
 assert.throws(()=>parseTouchstone('a.s2p',rows(1,one)),/不完整/,'one short row is a damaged file');
});
test('impedances of a version 2 file are in ohms, whatever the references of the ports',()=>{
 const file=(refs)=>`[Version] 2.0\n# Hz Z RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 12_21\n[Number of Frequencies] 1\n[Reference] ${refs}\n[Network Data]\n1 80 5 20 1 20 1 60 -4\n[End]\n`,a=parseTouchstone('x.s2p',file('50 50')),b=parseTouchstone('x.s2p',file('50 75'));
 assert.deepEqual([...a.data],[...b.data]);assert.equal(b.z0[1].re,50);
 // S11 of the matrix by hand: ((Z11-R)(Z22+R)-Z12 Z21)/((Z11+R)(Z22+R)-Z12 Z21).
 const mul=(p,q)=>[p[0]*q[0]-p[1]*q[1],p[0]*q[1]+p[1]*q[0]],t=mul([20,1],[20,1]),n=mul([30,5],[110,-4]),d=mul([130,5],[110,-4]),x=[n[0]-t[0],n[1]-t[1]],y=[d[0]-t[0],d[1]-t[1]],m=y[0]**2+y[1]**2;
 assert.ok(Math.hypot(a.data[0]-(x[0]*y[0]+x[1]*y[1])/m,a.data[1]-(x[1]*y[0]-x[0]*y[1])/m)<1e-14);
});
test('port impedances that stand in a comment are pointed out, not used',()=>{
 const read=c=>{const notes=[],n=parseTouchstone('x.s2p','# Hz S RI R 50\n1 .1 0 .5 0 .5 0 .1 0\n'+c,'',notes);assert.equal(n.z0[0].re,50);return notes};
 assert.deepEqual(read('! Port Impedance 50.00000000000000 0.00000000000000 50 0\n'),[]);assert.deepEqual(read('! nothing about it\n'),[]);
 assert.match(read('! Port Impedance         54.027272504092  -0.6926065302966 32.4537496486569 -0.405757419989088 \n')[0],/各埠阻抗是 54\.03−j0\.6926、32\.45−j0\.4058 Ω，和檔案設定的 50 Ω 不同/);
 assert.match(read('! Port Impedance 75 0 75 0\n')[0],/各埠阻抗是 75 Ω/);
});
