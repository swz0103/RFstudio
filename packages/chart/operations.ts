import type {Point} from '../model/point';
// Compatibility entry point for existing chart callers. Numerical work belongs to analysis.
export {intersections,curveMath,phaseCurveMath,delta,type IntersectionResult,type MathOp} from '../analysis/curve-operations';
/** Protect spreadsheet consumers from formula injection in text headers. */
export function csvCell(v:string|number):string{if(typeof v==='number')return Number.isFinite(v)?String(v):'';const s=/^\s*[=+\-@\t\r]/.test(v)||/^[\t\r]/.test(v)?"'"+v:v;return '"'+s.replaceAll('"','""')+'"';}
export function curveCsv(name:string,xLabel:string,yLabel:string,points:Point[]):string{return [[csvCell(xLabel),csvCell(yLabel),csvCell('曲線')].join(','),...points.map(p=>[csvCell(p.x),csvCell(p.y),csvCell(name)].join(','))].join('\r\n')+'\r\n';}
