/** What the user set on the calibration page, so that a project can work its result out again. Files are named by
 * their hash and are the original measurements; the result itself is not stored, only enough of it to compare. */
export type CalFamily='solt'|'lrm'|'lrrm'|'trl'|'mtrl'|'sol'|'deembed';
export type KnownStandard='short'|'open'|'load'|'thru';
export interface StandardSetup{readonly kind:'ideal'|'model'|'file'|'unknown';/** As typed. */readonly values:Readonly<Record<string,string>>}
/** `points` counts all frequencies, `solved` those with a result; `values` are real and imaginary parts at a few of them. */
export interface ResultCheck{readonly points:number;readonly solved:number;readonly values:readonly number[]}
/** `common` when only the frequencies shared with the standards were used. */
export interface DeviceResult{readonly common:boolean;readonly check:ResultCheck}
export interface CalibrationSetup{
 readonly family:CalFamily;readonly ports:2|4;/** 0 follows the files. */readonly lines:number;readonly split:boolean;readonly apart:boolean;
 /** File of each place, for two- and four-port work; '' is deliberately none. */
 readonly chosen:Readonly<Record<2|4,Readonly<Record<string,string>>>>;
 /** Further devices measured with the same standards, for two- and four-port work. */
 readonly more:Readonly<Record<2|4,readonly string[]>>;
 /** Lengths in mm, as typed. */
 readonly lengths:Readonly<Record<string,string>>;
 /** The files of the lines tell how long they are. When nothing is said, they do unless there are lengths. */readonly autoLengths?:boolean|undefined;
 readonly standards:Readonly<Record<KnownStandard,StandardSetup>>;
 readonly plane:'thru-midpoint'|'thru-ends';readonly reflectKind:''|'short'|'open';readonly permittivity:string;readonly lineOhms:string;readonly thruDelay:string;/** Only for a four-port SOLT, and only there when it is not the star. */readonly joins?:ThruJoins|undefined;
 /** Resistance of the match at 0 Hz in ohms, as typed: from an ohmmeter. Only there when it was given. */readonly loadOhms?:string|undefined;
 /** Cut-off frequency in GHz of the waveguide that the standards are made of, and its height over width, as typed. Without the first they are coaxial. */readonly cutoff?:string|undefined;readonly aspect?:string|undefined;
 /** Loss tangent of the board that the lines are on, as typed. Only there when it was given. */readonly tangent?:string|undefined;
 /** Inductance of the pads in pH, as typed. An estimate: only there when it was given. */readonly padInductance?:string|undefined;/** And of the solder that joins the pads of the bridged board. */readonly padBridge?:string|undefined;
 /** Results these settings gave, by the file of the device; `#2` after it is the second port of a one-port method. */
 readonly solved?:Readonly<Record<string,DeviceResult>>|undefined;
}
const STANDARDS=['short','open','load','thru'] as const,ideal:StandardSetup={kind:'ideal',values:{}};
export const emptyCalibration:CalibrationSetup={family:'solt',ports:2,lines:0,split:false,apart:true,chosen:{2:{},4:{}},more:{2:[],4:[]},lengths:{},standards:{short:ideal,open:ideal,load:ideal,thru:ideal},plane:'thru-midpoint',reflectKind:'',permittivity:'',lineOhms:'',thruDelay:''};
/** Places of the two boards that tell what the pads add: empty pads, and pads bridged with solder. */
export const PAD_OPEN='pad-open',PAD_SHORT='pad-short';
/** The same for a part on one port, at either port that is calibrated by itself: empty pads, and pads shorted to ground. They
 * have places of their own, because pads that are bridged from port to port are another board. */
export const PAD_GROUNDED=[['pad-open0','pad-short0'],['pad-open1','pad-short1']] as const;
/** All places of boards that tell about pads. */
export const PAD_PLACES:readonly string[]=[PAD_OPEN,PAD_SHORT,...PAD_GROUNDED.flat()];
/** Place of the file with the calibration of the analyzer; '' when it is not to be used. */
export const INSTRUMENT='instrument';
/** What either port of the analyzer reflects while the other one sends, for that calibration: two files, the first of port 1, or one
 * and the same other calibration in both places. With it the reflections of a forgotten adapter are known as well. */
