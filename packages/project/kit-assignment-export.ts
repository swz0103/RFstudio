import type {KitWorkspace} from '../calibration/kit-workspace';
import {csvCell} from '../format/csv';
type Snapshot=ReturnType<KitWorkspace['snapshot']>;
/** Portable manual-entry table, not a native instrument cal kit format. */
export function kitAssignmentCsv(s:Snapshot):string{
 const rows:(string|number)[][]=[['assignment_status','ports','slot','source_sha256','reference_z0_ohm','common_min_Hz','common_max_Hz','fit_max_error','fit_rms_error','field','entry_value','display_unit','si_value','component_min_Hz','component_max_Hz','fit_tolerance','fit_points','physical_qualification']];
 for(const a of s.assignments)for(const v of a.fields)rows.push([s.completeAssignment?'complete_assignment':'draft',s.ports,a.slot.id,a.sourceSha256,a.referenceZ0,s.commonBand?.minHz??'',s.commonBand?.maxHz??'',a.maxError,a.rmsError,v.field,v.value,v.unit,v.si,a.minHz,a.maxHz,a.maxAllowedError,a.points,'NOT_ESTABLISHED']);
 return rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
