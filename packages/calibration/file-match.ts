import {index,type NetworkView} from '../model/network';
import type {Pick} from './workflow';
import {LINE_LOADS,MATCH_LINE,MATCH_VALUES} from '../model/calibration-setup';
export type Method='solt'|'lrm'|'lrrm'|'trl'|'mtrl'|'sol'|'deembed'|'split';
export type SlotKind='short'|'open'|'load'|'reflect'|'thru'|'line'|'dut'|'switch'|'isolation'|'left'|'right'|/** What a standard is, from elsewhere. */'value'|/** Boards that tell what the pads add. */'padOpen'|'padShort';
/** Pads shorted to ground, which say what is under a part on one port. Between two ports the pads are joined to each other instead. */
export const groundedPads=(name:string):boolean=>/接地|ground/i.test(name);
/** One place on the calibration page that takes one file. `ports` are analyser ports, from 0. */
export interface Slot{readonly key:string;readonly kind:SlotKind;readonly ports:readonly number[];readonly optional?:boolean}
export interface Candidate{readonly id:string;readonly name:string;readonly net:NetworkView|undefined}
export interface NameHints{readonly kind?:SlotKind|undefined;readonly port?:number|undefined;/** The name says port, p or 埠, so that the number is not just the second part. */readonly said?:boolean;readonly pair?:readonly [number,number]|undefined;readonly lengthM?:number|undefined;/** The length was joined from two numbers, as in 2_50mm, which could also be line 2 of 50 mm. */readonly unsure?:boolean}
const KINDS:readonly (readonly [SlotKind,RegExp])[]=[
 // A board of pads is not a standard, although its name holds the word.
 ['padShort',/短接焊墊|焊墊短接|接地焊墊|焊墊接地|grounded[ _-]?pads?|pads?[ _-]?grounded|(shorted|bridged)[ _-]?pads?|pads?[ _-]?(shorted|bridged)/],['padOpen',/空焊墊|焊墊空板|empty[ _-]?pads?|pads?[ _-]?(only|empty)/],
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
 return {kind,lengthM,port,...(/(?:port|p|埠)[ _-]?[1-4](?!\d)/.test(rest)?{said:true}:{}),...(size&&/_\d\d/.test(size[1])?{unsure:true}:{}),...(pair&&pair[1]!==pair[2]?{pair:[Number(pair[1])-1,Number(pair[2])-1] as const}:{})};
}
/** The names say that the thrus of four ports are 1-2, 3-4 and 1-3, and not all from port 1. */
export const namesHalves=(files:readonly Candidate[]):boolean=>{const has=(a:number,b:number)=>files.some(f=>{const h=nameHints(f.name);return h.kind==='thru'&&h.pair?.[0]===a&&h.pair[1]===b});return has(2,3)&&!has(0,3)};
/** The slots of a method. Pairs of a four-port job share port 1, or in a SOLT with `halves` they are 1-2, 3-4 and 1-3. Two-port line methods can take a load on either port, which
 * tells the impedance of the lines, unless that is known. Its places have names of their own: a load that was chosen for
 * another method says nothing about a result that was made without one. */
export function slotsOf(method:Method,ports:2|4,lines=1,unknownThru=false,knownLine=false,halves=false):Slot[]{
 const each=Array.from({length:ports},(_,p)=>p),pairs=ports===2?[[0,1]]:halves&&method==='solt'?[[0,1],[2,3],[0,2]]:[[0,1],[0,2],[0,3]],one=(kind:SlotKind,optional=false)=>each.map(p=>({key:kind+p,kind,ports:[p],...(optional?{optional}:{})})),two=(kind:SlotKind,key:string)=>pairs.map(q=>({key:key+q.map(v=>v+1).join(''),kind,ports:q})),dut:Slot={key:'dut',kind:'dut',ports:each};
 switch(method){
  // Each port stands by itself, and the second one can stay empty.
  case 'sol':return [...(['short','open','load'] as const).flatMap(kind=>[{key:kind+0,kind,ports:[0]},{key:kind+1,kind,ports:[1],optional:true}]),{key:'dut',kind:'dut',ports:[0]},{key:'dut1',kind:'dut',ports:[1],optional:true}];
  case 'solt':return [...one('short'),...one('open'),...one('load'),...two('thru','thru'),dut,...(unknownThru?one('switch',true):ports===2?[{key:'isolation',kind:'isolation' as const,ports:[0,1],optional:true}]:[])];
  case 'lrm':case 'lrrm':return [...one('short'),...(method==='lrrm'?one('open'):[]),...one('load'),...two('thru','thru'),{key:MATCH_LINE,kind:'line',ports:[0,1],optional:true},dut,...one('switch',true),...MATCH_VALUES.map((key,p):Slot=>({key,kind:'value',ports:[p],optional:true}))];
  case 'deembed':return [{key:'left',kind:'left',ports:each},{key:'right',kind:'right',ports:each},dut];
  case 'split':return [{key:'thru12',kind:'thru',ports:each},dut];
  default:return [...two('thru','thru'),...Array.from({length:lines},(_,k)=>two('line',`line${k+1}:`)).flat(),...one('reflect'),...(ports===2&&!knownLine?LINE_LOADS.map((key,p):Slot=>({key,kind:'load',ports:[p],optional:true})):[]),dut,...one('switch',true)];
 }
}
const lone=new WeakMap<NetworkView,number>();
/** Instruments that measured one reflection may still write a two-port file, with zeros (in dB: 0 dB, 0°) for the rest.
 * The port that was measured, or −1 for a file that really holds both. */