export const INSTRUMENT_SWITCH=['instrument-switch0','instrument-switch1'] as const;
/** That came with project format 13: an older program would take the adapter for one without reflection. */
export const usesInstrumentSwitch=(s:CalibrationSetup|undefined):boolean=>!!s&&INSTRUMENT_SWITCH.every(k=>s.chosen[2][k]);
/** Files corrected with that calibration came with project format 11. */
export const usesInstrument=(s:CalibrationSetup|undefined):boolean=>!!s&&INSTRUMENT in s.chosen[2];
/** Places of the load, one for each port, from which a line method finds the impedance of its lines. */
export const LINE_LOADS=['line-load0','line-load1'] as const;
/** That came with project format 12. An older program would take the lines for 50 ohms and give another result. */
export const usesLineLoad=(s:CalibrationSetup|undefined):boolean=>!!s&&(s.family==='trl'||s.family==='mtrl')&&s.ports===2&&!s.lineOhms.trim()&&LINE_LOADS.every(k=>s.chosen[2][k]);
/** LRM and LRRM: place of one line longer than the thru, which tells what the load of either port is, */
export const MATCH_LINE='match-line';
/** and places of files that say it, one for each port. */
export const MATCH_VALUES=['match-value0','match-value1'] as const;
/** Places of further readings of the piece in a place, which are averaged with the first: `short0-2`, `short0-3` and so on. */
export const againKey=(key:string,n:number):string=>`${key}-${n}`;
/** Most readings of one piece. */
export const MOST_AGAIN=20;
/** In the order they were given. */
export const againOf=(chosen:Readonly<Record<string,string>>,key:string):string[]=>Array.from({length:MOST_AGAIN-1},(_,i)=>chosen[againKey(key,i+2)]).filter((id):id is string=>!!id);
/** Came with project format 13: an older program would take the first reading alone. */
export const usesAgain=(s:CalibrationSetup|undefined):boolean=>!!s&&([2,4] as const).some(w=>Object.entries(s.chosen[w]).some(([k,id])=>id&&/-\d+$/.test(k)));
/** Both came with project format 13: an older program would take one load for both ports. */
export const usesLoadOfEachPort=(s:CalibrationSetup|undefined):boolean=>!!s&&(s.family==='lrm'||s.family==='lrrm')&&[MATCH_LINE,...MATCH_VALUES].some(k=>s.chosen[2][k]);
/** Methods whose scale is the resistance of a match. That it can be typed in came with project format 13; an older program
 * would work the match out by itself. */
export const usesLoadOhms=(s:CalibrationSetup|undefined):boolean=>!!s&&s.loadOhms!==undefined;
/** Standards of waveguide came with project format 13: an older program would take them for coaxial ones. */
export const usesCutoff=(s:CalibrationSetup|undefined):boolean=>!!s&&(s.cutoff!==undefined||s.aspect!==undefined);
/** The loss tangent of the board came with project format 13: an older program would take the lines for free of it. */
export const usesTangent=(s:CalibrationSetup|undefined):boolean=>!!s&&s.tangent!==undefined;
/** The inductance of the solder bridge came with project format 13: an older program would leave it out of the part. */
export const usesPadBridge=(s:CalibrationSetup|undefined):boolean=>!!s&&s.padBridge!==undefined;
/** Pads of a part on one port came with project format 13 as well: an older program would leave them in the result. */
export const usesGroundedPads=(s:CalibrationSetup|undefined):boolean=>!!s&&PAD_GROUNDED.flat().some(k=>k in s.chosen[2]);
/** Set to the state file when the switch terms of a calibration come out of one. That came with project format 13 as well: an older program would find no
 * readings in that file and leave the switch terms in the result. */
export const SWITCH_STATE='switch-state';export const usesSwitchState=(s:CalibrationSetup|undefined):boolean=>!!s?.chosen[2][SWITCH_STATE];
/** An unknown thru that is said to reflect nothing came with project format 13: an older program would leave the switch terms in the result. */
export const usesMatchedThru=(s:CalibrationSetup|undefined):boolean=>!!s&&s.standards.thru.kind==='unknown'&&!!s.standards.thru.values.matched;
/** Which ports the thrus of a four-port SOLT join, when it was said: the star around port 1, or 1-2, 3-4 and one between them. `?`: nobody knows that last one. */
export const THRU_JOINS=['12,13,14','12,34,13','12,34,13?'] as const;export type ThruJoins=typeof THRU_JOINS[number];
/** Came with project format 13: an older program would ask for other files, or take the last thru for a known one. */
export const usesJoins=(s:CalibrationSetup|undefined):boolean=>!!s&&(s.joins!==undefined||'thru34' in s.chosen[4]);
/** The lengths of the lines come from their files. The middle of the thru needs no more than that; its ends need a real length.
 * This came with project format 12 as well: an older program would take the lengths from the names of the files. */
