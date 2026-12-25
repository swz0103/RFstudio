import type {NetworkView} from '../model/network';
import type {Pick} from './workflow';
export type Method='solt'|'trl'|'mtrl'|'sol'|'deembed'|'split';
export type SlotKind='short'|'open'|'load'|'reflect'|'thru'|'line'|'dut'|'switch'|'isolation'|'left'|'right';
/** One place on the calibration page that takes one file. `ports` are analyser ports, from 0. */
export interface Slot{readonly key:string;readonly kind:SlotKind;readonly ports:readonly number[];readonly optional?:boolean}
export interface Candidate{readonly id:string;readonly name:string;readonly net:NetworkView|undefined}
export interface NameHints{readonly kind?:SlotKind|undefined;readonly port?:number|undefined;readonly pair?:readonly [number,number]|undefined;readonly lengthM?:number|undefined;/** The length was joined from two numbers, as in 2_50mm, which could also be line 2 of 50 mm. */readonly unsure?:boolean}
const KINDS:readonly (readonly [SlotKind,RegExp])[]=[
 ['switch',/switch|切換|(^|[^a-z])sw([^a-z]|$)|gamma/],['isolation',/isolation|隔離|(^|[^a-z])iso([^a-z]|$)/],['dut',/(^|[^a-z])dut([^a-z]|$)|待測/],['short',/short|短路/],['open',/open|開路/],['load',/load|match(?!ing)|匹配|負載/],['reflect',/reflect|反射/],
 ['left',/left|左/],['right',/right|右/],['thru',/thru|through|直通/],['line',/(^|[^a-z])line|傳輸線|delay/]];
