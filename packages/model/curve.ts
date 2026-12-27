import type {CurveDoubt} from './network';
import type {Point} from './point';
import type {BarLook,MapLook,TraceError,TraceExtra,TraceMap} from './trace-extra';
import type {TraceStyle} from './trace-style';
/** Values on a rectangular grid; null where the table has no number. `z[row][column]` follows ys and xs. */
export interface MapGrid{readonly xs:readonly number[];readonly ys:readonly number[];readonly z:readonly (readonly (number|null)[])[];readonly lo:number;readonly hi:number;readonly label:string}
/** What a chart draws: points with a style, and what else the curve carries. */
export interface Curve extends TraceStyle {id:string;name:string;color:string;points:Point[];axis?:'left'|'right';hidden?:boolean;xLabel?:string;yLabel?:string;
 /** Half-widths of the error at each point, how to draw them, and what else the curve carries. */
 err?:readonly number[];/** Half-widths downwards, when they differ. */errLow?:readonly number[];/** Points not to be trusted, and holes in the line. */doubt?:CurveDoubt;errorShow?:'bars'|'band';errLook?:Pick<TraceError,'color'|'width'|'cap'|'opacity'>;fill?:NonNullable<TraceExtra['fill']>;bar?:BarLook;binWidth?:number;map?:{readonly grid:MapGrid;readonly show:TraceMap['show']}&MapLook}
