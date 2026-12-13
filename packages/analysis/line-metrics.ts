import type {LineSweepRow} from '../analysis/line-sweep';
import type {Point} from '../model/point';
export const lineMetrics=['zc-real','zc-imag','alpha','beta','r','l','g','c','epsilon'] as const;
export type LineMetric=typeof lineMetrics[number];
export const lineMetricLabels:Record<LineMetric,string>={'zc-real':'Re Zc (Ω)','zc-imag':'Im Zc (Ω)',alpha:'α (Np/m)',beta:'β (rad/m)',r:'R (Ω/m)',l:'L (H/m)',g:'G (S/m)',c:'C (F/m)',epsilon:'Effective permittivity'};
export function lineMetricPoints(rows:readonly LineSweepRow[],metric:LineMetric):Point[]{
 if(!lineMetrics.includes(metric))throw Error('Unknown line metric');
 return rows.map(q=>{
  if(q.status==='invalid')return {x:q.frequencyHz,y:NaN};
  const v=q.value;
  const y=metric==='zc-real'?v.characteristicOhms.re:metric==='zc-imag'?v.characteristicOhms.im:metric==='alpha'?v.gammaPerM.re:metric==='beta'?v.gammaPerM.im:metric==='r'?v.resistanceOhmsPerM:metric==='l'?v.inductanceHPerM:metric==='g'?v.conductanceSPerM:metric==='c'?v.capacitanceFPerM:q.effectivePermittivity;
  return {x:q.frequencyHz,y};
 });
}
