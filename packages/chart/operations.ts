import type {Point} from '../model/point';
// Compatibility entry point for existing chart callers. Numerical work belongs to analysis.
export {bandPowerAverage,phaseMatchCompliance,fitLinearPhaseDelay,filterBandCompliance,ensembleRepeatabilityBandwidth,ensembleRepeatability,ensembleCurveStats,curveLimitMask,peakRelativeBandwidth,curveResidualAnalysis,simultaneousThresholdIntervals,thresholdIntervals,intervalCurveStats,cumulativeIntegralTable,integrateCurve,alignedCurveTable,intersections,curveMath,phaseCurveMath,delta,type IntersectionResult,type MathOp} from '../analysis/curve-operations';
/** Protect spreadsheet consumers from formula injection in text headers. */
import {csvCell} from '../format/csv';
export {csvCell} from '../format/csv';
export function curveCsv(name:string,xLabel:string,yLabel:string,points:Point[]):string{return [[csvCell(xLabel),csvCell(yLabel),csvCell('曲線')].join(','),...points.map(p=>[csvCell(p.x),csvCell(p.y),csvCell(name)].join(','))].join('\r\n')+'\r\n';}
