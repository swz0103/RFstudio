/** Takes the empty room out of a drawing: things come closer, and nothing changes its order, its row or its column. */
import {type Drawing,portDirection,shapeBounds,shapePorts,expandGroups,type Shape,wirePoints} from "./drawing";
import {isLoose} from "./junction";
import {refreshSmart} from "./smart-route";
import {MM} from "./symbols";
type Axis="x"|"y";type Span={from:number;to:number};
/** Room left between two things, and for each line that runs through between them. */
const LEAST=3*MM,LANE=3*MM,NAME=5*MM;
/** Where a shape is on this axis, with the name that stands beyond a supply or below a part. */
function spanOf(d:Drawing,s:Shape,k:Axis):Span{
 const b=shapeBounds(s),r={from:b[k],to:b[k]+(k==="x"?b.width:b.height)};if(!s.label||s.kind==="annotation"||s.kind==="block")return r;
 const p=shapePorts(s);if(p.length===1){const v=portDirection(d,{shapeId:s.id,portId:p[0].id})[k];return v>0?{...r,from:r.from-NAME}:v<0?{...r,to:r.to+NAME}:r}
 return k==="y"?{...r,to:r.to+NAME}:r;
}
/** A wire whose way still fits after the move keeps it, so wires that ran on one line still do; the others look for a new one. */
function keepWays(before:Drawing,moved:Drawing):Drawing{
 const was=new Map(before.connectors.map(w=>[w.id,w])),fits=new Map(moved.connectors.filter(w=>{
  if(!w.bends||w.path==="curved"||w.path==="straight")return false;const a=wirePoints(before,was.get(w.id)!),b=wirePoints(moved,w);
  return a.length===b.length&&b.every((q,i)=>!i||(["x","y"] as const).every(k=>{const u=a[i][k]-a[i-1][k],v=q[k]-b[i-1][k];return Math.abs(u)<.1?Math.abs(v)<.1:u*v>0&&Math.abs(v)>Math.min(Math.abs(u),2.9*MM)-.1}));
 }).map(w=>[w.id,w.bends]));
 const out=refreshSmart(before,moved);return {...out,connectors:out.connectors.map(w=>fits.has(w.id)?{...w,bends:fits.get(w.id)}:w)};
}
/** The empty bands across the whole drawing become as narrow as what runs in them allows. */
function squeeze(d:Drawing,ids:ReadonlySet<string>|undefined,k:Axis):Drawing{
 const size=(s:Shape)=>k==="x"?s.width:s.height;
 const mine=(s:Shape)=>!s.hidden&&(!ids||ids.has(s.id)),solid=d.shapes.filter(s=>mine(s)&&!isLoose(s));if(solid.length<2)return d;
 const bands:Span[]=[];for(const q of [...solid.map(s=>spanOf(d,s,k)),...d.shapes.filter(s=>mine(s)&&isLoose(s)).map(s=>{const v=s[k]+size(s)/2;return {from:v,to:v}})].sort((a,b)=>a.from-b.from)){const l=bands[bands.length-1];if(l&&q.from<=l.to+.01)l.to=Math.max(l.to,q.to);else bands.push({...q})}
 const runs=d.connectors.flatMap(w=>{const p=wirePoints(d,w);return p.slice(1).flatMap((q,i)=>Math.abs(q[k]-p[i][k])<.01?[q[k]]:[])});
 const cuts:{from:number;to:number;by:number}[]=[];let by=0;
 for(let i=1;i<bands.length;i++){const from=bands[i-1].to,to=bands[i].from,lanes=new Set(runs.filter(v=>v>from+.5&&v<to-.5).map(v=>Math.round(v))).size,cut=Math.floor((to-from-Math.max(LEAST,lanes?(lanes+1)*LANE+MM:0))/MM+1e-6)*MM;if(cut<=0)continue;cuts.push({from,to,by:cut});by+=cut}
 if(!by)return d;
 // Corners inside a band keep their share of it, on whole millimetres.
 const go=(v:number)=>{let off=0;for(const c of cuts){if(v>=c.to-.3)off+=c.by;else if(v>c.from+.3)off+=Math.round(c.by*(v-c.from)/(c.to-c.from)/MM)*MM}return off};
 return keepWays(d,{...d,shapes:d.shapes.map(s=>mine(s)&&!s.locked?{...s,[k]:s[k]-go(isLoose(s)?s[k]+size(s)/2:spanOf(d,s,k).to)}:s),
  connectors:d.connectors.map(w=>w.bends&&(!ids||ids.has(w.from.shapeId)&&ids.has(w.to.shapeId))?{...w,bends:w.bends.map(p=>({...p,[k]:p[k]-go(p[k])}))}:w)});
}
export function tighten(d:Drawing,ids?:readonly string[]):Drawing{
 const want=ids?.length?new Set(expandGroups(d,ids)):undefined;let out=d;for(let n=0;n<3;n++){const next=squeeze(squeeze(out,want,"x"),want,"y");if(next===out)break;out=next}return out;
}