export const linesFromFiles=(s:Pick<CalibrationSetup,'family'|'plane'|'lengths'|'autoLengths'>):boolean=>(s.family==='trl'||s.family==='mtrl')&&s.plane==='thru-midpoint'&&(s.autoLengths??!Object.keys(s.lengths).length);
/** LRM, LRRM and what is known of the pads came with project format 10. */
export const usesReflectMatch=(s:CalibrationSetup|undefined):boolean=>!!s&&(s.family==='lrm'||s.family==='lrrm'||s.padInductance!==undefined||[PAD_OPEN,PAD_SHORT].some(k=>k in s.chosen[2]));
/** Text fields are kept as typed, but not without end. */
export const CAL_TEXT=80;
const MOST_VALUES=2000,MOST_ENTRIES=400,KEY=/^[A-Za-z][A-Za-z0-9:-]{0,31}$/;
/** Reads a stored setup. Anything unexpected is an error: a changed setting must never pass unnoticed. */
export function parseCalibration(raw:unknown,ids:ReadonlySet<string>):CalibrationSetup{
 const bad=():never=>{throw Error('校正設定格式錯誤')},object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad();
 const one=<T extends string|number>(v:unknown,all:readonly T[]):T=>all.includes(v as T)?v as T:bad(),text=(v:unknown):string=>typeof v==='string'&&v.length<=CAL_TEXT?v:bad(),flag=(v:unknown):boolean=>typeof v==='boolean'?v:bad();
 const texts=(v:unknown,ok:(t:unknown)=>string):Record<string,string>=>{const all=Object.entries(object(v));if(all.length>MOST_ENTRIES)bad();return Object.fromEntries(all.map(([k,t])=>[KEY.test(k)?k:bad(),ok(t)]))};
 const count=(v:unknown,most:number):number=>Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<=most?v as number:bad(),file=(v:unknown):string=>v===''||typeof v==='string'&&ids.has(v)?v:bad();
 const list=(v:unknown):string[]=>Array.isArray(v)&&v.length<=ids.size&&new Set(v).size===v.length?v.map(id=>id?file(id):bad()):bad();
 // Projects saved before several devices could be calibrated together have no list of them.
 const a=object(raw),chosen=object(a.chosen),more=a.more===undefined?{2:[],4:[]}:object(a.more),standards=object(a.standards);
 const standard=(k:KnownStandard):StandardSetup=>{const s=object(standards[k]);return {kind:one(s.kind,k==='thru'?['ideal','model','file','unknown'] as const:['ideal','model','file'] as const),values:texts(s.values,text)}};
 const solved=():CalibrationSetup['solved']=>{const all=Object.entries(object(a.solved));if(!all.length)bad();return Object.fromEntries(all.map(([id,v])=>{const s=object(v),c=object(s.check),points=count(c.points,1e8);if(!id||!Array.isArray(c.values)||c.values.length>MOST_VALUES||!c.values.every(Number.isFinite))bad();return [file(id.replace(/#2$/,''))&&id,{common:flag(s.common),check:{points,solved:count(c.solved,points),values:[...c.values as number[]]}}]}))};
 return {family:one(a.family,['solt','lrm','lrrm','trl','mtrl','sol','deembed'] as const),ports:one(a.ports,[2,4] as const),lines:count(a.lines,8),split:flag(a.split),apart:flag(a.apart),
  chosen:{2:texts(chosen[2],file),4:texts(chosen[4],file)},more:{2:list(more[2]),4:list(more[4])},lengths:texts(a.lengths,text),...(a.autoLengths===undefined?{}:{autoLengths:flag(a.autoLengths)}),standards:Object.fromEntries(STANDARDS.map(k=>[k,standard(k)])) as Record<KnownStandard,StandardSetup>,
  plane:one(a.plane,['thru-midpoint','thru-ends'] as const),reflectKind:one(a.reflectKind,['','short','open'] as const),permittivity:text(a.permittivity),lineOhms:text(a.lineOhms),thruDelay:text(a.thruDelay),...(a.joins===undefined?{}:{joins:one(a.joins,THRU_JOINS)}),...(a.loadOhms===undefined?{}:{loadOhms:text(a.loadOhms)}),...(a.cutoff===undefined?{}:{cutoff:text(a.cutoff)}),...(a.aspect===undefined?{}:{aspect:text(a.aspect)}),...(a.tangent===undefined?{}:{tangent:text(a.tangent)}),...(a.padInductance===undefined?{}:{padInductance:text(a.padInductance)}),...(a.padBridge===undefined?{}:{padBridge:text(a.padBridge)}),...(a.solved===undefined?{}:{solved:solved()})};
}
/** What a project file holds: nothing for an untouched page, and no result once one of its files was removed. */
export function storedCalibration(s:CalibrationSetup|undefined,ids:ReadonlySet<string>):CalibrationSetup|undefined{
 if(!s)return undefined;let lost=false;
 const kept=(m:Readonly<Record<string,string>>)=>Object.fromEntries(Object.entries(m).filter(([,id])=>{const ok=!id||ids.has(id);lost||=!ok;return ok})),chosen={2:kept(s.chosen[2]),4:kept(s.chosen[4])},left=(m:readonly string[])=>m.filter(id=>{const ok=ids.has(id);lost||=!ok;return ok}),more={2:left(s.more[2]),4:left(s.more[4])};
 const {solved,...rest}=s,next={...rest,chosen,more,...(solved&&!lost?{solved}:{})};
 return JSON.stringify(next)===JSON.stringify(emptyCalibration)?undefined:parseCalibration(next,ids);
}
