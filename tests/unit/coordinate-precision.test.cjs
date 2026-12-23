'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {svgCoordinate,linearCoordinate,verticalCoordinate,reflectionCoordinate,SVG_CURVE_DIGITS}=require('../../build/packages/chart/coordinate');
const {renderCurve}=require('../../build/packages/chart/curve-render');
test('unrounded projection maps endpoints, midpoint, inverted Y and signed reflection radius',()=>{
 assert.equal(linearCoordinate(2,2,6,76,802),76);
 assert.equal(linearCoordinate(4,2,6,76,802),477);
 assert.equal(linearCoordinate(6,2,6,76,802),878);
 assert.equal(verticalCoordinate(3,1,5,455,410),250);
 assert.equal(reflectionCoordinate(.25,450,202),500.5);
 assert.equal(reflectionCoordinate(-.5,255,-202),356);
 const value=linearCoordinate(1,0,3,0,1);
 assert.equal(value,1/3);
 assert.notEqual(value,Number(svgCoordinate(value)));
});
test('four-decimal serialization has bounded error, exact strings, and rejects invalid values',()=>{
 assert.equal(SVG_CURVE_DIGITS,4);
 for(const [v,s] of [[120.344949,'120.3449'],[120.344951,'120.3450'],[-120.344951,'-120.3450'],[0,'0.0000'],[1/3,'0.3333']]){
  assert.equal(svgCoordinate(v),s);
  assert.ok(Math.abs(Number(s)-v)<=.00005+1e-10);
 }
 for(const v of [NaN,Infinity,-Infinity])assert.throws(()=>svgCoordinate(v));
});
test('renderer emits exact four-digit coordinates, glyphs and gaps without changing data',()=>{
 const points=[{x:1/3,y:2/3},{x:NaN,y:NaN},{x:2/3,y:1/3}];
 const before=structuredClone(points);
 const svg=renderCurve(points,{display:'both',symbol:'circle'},'#123456',x=>x,y=>y,false);
 assert.match(svg,/d="M0\.3333 0\.6667M0\.6667 0\.3333"/);
 assert.match(svg,/cx="0\.3333" cy="0\.6667"/);
 assert.deepEqual(points,before);
 assert.equal(renderCurve(points,{display:'both',symbol:'circle'},'#123456',x=>x,y=>y,false),svg);
});
