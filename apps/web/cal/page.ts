import {typedNumber} from '../../../packages/model/typed-number';
import {AdapterCheck,switchTermsFrom,switchTermsOfState} from '../../../packages/calibration/adapter';
import {MOST_OHMS,MOST_TANGENT,type LineValue} from '../../../packages/calibration/line-impedance';
import {autofill,filePorts,lineCount,nameHints,namesHalves,pickOf,portOf,rank,servesBoth,slotsOf,type Candidate,type Method,type Slot,type SlotKind,groundedPads} from '../../../packages/calibration/file-match';
import {checkDistance,commonGrid,delaysOf,jobPicks,joinsOf,lineOf,loadOf,prepared,resultCheck,runCalibration,sameReference,spareByThru,spareSummary,timedLines,withDevice,type Definition,type Definitions,type Job,type Join,type Outcome,type Pick,type Plane,lossGrowth} from '../../../packages/calibration/workflow';
import {compareMethods,type Entry} from '../../../packages/calibration/compare';
import {averaged,scatter} from '../../../packages/calibration/repeats';
import {againKey,againOf,CAL_TEXT,emptyCalibration,INSTRUMENT,INSTRUMENT_SWITCH,LINE_LOADS,linesFromFiles,MATCH_LINE,MATCH_VALUES,MOST_AGAIN,PAD_GROUNDED,PAD_OPEN,PAD_PLACES,PAD_SHORT,SWITCH_STATE,type CalFamily as Family,type CalibrationSetup,type DeviceResult,type KnownStandard as Known} from '../../../packages/model/calibration-setup';
import type {InstrumentState} from '../../../packages/model/instrument';
import type {NetworkView} from '../../../packages/model/network';
import {sourceLabel} from '../../../packages/model/source';
import {download} from '../browser/export';
import {act,choice,el,entry,refill} from '../dom';
import {UNPROVEN} from '../unproven';
import {topicOf} from '../frame/help-text';
import type {Group,Tool} from '../frame/ribbon';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import type {ChapterId} from '../theory/types';
import {AdapterView,leftOut,missing,picoseconds,type Looked} from './adapter';
import {againstText,apartText,loadWords,longer,ohms,partsText,percent as share,quantity,sparesText,spareText} from './amounts';
import {splitDoubts,splitNotes} from './split-words';
import {CompareView,type Choice,type Judgement,type Lack} from './compare';
import {DesignView} from './design';
import {ExtractView,type KitDefinition} from './extract';
import {explained,methodSteps} from './formulas';
import {PadsView,type PadWork} from './pads';
import {closePicker,fileField,openPicker,wholeCards} from './picker';
import {keepPopover} from '../popover';
import {agreementOf,ResultView,type Alert,type Device,type ResultInfo} from './result';

/** What a chapter of 「原理」 explains, with the files that are there: each kind of board with the names of its files, and the calculation or what it still lacks. */
export interface Study{readonly name:string;readonly files:readonly (readonly [string,string])[];readonly job?:Job|undefined;readonly why?:string|undefined}
type View='setup'|'steps'|'result'|'fail'|'design'|'extract'|'compare'|'pads'|'adapter';
/** Each method with the boards it is made from. */
const METHODS:readonly (readonly [Family,string,string])[]=[['lrm','LRM','直通、短路、匹配'],['lrrm','LRRM','直通、短路、開路、匹配'],['solt','SOLT','直通、短路、開路、匹配'],['trl','單線 TRL','直通、一條線、短路或開路'],['mtrl','多線 TRL','直通、多條線、短路或開路'],['sol','SOL','單埠：短路、開路、匹配'],['deembed','去嵌入','直通板或治具檔']];
/** What a board is good for, in a few words. */
const USE:Partial<Record<Family,Partial<Record<SlotKind,string>>>>={lrm:{thru:'連起左右兩邊，也用來算匹配的值',line:'算出兩埠的匹配各是多少，沒有也可以',short:'找出理想的短路和開路',load:'阻抗的基準'},lrrm:{thru:'連起左右兩邊，也用來算匹配的值',line:'算出兩埠的匹配各是多少，沒有也可以',short:'找出理想的短路和開路',open:'找出理想的短路和開路',load:'阻抗的基準'},solt:{thru:'接通兩埠',short:'已知的反射',open:'已知的反射',load:'已知的反射'},sol:{short:'已知的反射',open:'已知的反射',load:'已知的反射'},trl:{thru:'參考面在正中央',line:'算出傳播常數',reflect:'定出正負號',load:'算出線的阻抗，沒有也可以'},mtrl:{thru:'參考面在正中央',line:'算出傳播常數',reflect:'定出正負號',load:'算出線的阻抗，沒有也可以'}};
const NAMES:Record<SlotKind,string>={short:'短路',open:'開路',load:'匹配',reflect:'反射',thru:'直通',line:'傳輸線',dut:'待測件',switch:'切換項',isolation:'隔離',left:'左側治具',right:'右側治具',value:'匹配的已知值',padOpen:'空焊墊',padShort:'短接焊墊'};
/** Keysight's rule for the lines of TRL, which this line is used like: 20° more than the thru. */
const SHORT_LINE=20,shortLine=(turn:number)=>`傳輸線偏短：在最高頻只比直通多 ${turn.toFixed(0)}°（建議 ${SHORT_LINE}° 以上），算出來的匹配可能不準`;
const KNOWN:readonly Known[]=['short','open','load','thru'];
/** Pieces that can be taken off and put on again to average their readings. */
const AGAIN:ReadonlySet<SlotKind>=new Set(['short','open','load','reflect','thru','line']);
/** `values.misfit` is kept beside the parameters when they came from a measurement they do not fit, until one is typed over. */
interface Standard{kind:'ideal'|'model'|'file'|'unknown';values:Record<string,string>}
/** AN 1287-11, table 6: a kit of waveguide has two offset shorts and no open. */
/** What is lost when nobody says what the load reflects: |1 - G²| times its reflection, with G that of the device, to first order and for an ideal short and open (U. Stumper,
 * Adv. Radio Sci. 1, 2003, pp. 1-8, 10.5194/ars-1-1-2003, eqs. 18 and 20). The range of errors of the result works it out for the real standards. */
