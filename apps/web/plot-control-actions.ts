import type {PlotCommand} from '../../packages/app/plot-commands';
/** Web controls issue validated engineering commands; presentation remains in the adapter. */
export interface PlotControlActions {
 option(select:HTMLSelectElement,value:string,label:string):void;
 btn(label:string,action:()=>void):HTMLButtonElement;
 dispatch(command:PlotCommand):boolean;
 report(message:string):void;
}
