const assert=require('node:assert/strict');const {test}=require('node:test');
const {renderPlot}=require('../../build/packages/chart/multi.js');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {validatePlots}=require('../../build/packages/model/plot-validation.js');
test('inset retains its own trace selection and axis bounds and prunes removed trace references',()=>{
 const t={id:'a',sourceId:'src',param:'0,0',mode:'db',name:'A',color:'#315d89'};
 const p={id:'p',title:'P',kind:'xy',grid:'z',traces:[t,{...t,id:'b',name:'B',color:'#b45309'}],markers:[],insets:[{min:1,max:4,position:'top-left',traceIds:['a'],left:{min:-10,max:10}},{min:1,max:4,position:'bottom-right',traceIds:['b']}]};
 const valid=validatePlots([p],[{id:'src'}]);assert.deepEqual(valid,[p]);
 const cs=p.traces.map(t=>({...t,points:[{x:1,y:0},{x:2,y:4},{x:3,y:6},{x:4,y:5}]}));
 const svg=renderPlot(p,cs);assert.equal((svg.match(/data-inset="true"/g)||[]).length,2);
 const start=svg.indexOf('data-inset="true"'),second=svg.indexOf('data-inset="true"',start+1);
 assert.match(svg.slice(start,second),/#315d89/);assert.doesNotMatch(svg.slice(start,second),/#b45309/);
 assert.match(svg.slice(second),/#b45309/);
 const q=validatePlots(applyPlotCommand([p],{type:'trace-remove',plotId:'p',traceId:'a'}),[{id:'src'}])[0];assert.deepEqual(q.insets,[p.insets[1]]);assert.equal(p.insets.length,2);
 assert.throws(()=>validatePlots([{...p,insets:[{...p.insets[0],traceIds:['missing']}]}],[{id:'src'}]));
});

test('inset right axis bounds are independent and survive model serialization',()=>{
 const t={id:'a',sourceId:'src',param:'0,0',mode:'db',name:'A',color:'#315d89'};
 const p={id:'p',title:'P',kind:'xy',grid:'z',traces:[t,{...t,id:'b',axis:'right'}],markers:[],insets:[{min:1,max:4,position:'top-left',right:{min:100,max:200}}]};
 const q=validatePlots(JSON.parse(JSON.stringify([p])),[{id:'src'}])[0];assert.deepEqual(q,p);
 const cs=p.traces.map(t=>({...t,points:[{x:1,y:0},{x:2,y:4},{x:3,y:6},{x:4,y:5}]}));
 const svg=renderPlot(q,cs);assert.match(svg.slice(svg.indexOf('data-inset="true"')),/>200</);
 assert.throws(()=>validatePlots([{...p,insets:[{...p.insets[0],right:{min:200,max:100}}]}],[{id:'src'}]));
});
