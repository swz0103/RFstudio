'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B='../../build/packages/';
const {parseTouchstone}=require(B+'parsers/touchstone'),{networkTrace}=require(B+'analysis/network-projection'),{viewport}=require(B+'chart/viewport'),{resolveCurves}=require(B+'app/resolve-plot'),{validateProjectionVersion}=require(B+'model/projection-version');
const net=parseTouchstone('a.s2p',['# GHz S MA R 50','1 0 0 .5 0 .5 0 .2 0','2 .333333333333333333 90 .5 0 .5 0 .2 0','3 .5 -40 .5 0 .5 0 .2 0','4 1 10 .5 0 .5 0 .2 0','5 1.2 10 .5 0 .5 0 .2 0','6 .99 10 .5 0 .5 0 .2 0'].join('\n'));
test('the standing wave ratio follows (1+|S|)/(1-|S|) and has a gap at total reflection',()=>{
 const y=networkTrace(net,0,0,'vswr',1e9,'engineering-v2').map(p=>p.y);[1,2,3].forEach((v,i)=>assert.ok(Math.abs(y[i]-v)<1e-12));assert.ok(Number.isNaN(y[3])&&Number.isNaN(y[4]));assert.ok(Math.abs(y[5]-199)<1e-9);
 assert.ok(networkTrace(net,1,1,'vswr',1e9,'engineering-v2').every(p=>Math.abs(p.y-1.5)<1e-12));
 assert.throws(()=>networkTrace(net,1,0,'vswr',1e9,'engineering-v2'),/反射/);assert.throws(()=>networkTrace(net,0,0,'vswr'),/反射/);assert.throws(()=>validateProjectionVersion(undefined,'vswr'));
});
test('a chart of it starts at 1, stops at 10 unless told otherwise, and refuses a transmission',()=>{
 const plot=(param,settings)=>({id:'p',title:'',kind:'xy',grid:'z',markers:[],settings,traces:[{id:'t',sourceId:'a',param,mode:'vswr',projectionVersion:2,name:'S11',color:'#123456'}]}),look=()=>({net}),p=plot('0,0'),c=resolveCurves(p,look);
 assert.equal(c[0].yLabel,'駐波比');const [lo,hi]=viewport(p,c).left;assert.ok(lo<=1&&lo>.4,String(lo));assert.ok(hi>=10&&hi<11,String(hi));
 const own=plot('0,0',{...require(B+'chart/settings').defaults(),left:{scale:'linear',min:1,max:300}});assert.deepEqual([...viewport(own,resolveCurves(own,look)).left],[1,300]);
 assert.throws(()=>resolveCurves(plot('1,0'),look),/反射/);
});
