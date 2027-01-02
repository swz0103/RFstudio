export interface Stage{readonly name:string;readonly gainDb:number;readonly nfDb:number;/** Output third-order intercept in dBm; empty when it does not matter. */readonly oip3Dbm?:number|undefined}
/** `noise` and `distortion` are the parts of this stage in the noise factor above 1 and in 1/IIP3 of the whole chain; each adds up to 1. */
export interface BudgetStage{readonly gainDb:number;readonly nfDb:number;readonly iip3Dbm:number;readonly noise:number;readonly distortion:number}
export interface Budget{readonly rows:readonly BudgetStage[];readonly floorDbm:number;readonly sfdrDb:number}
const lin=(db:number)=>10**(db/10),dB=(x:number)=>10*Math.log10(x);
/** Gain, noise figure (Friis 1944, DOI 10.1109/JRPROC.1944.232049, 290 K) and input intercept after each stage. The sum of G/IIP3 is the case
 * in which the distortion of all stages adds in phase (Maas 1995, DOI 10.1109/75.386127); otherwise the chain is better. The floor is the noise at the
 * input: a source at `temperatureK` plus the chain's own noise in `bandwidthHz`. */
export function cascade(stages:readonly Stage[],bandwidthHz:number,temperatureK=290):Budget{
 if(!stages.length)throw Error('至少要有一級');if(!(bandwidthHz>0)||!(temperatureK>=0))throw Error('頻寬要大於 0，溫度不能是負的');
 let g=1,f=1,inverse=0;
 const steps=stages.map(s=>{
  if(!Number.isFinite(s.gainDb)||!(s.nfDb>=0))throw Error('增益要是數字，雜訊指數不能是負的');
  const own=lin(s.gainDb),noise=(lin(s.nfDb)-1)/g,distortion=s.oip3Dbm===undefined?0:g/lin(s.oip3Dbm-s.gainDb);f+=noise;inverse+=distortion;g*=own;
  return {gainDb:dB(g),nfDb:dB(f),iip3Dbm:inverse?-dB(inverse):Infinity,noise,distortion};
 }),rows=steps.map(r=>({...r,noise:f>1?r.noise/(f-1):0,distortion:inverse?r.distortion/inverse:0}));
 const floorDbm=dB(1.380649e-23*(temperatureK+290*(f-1))*bandwidthHz*1e3);
 return {rows,floorDbm,sfdrDb:2/3*(rows[rows.length-1].iip3Dbm-floorDbm)};
}
/** How far the gain of the whole chain can lie from the sum of the stages, in dB, when every port between them has this return loss and nothing
 * is known of the phases; source and load are matched. With GT = ∏|S21|²/∏|1 − Γ·S11|², where Γ is what a stage looks back into:
 * |Γk| ≤ b + ℓ|Γk₋₁|/(1 − a|Γk₋₁|), a = |S11|, b = |S22|, ℓ = |S12·S21|. A stage that does not amplify is taken as equal in both directions,
 * ℓ = G; an amplifier as letting nothing back. The recursion is our own algebra from that equation (docs/DERIVATIONS.md); limits of this kind
 * for the distortion of mismatched chains are in Kanaglekar et al. 1988, DOI 10.1109/22.3574. */
export function gainRange(stages:readonly Stage[],returnLossDb:number):{readonly low:number;readonly high:number}{
 if(!(returnLossDb>0))throw Error('回波損耗要大於 0');
 const x=10**(-returnLossDb/20);let back=0,low=0,high=0;
 for(const s of stages){
  const loop=x*back;if(loop>=1)return {low:low-2*dB(1+loop),high:Infinity};
  low-=2*dB(1+loop);high-=2*dB(1-loop);back=x+(s.gainDb>0?0:lin(s.gainDb))*back/(1-loop);
 }
 return {low,high};
}
