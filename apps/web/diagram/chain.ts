import {cascade,type Stage} from '../../../packages/rf-tools/budget';
import {findChain,type Chain} from '../../../packages/rf-visio/chain';
import {labelWire,setParams,type Drawing} from '../../../packages/rf-visio/drawing';
import type {NetworkView} from '../../../packages/model/network';
import {gainAt} from '../../../packages/rf-tools/measured-part';
import type {BudgetRow as Row} from '../../../packages/model/tool-settings';
import {fixed,show} from '../rf/number-text';
export interface ChainResult{readonly chain:Chain;/** Parts whose gain, or noise figure, the drawing does not say. */readonly missing:readonly string[];readonly gainDb?:number;readonly nfDb?:number;readonly iip3Dbm?:number}
/** Gain and noise of the drawn chain. Nothing is guessed: a part without numbers is named instead. */
export function chainResult(d:Drawing,chosen:readonly string[]):ChainResult|undefined{
 const chain=findChain(d,chosen);if(!chain)return undefined;const noGain=chain.parts.filter(p=>p.gainDb===undefined).map(p=>p.name),noNoise=chain.parts.filter(p=>p.gainDb!==undefined&&p.nfDb===undefined).map(p=>p.name);
 if(noGain.length)return {chain,missing:noGain};const gainDb=chain.parts.reduce((n,p)=>n+p.gainDb!,0);if(noNoise.length)return {chain,missing:noNoise,gainDb};
 const r=cascade(chain.parts.map((p):Stage=>({name:p.name,gainDb:p.gainDb!,nfDb:p.nfDb!,oip3Dbm:p.oip3Dbm})),1e6),last=r.rows[r.rows.length-1];
 return {chain,missing:[],gainDb:last.gainDb,nfDb:last.nfDb,...(Number.isFinite(last.iip3Dbm)?{iip3Dbm:last.iip3Dbm}:{})};
}
/** Parts whose gain comes from a measured file, read again at one frequency. The number stays in the drawing, so it can be read without the file. */
export function readGains(d:Drawing,parts:readonly {readonly id:string;readonly name:string;readonly fileId:string}[],ghz:number,net:(fileId:string)=>NetworkView|undefined):Drawing{
 return parts.reduce((next,p)=>{const n=net(p.fileId);if(!n)throw Error(`「${p.name}」的量測檔不在專案裡`);const g=gainAt(n,ghz*1e9);if(g===undefined)throw Error(`「${p.name}」的量測檔在 ${show(ghz)} GHz 沒有可用的 S21`);return setParams(next,[p.id],{fileId:p.fileId,atGHz:ghz,gainDb:Number(g.toFixed(3))+0})},d);
}
/** The drawn chain as rows of the budget tool; unknown numbers stay empty there. */
export const chainRows=(c:Chain):Row[]=>c.parts.filter(p=>!(p.gainDb===0&&p.nfDb===0&&p.oip3Dbm===undefined)).map(p=>({name:p.name,gain:p.gainDb===undefined?'':String(p.gainDb),nf:p.nfDb===undefined?'':String(p.nfDb),oip3:p.oip3Dbm===undefined?'':String(p.oip3Dbm)}));
/** Signal level after every part, written on the wire that leaves it. */
export function writeLevels(d:Drawing,c:Chain,inputDbm:number):Drawing{
 let level=inputDbm,next=d;c.wires.forEach((id,i)=>{const g=c.parts[i].gainDb;if(g===undefined)throw Error(`還缺「${c.parts[i].name}」的增益`);level+=g;next=labelWire(next,id,fixed(level)+' dBm')});return next;
}
