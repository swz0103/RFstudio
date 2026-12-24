const {test}=require('node:test');const a=require('node:assert/strict');
test('the count of uses includes direct, hidden and derived traces',()=>{
 const {sourceUsage}=require('../../build/packages/app/source-management');
 const traces=Array.from({length:35},(_,i)=>({id:String(i),sourceId:'A',name:'T'+i,hidden:i===0,...(i===1?{derivation:{a:{sourceId:'A'},b:{sourceId:'B'}}}:{})}));
 const plots=[{id:'p',title:'Plot',traces}];
 const uses=sourceUsage(plots);a.equal(uses.get('A'),35);a.equal(uses.get('B'),1);a.equal(uses.get('missing'),undefined);
});
