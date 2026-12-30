const test=require('node:test'),a=require('node:assert/strict'),{describePlot}=require('../../build/packages/chart/describe');
const curve=(name,xs,more={})=>({id:name,name,color:'#000000',points:xs.map(x=>({x,y:1})),xLabel:'頻率 (GHz)',...more});
test('a chart is told in words',()=>{
 a.equal(describePlot({title:'濾波器',kind:'xy'},[curve('S11',[1,2.5]),curve('S_{21}',[.5,2]),curve('藏',[9],{hidden:true})]),'濾波器，折線圖，頻率 (GHz) 從 0.5 到 2.5，2 條曲線：S11、S21');
 a.equal(describePlot({title:'',kind:'smith'},[curve('S11',[1])]),'Smith 圖，1 條曲線：S11');
 a.equal(describePlot({title:'空',kind:'xy'},[]),'空，折線圖，沒有曲線');
 a.match(describePlot({title:'多',kind:'xy'},Array.from({length:12},(_,i)=>curve('c'+i,[-1,2]))),/從 −1 到 2，12 條曲線：c0、.*c7 等$/);
});
