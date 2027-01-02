import type {CurveOp} from '../../packages/app/curve-tool';
import type {ChainResult} from './diagram/chain';
import type {HelpGroup} from './frame/help-text';
import type {Group} from './frame/ribbon';
import type {BenchHost} from './host';
/** 「計算」 as the rest of the program knows it. The delivered file is built from main.ts and has no such page; main-analysis.ts
 * hands it to the shell (docs/RF_STUDIO_SPEC.md). Nothing outside tools-page.ts may import a tool, or it would be delivered. */
export interface AnalysisPage{
 readonly root:HTMLElement;readonly name:string;ribbon():Group[];
 /** An analysis by name, or the one shown last. */open(which?:string):void;
 /** Opens an analysis with these files in it. */take(name:string,ids:readonly string[]):void;
 paste(text:string):void;receive(ids:readonly string[]):void;update():void;
}
export interface AnalysisPart{
 /** The tools by what they are for. */readonly groups:readonly (readonly [string,readonly string[]])[];
 readonly tools:readonly {readonly name:string;readonly words:string}[];readonly curves:readonly (readonly [CurveOp,string])[];readonly help:HelpGroup;
 page(host:BenchHost,chart:()=>void,changed:()=>void):AnalysisPage;
 /** Opens the tool for curves on a file. */curve(page:AnalysisPage,op?:CurveOp,file?:string):void;
 /** The drawn chain as numbers of the budget tool. */budget(page:AnalysisPage,r:ChainResult):void;
}
