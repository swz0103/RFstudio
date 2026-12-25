'use strict';
// Small helpers for the drawing tests: they put a drawing into a state or measure one. Not part of the product.
const {vectorNodes,transformPoint,validateBends}=require('../../build/packages/rf-visio/drawing.js');
const {exportSvg,drawingBox}=require('../../build/packages/rf-visio/svg.js'),{previewDrag}=require('../../build/packages/rf-visio/interaction.js');

/** Undo steps of a drawing, to show that an edit can be taken back whole. */
const history=d=>({past:[],present:d,future:[]});
const apply=(h,d)=>d===h.present||JSON.stringify(d)===JSON.stringify(h.present)?h:{past:[...h.past,h.present].slice(-100),present:d,future:[]};
const undo=h=>h.past.length?{past:h.past.slice(0,-1),present:h.past.at(-1),future:[h.present,...h.future]}:h;
const redo=h=>h.future.length?{past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1)}:h;

const renderSvg=d=>exportSvg(d,drawingBox(d,10));
const moveShape=(d,id,x,y)=>({...d,shapes:d.shapes.map(s=>s.id===id?{...s,x,y}:s)});
const removeShape=(d,id)=>({...d,shapes:d.shapes.filter(s=>s.id!==id),connectors:d.connectors.filter(c=>c.from.shapeId!==id&&c.to.shapeId!==id)});
const setWireBends=(d,id,bends)=>({...d,connectors:d.connectors.map(w=>{if(w.id!==id)return w;const {autoRouteClearance,autoRouteAvoidWires,bends:old,...rest}=w;return bends?{...rest,bends:validateBends(bends)}:rest})});
const hitShape=(d,p)=>d.shapes.findLast(s=>{if(s.hidden)return false;const q=transformPoint(s,p.x,p.y,true);return q.x>=0&&q.x<=s.width&&q.y>=0&&q.y<=s.height})?.id??null;
const beginDrag=(d,p,selected=[])=>{const id=hitShape(d,p),s=d.shapes.find(q=>q.id===id);return s?{id,ids:selected.includes(id)?[...selected]:[id],start:{...p},origin:{x:s.x,y:s.y},base:d}:null};
const finishDrag=(h,drag,p,grid)=>p.x===drag.start.x&&p.y===drag.start.y?h:apply(h,previewDrag(drag,p,grid));

const shoelace=p=>p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+(a.x*b.y-a.y*b.x)/2},0);
const around=p=>p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+Math.hypot(b.x-a.x,b.y-a.y)},0);
/** Outlines of a closed shape in its own units: the outside first, then the holes. */
const outlines=(d,id)=>{const s=d.shapes.find(q=>q.id===id),scale=p=>p.map(q=>({x:q.x*s.width/100,y:q.y*s.height/100}));return s.rings?s.rings.map(scale):[scale(vectorNodes(s).points)]};
const measureVectorArea=(d,id)=>{const s=d.shapes.find(q=>q.id===id),[outside,...holes]=outlines(d,id).map(shoelace),area=Math.abs(outside)-holes.reduce((n,h)=>n+Math.abs(h),0);return {area,signedArea:area*Math.sign(outside)*(!!s.flipX===!!s.flipY?1:-1)}};
const measureVector=(d,id)=>({length:outlines(d,id).reduce((n,p)=>n+around(p),0)});
module.exports={history,apply,undo,redo,renderSvg,moveShape,removeShape,setWireBends,hitShape,beginDrag,finishDrag,measureVectorArea,measureVector};