function measuredAlone(n:NetworkView):number{
 if(n.ports!==2)return -1;const known=lone.get(n);if(known!==undefined)return known;
 const is=(k:number,p:number,q:number,v:number)=>{const a=index(n,k,p,q);return n.data.at(a)===v&&n.data.at(a+1)===0},all=(p:number,q:number,v:number)=>{for(let k=0;k<n.freqHz.length;k++)if(!is(k,p,q,v))return false;return true};
 const port=[0,1].find(p=>[0,1].some(v=>all(1,0,v)&&all(0,1,v)&&all(1-p,1-p,v)&&!all(p,p,v)))??-1;lone.set(n,port);return port;
}
/** A file with a reflection for either port. */
export const servesBoth=(n:NetworkView):boolean=>n.ports>1&&measuredAlone(n)<0;
/** Which ports of the file belong to the slot, or why the file cannot be used. */
export function filePorts(slot:Slot,n:NetworkView|undefined):{ports:number[]}|{reason:string}{
 if(!n)return {reason:'不是 S 參數檔'};
 const need=slot.ports.length,name=(k:number)=>['','一','二','三','四'][k]+'埠';
 if(need===1){
  const p=slot.ports[0];if(n.ports===1)return {ports:[0]};
  // A two-port reading of a reflect: port 1 comes first, the other analyser port second.
  if(n.ports===2){const only=measuredAlone(n);return {ports:[only<0?p?1:0:only]}}return p<n.ports?{ports:[p]}:{reason:`只有 ${n.ports} 埠`};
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
/** Port a file name states in so many words. */
export const portOf=(f:Candidate):number|undefined=>{const h=nameHints(f.name);return h.said?h.port:undefined};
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
 const length=(f:Candidate)=>nameHints(f.name).lengthM??Infinity,/** One line for the loads alone: the longer it is, the lower it starts to tell something. */ last=(f:Candidate)=>nameHints(f.name).lengthM??0;
 for(const s of slots){
  if(out[s.key]||s.kind==='dut')continue;
  const fit=files.filter(f=>free(s,f.id)&&score(s,nameHints(f.name))>=10);
  if(s.kind==='line'||s.kind==='thru')fit.sort((a,b)=>score(s,nameHints(b.name))-score(s,nameHints(a.name))||(s.key===MATCH_LINE?last(b)-last(a):length(a)-length(b)));else fit.sort((a,b)=>score(s,nameHints(b.name))-score(s,nameHints(a.name)));
  if(fit[0]){out[s.key]=fit[0].id;mark(s,fit[0].id)}
 }
 const dut=slots.find(s=>s.kind==='dut');
 if(dut&&!out[dut.key]){
  const taken=new Set(Object.values(out)),loose=(f:Candidate)=>{const h=nameHints(f.name);return !h.kind||h.kind==='dut'||h.kind==='line'&&h.lengthM===undefined},open=files.filter(f=>'ports' in filePorts(dut,f.net)&&!taken.has(f.id)&&loose(f)),named=open.filter(f=>nameHints(f.name).kind==='dut'),only=named.length?named:open;
  if(only.length===1)out[dut.key]=only[0].id;
  // One reading for each port: the names have to say so.
  else if(slots.some(s=>s.key==='dut1')){const first=only.filter(f=>portOf(f)===0);if(first.length===1)out[dut.key]=first[0].id}
 }
 // The second port of a one-port method takes the same two-port file, or the one whose name says port 2, once its standards are there.
 const next=slots.find(s=>s.key==='dut1');
 if(dut&&next&&!out.dut1&&slots.every(s=>s.ports[0]!==1||s.kind==='dut'||out[s.key])){
  const same=files.find(f=>f.id===out[dut.key]),named=files.filter(f=>f.net&&!servesBoth(f.net)&&portOf(f)===1&&['dut',undefined].includes(nameHints(f.name).kind)&&!Object.values(out).includes(f.id));
  if(same?.net&&servesBoth(same.net))out.dut1=same.id;else if(named.length===1)out.dut1=named[0].id;
 }
 return out;
}
/** How many line standards the files offer, for the multiline method. */
export function lineCount(files:readonly Candidate[]):number{
 const lines=files.filter(f=>f.net&&f.net.ports>1).map(f=>nameHints(f.name)).filter(h=>h.kind==='line'),sized=lines.filter(h=>h.lengthM!==undefined);
 return sized.length?new Set(sized.map(h=>h.lengthM)).size:lines.length;
}
export const pickOf=(slot:Slot,n:NetworkView):Pick=>{const p=filePorts(slot,n);if(!('ports' in p))throw Error(p.reason);return {network:n,ports:p.ports}};
