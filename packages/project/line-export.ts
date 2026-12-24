import {csvCell} from '../format/csv';
import type {LineSweepInput,LineSweepRow} from '../analysis/line-sweep';
const fields=['algorithm','long_source','short_source','reference_plane','reference_ohm','long_length_m','short_length_m','phase_velocity_min_m_s','phase_velocity_max_m_s','index','frequency_Hz','status','diagnostic','Zc_real_ohm','Zc_imag_ohm','alpha_Np_m','beta_rad_m','R_ohm_m','L_H_m','G_S_m','C_F_m','effective_permittivity','model_residual'];
export function lineCsvHeader(){return fields.map(csvCell).join(',');}
export function lineCsvRow(input:LineSweepInput,row:LineSweepRow):string{
 if(row.index<0||!Number.isSafeInteger(row.index)||input.longer.freqHz.at(row.index)!==row.frequencyHz)throw Error('Line result grid mismatch');
 const common=['line-characterization-v1',input.longer.sourceId,input.shorter?.network.sourceId??'',input.referencePlane,input.longer.z0[0].re,input.lengthM,input.shorter?.lengthM??'',input.phaseVelocityMin,input.phaseVelocityMax,row.index,row.frequencyHz,row.status];
 const values=row.status==='invalid'?[row.diagnostic,...Array(10).fill('')]:[row.value.nearHalfWave?'near half-wave: Zc and RLGC less reliable':'',row.value.characteristicOhms.re,row.value.characteristicOhms.im,row.value.gammaPerM.re,row.value.gammaPerM.im,row.value.resistanceOhmsPerM,row.value.inductanceHPerM,row.value.conductanceSPerM,row.value.capacitanceFPerM,row.effectivePermittivity,row.value.modelResidual];
 return [...common,...values].map(csvCell).join(',');
}
