import type {Curve,Plot} from '../../packages/chart/multi';
import type {PlotCommand} from '../../packages/app/plot-commands';
import type {ParsedView} from '../../packages/model/dataset';
import type {PlotView} from '../../packages/model/plot-view';
import type {RecentProject} from '../../packages/platform/recent-projects';
import type {CalibrationSetup} from '../../packages/model/calibration-setup';
import type {ToolSettings} from '../../packages/model/tool-settings';
import type {TableEdits} from '../../packages/model/table-edit';
import type {RowsMoved} from '../../packages/app/workspace-controller';
import type {DrawingBook} from '../../packages/rf-visio/book';
import type {Source} from '../../packages/model/source';
import type {Recipe} from '../../packages/model/recipe';
import type {Project,SaveKind} from './project';

export type {SaveKind};
/** Everything the workbench may ask of the application. It never sees storage, history or the
 * parser directly, so the rules about what counts as saved or undoable stay in one place. */
export interface BenchHost {
 sources():readonly Source[];
 plots():readonly Plot[];
 plotView():PlotView;
 parsed(id:string):ParsedView|undefined;
 curves(plot:Plot):Curve[];
 busy():boolean;
 dispatch(command:PlotCommand,selectAfter?:string):boolean;
 openPlot(id:PlotView):void;
 redraw():void;
 save():{kind:SaveKind;name:string|undefined};
 hasStored():Promise<boolean>;
 /** Projects used lately, kept in this browser. */
 recent:{list():Promise<RecentProject[]>;open(p:RecentProject):Promise<boolean>;forget(id:string):Promise<void>;current():string};
 /** Saving, opening and copies in this browser. */
 project:Pick<Project,'write'|'open'|'keep'|'restore'|'recover'|'demo'|'savedBy'>;
 history():{past:number;future:number;last:string};
 undo():void;redo():void;
 rename(id:string,name:string):void;
 /** The table as imported, without the user's changes. */
 original(id:string):ParsedView|undefined;
 /** Replace the changes made to tables, all or none. Returns why it was refused, or nothing when it was done. */
 editTables(changes:ReadonlyMap<string,TableEdits|undefined>,action:string,moved?:RowsMoved):string|undefined;
 remove(...ids:string[]):void;
 downloadSource(id:string):void;
 /** Add a computed network to the project as a file. Returns its id, or nothing when it was refused. */
 addFile(name:string,text:string):Promise<string|undefined>;
 /** Add a table that was worked out from data of the project. It follows them until it is told not to. */
 addResult(name:string,text:string,made:Recipe):Promise<string|undefined>;
 follow(id:string,on:boolean):void;
 /** The block diagrams of the project. A new object means another project was opened. */
 diagram():DrawingBook|undefined;
 setDiagram(book:DrawingBook):boolean;
 /** Settings of the calibration page. An object the page did not set means another project was opened. */
 calibration():CalibrationSetup|undefined;
 /** `quiet` when nothing worth saving changed. False while the project is busy. */
 setCalibration(setup:CalibrationSetup,quiet:boolean):boolean;
 /** Settings of the analysis tools. They take part in undo; a new object means they were changed. */
 tools():ToolSettings|undefined;
 /** `look` is only a view, `fill` puts what the screen shows into the project; a step is a change of the user. False while the project is busy. */
 setTools(tools:ToolSettings,how:'look'|'fill'|{step:string}):boolean;
 /** Another project was opened in this window. */
 opened():boolean;
 /** `plain` is for what everyone sees for themselves: it stays in the last row and is not said beside the pointer. */
 report(message:string,plain?:boolean):void;
 newId():string;
}
