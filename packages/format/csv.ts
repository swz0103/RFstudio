// Shared export boundary; independent of chart and calibration UI.
export function csvCell(v:string|number):string{if(typeof v==='number')return Number.isFinite(v)?String(v):'';const s=/^\s*[=+\-@\t\r]/.test(v)||/^[\t\r]/.test(v)?"'"+v:v;return '"'+s.replaceAll('"','""')+'"';}
/** A cell of a report: numbers and plain words as they are; words that a spreadsheet would work out as a formula stay words. */
export function csvField(v:string|number):string{const t=String(v);return t.trim()&&Number.isFinite(Number(t))?t:/^\s*[=+\-@]/.test(t)?csvCell(t):/[",\r\n]/.test(t)?`"${t.replaceAll('"','""')}"`:t}