const LOAD_IDEAL='當作完全沒有反射。它其實反射多少，結果就差多少，反射大的待測件最多差到兩倍。有檔案就改選標準件檔案；只知道規格書的數字時，校正後按「顯示誤差範圍」，填在「匹配公差」。';
const GUIDE_OPEN='波導沒有開路。「開路」那一格放延遲不同的另一個偏移短路，選「輸入參數」或標準件檔案。';
const inGiga=(hz:number)=>`${Number((hz/1e9).toPrecision(7))} GHz`;
const misfit=(s:Standard)=>s.kind==='model'&&Number(s.values.misfit)>0?`和量測最多差 ${Number(s.values.misfit)}`:'';
const FIELDS:Record<Known,readonly (readonly [string,string,string,number,number])[]>=(()=>{
 const offset=[['delayPs','延遲','ps',1,0],['lossGohmPerS','損耗','GΩ/s',1,0],['offsetZ0','線阻抗','Ω',1,50]] as const;
 const series=(letter:string,units:readonly (readonly [string,number])[])=>units.map(([unit,scale],i)=>[letter+i,letter+i,unit,scale,0] as const);
 return {open:[...series('C',[['×10⁻¹⁵',1e-15],['×10⁻²⁷',1e-27],['×10⁻³⁶',1e-36],['×10⁻⁴⁵',1e-45]]),...offset],short:[...series('L',[['×10⁻¹²',1e-12],['×10⁻²⁴',1e-24],['×10⁻³³',1e-33],['×10⁻⁴²',1e-42]]),...offset],load:[['loadRealOhm','電阻','Ω',1,50],['loadImagOhm','電抗','Ω',1,0],['loadHenries','電感','pH',1e-12,0],...offset],thru:offset};
})();
const number=typedNumber;
/** Calibration page: method and files on one screen, then the corrected device on the next. */
const percent=(v:number)=>`${Number((v*100).toPrecision(2))}%`;
/** The same text for the same settings, whichever of them was filled in first. */
const ordered=(s:CalibrationSetup)=>JSON.stringify(s,(_,v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1)):v);
/** The ports of a thru, as they are written everywhere. */
const pairOf=(s:{readonly ports:readonly number[]})=>s.ports.map(p=>p+1).join('–');
/** How the sign of an unknown thru, or which point is the short, was found: a phase that is followed from the lowest frequency on. */
function signText(job:Job,o:Outcome):string[]{
 const left=(v:number)=>`${Math.round(Math.abs(v))}°`,worst=(q:readonly {readonly left:number}[])=>q.reduce((m,t)=>Math.max(m,Math.abs(t.left)),0);
 if(o.shortSign)return [`短路的相位延伸到 0 Hz 剩 ${left(o.shortSign.left)}（接近 90° 就分不出短路和開路）`];
 if(!o.thruSigns?.length)return [];const loose=job.method==='solt'?joinsOf(job).filter(q=>q.unknown):[],mixed=job.method==='solt'&&loose.length<job.thru.length,own=o.thruSigns.map((_,k)=>loose[k]?.delayPs!==undefined),given=own.every(v=>v),size=Math.max(...o.thruSigns.map(t=>t.reflection)),ps=(v:number)=>`${Number((v*1e12).toPrecision(3))} ps`,most=Math.min(...o.thruSigns.map((t,k)=>own[k]?Infinity:t.most));
 return [`${mixed?`未知的直通 ${loose.map(pairOf).join('、')} `:'直通'}約 ${o.thruSigns.map(t=>ps(t.seconds)).join('、')}${Number.isFinite(most)?`（超過 ${ps(most)} 就要自己填）`:''}；相位${given?'在最低頻率':o.cutoffHz?'延伸到截止頻率':'延伸到 0 Hz '}剩 ${left(worst(o.thruSigns))}（接近 90° 就分不出正負）`,...(o.thruSwitch===undefined||mixed?[`算出來的直通反射最大 ${size.toPrecision(2)}；${mixed?'':'切換項少了或放反，或'}標準件的值不對，${mixed?'':'都'}會讓它變大`]:[])];
}
export class CalPage {
 readonly root=el('section','b-page b-cal');private readonly setup=el('div','b-cal-setup');private readonly boards=el('div','b-boards');private readonly head=el('div','b-cal-state');private readonly spare=el('div','b-more-boards');private readonly side=el('div','b-cal-side');private readonly process=el('div','b-cal-process');private readonly fail=el('div','b-cal-fail');
 private readonly result:ResultView;private readonly design:DesignView;private readonly extract:ExtractView;private readonly compare:CompareView;private readonly pads:PadsView;private readonly adapter:AdapterView;/** What the last comparison was made from. */private compared='';/** Inductance of the pads, and of the bridge of solder, as typed: estimates. */private padInductance='';private padBridge='';
 private family:Family='solt';private ports:2|4=2;private lines=0;private split=false;/** Halves of a thru board: told apart in time, or taken as equal. */private apart=true;private view:View='setup';private options=false;private working=false;
 /** Choices by hand ('' means deliberately none) for two- and four-port work; guesses are made anew each time. */
 private readonly chosen:Record<2|4,Record<string,string>>={2:{},4:{}};private readonly more:Record<2|4,readonly string[]>={2:[],4:[]};private lengths:Record<string,string>={};private autoLengths:boolean|undefined;
 private readonly standards:Record<Known,Standard>={short:{kind:'ideal',values:{}},open:{kind:'ideal',values:{}},load:{kind:'ideal',values:{}},thru:{kind:'ideal',values:{}}};
 /** The setup as the project holds it; another object there means that another project was opened. */
 private kept:CalibrationSetup|undefined;/** Settings at the last result, with the files that were found for them. */private solved?:{readonly live:string;readonly pinned:string;readonly setup:CalibrationSetup}|undefined;/** A result of the opened project that has not been worked out again yet. */private waiting=false;private turn=0;private progress='';
 private plane:Plane='thru-midpoint';private reflectKind:''|'short'|'open'='';private permittivity='';private lineOhms='';private loadOhms='';private thruDelay='';/** Ports that the thrus of a four-port SOLT join, when it was chosen. */private joins:CalibrationSetup['joins'];/** Cut-off frequency of waveguide standards in GHz, and height over width, as typed. */private cutoff='';private aspect='';/** Loss tangent of the board of the lines, as typed. */private tangent='';/** The folded part of the options, once it was opened or closed by hand. */private unfolded:boolean|undefined;private seen='';/** Place of the file that is being dropped. */private aim:string|undefined;
 constructor(private readonly host:BenchHost,toChart:()=>void,/** Opens a calculation with the result, when the program has them. */analyse:((tool:string,ids:readonly string[])=>void)|undefined,/** What the ribbon says may have changed. */private readonly changed:()=>void,/** Opens a chapter of 「原理」. */private readonly theory:(chapter:ChapterId)=>void){
  this.result=new ResultView(host,()=>this.go('setup'),toChart,analyse,()=>this.go('pads'));this.compare=new CompareView(host,()=>this.go('setup'),()=>void this.versus(),()=>theory('compare'));this.pads=new PadsView(host,()=>this.go('result'),()=>theory('pads'));this.design=new DesignView(host,()=>this.go('setup'));this.adapter=new AdapterView(host,()=>this.go('setup'),()=>theory('adapter'));
  this.extract=new ExtractView(host,()=>this.go('setup'),d=>this.useKit(d));
  const left=el('div','b-cal-left',this.head,this.boards,this.spare);this.setup.append(left,this.side);const cards=wholeCards(left,'.b-board-row:not(.pairs),.b-pair,.b-embed-files>.b-slot');this.root.addEventListener('drop',e=>{this.aim=this.view==='setup'?cards.at(e):undefined},true);this.root.append(this.setup,this.process,this.fail,this.result.root,this.design.root,this.extract.root,this.compare.root,this.pads.root,this.adapter.root);
 }
 private get method():Method{return this.family==='deembed'&&this.split?'split':this.family}
 private get inTime(){return this.apart||this.width===4}
 private get width():2|4{return this.family==='sol'?2:this.ports}
 private get lineTotal(){return this.family==='trl'?1:Math.min(8,Math.max(2,this.lines||lineCount(this.files())))}
 /** Places of one port where every port is calibrated by itself (SOL), else all of them. */
 private places(port:number):Slot[]{return port<0?this.slots:this.slots.filter(s=>s.ports[0]===port)}
 /** Ports of a one-port method whose files are all there. */
 private whole(c=this.choices):number[]{return [0,1].filter(p=>this.places(p).every(s=>c[s.key]))}
 private get unknownThru(){return this.family==='solt'&&this.standards.thru.kind==='unknown'}
 private files():Candidate[]{return this.host.sources().map(s=>({id:s.id,name:sourceLabel(s),net:this.host.parsed(s.id)?.net}))}
 // ---- calibration that the analyzer was using ----
 private readonly checks=new WeakMap<InstrumentState,{readonly ends:string;readonly check:AdapterCheck;readonly problem?:string|undefined}>();
 /** State files of the analyzer in the project. */
 private states():{id:string;name:string;check:AdapterCheck;/** Why the switch terms that were chosen are not used. */problem?:string|undefined}[]{
  return this.host.sources().flatMap(s=>{const state=this.stateOf(s.id);return state?[{id:s.id,name:sourceLabel(s),...this.checkOf(s.id,state)}]:[]});
 }
 private stateOf(id:string){const p=this.host.parsed(id);return p&&!p.net?p.instrument:undefined}
 private checkOf(id:string,state:InstrumentState){
  // A calibration says nothing new about itself.
  const own=INSTRUMENT_SWITCH.map(k=>this.chosen[2][k]),there=own.map(q=>q&&q!==id&&this.host.sources().some(s=>s.id===q)?q:''),ends=there.join(),old=this.checks.get(state);if(old?.ends===ends)return old;
  const other=this.stateOf(there[0]),nets=there.map(q=>q?this.host.parsed(q)?.net:undefined);let problem:string|undefined,check:AdapterCheck|undefined;
  if(there.some(Boolean))try{
   if(!there.every(Boolean))throw Error(`還差${there[0]?'正向':'反向'}的切換項`);
   check=new AdapterCheck(state,other?switchTermsOfState(state,other):switchTermsFrom(state,INSTRUMENT_SWITCH.map((key,p)=>{const q=pickOf({key,kind:'switch',ports:[p]},nets[p]!);return [q.network,q.ports[0]]}) as unknown as Parameters<typeof switchTermsFrom>[1]));
  }catch(e){problem=(e as Error).message}
  const now={ends,check:check??new AdapterCheck(state),problem};this.checks.set(state,now);return now;
 }
 private readonly ends=new WeakMap<AdapterCheck,Map<number,NetworkView|string>>();
 /** The switch terms that a state file holds, as a file of their own; a text when they cannot be told. Two ports only, like the state files. */
 private endsOf(id:string|undefined,ohms=50):NetworkView|string|undefined{
  const state=this.width===2&&id?this.stateOf(id):undefined;if(!state)return undefined;const {check}=this.checkOf(id!,state),all=this.ends.get(check)??new Map<number,NetworkView|string>(),old=all.get(ohms);if(old)return old;
  let net:NetworkView|string;try{net=check.switchFile(ohms)}catch(e){net=(e as Error).message}all.set(ohms,net);this.ends.set(check,all);return net;
 }
 /** What a place can hold: a file, or for switch terms a state file as well. */
 private fits(s:Slot,id:string|undefined,files=this.files()):NetworkView|undefined{const n=files.find(f=>f.id===id)?.net;if(n||s.kind!=='switch')return n;const own=this.endsOf(id);return typeof own==='object'?own:undefined}
 /** Every measured file and what that calibration makes of it. */
 private looked(check:AdapterCheck,files:readonly Candidate[],asked:boolean):Looked[]{const own=files.flatMap(f=>f.net&&f.net.ports<3?[{id:f.id,name:f.name,net:f.net}]:[]),said=check.judge(own.map(f=>f.net),asked);return own.map(({id,name},i)=>({id,name,judged:said[i]}))}
 /** The state file in the project that matters: the chosen one, or the first that some file has to be corrected with. */
 private get instrument():{id:string;name:string;check:AdapterCheck;problem?:string|undefined;files:Looked[];/** Files are corrected with it. */on:boolean}|undefined{
  const list=this.width===2?this.states():[];if(!list.length)return undefined;const id=this.chosen[2][INSTRUMENT],files=this.files(),all=list.map(s=>({...s,files:this.looked(s.check,files,s.id===id)})),own=all.find(s=>s.id===id),first=own??all.find(s=>s.files.some(f=>f.judged.fate==='taken'))??all[0];
  return {...first,on:id!==''&&first.files.some(f=>f.judged.fate==='taken')};
 }
 /** The network to calibrate with: without the adapter where that calibration had forgotten it. Files with known values are not measured with it. */
 private measured():(id:string|undefined)=>NetworkView|undefined{
  const q=this.instrument,right=new Map(q?.on?q.files.map(f=>[f.id,f.judged.network] as const):[]),files=this.files(),z=this.usual(files);return id=>{const n=id===undefined?undefined:right.get(id)??files.find(f=>f.id===id)?.net;if(!n){const own=this.endsOf(id,z??files.find(f=>f.net)?.net!.z0[0].re);return typeof own==='object'?own:undefined}return this.at(n,z)};
 }
 /** The reference impedance that most of the standards in use say. 1 ohm has no say: some analysers write it for whatever the ports were normalised to. */
 private usual(files=this.files()):number|undefined{
  const c=this.choices,tally=new Map<number,number>(),of=(dut:boolean)=>this.slots.filter(s=>(s.kind==='dut')===dut).forEach(s=>{const z=files.find(f=>f.id===c[s.key])?.net?.z0[0];if(z&&z.im===0&&z.re>0&&z.re!==1)tally.set(z.re,(tally.get(z.re)??0)+1)});
  if(this.family==='deembed')return undefined;of(false);if(!tally.size)of(true);return [...tally].sort((a,b)=>b[1]-a[1])[0]?.[0];
 }
 private readonly converted=new WeakMap<NetworkView,{readonly ohms:number;readonly network:NetworkView}>();
 /** A network at that impedance. The conversion is exact, so it needs no question, and the result says what was converted. */
 private at(n:NetworkView,ohms:number|undefined):NetworkView{
  if(ohms===undefined||n.z0.every(z=>z.re===ohms&&z.im===0)||n.z0.some(z=>z.im!==0||!(z.re>0)))return n;const kept=this.converted.get(n);if(kept?.ohms===ohms)return kept.network;
  const network=sameReference(n,ohms);this.converted.set(n,{ohms,network});return network;
 }
 /** Files that were converted for a result, in words. */
 private referred(device:string,port:number,z:number):string[]{
  const c=this.choices,rows=[...this.places(port).map(s=>[this.label(s).replace('　',' '),s.kind==='dut'?device:c[s.key]] as const),...KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='file').map(k=>[NAMES[k]+'標準件',this.chosen[2]['known-'+k]] as const)],said=new Set<string>();
  return rows.flatMap(([name,id])=>{const was=[...new Set((id&&!said.has(id)?this.host.parsed(id)?.net?.z0:undefined)?.map(v=>v.re))];if(!id||was.every(r=>r===z||r===1))return [];said.add(id);return [`${name}的檔案是 ${was.join('、')} Ω，已換成 ${z} Ω`]});
 }
 private get slots():Slot[]{return slotsOf(this.method,this.width,this.lineTotal,this.unknownThru,!!this.lineOhms.trim(),this.halves)}
 /** The thrus join 1-2, 3-4 and 1-3: because it was said, or because the names of the files say so and nothing else was chosen. */
 private get halves(){return this.width===4&&this.family==='solt'&&(this.joins?this.joins!=='12,13,14':this.chosen[4].thru14===undefined&&('thru34' in this.chosen[4]||namesHalves(this.files())))}
 /** Of those only the last one is unknown. */
 private get looseLast(){return this.halves&&this.joins==='12,34,13?'&&!this.unknownThru}
 private get lined(){return this.family==='trl'||this.family==='mtrl'}
 private get matched(){return this.family==='lrm'||this.family==='lrrm'}
 /** Nobody has to say how long the lines are. */
 private get timed(){return linesFromFiles({family:this.family,plane:this.plane,lengths:this.lengths,autoLengths:this.autoLengths})}
 private get choices():Record<string,string>{
  const files=this.files(),ids=new Set(files.map(f=>f.id)),kept=this.chosen[this.width],known:Record<string,string>={};
  for(const s of this.slots){const id=kept[s.key];if(id===''||id&&ids.has(id)&&'ports' in filePorts(s,this.fits(s,id,files)))known[s.key]=id}
  const open=this.slots.filter(s=>known[s.key]===undefined),fixed=Object.fromEntries(Object.entries(known).filter(([,v])=>v));
  // Files that were taken with the calibration of the analyzer hold no switch terms any more: a file with them belongs to that calibration, not here.
  const corrected=open.some(s=>s.kind==='switch')&&this.instrument?.files.some(f=>f.judged.fate==='taken'||f.judged.fate==='right');
  // A slot emptied by hand is left out, so it is not filled again.
  // Nor does a further reading of some piece go anywhere else by itself.
  const taken=new Set(this.slots.flatMap(s=>this.moreOf(s)));return autofill([...this.slots.filter(s=>known[s.key]),...(corrected?open.filter(s=>s.kind!=='switch'):open)],taken.size?files.filter(f=>!taken.has(f.id)||Object.values(fixed).includes(f.id)):files,fixed);
 }
 /** Without a view the page stays as it was left, with its result. */
 open(view?:'setup'|'design'|'extract',family?:string){this.follow();if(!view){this.go(this.view);if(this.waiting)queueMicrotask(()=>{if(this.waiting)void this.again()});return}this.adopt();if(family==='sol4'){this.ports=4;this.family='solt'}else if(family==='split'){this.family='deembed';this.split=true}else if(METHODS.some(([m])=>m===family))this.family=family as Family;this.go(view)}
 /** The part of the help that fits what is shown. */
 get topic(){return this.view==='design'?'線長設計':this.view==='extract'?'參數萃取':this.view==='compare'?'方法比較':this.view==='pads'?'扣焊墊':this.view==='adapter'?'儀器校正檔':this.family==='deembed'?'去嵌入':this.family==='lrm'||this.family==='lrrm'?'LRM 與 LRRM':'校正'}
 private go(view:View){this.view=view;closePicker();this.result.outdated=this.outdated;if(view==='compare')this.compare.outdated=this.compare.ready&&this.choicesNow().sign!==this.compared;this.render()}
 update(){if(this.follow()){if(this.waiting)void this.again();else this.go('setup');return}const now=this.host.sources().map(s=>s.id+sourceLabel(s)).join();if(now===this.seen)return;this.seen=now;closePicker();this.render()}
 // ---- what the project remembers ----
 /** With a mark when switch terms come out of a state file, so that an older program does not open the project as if there were none. */
 private marked():Record<string,string>{const {[SWITCH_STATE]:_old,...rest}=this.chosen[2],id=Object.entries(rest).find(([k,v])=>/^switch\d$/.test(k)&&v&&this.stateOf(v))?.[1];return {...rest,...(id?{[SWITCH_STATE]:id}:{})}}
 private take():CalibrationSetup{
  const text=(m:Readonly<Record<string,string>>)=>Object.fromEntries(Object.entries(m).map(([k,v])=>[k,v.slice(0,CAL_TEXT)])),short=(v:string)=>v.slice(0,CAL_TEXT);
  return {family:this.family,ports:this.ports,lines:this.lines,split:this.split,apart:this.apart,chosen:{2:this.marked(),4:{...this.chosen[4]}},more:{...this.more},lengths:text(this.lengths),...(this.autoLengths===undefined?{}:{autoLengths:this.autoLengths}),standards:Object.fromEntries(KNOWN.map(k=>[k,{kind:this.standards[k].kind,values:text(this.standards[k].values)}])) as Record<Known,Standard>,plane:this.plane,reflectKind:this.reflectKind,permittivity:short(this.permittivity),lineOhms:short(this.lineOhms),thruDelay:short(this.thruDelay),...(this.joins?{joins:this.joins}:{}),...(this.loadOhms.trim()?{loadOhms:short(this.loadOhms)}:{}),...(this.cutoff.trim()?{cutoff:short(this.cutoff)}:{}),...(this.cutoff.trim()&&this.aspect.trim()?{aspect:short(this.aspect)}:{}),...(this.tangent.trim()?{tangent:short(this.tangent)}:{}),...(this.padInductance.trim()?{padInductance:short(this.padInductance)}:{}),...(this.padBridge.trim()?{padBridge:short(this.padBridge)}:{})};
 }
 private put(s:CalibrationSetup){
  Object.assign(this,{family:s.family,ports:s.ports,lines:s.lines,split:s.split,apart:s.apart,lengths:{...s.lengths},autoLengths:s.autoLengths,plane:s.plane,reflectKind:s.reflectKind,permittivity:s.permittivity,lineOhms:s.lineOhms,thruDelay:s.thruDelay,joins:s.joins,loadOhms:s.loadOhms??'',cutoff:s.cutoff??'',aspect:s.aspect??'',tangent:s.tangent??'',padInductance:s.padInductance??'',padBridge:s.padBridge??''});
  this.chosen[2]={...s.chosen[2]};this.chosen[4]={...s.chosen[4]};this.more[2]=s.more[2];this.more[4]=s.more[4];for(const k of KNOWN)this.standards[k]={kind:s.standards[k].kind,values:{...s.standards[k].values}};
  // A result from before the second port had places of its own is worked out again as it was.
  if(s.family==='sol'&&s.solved&&s.chosen[2].dut1===undefined)for(const k of ['short1','open1','load1','dut1'])this.chosen[2][k]??='';
  // So is one from before a load could tell the impedance of the lines: they had that of the files.
  if(this.lined&&s.solved&&!s.lineOhms.trim())for(const k of LINE_LOADS)this.chosen[2][k]??='';
  // And one from before a line could tell what the load of either port is.
  if(this.matched&&s.solved)for(const k of [MATCH_LINE,...MATCH_VALUES])this.chosen[2][k]??='';
 }
 /** The setup with everything that was read from file names written out, so that later files or names cannot change it. */
 private pinned():CalibrationSetup{
  const s=this.take(),c=this.choices,lined=this.lined;
  return {...s,lines:this.family==='mtrl'?this.lineTotal:s.lines,chosen:{...s.chosen,[this.width]:{...s.chosen[this.width],...Object.fromEntries(this.slots.map(q=>[q.key,c[q.key]??''])),...this.instrumentKept()}},...(this.halves?{joins:this.joins??'12,34,13' as const}:{}),...(lined?{reflectKind:this.reflect}:{}),...(lined&&!this.timed?{lengths:{...s.lengths,...Object.fromEntries(this.slots.filter(q=>q.kind==='line'||q.kind==='thru').map(q=>[q.key,this.lengthOf(q.key).slice(0,CAL_TEXT)]))}}:{})};
 }
 /** Which state file a result was corrected with, or that it was left out by hand. */
 private instrumentKept():Record<string,string>{const q=this.instrument;return !q||this.width===4?{}:q.on?{[INSTRUMENT]:q.id}:this.chosen[2][INSTRUMENT]===''?{[INSTRUMENT]:''}:{}}
 /** Files of all devices, the one on the board first. */
 private get devices():string[]{const first=this.choices.dut,slot=this.slots.find(s=>s.kind==='dut')!,files=this.files();return [...new Set([...(first?[first]:[]),...this.more[this.width].filter(id=>'ports' in filePorts(slot,files.find(f=>f.id===id)?.net))])]}
 private set devices(ids:readonly string[]){this.chosen[this.width].dut=ids[0]??'';this.more[this.width]=ids.slice(1)}
 /** Looking at another method is not a change of the work; other files, lengths or standards are. */
 private work(s:CalibrationSetup){const {family:_f,ports:_p,lines:_l,split:_s,solved:_r,...rest}=this.withPads(s);return JSON.stringify(rest)}
 /** The pads are taken off after the calibration, so they are no part of what it was made from. Given another setup, its pads are put in. */
 private withPads(s:CalibrationSetup,from?:CalibrationSetup):CalibrationSetup{
  const {padInductance:_l,padBridge:_g,...rest}=s,own=Object.fromEntries(Object.entries(s.chosen[2]).filter(([k])=>!PAD_PLACES.includes(k))),more=Object.fromEntries(PAD_PLACES.flatMap(k=>from&&k in from.chosen[2]?[[k,from.chosen[2][k]]]:[]));
  return {...rest,chosen:{...s.chosen,2:{...own,...more}},...(from?.padInductance===undefined?{}:{padInductance:from.padInductance}),...(from?.padBridge===undefined?{}:{padBridge:from.padBridge})};
 }
 private padsOf(s:CalibrationSetup){return JSON.stringify([...PAD_PLACES.map(k=>s.chosen[2][k]??''),s.padInductance??'',s.padBridge??''])}
 private get outdated(){return !!this.solved&&ordered(this.withPads(this.pinned()))!==this.solved.pinned}
 private keep(){
  if(this.waiting||this.host.calibration()!==this.kept)return;const live=this.take(),next=this.solved&&this.solved.live===this.work(live)?this.withPads(this.solved.setup,live):live,old=this.kept??emptyCalibration;if(ordered(next)===ordered(old))return;
  const before=this.kept;this.kept=next;if(!this.host.setCalibration(next,!next.solved&&!old.solved&&this.work(next)===this.work(old)&&this.padsOf(next)===this.padsOf(old)))this.kept=before;
 }
 /** Another project was opened: its settings replace the ones here. */
 private follow():boolean{
  const now=this.host.calibration();if(now===this.kept)return false;
  this.kept=now;this.turn++;this.working=false;this.solved=undefined;this.result.clear();this.extract.forget();this.compare.clear();this.pads.clear();this.compared='';this.put(now??emptyCalibration);this.waiting=!!now?.solved;this.view='setup';return true;
 }
 /** Work the stored result out again from the original files, and say whether it is still the same. */
 private async again(){this.adopt();const s=this.kept,old=s?.solved;if(!s||!old)return;this.go('setup');const ids=Object.keys(old).filter(id=>old[id].common);await this.start(!!old[this.runs()[0]?.key]?.common,s,new Set(ids))}
 /** From here on the settings of the opened project are the ones on screen, and its result still belongs to them. */
 private adopt(){if(!this.waiting)return;this.waiting=false;this.solved={live:this.work(this.take()),pinned:ordered(this.withPads(this.pinned())),setup:this.kept!}}
 render(){
  this.seen=this.host.sources().map(s=>s.id+sourceLabel(s)).join();
  this.keep();
  this.setup.hidden=this.view!=='setup';this.process.hidden=this.view!=='steps';this.fail.hidden=this.view!=='fail';this.result.root.hidden=this.view!=='result';this.design.root.hidden=this.view!=='design';this.extract.root.hidden=this.view!=='extract';this.compare.root.hidden=this.view!=='compare';this.pads.root.hidden=this.view!=='pads';this.adapter.root.hidden=this.view!=='adapter';
  if(this.view==='steps')this.drawProcess();else if(this.view==='design')this.design.render();else if(this.view==='extract')this.extract.render(this.files());else if(this.view==='compare')this.compare.render();else if(this.view==='pads')this.drawPads();else if(this.view==='adapter')this.drawAdapter();else if(this.view==='result')this.result.refresh(this.files());else if(this.view==='setup'){this.drawBoards();this.drawSpare();this.drawSide()}this.changed();
 }
 // ---- boards and their files ----
 private label(s:Slot):string{
  if(s.kind==='dut')return this.family==='sol'?'待測件　埠 '+(s.ports[0]+1):'待測件';if(s.kind==='line'&&s.ports.length>1&&this.width===2)return this.lineTotal>1&&s.key!==MATCH_LINE?'傳輸線 '+s.key.slice(4,-3):'傳輸線';
  if(s.ports.length===1)return NAMES[s.kind]+'　埠 '+(s.ports[0]+1);
  return s.ports.length===2&&this.width===4?`${NAMES[s.kind]}　埠 ${s.ports[0]+1} 接埠 ${s.ports[1]+1}`:NAMES[s.kind];
 }
 /** Files that came while the page is open; one dropped on a board belongs there. */
 arrived(ids:readonly string[]){
  if(this.view==='extract'){this.extract.arrived();return}
  const key=this.aim,s=this.slots.find(q=>q.key===key);this.aim=undefined;if(!s||this.view!=='setup')return;const files=this.files(),id=ids.find(i=>'ports' in filePorts(s,files.find(f=>f.id===i)?.net));
  if(!id){this.host.report(`這個檔案不能用在「${this.label(s).replace('　',' ')}」`);return}
  // More devices than one may be dropped together.
  if(s.key==='dut'&&ids.length>1)this.devices=ids.filter(i=>'ports' in filePorts(s,files.find(f=>f.id===i)?.net));else this.put1(s,id);this.host.report(`「${this.label(s).replace('　',' ')}」用 ${files.find(f=>f.id===id)!.name}`);this.render();
 }
 private put1(s:Slot,v:string){this.chosen[this.width][s.key]=v;this.setMore(s,[]);if(s.kind==='dut')this.more[this.width]=this.more[this.width].filter(q=>v&&q!==v);if(s.kind==='line'||s.kind==='thru')delete this.lengths[s.key]}
 private field(s:Slot,label=this.label(s),choices=this.choices):HTMLElement{
  const id=choices[s.key]??'',file=this.host.sources().find(f=>f.id===id);
  // A state file holds the terms of both directions.
  const both=(v:string)=>{if(s.kind==='switch'&&this.width===2&&this.stateOf(v))for(const q of this.slots)if(q.kind==='switch'&&!choices[q.key])this.put1(q,v)};
  const more=id?this.moreOf(s):[],field=fileField(label,file&&shortName(file)+(more.length?`　共 ${more.length+1} 次，取平均`:''),b=>openPicker(this.host,b,this.label(s).replace('　',' '),()=>this.rows(s,choices),id,v=>{this.put1(s,v);both(v);this.render()},undefined,
   id&&AGAIN.has(s.kind)?[[more.length?`共 ${more.length+1} 次`:'同一件量了好幾次',()=>this.several(s,field.querySelector<HTMLElement>('.b-field')!)]]:[]),s.optional,s.key);return field;
 }
 /** Further readings of the piece in a place. */
 private moreOf(s:Slot):string[]{if(!AGAIN.has(s.kind))return [];const files=this.files(),first=this.chosen[this.width][s.key];return !first?[]:againOf(this.chosen[this.width],s.key).filter(id=>id!==first&&files.some(f=>f.id===id&&f.net))}
 private setMore(s:Slot,ids:readonly string[]){const c=this.chosen[this.width];for(let n=2;n<=MOST_AGAIN;n++)delete c[againKey(s.key,n)];ids.slice(0,MOST_AGAIN-1).forEach((id,i)=>{c[againKey(s.key,i+2)]=id})}
 /** Files of one piece that was taken off and put on again: they have to fit the first one, because they are averaged point by point. */
 private several(s:Slot,from:HTMLElement){
  const c=this.choices,first=c[s.key],net=this.files().find(f=>f.id===first)?.net,name=this.label(s).replace('　',' ');if(!net)return;
  // A file that holds both ports stands in both places, and so do its further readings.
  const places=this.slots.filter(q=>q.key===s.key||q.kind===s.kind&&c[q.key]===first);
  const fits=(n:NetworkView|undefined)=>{if(!n)return undefined;try{averaged([net,n]);return undefined}catch(e){return (e as Error).message}};
  openPicker(this.host,from,`${name}：同一件拆下再接上的檔案，取平均`,()=>this.rows(s,this.choices).map(r=>({...r,best:false,used:r.id===first||this.moreOf(s).includes(r.id)?undefined:r.used,reason:r.reason??(r.id===first?undefined:fits(r.net))})),'',()=>{},
   {on:[first,...this.moreOf(s)],set:ids=>{if(ids.length>MOST_AGAIN){this.host.report(`最多 ${MOST_AGAIN} 個`);return}keepPopover(()=>{for(const q of places){this.chosen[this.width][q.key]=ids[0]??'';this.setMore(q,ids.slice(1))}this.render()})}});
 }
 /** One set of standards serves any number of devices. */
 private others():HTMLElement{
  const slot=this.slots.find(s=>s.kind==='dut')!,n=this.devices.length,b=act(n>1?`共 ${n} 顆`:'一次校多顆',()=>openPicker(this.host,b,'待測件，可選多個',()=>this.rows(slot,this.choices).map(r=>({...r,best:false})),'',()=>{},{on:this.devices,set:ids=>{this.devices=ids;this.render()}}),'b-link b-accent');
  b.setAttribute('aria-haspopup','listbox');return b;
 }
 private rows(s:Slot,choices:Record<string,string>){
  // A state file holds switch terms too. Its name does not say so, and it is never taken by itself.
  const all=this.files(),held=s.kind==='switch'&&this.width===2?all.filter(f=>this.stateOf(f.id)):[],files=[...all.filter(f=>!held.includes(f)),...held.map(f=>({...f,net:this.fits(s,f.id,all)}))],slots=this.slots;
  return rank(s,files).map(o=>{if(held.some(f=>f.id===o.id)){const own=this.endsOf(o.id);return {...o,best:false,...(typeof own==='string'?{reason:own}:{}),net:undefined,info:own&&typeof own==='object'?['校正檔',frequencyRange(own.freqHz.at(0)??0,own.freqHz.at(own.freqHz.length-1)??0),`${own.freqHz.length} 點`]:[],part:'用 由它算出的切換項',used:undefined}}
   const n=files.find(f=>f.id===o.id)?.net,count=n?.freqHz.length??0,other=slots.find(q=>q.key!==s.key&&choices[q.key]===o.id&&n&&(p=>'ports' in p&&p.ports.join()===o.ports?.join())(filePorts(q,n)));
   const part=o.ports&&n&&o.ports.length<n.ports?'用 S'+o.ports.map(p=>p+1).join('')+(o.ports.length===1?o.ports[0]+1:''):'';
   const extra=s.kind!=='dut'&&this.more[this.width].includes(o.id),again=slots.find(q=>q.key!==s.key&&this.moreOf(q).includes(o.id));
   return {...o,net:n,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(count-1)??0),`${count} 點`]:[],part,used:other??again?this.label((other??again)!).replace('　',' '):extra?'待測件':undefined};
  });
 }
 private lengthOf(key:string):string{
  if(this.lengths[key]!==undefined)return this.lengths[key];const id=this.choices[key],f=this.files().find(v=>v.id===id),m=f&&nameHints(f.name).lengthM;return m!==undefined?String(Number((m*1e3).toPrecision(6))):key.startsWith('thru')?'0':'';
 }
 private lengthField(key:string,label:string){const e=entry(label+'長度 (mm)',this.lengthOf(key),v=>{this.lengths[key]=v;this.render()},true);e.classList.add('b-length');const f=this.lengths[key]===undefined&&this.files().find(v=>v.id===this.choices[key]),guess=f&&nameHints(f.name).unsure;return el('label','b-slot',el('span','b-slot-label'+(guess?' b-guess':''),guess?'長度，請確認':'長度'),el('span','b-unit',e,el('span','','mm')))}
 private picture(name:string,label:string){const p=el('div','b-board '+'b-img-'+name);p.setAttribute('role','img');p.setAttribute('aria-label',label);return p}
 private drawBoards(){
  const slots=this.slots,c=this.choices,of=(kind:SlotKind)=>slots.filter(s=>s.kind===kind),wide=this.width===4,box=this.boards;
  box.className='b-boards '+this.method+(wide?' four':'');
  if(this.family==='deembed'){
   const f=this.split?[['扣掉','直通板',of('thru')[0]],['留下','待測件',of('dut')[0]]] as const:[['扣掉','左側治具',of('left')[0]],['留下','待測件',of('dut')[0]],['扣掉','右側治具',of('right')[0]]] as const;
   const plane=el('div','b-plane',el('span','','扣完後的參考面'));
   refill(box,el('div','b-embed',el('div','b-embed-files',...f.map(([what,name,s])=>{const n=this.field(s,name,c);n.querySelector('.b-slot-label')!.prepend(el('b',what==='扣掉'?'off':'keep',what),' ');if(s.kind==='dut')n.append(this.others());return n})),el('div','b-embed-board',this.picture(wide?'dut4':'dut','待測件電路板'),plane),
    el('p','b-note',this.split?(wide?'直通板的埠 1、2 朝左，埠 3、4 朝右；1 接 3、2 接 4。':'直通板是左右治具直接相接，軟體會把它分成左右兩半。'):wide?'治具檔：埠 1、2 朝外側的左邊，埠 3、4 朝右。':'治具檔的埠 1 都朝左。',' ',...([act(this.split?'改用左右治具各一個檔':'只有直通板也可以',()=>{this.split=!this.split;this.render()},'b-link b-accent')]))));
   return;
  }
  const rows:HTMLElement[]=[],use=(name:string)=>el('span','b-board-use',name==='待測件'?'要校正的元件':USE[this.family]?.[name.startsWith('反射')?'reflect':name.startsWith('傳輸線')?'line':({短路:'short',開路:'open',匹配:'load',直通:'thru'} as const)[name as '短路']]??''),add=(pic:string,name:string,left:HTMLElement|null,right:HTMLElement[],cls='')=>rows.push(el('div','b-board-row '+cls+(right.filter(n=>n.matches('.b-slot')).length+(left?1:0)>1&&!left?.querySelector('.b-length')?'':' one'),this.picture(pic,name+'電路板'),el('b','b-board-name',name),el('div','b-board-files',el('div','b-board-left',left),el('div','b-board-right',...right)),use(name)));
  // Four ports: 1 and 2 on the left of the board, 3 and 4 on the right, as they are printed on it.
  const add4=(pic:string,name:string,list:Slot[])=>rows.push(el('div','b-board-row',this.picture(pic+'4',name+'，四埠電路板'),el('b','b-board-name',name),el('div','b-board-files',...list.map(q=>this.field(q,short(q),c))),use(name)));
  // A thru or line joins two ports at a time, so there is one board for every pair.
  const pairs=(pic:string,name:string,list:Slot[],length:HTMLElement|null)=>rows.push(el('div','b-board-row pairs',this.picture(pic,name+'電路板'),el('b','b-board-name',name),el('div','b-board-files',length,...list.map(q=>{const n=el('div','b-pair',this.field(q,short(q),c));n.setAttribute('role','group');n.setAttribute('aria-label',`${name}，埠 ${q.ports[0]+1} 接埠 ${q.ports[1]+1}`);return n})),use(name)));
  const short=(s:Slot)=>s.ports.length===1?'埠 '+(s.ports[0]+1):s.ports.length===2?`埠 ${s.ports[0]+1} 接埠 ${s.ports[1]+1}`:this.label(s);
  const standard=(kind:'short'|'open'|'load'|'reflect',pic:string)=>{const s=of(kind),name=kind==='reflect'?'反射（短路或開路）':NAMES[kind];if(wide)add4(pic,name,s);else if(s.length===1)add(pic,name,null,[this.field(s[0],name,c)]);else add(pic,name,this.field(s[0],'埠 1',c),[this.field(s[1],'埠 2',c)])};
  const delays=this.lineDelays(),pair=(list:Slot[],pic:string,name:string,at=-1)=>{const len=at>=0&&!this.timed?this.lengthField(list[0].key,name):null,late=typeof delays==='object'&&at>0?el('span','b-board-late',longer(delays[at]-delays[0])):null;if(wide)pairs(pic,name,list,len??late);else if(late)add(pic,name,null,[this.field(list[0],name,c),late]);else add(pic,name,len,[this.field(list[0],name,c)])};
  if(this.family==='lrm')for(const k of ['short','load'] as const)standard(k,k);
  if(this.family==='solt'||this.family==='sol'||this.family==='lrrm')for(const k of ['short','open','load'] as const)standard(k,k);
  if(this.family==='solt'||this.matched)pair(of('thru'),'thru','直通');
  if(this.matched)pair(of('line'),'line1','傳輸線');
  if(this.family==='trl'||this.family==='mtrl'){
   pair(of('thru'),'thru','直通',0);const all=of('line'),n=wide?3:1;
   for(let k=0;k<this.lineTotal;k++)pair(all.slice(k*n,k*n+n),'line'+Math.min(3,k+1),this.lineTotal>1?'傳輸線 '+(k+1):'傳輸線',k+1);
   standard('reflect',this.reflect==='open'?'open':'short');if(of('load').length)standard('load','load');
  }
  const [dut,second]=of('dut');if(second)add('dut','待測件',this.field(dut,'待測件　埠 1',c),[this.others(),this.field(second,'埠 2',c)],'dut');else add(wide?'dut4':'dut','待測件',null,[this.field(dut,'待測件',c),this.others()],'dut');
  const dutRow=rows.pop()!;refill(box,el('h2','','待測件'),dutRow,el('h2','','校正板'),...rows);
 }
 /** Boards that are there but that this method does without. They are still of use: lines to test with, pads to take off. */
 private drawSpare(){
  const list:HTMLElement[]=[],own=new Set(this.slots.map(s=>s.kind)),row=(pic:string,name:string,fields:HTMLElement[],why:string,lack=false)=>{const n=el('div','b-board-row'+(fields.length>1?'':' one')+(lack?' lack':''),this.picture(pic,name+'電路板'),el('b','b-board-name',name),el('div','b-board-files',...fields),el('span','b-board-use',why));list.push(n)};
  if(this.width===2&&this.family!=='sol'&&this.family!=='deembed'&&this.files().length){
   if(!own.has('open'))this.as('lrrm',()=>{const c=this.choices,q=this.slots.filter(s=>s.kind==='open');if(q.some(s=>c[s.key]))row('open','開路',q.map((s,i)=>this.field(s,'埠 '+(i+1),c)),'LRRM、SOLT 才會用到')});
   if(!own.has('load'))this.as('lrrm',()=>{const c=this.choices,q=this.slots.filter(s=>s.kind==='load');if(q.some(s=>c[s.key]))row('load','匹配',q.map((s,i)=>this.field(s,'埠 '+(i+1),c)),'LRM、LRRM、SOLT 才會用到')});
   const first=this.family==='trl'?this.choices['line1:12']:this.matched?this.choices[MATCH_LINE]:undefined;
   if(this.family!=='mtrl')this.as('mtrl',()=>{const c=this.choices;this.slots.filter(s=>s.kind==='line'&&c[s.key]&&c[s.key]!==first).forEach((s,i)=>{const mm=this.lengthOf(s.key);row('line'+Math.min(3,i+1),mm.trim()?mm+' mm 線':'傳輸線 '+(i+1),[this.field(s,'傳輸線',c)],'沒有用到，拿來驗證結果')})});
   for(const [key,kind,why] of [[PAD_OPEN,'padOpen','扣掉焊墊的電容'],[PAD_SHORT,'padShort','扣掉焊墊的電感']] as const){const s:Slot={key,kind,ports:[0,1],optional:true},id=this.padFile(s),f=this.host.sources().find(q=>q.id===id);row(kind==='padOpen'?'padopen':'padshort',NAMES[kind],[fileField(NAMES[kind],f&&shortName(f),b=>openPicker(this.host,b,NAMES[kind]+'的檔案',()=>this.rows(s,this.choices),id,v=>{this.chosen[2][key]=v;this.render()}),true,key)],why,!f)}
  }
  refill(this.spare,...(list.length?[el('h2','','這個方法不用的板子'),...list]:[]));
 }
 /** Short unless the chosen files say open. */
 private get reflect():'short'|'open'{if(this.reflectKind)return this.reflectKind;const f=this.files().find(v=>v.id===this.choices.reflect0);return f&&nameHints(f.name).kind==='open'?'open':'short'}
 // ---- method, state and explanation ----
 private missing():string[]{
  const c=this.choices,whole=this.family==='sol'?this.whole(c):[],out=whole.length?[]:this.slots.filter(s=>!s.optional&&!c[s.key]).map(s=>this.label(s));
  for(const k of KNOWN)if(this.uses(k)&&this.standards[k].kind==='file'&&!c['known-'+k]&&!this.chosen[2]['known-'+k])out.push(NAMES[k]+'的標準件檔案');
  return out;
 }
 private uses(k:Known){return this.family==='solt'||this.family==='sol'&&k!=='thru'}
 private badLength():string|null{
  if(!this.lined)return null;if(this.timed){const d=this.lineDelays();return typeof d==='string'?d:null}const keys=[this.slots.find(s=>s.kind==='thru')!,...this.slots.filter(s=>s.kind==='line'&&s.ports[1]===1)],v=keys.map(s=>this.lengthOf(s.key));
  const i=v.findIndex(t=>!t.trim()||!(number(t)>=0));if(i>=0)return `填上「${i?'傳輸線 '+(this.lineTotal>1?i:''):'直通'}」的長度`.replace(' 」','」');
  const kinds=new Set(v.map(number)).size;return kinds<(v.length>2?2:v.length)?'每條線的長度要不一樣':null;
 }
 /** Seconds that the thru and each line take longer than the shortest, from their files, or why these do not tell. Nothing while one of them is missing, or when the lengths are typed in. */
 private lineDelays():readonly number[]|string|undefined{
  if(!this.timed)return undefined;const c=this.choices,at=this.measured(),pick=(s:Slot|undefined):Pick|undefined=>{const n=s&&at(c[s.key]);return n&&pickOf(s,n)},first=this.slots.filter(s=>(s.kind==='thru'||s.kind==='line')&&s.ports[1]===1).map(pick),sw=this.slots.filter(s=>s.kind==='switch').map(pick);
  return first.every(p=>p)?delaysOf(first as Pick[],sw.every(p=>p)?(sw as Pick[]).slice(0,2):[]):undefined;
 }
 private get state(){const need=this.slots.filter(s=>!s.optional).length*(this.family==='sol'?Math.max(1,this.whole().length):1),miss=this.missing(),length=miss.length?null:this.badLength();return {need,miss,length,ready:!miss.length&&!length}}
 ribbon():Group[]{
  const {miss,length,ready}=this.state,setup=this.view==='setup',to=(run:()=>void)=>()=>{run();this.go('setup')},total=this.lineTotal,what=this.family==='deembed'?'開始扣除':'開始校正',all=this.ports===2&&this.family!=='deembed'&&this.any;
  const busy=this.working&&'計算中',tool=(icon:string,text:string,view:View,off:string|false=false):Tool=>({icon,text,small:true,on:this.view===view,off,run:()=>this.go(this.view===view?'setup':view)});
  return [
   {name:'步驟',tools:[{icon:'files',text:'量測檔案',on:setup||this.view==='fail',run:()=>this.go('setup')},
    {icon:'versus',text:'方法比較',main:all&&setup,on:this.view==='compare',off:busy||(this.compare.ready?false:this.ports===4?'四埠還不能比較':!this.any&&'還沒有一種方法的檔案到齊'),run:()=>this.weigh()},
    {icon:'fx',text:'計算過程',on:this.view==='steps',run:()=>this.go('steps')},
    {icon:'chart',text:'校正結果',on:this.view==='result',off:!(this.result.ready&&this.solved)&&'還沒有結果',run:()=>this.go('result')}]},
   {name:'校正方法',rows:[[{kind:'pick',label:'校正方法',options:METHODS.map(([m,text])=>[m,text] as const),value:this.family,wide:104,run:v=>this.choose(v as Family)}],[2,4].map(n=>({kind:'flag' as const,label:n+' 埠',face:n+' 埠',on:this.width===n,run:to(()=>{this.ports=n as 2|4;if(n===4&&['sol','lrm','lrrm'].includes(this.family))this.family='solt'})}))]},
   {name:'計算',tools:[{icon:'run',text:this.working?'計算中':what,main:!all,off:busy||!ready&&(length??`還差 ${miss.length} 個檔案：${miss.slice(0,3).join('、').replaceAll('　',' ')}${miss.length>3?'…':''}`),run:()=>{this.go('setup');void this.start()}},
    ...(this.family==='mtrl'?[{icon:'plus',text:'加一條線',small:true,off:total>=8&&'已經是最多條',run:to(()=>{this.lines=Math.min(8,total+1)})},{icon:'minus',text:'少一條線',small:true,off:total<=2&&'至少要兩條線',run:to(()=>{this.lines=total-1})}]:[])]},
   {name:'設定',tools:[{icon:'standard',text:'標準件與選項',small:true,on:setup&&this.options&&this.method!=='deembed',off:this.method==='deembed'&&'去嵌入不需要標準件',run:to(()=>{this.options=setup?!this.options:true})},tool('state','儀器校正檔','adapter',this.width===4?'四埠還不能用儀器的校正檔':!this.states().length&&'先匯入儀器存的 .csa 檔'),{...tool('pads','扣焊墊','pads',!this.padTarget&&'先校正一個一埠或二埠的待測件'),run:()=>this.go(this.view==='pads'?'result':'pads')}]},
   {name:'工具',tools:[tool('ruler','線長設計','design'),tool('extract','參數萃取','extract')]}];
 }
 private choose(m:Family){this.family=m;if(m==='sol'||m==='lrm'||m==='lrrm')this.ports=2;this.go(this.view==='steps'?'steps':'setup')}
 private drawSide(){
  const c=this.choices,{need,miss,length,ready}=this.state;
  const some=need-miss.length,title=this.working?'計算中'+this.progress:ready?`${need} 個檔案都對上了`:length??(some?`還差 ${miss.length} 個檔案`:'選檔案'),sub=ready&&this.result.ready&&this.outdated?'設定改過，重新校正後結果才會更新':ready&&this.half(c)?this.half(c):ready?this.lined&&!this.timed?'長度與檔名點一下就能改':'檔名點一下就能換':length?this.timed?'換檔案，或在「標準件與選項」改成自己填線長':'單位是 mm':some?miss.slice(0,3).join('、').replaceAll('　',' ')+(miss.length>3?'…':''):'把量測檔拖進來，會自動對到板子上';
  const top=this.side.scrollTop,list=METHODS.map(([m,text,made])=>{const can=this.as(m,()=>this.width===4||m!=='lrm'&&m!=='lrrm'&&m!=='sol'?this.state.ready:this.ports===2&&this.state.ready),b=act('',()=>this.choose(m),'b-method',text),boards=el('span','',made);boards.setAttribute('aria-hidden','true');b.append(el('b','',text),boards);b.setAttribute('aria-description',made+(can?'，檔案到齊':'，檔案還沒到齊'));b.setAttribute('aria-pressed',String(m===this.family));b.classList.toggle('can',can);b.title=can?'檔案到齊':'檔案還沒到齊';return b}),values=this.found();
  const line=this.instrumentLine();refill(this.head,el('h1','',title),el('p','b-note',sub),...(line?[line]:[]));
  refill(this.side,...(this.options&&this.method!=='deembed'?[el('h2','','標準件與選項'),this.drawOptions(c)]:[]),el('h2','','校正方法'),...list,...(values.length?[el('h2','','從檔案算出來的值'),...values]:[]));this.side.scrollTop=top;
 }
 /** Values that came out of the measured files, none of them typed in. */
 private found():HTMLElement[]{
  const row=(name:string,value:string,from:string)=>el('div','b-found',el('span','',name),el('b','',value),el('small','',from)),out:HTMLElement[]=[],q=this.instrument;if(this.width!==2)return out;
  try{const all=this.family==='lrrm',load=this.as(all?'lrrm':'lrm',()=>this.missing().length?undefined:loadOf(this.job()));if(load)out.push(row('匹配的電感',quantity(load.henries,'H',3),`${all?'開路':'短路'}、匹配、直通`))}catch{/* the reason stands with the options */}
  const line=this.lineValue();if(line)out.push(typeof line==='string'?row('線的阻抗','算不出來',line):row('線的阻抗',ohms(line.ohms),'直通、傳輸線、反射、匹配'));
  if(q&&!q.check.adapter.odd&&!q.check.adapter.none)out.push(row('轉接頭',missing(q.check.adapter),q.name));return out;
 }
 /** Impedance of the lines from their files and a load, or why it cannot be found; nothing when it is typed in or no load is there. */
 private lineValue():LineValue|string|undefined{if(!this.lined||this.width!==2||this.missing().length||this.badLength())return undefined;try{return lineOf(this.job())}catch{return undefined}}
 /** How the method in use works, step by step, with what the files gave and where it was published. */
 private drawProcess(){
  const box=methodSteps(this.method,this.width,this.unknownThru,this.inTime),more=explained(this.method,this.unknownThru,this.inTime);box.querySelectorAll('.w-step').forEach((n,i)=>{if(more[i])n.insertBefore(el('p','b-why',more[i]),n.lastElementChild)});
  const name=METHODS.find(([m])=>m===this.family)!,papers=topicOf(this.topic)?.papers??[],values=this.found();
  refill(this.process,el('div','b-process-main',el('h1','',(this.unknownThru?'SOLR':name[1])+' 怎麼算'),el('p','b-note','用到的板子：'+name[2],'　',act('完整推導',()=>this.theory(this.family),'b-link b-accent')),box),el('div','b-process-side',...(values.length?[el('h2','','從檔案算出來的值'),...values]:[]),...(papers.length?[el('h2','','文獻'),el('ol','',...papers.map(p=>el('li','',p)))]:[])));
 }
 /** One line on what the calibration of the analyzer changes. */
 private instrumentLine():HTMLElement|null{
  const q=this.instrument;if(!q)return null;const a=q.check.adapter,late=missing(a),off=this.chosen[2][INSTRUMENT]===''&&q.files.some(f=>f.judged.fate==='taken');
  return el('p','b-note b-cal-instrument'+(a.odd||off?' b-bad':''),a.odd?'這份校正算不出轉接頭':a.none?'儀器的校正沒有漏算':q.on?`已扣掉轉接頭 ${late}`:off?`沒有扣轉接頭 ${late}`:q.files.some(f=>f.judged.fate==='unclear')?`兩個方向差 ${late}，沒有扣`:q.files.some(f=>f.judged.fate!=='free')?'量測檔不用扣轉接頭':`${leftOut(a)}的轉接頭 ${late}`,' ',act('細節',()=>this.go('adapter'),'b-link b-accent','儀器校正檔的細節'));
 }
 /** One port of two is there, and something was chosen for the other. */
 private half(c:Record<string,string>):string{
  if(this.family!=='sol')return '';const [p]=this.whole(c),rest=this.places(1-p),lack=rest.filter(s=>!c[s.key]);return p===undefined||!lack.length||lack.length===rest.length?'':`埠 ${2-p} 還差 ${lack.length} 個檔案，先只算埠 ${p+1}`;
 }
 private drawOptions(c:Record<string,string>):HTMLElement{
  const box=el('div','b-cal-options'),line=(name:string,...n:(Node|string)[])=>box.append(el('div','b-opt',el('span','',name),...n)),again=()=>this.render();
  if(this.family==='trl'||this.family==='mtrl'){
   line('參考面',choice('參考面',[['thru-midpoint','直通的正中央'],['thru-ends','直通的兩端']],this.plane,v=>{this.plane=v;again()}));
   if(this.plane==='thru-midpoint')line('線長',choice('線長',[['files','從檔案算'],['typed','自己填']],this.timed?'files':'typed',v=>{this.autoLengths=v==='files';again()}));
   else box.append(el('p','b-note','參考面在直通的兩端時，線長要自己填。'));
   line('反射板',choice('反射板種類',[['short','短路'],['open','開路']],this.reflect,v=>{this.reflectKind=v;again()}));
   if(!this.timed){const e=entry('等效介電常數',this.permittivity,v=>{this.permittivity=v;again()},true);e.placeholder='從線自動算';line('等效介電常數',e)}
   const z=entry('線的阻抗',this.lineOhms,v=>{this.lineOhms=v;again()},true),own=this.lineValue(),typed=!!this.lineOhms.trim(),found=!typed&&typeof own==='object'?own:undefined,rest:Node[]=[];z.placeholder=found?found.ohms.toFixed(1):'和檔案相同';
   const field=el('div','b-opt',el('span','','線的阻抗'),el('span','b-unit',z,el('span','','Ω')));if(found){line('線的阻抗',el('span','',ohms(found.ohms)));rest.push(field)}else box.append(field);
   if(this.width===2&&!this.lineOhms.trim())box.append(el('p','b-note'+(typeof own==='string'?' b-bad':''),typeof own==='object'?`由匹配算出：埠 1 是 ${ohms(own.ports[0])}，埠 2 是 ${ohms(own.ports[1])}，用到 ${frequencyRange(own.from,own.to)}。匹配當作電阻、電感和電容，和量測平均差 ${share(own.misfit)}。這是平均值，計算時每個頻率各用各的。`:own?`由匹配算不出來：${own}。先當作和檔案相同。`:'放進兩埠的匹配就會自動算。沒有匹配也沒有填時，當作和檔案相同；線其實不是這個值時，所有阻抗都會差同樣的比例。'));
   if(this.width===2&&!this.lineOhms.trim()&&LINE_LOADS.every(k=>c[k]))this.resistance(box,'兩埠用同一個值。');
   if(this.width===2&&(typed||LINE_LOADS.every(k=>c[k])))rest.push(...this.losses(typed?'沒填時，線的阻抗當作每個頻率都一樣；導體很薄的線（薄膜、晶片上）差最多，FR-4 上差不多。':'沒填時當作 0。'));
   this.switches(box,c);this.further(box,rest,!!this.tangent.trim());return box;
  }
  if(this.family==='lrm'||this.family==='lrrm'){
   let load;try{const j=this.missing().length?undefined:this.job();load=j&&loadOf(j)}catch(e){load=(e as Error).message}
   const all=this.family==='lrrm',reflect=all?'開路':'短路',told=MATCH_VALUES.some(k=>c[k]),value=typeof load==='object'?load:undefined,own=value?.line,same=`${all?'短路和開路':'短路'}不必知道是多少，只要兩埠一樣。`;if(!told)this.resistance(box,c[MATCH_LINE]?'兩埠用同一個值。':'');
   if(typeof load==='string')box.append(el('p','b-note b-bad',load));
   else if(own)box.append(el('div','b-opt-group',el('p','b-opt-head','匹配的值'),...own.parts.map((v,p)=>el('p','b-note',`埠 ${p+1}：${partsText(own.load.ohms,v)}`))),el('p','b-note',`由傳輸線在 ${frequencyRange(own.from,own.to)} 算出兩埠各自的值，和量測平均差 ${share(own.misfit)}。${same}`),...(value!.turn!<SHORT_LINE?[el('p','b-note b-bad',shortLine(value!.turn!))]:[]));
   else if(!told){
    line('匹配的電感',el('span','',value?quantity(value.henries,'H',3)+(value.henries<0?'（偏電容）':''):'檔案到齊後算出'));
    box.append(el('p','b-note',`${value?.points?`由${reflect}、匹配和直通的檔案，在 ${frequencyRange(value.from,value.to)} 算出`:'由檔案算出'}，不用填。算的時候當作${reflect}沒有損耗、兩埠的匹配一樣。${same}`),
     value?.lost?el('p','b-note b-bad',`傳輸線用不上：${value.lost}。先當作兩埠的匹配一樣。`):c[MATCH_LINE]?'':el('p','b-note','放進一條比直通長的傳輸線，就能算出兩埠的匹配各是多少，高頻會準很多。'));
   }
   const rest:Node[]=[...(!told&&c[MATCH_LINE]?this.losses('沒填時當作 0。'):[]),el('div','b-opt-group',el('p','b-opt-head','匹配的已知值'),el('div','b-opt-files',...this.slots.filter(q=>q.kind==='value').map(q=>this.field(q,'埠 '+(q.ports[0]+1),c))))];
   if(told)rest.push(el('p','b-note',`量過或廠商給的 S1P。只選一個時兩埠都用它。電阻、電感和傳輸線都不再用到。${same}`));
   this.switches(box,c);this.further(box,rest,told||!!this.tangent.trim());return box;
  }
  if(this.method==='split'){if(this.width===2)line('左右治具',choice('左右治具',[['apart','可以不一樣'],['equal','完全一樣']],this.apart?'apart':'equal',v=>{this.apart=v==='apart';again()}));box.append(el('p','b-note',this.inTime?'用時域找出直通板的中間，左右各算各的（IEEE 370）。直通板在最高頻要有 3 個波長以上，而且要和待測件的板子做得一樣。':'左右治具必須一樣，而且各自前後對稱。適合很短的直通板。'));return box}
  const guided=this.guided;
  for(const k of KNOWN)if(this.uses(k)){
   const s=this.standards[k];line(NAMES[k],choice(NAMES[k]+'的定義',[['ideal','理想值'],['model','輸入參數'],['file','標準件檔案'],...(k==='thru'?[['unknown','未知，只要兩個方向相同']] as const:[])],s.kind,v=>{s.kind=v;again()}));
   if(s.kind==='model'&&guided&&k==='load'){box.append(el('p','b-note','在波導裡，匹配就是阻抗的基準。'+LOAD_IDEAL));continue}
   if(s.kind==='ideal'&&k==='load')box.append(el('p','b-note',LOAD_IDEAL));
   if(s.kind==='model')box.append(el('div','b-opt-fields',...this.fieldsOf(k).map(([key,name,unit,,start])=>{const e=entry(NAMES[k]+' '+name,s.values[key]??String(start),v=>{s.values[key]=v;delete s.values.misfit;again()},true);return el('label','',el('span','',name),e,el('span','b-opt-unit',unit))}),...(misfit(s)?[el('p','b-note b-bad','參數'+misfit(s)+'，校正結果可能不準')]:[])));
   if(s.kind==='unknown'){
    if(this.width===2&&!this.slots.some(q=>q.kind==='switch'&&c[q.key])){line('直通的反射',choice('直通的反射',[['','不知道'],['1','幾乎沒有']],s.values.matched??'',v=>{if(v)s.values.matched=v;else delete s.values.matched;again()}));box.append(el('p','b-note',this.taken?'切換項從直通算出來，不用另外量。直通實際反射多少，結果大約就差多少。':'直通是短的線或好的轉接頭，又沒有切換項的檔案時，選「幾乎沒有」會準很多；儀器自己校正過的檔案不用選。'))}
    const typed=this.thruDelays,ties=this.slots.filter(q=>q.kind==='thru').map(pairOf),rest:Node[]=[];typed.forEach((v,i)=>{const name=typed.length>1?`直通 ${ties[i]} 的大約延遲`:'直通的大約延遲',e=entry(name,v,w=>{const all=this.thruDelays;all[i]=w;this.thruDelay=all.every(q=>q.trim()===all[0].trim())?all[0]:all.join(';');again()},true);e.placeholder='自動判斷';rest.push(el('div','b-opt',el('span','',typed.length>1?`大約延遲 ${ties[i]}`:'大約延遲'),el('span','b-unit',e,el('span','','ps'))))});
    this.switches(box,c);this.further(box,rest,!!this.thruDelay.trim());
   }
   if(k==='thru'&&this.width===4){
    const star='12,13,14',now=!this.halves?star:this.looseLast?'12,34,13?':'12,34,13';
    line('直通的接法',choice('直通的接法',[[star,'1–2、1–3、1–4'],['12,34,13','1–2、3–4、1–3'],...(this.unknownThru?[]:[['12,34,13?','1–2、3–4、1–3（1–3 未知）']] as const)],now,v=>{/* A delay that was typed belongs to a pair of ports. */if(this.thruDelay.includes(';'))this.thruDelay='';this.joins=v as CalibrationSetup['joins'];again()}));
    box.append(el('p','b-note',this.looseLast?'1–3 只要兩個方向相同，可以是轉接頭或彎的線。切換項由 1–2 和 3–4 算出來，不用另外量。':this.unknownThru?'1–2 和 3–4 要是能直接相接，把直通改成已知，再選「1–3 未知」，就不用切換項的檔案。':'埠 1、3 不好直接相接時，選「1–3 未知」，這一條用什麼接都可以。'));
    if(this.looseLast){const e=entry('直通 1–3 的大約延遲',this.thruDelays[2],w=>{this.thruDelay=w.trim()?`;;${w}`:'';again()},true);e.placeholder='自動判斷';this.further(box,[el('div','b-opt',el('span','','大約延遲 1–3'),el('span','b-unit',e,el('span','','ps')))],!!this.thruDelay.trim())}
   }
   if(s.kind==='file'){const slot:Slot={key:'known-'+k,kind:k,ports:k==='thru'?[0,1]:[0]},id=this.chosen[2][slot.key]??'',f=this.host.sources().find(v=>v.id===id);box.append(el('div','b-opt-files',fileField('廠商或已知值的檔案',f&&shortName(f),b=>openPicker(this.host,b,NAMES[k]+'的標準件',()=>this.rows(slot,c).map(r=>({...r,best:false})),id,v=>{this.chosen[2][slot.key]=v;again()}))))}
  }
  if(this.asksGuide){
   const e=entry('波導的截止頻率',this.cutoff,v=>{this.cutoff=v;again()},true);e.placeholder='同軸';line('波導的截止頻率',el('span','b-unit',e,el('span','','GHz')));
   if(guided){
    if(KNOWN.some(k=>this.uses(k)&&this.standards[k].kind==='model'&&number(this.standards[k].values.lossGohmPerS??'0'))){const a=entry('波導的高寬比',this.aspect,v=>{this.aspect=v;again()},true);a.placeholder='0.5';line('波導的高寬比',a);box.append(el('p','b-note','只用來算損耗。圓波導填 1.195。'))}
    box.append(el('p','b-note'+(this.standards.open.kind==='ideal'?' b-bad':''),GUIDE_OPEN),el('p','b-note','延遲填同樣長度在真空中的時間，校正件手冊寫的就是這個值。'));
   }
  }
  const iso=this.slots.find(q=>q.kind==='isolation');if(iso){box.append(el('div','b-opt-group',el('p','b-opt-head','隔離（沒有就不用選）'),el('div','b-opt-files',this.field(iso,'兩埠都接匹配',c))))}
  const pick=el('input');pick.type='file';pick.accept='.rfkit,.json';pick.hidden=true;pick.setAttribute('aria-label','校正件檔');pick.onchange=()=>{const f=pick.files?.[0];if(f)void this.openKit(f)};
  box.append(el('div','b-cal-links',act('儲存校正件',()=>this.saveKit(),'b-link'),act('開啟校正件',()=>pick.click(),'b-link'),pick));
  return box;
 }
 /** The thru is said to reflect nothing, and no file says what the switch terms are. */
 private get taken():boolean{const c=this.choices;return this.unknownThru&&this.width===2&&!!this.standards.thru.values.matched&&!this.slots.some(q=>q.kind==='switch'&&c[q.key])}
 /** Standards of waveguide can only be told by someone: no file says so. The question comes up where the answer changes anything. */
 private get asksGuide(){return KNOWN.some(k=>this.uses(k)&&(this.standards[k].kind==='model'||this.standards[k].kind==='unknown'))}
 private get guided(){return this.asksGuide&&!!this.cutoff.trim()&&number(this.cutoff)!==0}
 /** What a standard is told by: in waveguide the delay and the loss, as impedances are relative to the guide. */
 private fieldsOf(k:Known){return this.guided?k==='load'?[]:FIELDS[k].filter(([key])=>key==='delayPs'||key==='lossGohmPerS'):FIELDS[k]}
 /** Nothing for coaxial standards. */
 private guide(top:number):{readonly cutoffHz:number;readonly aspect?:number}|undefined{
  if(!this.guided)return undefined;const f=number(this.cutoff)*1e9,a=this.aspect.trim()?number(this.aspect):undefined;if(!(f>0))throw Error('波導的截止頻率要大於 0');if(f>=top)throw Error(`波導的截止頻率 ${inGiga(f)} 比量測的最高頻率還高`);
  if(a!==undefined&&!(a>0&&a<=2))throw Error('波導的高寬比要在 0 到 2 之間');if(this.standards.open.kind==='ideal')throw Error(GUIDE_OPEN);return {cutoffHz:f,...(a===undefined?{}:{aspect:a})};
 }
 /** Typed delay of each thru. One value without semicolons holds for all of them. */
 private get thruDelays():string[]{const of=this.thruDelay.split(';');return Array.from({length:this.width===4?3:1},(_,k)=>of.length>1?of[k]??'':of[0])}
 private typedDelays():(number|undefined)[]{return this.thruDelays.map(v=>{const t=v.trim()?number(v):undefined;if(t!==undefined&&!(t>=0&&t<1e6))throw Error('直通的大約延遲不是正數');return t})}
 /** Resistance of the match at 0 Hz as typed, if it was. */
 private matchOhms():number|undefined{if(!this.loadOhms.trim())return undefined;const v=number(this.loadOhms);if(!(v>0&&v<=1000))throw Error('匹配的直流電阻要在 0 到 1000 Ω 之間');return v}
 private resistance(box:HTMLElement,more:string){
  const e=entry('匹配的直流電阻',this.loadOhms,v=>{this.loadOhms=v;this.render()},true);e.placeholder='和檔案相同';box.append(el('div','b-opt',el('span','','匹配的直流電阻'),el('span','b-unit',e,el('span','','Ω'))));
  box.append(el('p','b-note',`用電表量匹配的直流電阻再填。量測檔看不出這個值；沒填時當作和檔案的參考阻抗相同，差 1 % 阻抗就差 1 %。${more}`));
 }
 /** What the files already told, or what can be left alone: folded away, unless something was given there. */
 private further(box:HTMLElement,parts:readonly Node[],given:boolean){
  if(!parts.length)return;const d=el('details','b-more',el('summary','','更多'),el('p','b-note','不填也能算：不是已經從量測檔算出來，就是有自己的做法。知道更準的值才要填。'),...parts);d.open=this.unfolded??given;d.querySelector('summary')!.onclick=()=>{this.unfolded=!d.open};box.append(d);
 }
 /** Loss tangent of the board: it makes the impedance of the lines complex, and the files alone do not tell it. */
 private losses(without:string):HTMLElement[]{
  const e=entry('板材的損耗正切',this.tangent,v=>{this.tangent=v;this.render()},true);e.placeholder='沒填';return [el('div','b-opt',el('span','','板材的損耗正切'),el('span','b-unit',e)),el('p','b-note',`板材規格書的 tan δ，也寫成 Df。填了，線的阻抗才會照板材的損耗隨頻率換算。${without}`)];
 }
 private loss(width:number){const lossTangent=width===2?this.lossTangent():undefined;return lossTangent===undefined?{}:{lossTangent}}
 private lossTangent():number|undefined{if(!this.tangent.trim())return undefined;const v=number(this.tangent);if(!(v>=0&&v<=MOST_TANGENT))throw Error(`損耗正切要在 0 到 ${MOST_TANGENT} 之間`);return v}
 private switches(box:HTMLElement,c:Record<string,string>){box.append(el('div','b-opt-group',el('p','b-opt-head','切換項（沒有就不用選）'),el('div','b-opt-files',...this.slots.filter(q=>q.kind==='switch').map(q=>this.field(q,(this.width===2?q.ports[0]?'正向　':'反向　':'')+'埠 '+(q.ports[0]+1),c)))),...(this.width===2&&this.host.sources().some(f=>this.stateOf(f.id))?[el('p','b-note','也可以選儀器的校正檔，切換項由它算出來；量測檔要是還沒有校正過的。')]:[]))}
 /** Definitions of the standards as a small file, so that a kit is typed in once. Version 2 is a kit of waveguide or one whose
  * thru is said to reflect nothing, which a program that knows neither must not open. */
 private saveKit(){
  const standards=Object.fromEntries(KNOWN.map(k=>{const s=this.standards[k],f=s.kind==='file'?this.host.sources().find(v=>v.id===this.chosen[2]['known-'+k]):undefined;return [k,{kind:s.kind,...(s.kind==='model'?{values:{...Object.fromEntries(this.fieldsOf(k).map(([key,,,,start])=>[key,s.values[key]??String(start)])),...(misfit(s)?{misfit:s.values.misfit}:{})}}:{}),...(s.kind==='unknown'&&s.values.matched?{values:{matched:s.values.matched}}:{}),...(f?{file:f.name,sha256:f.id}:{})}]}));
  download(new Blob([JSON.stringify({format:'rf-studio-kit',version:this.guided||this.standards.thru.kind==='unknown'&&this.standards.thru.values.matched?2:1,standards,...(this.guided?{cutoffGHz:this.cutoff,...(this.aspect.trim()?{aspect:this.aspect}:{})}:{}),...(this.thruDelay.trim()?{thruDelayPs:this.thruDelay}:{})},null,1)],{type:'application/json'}),'校正件.rfkit');
 }
 private async openKit(file:File){
  try{
   if(file.size>1e6)throw Error();const q=JSON.parse(await file.text()) as {format?:unknown;version?:unknown;standards?:Record<string,{kind?:unknown;values?:Record<string,unknown>;file?:unknown;sha256?:unknown}>;thruDelayPs?:unknown;cutoffGHz?:unknown;aspect?:unknown};if(q.format!=='rf-studio-kit'||q.version!==1&&q.version!==2||!q.standards)throw Error();
   const typed=(v:unknown)=>{if(typeof v!=='string'||!(number(v)>0))throw Error();return v},two=q.version===2,cutoff=two&&q.cutoffGHz!==undefined?typed(q.cutoffGHz):'',aspect=cutoff&&q.aspect!==undefined?typed(q.aspect):'';if(two&&!cutoff&&!q.standards.thru?.values?.matched)throw Error();
   const next=KNOWN.map(k=>{const s=q.standards![k];if(!s||!['ideal','model','file',...(k==='thru'?['unknown']:[])].includes(String(s.kind)))throw Error();const values=Object.fromEntries([...FIELDS[k].map(([key])=>key),'misfit',...(k==='thru'?['matched']:[])].flatMap(key=>{const v=s.values?.[key];if(v===undefined)return [];if(typeof v!=='string'||!Number.isFinite(number(v)))throw Error();return [[key,v]]}));return {k,kind:s.kind as Standard['kind'],values,file:s}});
   const missing:string[]=[];for(const {k,kind,values,file:s} of next){Object.assign(this.standards[k],{kind,values});if(kind==='file'){const f=this.host.sources().find(v=>v.id===s.sha256);this.chosen[2]['known-'+k]=f?.id??'';if(!f)missing.push(String(s.file??NAMES[k]))}}
   this.thruDelay=typeof q.thruDelayPs==='string'?q.thruDelayPs:'';Object.assign(this,{cutoff,aspect});this.render();this.host.report(missing.length?`已開啟校正件，還要匯入 ${missing.join('、')}`:'已開啟校正件');
  }catch{this.host.report('這不是校正件檔')}
 }
 private useKit(list:readonly KitDefinition[]){for(const d of list){const s=this.standards[d.kind];if(d.file){s.kind='file';this.chosen[2]['known-'+d.kind]=d.file;continue}s.kind='model';s.values={...Object.fromEntries(FIELDS[d.kind].map(([key,,,scale])=>[key,String(Number(((d.values[key]??0)/scale).toPrecision(7)))])),...(d.misfit?{misfit:String(Number(d.misfit.toPrecision(2)))}:{})}}const was=this.guided;this.cutoff=this.aspect='';if(this.family!=='sol')this.family='solt';this.options=true;this.go('setup');const names=(l:readonly KitDefinition[])=>l.map(d=>NAMES[d.kind]).join('、'),made=list.filter(d=>!d.file),odd=names(list.filter(d=>d.misfit)),own=names(list.filter(d=>d.file));this.host.report([...(made.length?[names(made)+'已改用萃取出的參數'+(odd&&`，其中${odd}不合模型`)]:[]),...(own?[own+'已改用量測檔']:[]),...(was?['萃取用的是同軸的模型，波導的截止頻率已清掉']:[])].join('，'))}
 // ---- every method side by side ----
 /** Another method with the files that are there, without changing what is on screen. */
 private as<T>(family:Family,run:()=>T,thru:Standard=this.standards.thru):T{const f=this.family,t=this.standards.thru;this.family=family;this.standards.thru=thru;try{return run()}finally{this.family=f;this.standards.thru=t}}
 /** Do the files allow any method that can be compared? */
 private get any(){return (['solt','lrm','trl','mtrl'] as const).some(f=>this.as(f,()=>this.state.ready))}
 /** What can be compared with these files, why the rest cannot, and a text that changes with either. */
 private choicesNow():{list:Choice[];lack:Lack[];sign:string}{
  const list:Choice[]=[],lack:Lack[]=[],at=this.measured(),net=(id:string)=>at(id)!,sure:Standard={kind:'ideal',values:{}},plain=this.unknownThru||this.standards.thru.kind==='unknown'?sure:this.standards.thru,open:Standard=this.standards.thru.kind==='unknown'?this.standards.thru:{kind:'unknown',values:{}};
  // Shortest first, whichever place they are in, so that a line that changes its place is no other comparison.
  const found=this.as('mtrl',()=>{const c=this.choices,late=this.lineDelays();return this.slots.filter(s=>s.kind==='line').flatMap((s,at)=>c[s.key]?[{at:at+1,key:s.key,id:c[s.key],mm:this.lengthOf(s.key),late:typeof late==='object'?late[at+1]:undefined,pick:pickOf(s,net(c[s.key]))}]:[])}).sort((a,b)=>(a.late!==undefined&&b.late!==undefined?a.late-b.late:number(a.mm)-number(b.mm))||(a.id<b.id?-1:1)),lined=(j:Job,use=found)=>({...(j as Extract<Job,{method:'trl'|'mtrl'}>),lines:'lines' in j?[j.lines[0],...use.map(l=>j.lines[l.at])]:[]});
  const use=(family:Family,more:()=>void=()=>{})=>()=>{this.family=family;more();void this.start()},words=(kinds:readonly Known[])=>{const ideal=kinds.filter(k=>this.standards[k].kind==='ideal').map(k=>NAMES[k]);return ideal.length?ideal.join('、')+'是理想值':'填的標準件定義'};
  const add=(name:string,family:Family,e:(j:Job)=>Omit<Entry,'job'>&{assumes:string;use:()=>void;job?:Job},thru=this.standards.thru)=>this.as(family,()=>{
   const miss=this.missing(),length=miss.length?null:this.badLength();if(miss.length||length){lack.push({name,why:length??'還差'+[...new Set(miss.map(m=>m.split('　')[0].replace(/ \d$/,'')))].join('、')});return}
   try{const job=this.job();list.push({name,job,...e(job)})}catch(x){lack.push({name,why:(x as Error).message})}
  },thru);
  // What a match has at 0 Hz is no matter of the files: as long as nobody measured it, it is taken for granted.
  const load=(j:Job,reflect:string)=>{const l=loadOf(j)!;return l.given?{given:true,assumes:'匹配的檔案寫的值'}:{given:l.assumed,assumes:`匹配的直流電阻是 ${ohms(l.ohms)}${l.assumed?'（沒有填）':''}，${l.line?'兩埠的其餘部分由一條傳輸線算出':reflect+'沒有損耗，兩埠的匹配一樣'}`}};
  add('LRM','lrm',j=>({key:'lrm',...load(j,'短路'),use:use('lrm')}));
  add('LRRM','lrrm',j=>({key:'lrrm',...load(j,'開路'),use:use('lrrm')}));
  add('SOLT','solt',()=>({key:'solt',given:true,assumes:words(['short','open','load','thru']),use:use('solt',()=>{if(this.standards.thru.kind==='unknown')this.standards.thru.kind='ideal'})}),plain);
  add('SOLR','solt',()=>({key:'solr',given:true,assumes:words(['short','open','load'])+(this.taken?'，直通沒有反射':''),use:use('solt',()=>{this.standards.thru.kind='unknown'})}),open);
  // With a load the impedance of the lines comes out of the files as well.
  const rest=(j:Job)=>{const own=lineOf(j);return typeof own==='object'?{given:own.load.assumed,assumes:`匹配的直流電阻是 ${ohms(own.load.ohms)}${own.load.assumed?'（沒有填）':''}，由它算出線是 ${ohms(own.ohms)}`}:{given:true,assumes:`線的阻抗是 ${'lines' in j?j.lineOhms??j.dut.network.z0[0]?.re:''} Ω${'lines' in j&&j.lineOhms!==undefined&&j.lossTangent!==undefined?`、損耗正切是 ${j.lossTangent}`:''}${own?`（由匹配算不出來：${own}）`:''}`}};
  if(found.length<2)add('單線 TRL','trl',j=>({key:'trl:'+(found[0]?.id??''),benchmark:true,...rest(j),use:use('trl')}));
  else{
   add('多線 TRL','mtrl',j=>({key:'mtrl',job:lined(j),benchmark:true,...rest(lined(j)),use:use('mtrl')}));
   // Each line by itself as well: how far those are from all lines together shows how well the lines repeat. The line that is taken moves to the first place.
   for(const [k,l] of found.entries())add(`單線 TRL　${l.mm.trim()?l.mm+' mm':'線 '+(k+1)}`,'mtrl',j=>{const job:Job={...lined(j,[l]),method:'trl'};return {key:'trl:'+l.id,job,shares:true,...rest(job),use:use('trl',()=>{
    const c=this.chosen[2],typed=!this.timed;for(const q of found){c[q.key]=q.id;if(typed)this.lengths[q.key]=q.mm}const a=found.find(q=>q.at===1);if(a&&a!==l){c[a.key]=l.id;c[l.key]=a.id;if(typed){this.lengths[a.key]=l.mm;this.lengths[l.key]=a.mm}}})}});
  }
  const sign=JSON.stringify([list.map(({name:_n,use:_u,...e})=>e).sort((a,b)=>a.key<b.key?-1:1),lack],(k,v:unknown)=>k==='network'?(v as NetworkView).sourceId:v);return {list,lack,sign};
 }
 /** Every method side by side; worked out again only when the files have changed. */
 weigh(){if(this.compare.ready&&this.choicesNow().sign===this.compared)this.go('compare');else void this.versus()}
 private async versus(){
  if(this.working)return;const {list,lack,sign}=this.choicesNow();if(!list.length)return;const turn=++this.turn,kept=this.host.calibration();this.working=true;this.view='compare';closePicker();this.compare.outdated=false;this.compare.working('比較中');this.render();
  const alive=()=>turn===this.turn&&this.host.calibration()===kept;
  try{const d=await compareMethods(list,()=>new Promise(r=>setTimeout(r)),q=>{if(!alive())return false;this.compare.working(`比較中 ${Math.round(q*100)}%`);return true});if(!d||!alive())return;this.compare.set(list,lack,d);this.compared=sign}
  catch(e){this.host.report('比較失敗：'+(e as Error).message)}finally{if(turn===this.turn){this.working=false;this.compare.working('');this.render()}}
 }
 /** What the comparison says about the method in use, as long as it was made from the same files. */
 private tested():string[]{
  if(!this.compare.ready||this.width===4||this.choicesNow().sign!==this.compared)return [];const key=this.family==='solt'?this.unknownThru?'solr':'solt':this.family==='trl'?'trl:'+this.choices['line1:12']:this.family,row=this.compare.of(key),q=this.compare.latest!,says=row&&q.data.benchmark?againstText(row,q.list.find(c=>c.key===q.data.benchmark)!.name.replace('　',' '),q.top):undefined;return says?[says]:[];
 }
 // ---- pads ----
 private get padDevice():Device|undefined{const d=this.result.current;return this.solved&&d?.outcome?.ports===2&&d.info&&!['split','deembed'].includes(d.info.job.method)?d:undefined}
 /** With a part on one port as well: the chapters of 「原理」 are about parts between two. */
 private get padTarget():Device|undefined{const d=this.result.current;return this.padDevice??(this.solved&&d?.outcome?.ports===1&&d.info?.job.method==='sol'?d:undefined)}
 /** The board chosen for the pads, or the one whose name says so. A reading of both ports may be a board that is bridged from
  * port to port, so for a part on one port it has to be chosen. */
 private padFile({key,kind,ports}:Slot):string{
  const files=this.files(),id=this.chosen[2][key],one=ports.length===1,fits=(f:Candidate)=>one?!!f.net&&!servesBoth(f.net)&&(this.whole().length<2||(portOf(f)===1)===!!ports[0]):f.net?.ports===2&&!groundedPads(f.name);
  return id===''||id!==undefined&&files.some(f=>f.id===id)?id:files.find(f=>nameHints(f.name).kind===kind&&fits(f))?.id??'';
 }
 private padParts(/** Port of a part on one port. */port?:number){
  const keys=port===undefined?[PAD_OPEN,PAD_SHORT]:PAD_GROUNDED[port],slots=(['padOpen','padShort'] as const).map((kind,k):Slot=>({key:keys[k],kind,ports:port===undefined?[0,1]:[port],optional:true})),ids=slots.map(s=>this.padFile(s)),at=this.measured(),pick=(k:number):Pick|undefined=>{const n=at(ids[k]);return n&&pickOf(slots[k],n)};
  return {slots,ids,empty:pick(0),bridged:pick(1),typed:this.padInductance,bridge:this.padBridge};
 }
 private drawPads(){
  const device=this.padTarget;if(!device){this.go('setup');return}
  const one=device.outcome!.ports===1,c=this.choices,{slots,ids,...work}=this.padParts(one?Math.max(0,device.port??0):undefined),name=(s:Slot)=>one&&s.kind==='padShort'?'接地焊墊':NAMES[s.kind];
  void this.pads.show({device,...work,text:(n,more)=>this.result.text(device,n,more),type:v=>{this.padInductance=v.slice(0,CAL_TEXT);this.render()},typeBridge:v=>{this.padBridge=v.slice(0,CAL_TEXT);this.render()},
   fields:()=>slots.map((s,k)=>{const f=this.host.sources().find(q=>q.id===ids[k]);return fileField(name(s),f&&shortName(f),b=>openPicker(this.host,b,name(s)+'的檔案',()=>this.rows(s,{...c,[slots[1-k].key]:ids[1-k]}),ids[k],v=>{if(v)this.chosen[2][s.key]=v;else{delete this.chosen[2][s.key];if(this.padFile(s))this.chosen[2][s.key]=''}this.render()}),true)})});
 }
 private drawAdapter(){
  const q=this.instrument;if(!q){this.go('setup');return}
  const states=this.states(),c=this.chosen[2],[r,f]=INSTRUMENT_SWITCH.map(k=>c[k]),from=r===undefined&&f===undefined?'none' as const:r&&r===f&&r!==q.id&&states.some(s=>s.id===r)?r:'files' as const,slots=INSTRUMENT_SWITCH.map((key,p):Slot=>({key,kind:'switch',ports:[p],optional:true}));
  this.adapter.show({states:states.map(s=>[s.id,s.name] as const),id:q.id,name:q.name,check:q.check,on:q.on,files:q.files,use:id=>{this.chosen[2][INSTRUMENT]=id;this.render()},ends:{
   from,problem:q.problem,others:states.filter(s=>s.id!==q.id).map(s=>[s.id,s.name+(s.check.adapter.none?'':`（自己也差 ${missing(s.check.adapter)}）`)] as const),
   choose:v=>{for(const k of INSTRUMENT_SWITCH)delete c[k];if(v==='files'){const named=autofill(slots,this.files(),{});for(const k of INSTRUMENT_SWITCH)c[k]=named[k]??''}else if(v!=='none')for(const k of INSTRUMENT_SWITCH)c[k]=v;this.render()},
   fields:()=>from==='files'?[...slots].reverse().map(s=>this.field(s,`${s.ports[0]?'正向':'反向'}　埠 ${s.ports[0]+1}`,Object.fromEntries(INSTRUMENT_SWITCH.map(k=>[k,c[k]??''])))):[]}});
 }
 // ---- what 「原理」 shows ----
 /** Always with two ports, whatever is on screen. */
 private two<T>(run:()=>T,split=this.split):T{const old=[this.ports,this.split] as const;this.ports=2;this.split=split;try{return run()}finally{[this.ports,this.split]=old}}
 study(family:Family,split=this.split):Study{
  return this.two(()=>this.as(family,()=>{
   const c=this.choices,port=family==='sol'?this.whole(c)[0]??0:-1,slots=this.places(port),name=(id:string)=>{const s=this.host.sources().find(q=>q.id===id);return s?shortName(s):''},files=[...new Set(slots.map(s=>s.kind))].flatMap(k=>{const names=[...new Set(slots.filter(s=>s.kind===k&&c[s.key]).map(s=>name(c[s.key])))];return names.length?[[NAMES[k],names.join('、')] as const]:[]});
   const method=this.unknownThru?'SOLR':METHODS.find(([m])=>m===family)![1],miss=this.missing(),length=miss.length?null:this.badLength();if(miss.length||length)/* Of a board that is there in part, the port that is missing. */return {name:method,files,why:length??'還差'+[...new Set(miss.map(m=>{const [k,at]=m.split('　'),name=k.replace(/ \d$/,'');return at&&files.some(([f])=>f===name)?`${name}的${at}`:name}))].join('、')};
   try{return {name:method,files,job:this.job(c[port===1?'dut1':'dut'],port)}}catch(e){return {name:method,files,why:(e as Error).message}}
  }),split);
 }
 /** What the chapters about no method in particular show: the result on screen, else the benchmark of the comparison,
  * else the first whose files are all there. Methods that need no value from outside the files come first. */
 current():Study&{readonly outcome?:Outcome|undefined}{
  const d=this.outdated?undefined:this.padDevice;if(d?.outcome&&d.info)return {...this.study(this.family),name:d.info.method,job:d.info.job,outcome:d.outcome};
  const q=this.judgement,best=q?.list.find(c=>c.key===q.data.lead);if(best)return {...this.study(best.key==='solr'?'solt':best.key.startsWith('trl')?'trl':best.key as Family),name:best.name.replace('　',' '),job:best.job,outcome:q!.data.rows.find(r=>r.key===best.key)?.outcome};
  const all=(['lrrm','lrm','solt','mtrl','trl','sol'] as const).map(f=>this.study(f));return all.find(s=>s.job)??this.study(this.family==='deembed'?'lrrm':this.family);
 }
 padWork(device:{readonly outcome:Outcome;readonly job:Job}):PadWork{return this.two(()=>{const {empty,bridged,typed,bridge}=this.padParts();return {device:{outcome:device.outcome,info:{job:device.job}},empty,bridged,typed,bridge}})}
 get analyzer():{readonly name:string;readonly check:AdapterCheck;readonly files:readonly Looked[]}|undefined{return this.two(()=>this.instrument)}
 /** The comparison, as long as it was made from the files that are there. */
 get judgement():Judgement|undefined{return this.ports===2&&this.compare.ready&&this.choicesNow().sign===this.compared?this.compare.latest:undefined}
 // ---- running ----
 /** What is worked out one after the other: every device, and with SOL each port of it. */
 private runs():{key:string;id:string;port:number;name:string}[]{
  const files=this.files(),c=this.choices,name=(id:string)=>{const s=this.host.sources().find(q=>q.id===id);return s?shortName(s):'待測件'};if(this.family!=='sol')return this.devices.map(id=>({key:id,id,port:-1,name:name(id)}));
  const whole=this.whole(c),extra=(p:number)=>this.more[2].filter(id=>{const f=files.find(q=>q.id===id);return f?.net&&(servesBoth(f.net)||whole.length<2||(portOf(f)===1)===!!p)}),order=[c.dut,c.dut1,...this.more[2]];
  return whole.flatMap(p=>[...new Set([c[p?'dut1':'dut'],...extra(p)])].map(id=>({key:id+(p?'#2':''),id,port:p,name:name(id)+(p||whole.length>1?` 埠 ${p+1}`:'')}))).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 }
 private job(device=this.choices.dut,port=this.family==='sol'?0:-1):Job{
  const c=this.choices,at=this.measured(),there=(n:NetworkView|undefined)=>{if(!n)throw Error('檔案已經不在專案裡');return n},net=(id:string|undefined)=>there(at(id)),pick=(s:Slot):Pick=>pickOf(s,this.mean([c[s.key],...this.moreOf(s)].map(net))),of=(kind:SlotKind)=>this.places(port).filter(s=>s.kind===kind&&c[s.key]).map(pick),dut=pickOf(this.places(port).find(s=>s.kind==='dut')!,net(device));
  if(this.method==='deembed')return {method:'deembed',dut,left:of('left')[0],right:of('right')[0]};if(this.method==='split')return {method:'split',dut,thru:of('thru')[0],symmetryTolerance:.05,inTime:this.inTime};
  const sw=of('switch');if(sw.length&&sw.length<this.width)throw Error(`切換項要每一埠都有，還差 ${this.width-sw.length} 個`);
  if(this.family==='trl'||this.family==='mtrl'){
   const n=this.width===4?3:1,lines=this.slots.filter(s=>s.kind==='line'),thru=this.slots.filter(s=>s.kind==='thru'),group=[thru,...Array.from({length:this.lineTotal},(_,k)=>lines.slice(k*n,k*n+n))],reflect=of('reflect');
   const timed=this.timed,delays=timed?delaysOf(group.map(g=>pick(g[0])),sw.slice(0,2)):undefined;if(typeof delays==='string')throw Error(delays);const found=delays&&timedLines(delays);
   const eps=!timed&&this.permittivity.trim()?number(this.permittivity):undefined;if(eps!==undefined&&!(eps>=1&&eps<=100))throw Error('等效介電常數要在 1 到 100 之間');
   const ohms=this.lineOhms.trim()?number(this.lineOhms):undefined;if(ohms!==undefined&&!(ohms>0&&ohms<=MOST_OHMS))throw Error(`線的阻抗要在 0 到 ${MOST_OHMS} Ω 之間`);
   const load=of('load');
   return {method:this.family,dut,lines:group.map((g,k)=>({lengthM:found?found.lengths[k]:number(this.lengthOf(g[0].key))/1e3,picks:g.map(pick)})),reflect:Array.from({length:n},(_,k)=>[reflect[0],reflect[k+1]] as const),reflectKind:this.reflect,plane:this.plane,permittivity:found?.permittivity??eps,...(found?{timed:found.timed}:{}),...(ohms===undefined?load.length===2?{load:[load[0],load[1]] as const,loadOhms:this.matchOhms(),...this.loss(2)}:{}:{lineOhms:ohms,...this.loss(this.width)}),...(sw.length?{switches:sw}:{})};
  }
  if(this.family==='lrm'||this.family==='lrrm'){
   const two=(k:'short'|'open'|'load')=>{const [a,b]=of(k);return [a,b] as const},line=of('line')[0],told=MATCH_VALUES.map((k,p)=>{const s=this.slots.find(q=>q.key===k)!,id=c[k]||c[MATCH_VALUES[1-p]];return id?pickOf(s,net(id)):undefined});
   return {method:this.family,dut,measured:{short:two('short'),load:two('load'),...(this.family==='lrrm'?{open:two('open')}:{})},thru:of('thru')[0],loadOhms:this.matchOhms(),...(told[0]&&told[1]?{value:[told[0],told[1]] as const}:line?{line,...this.loss(2)}:{}),...(sw.length?{switches:sw}:{})};
  }
  const guide=this.guide(dut.network.freqHz.at(dut.network.freqHz.length-1)??0),told=guide&&{cutoffHz:guide.cutoffHz},define=(k:Known):Definition=>{
   const s=this.standards[k];if(!this.uses(k)||s.kind==='ideal'||guide&&k==='load'&&s.kind==='model')return {kind:'ideal'};
   if(s.kind==='unknown'){const t=this.typedDelays();return {kind:'unknown',delayPs:t.every(v=>v===t[0])?t[0]:t,...(this.taken?{matched:true}:{})}}
   if(s.kind==='file'){const n=this.at(there(this.files().find(f=>f.id===this.chosen[2]['known-'+k])?.net),this.usual());return {kind:'file',picks:k==='thru'?Array.from({length:this.width===4?3:1},()=>pickOf({key:'',kind:k,ports:[0,1]},n)):(port<0?Array.from({length:this.width},(_,p)=>p):[port]).map(p=>pickOf({key:'',kind:k,ports:[n.ports===2?Math.min(p,1):n.ports===4?p:0]},n))}}
   const all=Object.fromEntries(this.fieldsOf(k).map(([key,name,,scale,start])=>{const v=number(s.values[key]??String(start));if(!Number.isFinite(v))throw Error(`${NAMES[k]}的${name}不是數字`);return [key,v*scale]}));
   const {delayPs,lossGohmPerS,offsetZ0=1,...parameters}=all;return {kind:'model',offset:{delayPs,lossGohmPerS,offsetZ0,...guide},parameters};
  };
  const definitions=Object.fromEntries(KNOWN.map(k=>[k,define(k)])) as unknown as Definitions,[short,open,load]=(['short','open','load'] as const).map(of);
  if(this.family==='sol')return {method:'sol',dut,measured:{short:short[0],open:open[0],load:load[0]},definitions,...told};
  return {method:'solt',dut,measured:{short,open,load},thru:of('thru'),...(this.halves?{joins:this.slots.filter(s=>s.kind==='thru').map((s,k):Join=>({ports:[s.ports[0],s.ports[1]],...(this.looseLast&&k===2?{unknown:true,delayPs:this.typedDelays()[2]}:{})}))}:{}),definitions,isolation:of('isolation')[0],...told,...(sw.length?{switches:sw}:{})};
 }
 private readonly means=new WeakMap<NetworkView,{readonly of:readonly NetworkView[];readonly network:NetworkView}>();
 /** The same files give the same network, so that what was worked out from it is not worked out again, and one file on both ports stays one. */
 private mean(nets:readonly NetworkView[]):NetworkView{
  if(nets.length<2)return nets[0];const kept=this.means.get(nets[0]);if(kept&&kept.of.length===nets.length&&kept.of.every((n,i)=>n===nets[i]))return kept.network;
  const network=averaged(nets);this.means.set(nets[0],{of:nets,network});return network;
 }
 /** `common` accepts the shared frequencies for every file, `agreed` for single devices. */
 private async start(common=false,stored?:CalibrationSetup,agreed:ReadonlySet<string>=new Set()){
  if(this.working)return;const runs=this.runs(),several=runs.length>1,ports=[...new Set(runs.map(r=>r.port))];let jobs:Job[];try{if(!runs.length)throw Error('還沒有選檔案');jobs=ports.map(p=>this.job(runs.find(r=>r.port===p)!.id,p))}catch(e){this.host.report('不能校正：'+(e as Error).message);return}
  const odd=(nets:readonly NetworkView[])=>{const z=nets[0].z0[0]?.re;return nets.some(n=>n.z0.some(v=>v.re!==z||v.im!==0))};
  // With several devices only the standards have to agree first; a device that does not fit is set aside by itself.
  for(const [k,job] of jobs.entries()){
   const nets=[...new Set(jobPicks(prepared(job,!several)).filter(p=>!several||p!==job.dut).map(p=>p.network))],grid=commonGrid(nets).hz.length;
   // Files of another real reference impedance were converted; the work itself does it for known fixtures.
   if(job.method!=='deembed'&&odd(nets)){this.host.report('不能校正：有檔案的參考阻抗不是正的實數');return}
   if(!grid||!common&&nets.some(n=>n.freqHz.length!==grid)){this.explain(nets,grid,ports[k]);return}
  }
  // The files found by their names stay chosen, so that adding the result to the project does not disturb them.
  const turn=++this.turn,pinned=this.pinned();for(const [k,id] of Object.entries(this.choices))if(id)this.chosen[this.width][k]=id;Object.assign(this.chosen[this.width],this.instrumentKept());const live=this.work(this.take());this.working=true;this.progress='';this.drawSide();
  const pause=()=>new Promise<void>(r=>setTimeout(r)),solved:Record<string,DeviceResult>={},out:Device[]=[],ideal=KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='ideal').map(k=>NAMES[k]);
  try{
   for(const [k,{key:id,id:file,port,name}] of runs.entries()){
    const one=withDevice(jobs[ports.indexOf(port)],this.job(file,port).dut),all=[...new Set(jobPicks(prepared(one)).map(p=>p.network))],shared=commonGrid(all).hz.length,short=common&&!(stored?.solved&&!stored.solved[id])||agreed.has(id);
    if(several){this.progress=`　${k+1} / ${runs.length}`;if(this.view==='setup')this.drawSide()}
    const aside=(reason:string,retry?:Device['retry'])=>out.push({id,name,port,reason,...(retry?{retry}:{})});
    if(several&&one.method!=='deembed'&&odd(all)){aside('參考阻抗不是正的實數');continue}
    if(several&&!shared){aside('和標準件沒有相同的頻率點');continue}
    if(several&&!short&&all.some(n=>n.freqHz.length!==shared)){aside(`頻率點和標準件不一樣，相同的有 ${shared} 點`,{label:`只用相同的 ${shared} 點`,run:()=>void this.start(common,undefined,new Set([...agreed,id]))});continue}
    try{
     const o=await runCalibration(one,pause);if(turn!==this.turn||this.host.calibration()!==this.kept)return;
     if(!o.rows.some(r=>'s' in r)){const why=o.rows.find(r=>'reason' in r);throw Error('沒有任何頻率解得出來。'+(why&&'reason' in why?why.reason:''))}
     const check=resultCheck(o,k?4:24),old=stored?.solved?.[id];solved[id]={common:short,check};
     out.push({id,name,port,outcome:o,info:this.describe(one,o,file,port,name,ideal,()=>void this.start(common,undefined,agreed),old&&checkDistance(check,old.check))});
    }catch(e){if(!several)throw e;aside((e as Error).message)}
   }
   if(turn!==this.turn||this.host.calibration()!==this.kept)return;
   if(!out.some(d=>d.outcome)&&!several)return;
   this.solved={live,pinned:ordered(this.withPads(pinned)),setup:stored??{...pinned,...(Object.keys(solved).length?{solved}:{})}};this.result.set(out);this.go('result');
  }catch(e){this.host.report('校正失敗：'+(e as Error).message)}finally{if(turn===this.turn){this.working=false;if(this.view==='setup')this.drawSide()}}
 }
 /** What the lines themselves say about the switch terms. */
 private switching(o:Outcome):Alert|undefined{
  const q=o.switching;if(!q?.verdict||q.verdict==='fine')return undefined;
  if(q.verdict==='missing')return {say:'直通和線的兩個方向，算進切換項比不算更合得來：讀值裡可能還有切換項。有切換項的檔案就選進來再算'};
  const what=q.device?'待測件':'直通和線';
  if(o.thruSwitch!==undefined)return {say:`把直通當作沒有反射，${what}的兩個方向反而更對不上（差 ${percent(q.spread*(q.device?2:1))}）；直通可能有反射，或儀器已經處理過`,fix:{label:'改成不知道再算',run:()=>{delete this.standards.thru.values.matched;void this.start(true)}}};
  if(!this.slots.some(s=>s.kind==='switch'))return {say:`由已知的直通算出切換項後，${what}的兩個方向反而更對不上（差 ${percent(q.spread*(q.device?2:1))}）；直通的定義或檔案可能不對，或儀器已經處理過切換項`};
  if(q.verdict==='worse')return {say:`用了切換項，${what}的兩個方向反而更對不上（差 ${percent(q.spread*(q.device?2:1))}）；檔案可能不對，或儀器已經處理過`};
  const [a,b]=this.slots.filter(s=>s.kind==='switch').map(s=>s.key),c=this.choices;if(a&&b&&c[a]===c[b]&&this.stateOf(c[a]))return {say:`切換項由儀器校正檔算出，${what}的兩個方向卻更對不上；量測檔可能已經校正過，或不是同一台儀器量的`};
  const fix=this.width===2&&a&&b?{label:'對調再算',run:()=>{const [x,y]=[c[a],c[b]];this.chosen[2][a]=y;this.chosen[2][b]=x;void this.start(true)}}:undefined;
  return {say:'正向和反向的切換項看起來放反了',...(fix?{fix}:{})};
 }
 /** What the calibration of the analyzer had to do with the measured files of a result. */
 private corrected(device:string,port:number):{state:NonNullable<CalPage['instrument']>;taken:string[];other:string[]}|undefined{
  const q=this.instrument;if(!q?.on)return undefined;const c=this.choices,ids=new Set(this.places(port).map(s=>s.kind==='dut'?device:c[s.key])),of=(fate:Looked['judged']['fate'])=>q.files.filter(f=>ids.has(f.id)&&f.judged.fate===fate).map(f=>f.name),taken=of('taken');return taken.length?{state:q,taken,other:of('other')}:undefined;
 }
 /** The switch terms in use come out of a state file. */
 private fromState():boolean{const c=this.choices;return this.slots.some(s=>s.kind==='switch'&&!!c[s.key]&&!!this.stateOf(c[s.key]))}
 /** Every file that went into a result, once. */
 private used(device:string,port:number):{name:string;sha256:string}[]{
  const c=this.choices,q=this.corrected(device,port),ids=new Set([...(q?[q.state.id,...(q.state.check.adapter.whole?INSTRUMENT_SWITCH.map(k=>this.chosen[2][k]):[])]:[]),...this.places(port).flatMap(s=>s.kind==='dut'?[device]:[c[s.key],...this.moreOf(s)]),...KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='file').map(k=>this.chosen[2]['known-'+k])]);
  return this.host.sources().filter(s=>ids.has(s.id)).map(s=>({name:sourceLabel(s),sha256:s.id}));
 }
 /** What the result rests on, for the head of the exported file. */
 private assumed(job:Job,device:string,port:number,o:Outcome):string[]{
  const c=this.choices,name=(id:string|undefined)=>{const f=this.host.sources().find(s=>s.id===id);return f?sourceLabel(f):''},z=job.dut.network.z0[0]?.re??NaN;
  const guide=o.cutoffHz,known=KNOWN.filter(k=>this.uses(k)).map(k=>{const s=this.standards[k];return NAMES[k]+' '+(s.kind==='ideal'?'理想值':s.kind==='unknown'?'未知，只假設兩個方向相同'+(this.taken?'、沒有反射':''):s.kind==='file'?name(this.chosen[2]['known-'+k]):guide&&k==='load'?'波導的基準，沒有反射':(guide&&k==='open'?'偏移短路 ':'')+this.fieldsOf(k).map(([key,label,unit,,start])=>`${label}=${s.values[key]??start} ${unit}`).join(' ')+(misfit(s)&&`（${misfit(s)}，不合模型）`))});
  const lines='lines' in job?[`長度：${o.delays?'由檔案算出，'+longer(o.delays.slice(1).map(t=>t-o.delays![0])):job.lines.map(l=>Number((l.lengthM*1e3).toPrecision(6))+' mm').join('、')+(o.lengths?`（量測本身顯示 ${o.lengths.map(l=>Number((l*1e3).toPrecision(4))+' mm').join('、')}，以它計算）`:'')}；參考面：${job.plane==='thru-ends'?'直通的兩端':'直通的正中央'}；線的阻抗：${job.lineOhms!==undefined?job.lineOhms+' Ω'+(o.level?`，各頻率照傳播常數和損耗正切 ${o.level.tangent} 換算`:''):o.line?`${ohms(o.line.ohms)}，由匹配在 ${frequencyRange(o.line.from,o.line.to)} 算出（埠 1 ${ohms(o.line.ports[0])}，埠 2 ${ohms(o.line.ports[1])}；匹配的直流電阻 ${ohms(o.line.load.ohms)}${o.line.load.assumed?'，沒有填，當作和參考阻抗相同':''}；損耗正切 ${o.line.tangent}${job.lossTangent===undefined?'（沒有填）':''}；匹配和電路模型平均差 ${share(o.line.misfit)}）`:'當作和參考阻抗相同'+(o.lineLost?`，由匹配算不出來：${o.lineLost}`:'')}${o.delays?'':`；等效介電常數：${job.permittivity??'從線算出'}`}`]:[];
  const q=this.corrected(device,port);
  return [`參考阻抗 ${z} Ω（檔案寫的）`,...agreementOf(job,o),...this.referred(device,port,z),...this.repeated(port),...(q?[`儀器校正檔 ${q.state.name}：校正時${leftOut(q.state.check.adapter)}的轉接頭（延遲 ${picoseconds(q.state.check.adapter.seconds)}${q.state.check.adapter.whole?`，反射最大 ${share(Math.max(...q.state.check.adapter.whole.reflects))}，切換項 ${[...new Set(INSTRUMENT_SWITCH.map(k=>name(this.chosen[2][k])))].join('、')}`:'，當作沒有反射'}）已從 ${q.taken.join('、')} 扣掉`,UNPROVEN.adapter]:[]),...(known.length?['標準件：'+known.join('；')]:[]),...(this.looseLast?['直通 1–3：未知，只假設兩個方向相同']:[]),...(guide?[`波導：截止頻率 ${inGiga(guide)}，高寬比 ${this.aspect.trim()||'0.5'}`]:[]),...lines,...(o.load?[o.load.given?'匹配：照選的檔案，兩埠各用各的':`匹配：${loadWords(o.load,4)}；直流電阻${o.load.assumed?'沒有填，當作和參考阻抗相同':'是填的'}，${o.load.line?`其餘由傳輸線在 ${frequencyRange(o.load.from,o.load.to)} 算出，和電路模型平均差 ${share(o.load.line.misfit)}，損耗正切 ${o.load.line.tangent}`:`電感由${job.method==='lrm'?'短路':'開路'}在 ${frequencyRange(o.load.from,o.load.to)} 算出，當作它沒有損耗、兩埠的匹配相同${o.load.lost?`；傳輸線用不上：${o.load.lost}`:''}`}`,`${job.method==='lrm'?'短路':'短路、開路'}：不需要已知值，只假設兩埠相同`]:[]),...(job.method==='solt'&&!this.unknownThru?[job.isolation?'隔離：已扣除':'隔離：沒有扣除']:[]),...(job.method==='deembed'||job.method==='split'||job.method==='sol'?[]:['switches' in job&&job.switches?'切換項：'+(this.fromState()?'由儀器校正檔算出':'已使用'):o.thruSwitch!==undefined?'切換項：由直通算出':'切換項：沒有提供']),...this.places(port).filter(s=>s.kind==='dut'||c[s.key]).map(s=>`${this.label(s).replace('　',' ')}：${name(s.kind==='dut'?device:c[s.key])}`)];
 }
 /** Places that hold the mean of several readings, with how far those are apart. */
 private repeated(port:number):string[]{const c=this.choices,at=this.measured();return this.places(port).flatMap(s=>{const ids=this.moreOf(s);if(!ids.length)return [];const nets=[c[s.key],...ids].map(at);if(nets.some(n=>!n))return [];const first=nets[0]!,n=this.mean(nets as NetworkView[]),q=filePorts(s,first),v='ports' in q?scatter(n,q.ports):undefined;return [`${this.label(s).replace('　',' ')}：${nets.length} 次的平均${v?`，每次相差約 ${Math.round(20*Math.log10(v))} dB`:''}`]})}
 private describe(job:Job,o:Outcome,id:string,port:number,name:string,ideal:string[],redo:()=>void,moved?:number):ResultInfo{
  // At least three wavelengths at the top frequency is what IEEE 370-2020, 10.1109/IEEESTD.2021.9316329, asks for (as scikit-rf 2.0.0 quotes it, `forced_z0_line`).
  const alert=o.cut&&o.cut.waves<3?{say:`直通板偏短，在最高頻只有 ${o.cut.waves.toPrecision(2)} 個波長（建議 3 個以上），左右可能分不乾淨`,...(this.width===2?{fix:{label:'當作左右一樣再算',run:()=>{this.apart=false;void this.start(true)}}}:{})}:this.switching(o);
  const top=o.rows[o.rows.length-1].hz,q=this.corrected(id,port),grown=lossGrowth(job),poor=KNOWN.filter(k=>this.uses(k)&&misfit(this.standards[k]));
  return {job,title:this.family==='deembed'?'扣除完成':'校正完成',name,method:(this.unknownThru?'SOLR':METHODS.find(([m])=>m===this.family)![1])+(this.width===4?' 四埠':''),notes:[...this.referred(id,port,o.z0),...this.repeated(port),...(o.between?[`已知值的檔案在 ${o.between} 個頻率沒有值，由前後兩點補上（量測檔不補點）；兩點之間相位轉不到半圈才對，反射標準的單程延遲要小於 ${picoseconds(.25/o.bridged!)}`]:[]),...(job.method==='solt'&&o.ports>2?sparesText(joinsOf(job).map(pairOf),spareByThru(o),o.loads):(v=>v?[spareText(v)]:[])(spareSummary(o))),...(q?[`已扣掉校正時${leftOut(q.state.check.adapter)}的轉接頭 ${picoseconds(q.state.check.adapter.seconds)}（自行推導的算法）`]:[]),...(o.cut?[`直通板中間 ${o.cut.ohms.toFixed(1)} Ω，全長延遲 ${(o.cut.delaySeconds*1e12).toFixed(0)} ps`,...(o.cut.resampled?['頻率不是等距從一格開始，分治具時重新取樣；待測件沒有補點']:[])]:[]),...splitNotes(o),...agreementOf(job,o),...(o.permittivity?[`等效介電常數 ${o.permittivity.toFixed(2)}${this.permittivity.trim()?'':'（從線算出）'}`]:[]),...((this.unknownThru||'lines' in job||o.load)&&o.thruSwitch===undefined&&!('switches' in job&&job.switches)?[`沒有放切換項（儀器自己處理過就不用）${!Number.isFinite(o.switching?.spread)?'':o.switching!.device?`；待測件的 S21 和 S12 差 ${percent(2*o.switching!.spread)}，沒有放大器或隔離器時應該接近 0${o.ports>2?'。1–2 和 3–4 改用已知的直通，切換項就能算出來':''}`:`；直通和線的兩個方向差 ${percent(o.switching!.spread)}`}`]:[]),...(o.thruSwitch!==undefined&&!this.taken?[`切換項由已知的直通算出，最大 ${share(o.thruSwitch)}`]:o.thruSwitch!==undefined?[`切換項由直通算出，最大 ${share(o.thruSwitch)}；直通實際反射多少，結果大約就差多少`]:this.fromState()?['切換項由儀器校正檔算出']:[]),...(o.delays?[`線${longer(o.delays.slice(1).map(t=>t-o.delays![0]))}（從檔案算出）`]:[]),...(o.light??[]).map(l=>`${l.line?`傳輸線 ${l.line} `:'直通'}在 ${frequencyRange(l.from,l.to)} 和其他線合不來，計算時少用它；請檢查它的接觸`),...(o.load?[`匹配${o.load.given?'':' '}${loadWords(o.load)}${!o.load.given&&o.load.assumed?'；直流電阻沒有填，當作和檔案相同':''}`,...(o.load.lost?[`傳輸線用不上：${o.load.lost}。當作兩埠的匹配一樣`]:[]),...(o.load.line&&o.load.turn!<SHORT_LINE?[shortLine(o.load.turn!)]:[])]:[]),...(o.apart?[apartText(o.apart)]:[]),...signText(job,o),...(o.cutoffHz?[`波導，截止頻率 ${inGiga(o.cutoffHz)}；延遲是同樣長度在真空中的值`,...(top>2*o.cutoffHz?[`最高頻率是截止頻率的 ${(top/o.cutoffHz).toPrecision(2)} 倍；超過 2 倍時矩形波導裡不只一種波，請確認截止頻率`]:[])]:[]),...this.tested(),...(ideal.length?[ideal.join('、')+'當作理想標準件'+(ideal.includes(NAMES.load)?'；匹配的反射會留在結果裡，差多少看「顯示誤差範圍」的「匹配公差」':'')]:[]),...(job.method==='sol'&&servesBoth(job.dut.network)?['SOL 只修正這一埠的反射；待測件另一埠接的東西和穿透要用 SOLT']:[]),...(job.method==='trl'&&job.reflect.some(([a,b])=>a.network!==b.network)?['反射是兩個一埠檔，少了兩埠之間的量測；和同時量兩埠的 S2P 比，結果可能差到百分之幾']:[]),...('lines' in job?[o.line?`線的阻抗 ${ohms(o.line.ohms)}，由匹配算出${o.line.load.assumed?'；匹配的直流電阻沒有填，當作和檔案相同':''}`:`線的阻抗當作 ${job.lineOhms??o.z0} Ω`]:[])],assumed:this.assumed(job,id,port,o),files:this.used(id,port),redo,alerts:[...(alert?[alert]:[]),...splitDoubts(o,()=>{this.apart=true;void this.start(true)}),...(o.misplaced??[]).map(q=>({say:`${o.ports>1?`埠 ${q.port+1} 的`:''}標準件檔案可能放錯了格子：算出來的源匹配是 ${q.match.toFixed(1)}，測試埠一定小於 1${q.load===undefined?'':`。「${q.load?'開路':'短路'}」格裡的檔案比較像匹配`}`})),...(q?.other.length?[{say:`${q.other.join('、')} 的頻率設定和儀器校正檔不同，沒有扣掉轉接頭；和其他檔案混用，結果可能不準`,fix:{label:'看細節',run:()=>this.go('adapter')}}]:[]),...(o.lineLost?[{say:`線的阻抗由匹配算不出來：${o.lineLost}。先當作 ${o.z0} Ω，所有阻抗可能差同樣的比例`}]:[]),...(poor.length?[{say:poor.map(k=>`${NAMES[k]}的參數${misfit(this.standards[k])}`).join('，')+'，結果可能不準'}]:[]),...(grown>=2?[{say:`參考面在直通兩端，兩條線接頭的差異會放大約 ${grown.toPrecision(2)} 倍，變成損耗誤差；換長一點的線可以減少`,fix:{label:'改用正中央再算',run:()=>{this.plane='thru-midpoint';void this.start(true)}}}]:[]),...(moved!==undefined&&!(moved<1e-9)?[{say:`重新計算後和存檔時不一樣${Number.isFinite(moved)?`，最多差 ${moved.toPrecision(2)}`:''}；可能是軟體更新過`}]:[])]};
 }
 /** Why the files do not go together, as a table, with the way out as the main button. */
 private explain(nets:readonly NetworkView[],common:number,port=-1){
  const c=this.choices,rows=[...this.places(port).filter(s=>c[s.key]).map(s=>({name:this.label(s),id:c[s.key]})),...KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='file').map(k=>({name:NAMES[k]+'標準件',id:this.chosen[2]['known-'+k]??''}))],net=(id:string)=>this.host.parsed(id)?.net;
  const value=(n:NetworkView)=>n.freqHz.length+' 點',tally=new Map<string,number>();for(const n of nets)tally.set(value(n),(tally.get(value(n))??0)+1);
  const usual=[...tally].sort((a,b)=>b[1]-a[1])[0][0],table=el('div','b-fail-table'),used=new Set<string>();
  for(const r of rows){const n=net(r.id);if(!n||used.has(r.id))continue;used.add(r.id);const f=this.host.sources().find(s=>s.id===r.id),odd=value(n)!==usual;table.append(el('div','',el('b','',r.name),el('span','',f?shortName(f):''),el('span','',frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0)),el('span',odd?'odd':'',value(n))))}
  const odd=rows.find(r=>{const n=net(r.id);return n&&value(n)!==usual});
  const say=common?(odd?`「${odd.name}」是 ${value(net(odd.id)!)}，其他檔案是 ${usual}。`:'點數一樣，但頻率不同。'):'這些檔案沒有任何相同的頻率點。軟體不會用猜的補點，請用同樣的頻率設定重新量測。';
  refill(this.fail,el('div','',el('h1','','還不能校正：頻率點不一樣'),el('p','b-note',say),table,el('div','b-actions',...(common?[act(`只用共同的 ${common} 點`,()=>void this.start(true),'b-primary')]:[]),act('回去換檔案',()=>this.go('setup'),'b-link'))));
  this.go('fail');
 }
}
