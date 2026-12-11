/** Web controls reuse the workspace's button error handling and render/commit path. */
export interface PlotControlActions {
 option(select:HTMLSelectElement,value:string,label:string):void;
 btn(label:string,action:()=>void):HTMLButtonElement;
 renderPlots():void;
 report(message:string):void;
}
