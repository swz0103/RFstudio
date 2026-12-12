/** Absence is the historic projection; explicit 2 is the engineering policy.
 * No implicit upgrade, including when a plot changes its display kind. */
export type ProjectionVersion=2;
export const rfModes=['db','mag','phase','re','im','phase-unwrapped','group-delay','stability-k','stability-delta','stability-mu','stability-mu-prime'] as const;
export type RfMode=typeof rfModes[number];
export const rfModeLabels:Record<RfMode,string>={db:'幅度 (dB)',mag:'幅度',phase:'相位 (°)',re:'實部',im:'虛部','phase-unwrapped':'展開相位 (°)','group-delay':'群延遲 (s)','stability-k':'K','stability-delta':'|Δ|','stability-mu':'μ','stability-mu-prime':'μ′'};
export function isAdvancedPhaseMode(mode:string){return mode==='phase-unwrapped'||mode==='group-delay';}
export const stabilityModes=['stability-k','stability-delta','stability-mu','stability-mu-prime'] as const;
export type StabilityMode=typeof stabilityModes[number];
export function isStabilityMode(mode:string):mode is StabilityMode{return stabilityModes.includes(mode as StabilityMode);}
export function isRestrictedRfMode(mode:string){return isAdvancedPhaseMode(mode)||isStabilityMode(mode);}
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
