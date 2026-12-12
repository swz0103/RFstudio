// Shared export boundary; independent of chart and calibration UI.
export function csvCell(v:string|number):string{if(typeof v==='number')return Number.isFinite(v)?String(v):'';const s=/^\s*[=+\-@\t\r]/.test(v)||/^[\t\r]/.test(v)?"'"+v:v;return '"'+s.replaceAll('"','""')+'"';}
