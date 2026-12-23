const {test}=require('node:test'),a=require('node:assert/strict');
const {stageSourceReplacement:stage}=require('../../build/packages/app/replace-source');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {History}=require('../../build/packages/app/history');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {parseTable}=require('../../build/packages/parsers/table');
const table=text=>({net:undefined,table:parseTable(text)});
const net=(text)=>({net:parseTouchstone('a.s1p',text),table:undefined});
const t=(sourceId,id='t',extra={})=>({id,sourceId,param:'1',mode:'table:0:0',name:id,color:'#315d89',...extra});
const plot=(traces,markers=[],kind='xy',id='p')=>({id,title:id,kind,grid:'z',traces,markers});
const lookup=map=>id=>map[id];
test('replacement rebinds direct, hidden and both derived operands across plots; undo retains originals',()=>{
 const l=lookup({a:table('x,y\n1,2\n2,3'),b:table('x,y\n1,7\n2,9')});
 const d=t('a','d',{derivation:{version:1,op:'add',a:t('a'),b:t('a')}});
 const original=[plot([t('a'),d],[{traceId:'t',index:1}]),plot([t('a','h',{hidden:true})],[],'xy','p2'),plot([t('b')],[],'xy','p3')],snapshot=structuredClone(original);
 const r=stage(original,'a','b',l);a.equal(r.traceCount,3);a.equal(r.plotCount,2);a.equal(r.markerCount,1);a.deepEqual(original,snapshot);a.equal(r.plots[2],original[2]);a.equal(r.plots[0].traces[1].derivation.a.sourceId,'b');a.equal(r.plots[0].traces[1].derivation.b.sourceId,'b');a.equal(r.plots[1].traces[0].hidden,true);a.equal(resolveCurves(r.plots[0],l)[1].points[1].y,18);
 const h=new History(original);h.commit(r.plots);a.deepEqual(h.undo(),snapshot);a.deepEqual(h.redo(),r.plots);
});
test('reject mismatched type, grid, columns, and unused or missing source without mutating plots',()=>{
 const original=[plot([t('a')])],snapshot=structuredClone(original);const old=table('x,y\n1,2\n2,3');
 for(const b of [table('x,z\n1,2\n2,3'),table('x,y\n1,2\n3,3'),table('x,y\n1,2'),net('# GHz S RI R 50\n1 .1 0')])a.throws(()=>stage(original,'a','b',lookup({a:old,b})));
 a.throws(()=>stage(original,'a','a',lookup({a:old})));a.throws(()=>stage(original,'a','b',lookup({a:old})));a.throws(()=>stage([],'a','b',lookup({a:old,b:old})));a.deepEqual(original,snapshot);
});
test('network replacement preserves frequency marker index and rejects reference impedance or grid changes',()=>{
 const aNet=net('# GHz S RI R 50\n1 .1 .2\n2 .2 .3'),bNet=net('# GHz S RI R 50\n1 .3 .4\n2 .4 .5');const tr=t('a','t',{param:'0,0',mode:'mag'});const original=[plot([tr],[{traceId:'t',index:1}],'smith')];
 const l=lookup({a:aNet,b:bNet});const r=stage(original,'a','b',l);a.equal(r.plots[0].markers[0].index,1);a.deepEqual(resolveCurves(r.plots[0],l)[0].points[1],{x:.4,y:.5});
 for(const b of [net('# GHz S RI R 75\n1 .1 .2\n2 .2 .3'),net('# GHz S RI R 50\n1 .1 .2\n3 .2 .3')])a.throws(()=>stage(original,'a','b',lookup({a:aNet,b})));
});
test('missing marker, all-invalid curve and derived division marker shift reject the entire replacement',()=>{
 const old=table('x,y\n1,2\n2,3\n3,4'),miss=table('x,y\n1,2\n2,\n3,4'),all=table('x,y\n1,\n2,\n3,');
 const original=[plot([t('a')]),plot([t('a')],[{traceId:'t',index:1}],'xy','p2')],snapshot=structuredClone(original);
 a.throws(()=>stage(original,'a','b',lookup({a:old,b:miss})),/標記/);a.throws(()=>stage([original[0]],'a','b',lookup({a:old,b:all})),/有效資料點/);a.deepEqual(original,snapshot);
 const div=t('c','d',{derivation:{version:1,op:'div',a:t('c'),b:t('a')}});const p=plot([div],[{traceId:'d',index:2}]);
 a.throws(()=>stage([p],'a','b',lookup({a:old,b:table('x,y\n1,-2\n2,3\n3,4'),c:old})),/標記/);
});
