/** Absence is the historic projection; explicit 2 is the engineering policy.
 * No implicit upgrade, including when a plot changes its display kind. */
export type ProjectionVersion=2;
export const rfModes=['db','mag','vswr','phase','re','im','phase-unwrapped','group-delay','stability-k','stability-delta','stability-mu','stability-mu-prime','gain-matched','gain-mag','gain-msg'] as const;
export type RfMode=typeof rfModes[number];
export const rfModeLabels:Record<RfMode,string>={db:'幅度 (dB)',mag:'幅度',vswr:'駐波比',phase:'相位 (°)',re:'實部',im:'虛部','phase-unwrapped':'展開相位 (°)','group-delay':'群延遲 (ns)','stability-k':'K','stability-delta':'|Δ|','stability-mu':'μ','stability-mu-prime':'μ′','gain-matched':'Matched GT (dB)','gain-mag':'MAG (dB)','gain-msg':'MSG ratio (dB)'};
/** The calculation gives seconds; charts and their files are in nanoseconds. */
export const rfModeScale=(mode:string)=>mode==='group-delay'?1e9:1;
export function isAdvancedPhaseMode(mode:string){return mode==='phase-unwrapped'||mode==='group-delay';}
export const stabilityModes=['stability-k','stability-delta','stability-mu','stability-mu-prime'] as const;
export type StabilityMode=typeof stabilityModes[number];
export function isStabilityMode(mode:string):mode is StabilityMode{return stabilityModes.includes(mode as StabilityMode);}
export const gainModes=['gain-matched','gain-mag','gain-msg'] as const;
export type GainMode=typeof gainModes[number];
export function isGainMode(mode:string):mode is GainMode{return gainModes.includes(mode as GainMode);}
export function isTwoPortMetricMode(mode:string){return isStabilityMode(mode)||isGainMode(mode);}
/** Standing wave ratio, only for the reflection of one port. */
export const isReflection=(param:string)=>/^(\d+),\1$/.test(param);
export function isRestrictedRfMode(mode:string){return mode==='vswr'||isAdvancedPhaseMode(mode)||isTwoPortMetricMode(mode);}
export function validateProjectionVersion(value:unknown,mode:string):ProjectionVersion|undefined{
 if(value===undefined&&!isRestrictedRfMode(mode))return undefined;
 if(value!==2||!rfModes.includes(mode as RfMode))throw Error('RF 數值投影版本錯誤');
 return 2;
}
export function projectionPolicy(value:ProjectionVersion|undefined):'legacy-v1'|'engineering-v2'{
 if(value===undefined)return 'legacy-v1';
 if(value===2)return 'engineering-v2';
 throw Error('RF 數值投影版本錯誤');
}
