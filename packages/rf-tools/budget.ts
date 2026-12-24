export interface Stage{readonly name:string;readonly gainDb:number;readonly nfDb:number;/** Output third-order intercept in dBm; empty when it does not matter. */readonly oip3Dbm?:number|undefined}
export interface Budget{readonly rows:readonly {readonly gainDb:number;readonly nfDb:number;readonly iip3Dbm:number}[];readonly floorDbm:number;readonly sfdrDb:number}
const lin=(db:number)=>10**(db/10),dB=(x:number)=>10*Math.log10(x);
/** Gain, noise figure (Friis, 290 K) and input intercept after each stage. The floor is the noise at the
 * input: a source at `temperatureK` plus the chain's own noise in `bandwidthHz`. */
export function cascade(stages:readonly Stage[],bandwidthHz:number,temperatureK=290):Budget{
 if(!stages.length)throw Error('至少要有一級');if(!(bandwidthHz>0)||!(temperatureK>=0))throw Error('頻寬要大於 0，溫度不能是負的');
 let g=1,f=1,inverse=0;
 const rows=stages.map(s=>{
  if(!Number.isFinite(s.gainDb)||!(s.nfDb>=0))throw Error('增益要是數字，雜訊指數不能是負的');
  const own=lin(s.gainDb);f+=(lin(s.nfDb)-1)/g;if(s.oip3Dbm!==undefined)inverse+=g/lin(s.oip3Dbm-s.gainDb);g*=own;
  return {gainDb:dB(g),nfDb:dB(f),iip3Dbm:inverse?-dB(inverse):Infinity};
 });
 const floorDbm=dB(1.380649e-23*(temperatureK+290*(f-1))*bandwidthHz*1e3);
 return {rows,floorDbm,sfdrDb:2/3*(rows[rows.length-1].iip3Dbm-floorDbm)};
}
