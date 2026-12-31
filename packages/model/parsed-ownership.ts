import type {Dataset,DatasetView,ParsedSource,ParsedView} from './dataset';
import type {Network,NetworkView,NumericVector} from './network';

/** Capture only the typed array's logical range; no buffer, mutators, subarray,
 * or callback receiving the backing array is exposed. Iterator yields scalars. */
function vector(input:Float64Array|Uint8Array):NumericVector {
 const backing=input instanceof Float64Array?new Float64Array(input):new Uint8Array(input);
 return Object.freeze({
  length:backing.length,byteLength:backing.byteLength,
  at:(index:number)=>backing.at(index),
  *[Symbol.iterator](){for(let k=0;k<backing.length;k++)yield backing[k];}
 });
}
const admittedViews=new WeakSet<ParsedView>();
const admittedNetworks=new WeakSet<NetworkView>();
export function isOwnedParsed(v:ParsedView):boolean{return admittedViews.has(v);}
function admit(v:ParsedView):ParsedView{admittedViews.add(v);return v;}
function network(input:Network):NetworkView {
 return Object.freeze({
  ports:input.ports,sourceId:input.sourceId,waveDef:input.waveDef,
  freqHz:vector(input.freqHz),data:vector(input.data),mask:vector(input.mask),
  z0:Object.freeze(input.z0.map(z=>Object.freeze({re:z.re,im:z.im}))),
  ...(input.quality?{quality:vector(input.quality)}:{}),...(input.gaps?{gaps:Object.freeze(input.gaps.map(([a,b])=>Object.freeze([a,b] as const)))}:{})
 });
}
/** Copy on admission, not on read. Freeze table metadata, columns, rows, and
 * the sheet graph, retaining the shared first-sheet reference without copying twice. */
export function ownParsed(input:ParsedSource):ParsedView {
 const note=input.note===undefined?{}:{note:input.note};
 if(input.net){const n=network(input.net);admittedNetworks.add(n);return admit(Object.freeze({net:n,table:undefined,...note}));}
 const tables=new Map<Dataset,DatasetView>();
 function table(s:Dataset):DatasetView{
  const prior=tables.get(s);if(prior)return prior;
  const result=Object.freeze({
   ...(s.name===undefined?{}:{name:s.name}),...(s.shown?{shown:Object.freeze([...s.shown])}:{}),...(s.texts?.length?{texts:Object.freeze(s.texts.map(x=>Object.freeze({...x,values:Object.freeze([...x.values])})))}:{}),...(s.units?.size?{units:new Map(s.units)}:{}),...(s.notes?.size?{notes:new Map(s.notes)}:{}),sourceId:s.sourceId,
   columns:Object.freeze([...s.columns]),rows:Object.freeze(s.rows.map(row=>Object.freeze([...row])))
  });
  tables.set(s,result);return result;
 }
 const s=input.instrument,own=(v:NumericVector)=>vector(Float64Array.from(v)),instrument=s&&Object.freeze({freqHz:own(s.freqHz),terms:own(s.terms),...(s.thru?{thru:own(s.thru)}:{})});
 return admit(Object.freeze({net:undefined,table:table(input.table),...(input.sheets===undefined?{}:{sheets:Object.freeze(input.sheets.map(table))}),...(instrument?{instrument}:{}),...note}));
}
