/** Absence is the historic projection; explicit 2 is the engineering policy.
 * No implicit upgrade, including when a plot changes its display kind. */
export type ProjectionVersion=2;
export function validateProjectionVersion(value:unknown,mode:string):ProjectionVersion|undefined{
 if(value===undefined)return undefined;
 if(value!==2||!['db','mag','phase','re','im'].includes(mode))throw Error('RF 數值投影版本錯誤');
 return 2;
}
export function projectionPolicy(value:ProjectionVersion|undefined):'legacy-v1'|'engineering-v2'{
 if(value===undefined)return 'legacy-v1';
 if(value===2)return 'engineering-v2';
 throw Error('RF 數值投影版本錯誤');
}