/** What a file name says about its content. A wrong guess costs one click; nothing is hidden because of it. */
export function nameHints(name:string):NameHints{
 const s=name.toLowerCase().replace(/\.[a-z0-9]{1,5}$/,''),size=/(\d+(?:[._]\d)?|\d+\.\d+|(?<!\d)\d{1,2}_\d\d(?=\s*[mc]m))\s*(mm|um|µm|mil|cm)(?![a-z])/.exec(s);
 const lengthM=size?Number(size[1].replace('_','.'))*({mm:1e-3,um:1e-6,'µm':1e-6,mil:2.54e-5,cm:1e-2} as Record<string,number>)[size[2]]:undefined;
 let kind=KINDS.find(([,r])=>r.test(s))?.[0];if(!kind&&lengthM!==undefined&&!/step|filter|amp|att/.test(s))kind='line';
 // A line of no length is the thru.
 if(kind==='line'&&lengthM===0)kind='thru';
 const rest=size?s.replace(size[0],' '):s,pair=/(?:^|[^0-9])p?([1-4])[ _-]?p?([1-4])$/.exec(rest),one=/(?:port|p|埠)[ _-]?([1-4])(?!\d)/.exec(rest)??/[ _-]([1-4])$/.exec(rest),letter=/[ _-]([ab])$/.exec(rest);
 const port=kind==='switch'&&/forward|fwd/.test(s)?1:kind==='switch'&&/reverse|rev/.test(s)?0:one?Number(one[1])-1:kind==='switch'&&pair?Number(pair[1])-1:letter?'ab'.indexOf(letter[1]):undefined;
 return {kind,lengthM,port,...(size&&/_\d\d/.test(size[1])?{unsure:true}:{}),...(pair&&pair[1]!==pair[2]?{pair:[Number(pair[1])-1,Number(pair[2])-1] as const}:{})};
}
/** The slots of a method. Pairs of a four-port job share port 1. */
export function slotsOf(method:Method,ports:2|4,lines=1,unknownThru=false):Slot[]{
 const each=Array.from({length:ports},(_,p)=>p),pairs=ports===2?[[0,1]]:[[0,1],[0,2],[0,3]],one=(kind:SlotKind,optional=false)=>each.map(p=>({key:kind+p,kind,ports:[p],...(optional?{optional}:{})})),two=(kind:SlotKind,key:string)=>pairs.map(q=>({key:key+q.map(v=>v+1).join(''),kind,ports:q})),dut:Slot={key:'dut',kind:'dut',ports:method==='sol'?[0]:each};
 switch(method){
  case 'sol':return [...(['short','open','load'] as const).map(kind=>({key:kind+0,kind,ports:[0]})),dut];
  case 'solt':return [...one('short'),...one('open'),...one('load'),...two('thru','thru'),dut,...(unknownThru?one('switch',true):ports===2?[{key:'isolation',kind:'isolation' as const,ports:[0,1],optional:true}]:[])];
  case 'deembed':return [{key:'left',kind:'left',ports:each},{key:'right',kind:'right',ports:each},dut];
  case 'split':return [{key:'thru12',kind:'thru',ports:each},dut];
  default:return [...two('thru','thru'),...Array.from({length:lines},(_,k)=>two('line',`line${k+1}:`)).flat(),...one('reflect'),dut,...one('switch',true)];
 }
}
/** Which ports of the file belong to the slot, or why the file cannot be used. */
export function filePorts(slot:Slot,n:NetworkView|undefined):{ports:number[]}|{reason:string}{
 if(!n)return {reason:'不是 S 參數檔'};
 const need=slot.ports.length,name=(k:number)=>['','一','二','三','四'][k]+'埠';
 if(need===1){
  const p=slot.ports[0];if(n.ports===1)return {ports:[0]};
  // A two-port reading of a reflect: port 1 comes first, the other analyser port second.
  if(n.ports===2)return {ports:[p?1:0]};return p<n.ports?{ports:[p]}:{reason:`只有 ${n.ports} 埠`};
 }
 if(n.ports===need)return {ports:Array.from({length:need},(_,i)=>i)};
 if(need===2&&n.ports===4)return {ports:[...slot.ports]};
 return {reason:`是${name(n.ports)??n.ports+' 埠'}檔，這裡要${name(need)}`};
}
export function score(slot:Slot,h:NameHints):number{
 const kinds:Partial<Record<SlotKind,readonly SlotKind[]>>={reflect:['reflect','short','open']},want=kinds[slot.kind]??[slot.kind];
 if(!h.kind)return slot.kind==='dut'?1:0;
 if(!want.includes(h.kind))return -5;
 let s=10;
 if(slot.ports.length===1&&h.port!==undefined)s+=h.port===slot.ports[0]?4:-8;
 if(slot.ports.length===2&&h.pair)s+=h.pair.every((v,i)=>v===slot.ports[i])?4:slot.kind==='line'?0:-8;
 return s;
}
export interface Option{readonly id:string;readonly name:string;readonly ports?:readonly number[]|undefined;readonly reason?:string|undefined;readonly best:boolean}
/** Files for one slot, the most likely first and the unusable ones, with the reason, last. */
export function rank(slot:Slot,files:readonly Candidate[]):Option[]{
 const list=files.map((f,i)=>{const p=filePorts(slot,f.net),ok='ports' in p;return {f,i,ok,ports:ok?p.ports:undefined,reason:ok?undefined:p.reason,s:ok?score(slot,nameHints(f.name)):-99}}).sort((a,b)=>b.s-a.s||a.i-b.i),top=list[0]?.s??0;
 return list.map((v,i)=>({id:v.f.id,name:v.f.name,ports:v.ports,reason:v.reason,best:i===0&&v.ok&&top>=10}));
}
/** Fill empty slots from file names. Existing choices stay, and a reading is never used twice. */
export function autofill(slots:readonly Slot[],files:readonly Candidate[],chosen:Readonly<Record<string,string>>):Record<string,string>{
 const out={...chosen},used=new Set<string>(),mark=(s:Slot,id:string)=>{const p=filePorts(s,files.find(f=>f.id===id)?.net);if('ports' in p)used.add(id+':'+p.ports.join())};
 for(const s of slots)if(out[s.key])mark(s,out[s.key]);
 const free=(s:Slot,id:string)=>{const p=filePorts(s,files.find(f=>f.id===id)?.net);return 'ports' in p&&!used.has(id+':'+p.ports.join())};
 const length=(f:Candidate)=>nameHints(f.name).lengthM??Infinity;
 for(const s of slots){
  if(out[s.key]||s.kind==='dut')continue;
  const fit=files.filter(f=>free(s,f.id)&&score(s,nameHints(f.name))>=10);
  if(s.kind==='line'||s.kind==='thru')fit.sort((a,b)=>score(s,nameHints(b.name))-score(s,nameHints(a.name))||length(a)-length(b));else fit.sort((a,b)=>score(s,nameHints(b.name))-score(s,nameHints(a.name)));
  if(fit[0]){out[s.key]=fit[0].id;mark(s,fit[0].id)}
 }
 const dut=slots.find(s=>s.kind==='dut');
 if(dut&&!out[dut.key]){
  const taken=new Set(Object.values(out)),loose=(f:Candidate)=>{const h=nameHints(f.name);return !h.kind||h.kind==='dut'||h.kind==='line'&&h.lengthM===undefined},open=files.filter(f=>'ports' in filePorts(dut,f.net)&&!taken.has(f.id)&&loose(f)),named=open.filter(f=>nameHints(f.name).kind==='dut'),only=named.length?named:open;
  if(only.length===1)out[dut.key]=only[0].id;
 }
 return out;
}
/** How many line standards the files offer, for the multiline method. */
export function lineCount(files:readonly Candidate[]):number{
 const lines=files.filter(f=>f.net&&f.net.ports>1).map(f=>nameHints(f.name)).filter(h=>h.kind==='line'),sized=lines.filter(h=>h.lengthM!==undefined);
 return sized.length?new Set(sized.map(h=>h.lengthM)).size:lines.length;
}
export const pickOf=(slot:Slot,n:NetworkView):Pick=>{const p=filePorts(slot,n);if(!('ports' in p))throw Error(p.reason);return {network:n,ports:p.ports}};
