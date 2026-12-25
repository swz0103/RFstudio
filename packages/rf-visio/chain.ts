import {type Drawing,type Endpoint,type Shape,shapePorts} from "./drawing";
import {spec} from "./symbols";
/** One part on the way of a signal. `gainDb`/`nfDb` are missing when the drawing does not say. */
export interface ChainPart{readonly id:string;readonly name:string;readonly gainDb?:number|undefined;readonly nfDb?:number|undefined;readonly oip3Dbm?:number|undefined}
/** `wires[i]` leads from part i to part i+1. */
export interface Chain{readonly parts:readonly ChainPart[];readonly wires:readonly string[];readonly inputDbm?:number|undefined;/** Stages in the drawing with numbers that this chain does not pass. */readonly others:readonly string[]}
/** Ends and joints that change nothing are shown in the drawing but are not stages. */
const plain=new Set(["antenna","array","source","crystal","load","ground","short","open","connector","dsp","vna","spectrum","powermeter","annotation","node","rfport","gsg","dcpad"]);
const starters=new Set<string>(["antenna","array","source","rfport","gsg"]);
export const isStage=(s:Shape)=>!plain.has(s.kind)||s.params?.gainDb!==undefined;
export const isPassive=(s:Shape)=>!!spec(s.kind).passive;
const named=(s:Shape)=>s.label.replace(/\s+/g," ").trim()||spec(s.kind).name;
const through=(s:Shape,port:string):readonly string[]=>{
 const pairs=spec(s.kind).through;
 if(s.ports)return s.ports.filter(p=>p.id!==port).map(p=>p.id);
 return pairs?pairs.filter(p=>p[0]===port).map(p=>p[1]):[];
};
/** The signal chain the user means: the one through every chosen part, else the longest one with the most stages. */
export function findChain(d:Drawing,chosen:readonly string[]=[]):Chain|undefined{
 const shapes=new Map(d.shapes.filter(s=>!s.hidden).map(s=>[s.id,s])),links=new Map<string,{wire:string;to:Endpoint}[]>(),key=(e:Endpoint)=>e.shapeId+"\u0000"+e.portId;
 for(const w of d.connectors)for(const [a,b] of [[w.from,w.to],[w.to,w.from]])if(shapes.has(a.shapeId)&&shapes.has(b.shapeId)&&a.shapeId!==b.shapeId){const k=key(a);links.set(k,[...(links.get(k)??[]),{wire:w.id,to:b}])}
 const want=new Set(chosen.filter(id=>shapes.has(id)&&shapePorts(shapes.get(id)!).length));
 let best:{ids:string[];wires:string[]}|undefined,score=[-1,-1,-1,-1],steps=0;
 const rate=(ids:readonly string[])=>[ids.filter(id=>want.has(id)).length,ids.filter(id=>{const s=shapes.get(id)!;return isStage(s)&&s.params!==undefined}).length,ids.filter(id=>isStage(shapes.get(id)!)).length,ids.length];
 const better=(a:number[],b:number[])=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i];return false};
 const walk=(id:string,leave:readonly string[],ids:string[],wires:string[])=>{
  if(++steps>20000)return;let ended=true;
  for(const port of leave)for(const l of links.get(key({shapeId:id,portId:port}))??[]){
   if(ids.includes(l.to.shapeId))continue;ended=false;const next=shapes.get(l.to.shapeId)!;
   walk(next.id,through(next,l.to.portId),[...ids,next.id],[...wires,l.wire]);
  }
  if(ended){const r=rate(ids);if(better(r,score)){score=r;best={ids,wires}}}
 };
 // A chain starts at a part that nothing feeds; with every part fed, anywhere.
 const wiredTo=(s:Shape,ports:readonly string[])=>ports.some(p=>links.has(key({shapeId:s.id,portId:p})));
 const ends=(s:Shape)=>spec(s.kind).through?.length?[...new Set(spec(s.kind).through!.map(p=>p[1]))]:shapePorts(s).map(p=>p.id);
 const entries=(s:Shape)=>[...new Set((spec(s.kind).through??[]).map(p=>p[0]))];
 const list=[...shapes.values()].filter(s=>shapePorts(s).length),rank=(s:Shape)=>starters.has(s.kind)?0:1;
 const starts=list.filter(s=>{const t=spec(s.kind).through;return !t?.length||entries(s).some(p=>!wiredTo(s,[p]))}).sort((a,b)=>rank(a)-rank(b));
 for(const s of starts.length?starts:list){
  const t=spec(s.kind).through;
  if(!t?.length)walk(s.id,ends(s),[s.id],[]);
  else for(const p of entries(s))if(!wiredTo(s,[p]))walk(s.id,through(s,p),[s.id],[]);
 }
 if(!best||score[2]<1||want.size&&score[0]<1)return undefined;
 const order=ordered(best,shapes);
 const head=shapes.get(order.ids[0])!,others=list.filter(s=>isStage(s)&&s.params!==undefined&&!order.ids.includes(s.id)).map(named);
 return {others,wires:order.wires,...(head.params?.powerDbm===undefined?{}:{inputDbm:head.params.powerDbm}),parts:order.ids.map(id=>{const s=shapes.get(id)!,p=s.params,stage=isStage(s),gain=p?.gainDb??(stage?undefined:0);return {id,name:named(s),gainDb:gain,nfDb:p?.nfDb??(gain!==undefined&&(isPassive(s)||!stage)?Math.max(0,-gain):undefined),oip3Dbm:p?.oip3Dbm}})};
}
/** A row of parts that work both ways can be read from either end; antennas and sources come first, else left to right. */
function ordered(c:{ids:string[];wires:string[]},shapes:ReadonlyMap<string,Shape>){
 const oneWay=c.ids.some(id=>{const t=spec(shapes.get(id)!.kind).through;return !!t?.length&&!t.some(p=>t.some(q=>q[0]===p[1]&&q[1]===p[0]))});
 const a=shapes.get(c.ids[0])!,b=shapes.get(c.ids[c.ids.length-1])!,first=(s:Shape)=>starters.has(s.kind);
 return !oneWay&&!first(a)&&(first(b)||a.x>b.x)?{ids:[...c.ids].reverse(),wires:[...c.wires].reverse()}:c;
}
