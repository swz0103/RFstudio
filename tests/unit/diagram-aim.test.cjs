const test=require('node:test'),a=require('node:assert/strict'),V='../../build/packages/rf-visio/',{aimWire}=require(V+'aim'),{hitWire}=require(V+'interaction');
const style={stroke:'#171c21',strokeWidth:2,lineType:'solid',opacity:1,startArrow:false,endArrow:false},dot=(id,x,y)=>({id,kind:'node',bare:true,x:x-.125,y:y-.125,width:.25,height:.25,label:''}),block=(id,x,y)=>({id,kind:'block',x,y,width:40,height:40,label:''}),wire=(id,f,fp,t,tp)=>({id,from:{shapeId:f,portId:fp},to:{shapeId:t,portId:tp},style});
test('of several wires the nearest is taken, not the topmost',()=>{
 const d={version:1,shapes:[dot('a',0,0),dot('b',100,0),dot('c',0,8),dot('e',100,8)],connectors:[wire('low','a','out','b','in'),wire('top','c','out','e','in')]};
 a.equal(hitWire(d,{x:50,y:2},7),'low');a.equal(hitWire(d,{x:50,y:6},7),'top');a.equal(hitWire(d,{x:50,y:30},7),null);
});
test('a short wire is taken beside its parts and a little into them, a long one leaves the part alone',()=>{
 const make=gap=>({version:1,shapes:[block('l',0,0),block('r',40+gap,0)],connectors:[wire('w','l','out','r','in')]}),short=make(6),long=make(60),inside={id:'l',inside:true},beside={id:'l',inside:false};
 a.equal(aimWire(short,{x:43,y:20},1,beside),'w');a.equal(aimWire(short,{x:36,y:20},1,inside),'w');a.equal(aimWire(short,{x:25,y:20},1,inside),undefined);a.equal(aimWire(short,{x:36,y:30},1,inside),undefined);
 a.equal(aimWire(long,{x:36,y:20},1,inside),undefined);a.equal(aimWire(long,{x:42,y:20},1,beside),'w');a.equal(aimWire(long,{x:42,y:32},1,beside),undefined);
 a.equal(aimWire(short,{x:36,y:20},4,inside),undefined,'closer up it is long enough');
});
test('a wire that only crosses a part is within reach, a hidden part hides its wires',()=>{
 const d={version:1,shapes:[block('m',30,-20),dot('a',0,10),dot('b',100,10)],connectors:[wire('w','a','out','b','in')]};
 a.equal(aimWire(d,{x:50,y:11},1,{id:'m',inside:true}),'w');a.equal(aimWire(d,{x:50,y:0},1,{id:'m',inside:true}),undefined);
 a.equal(aimWire({...d,shapes:d.shapes.map(s=>s.id==='a'?{...s,hidden:true}:s)},{x:50,y:11},1,{id:'m',inside:true}),undefined);
});
