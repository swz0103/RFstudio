import {drawn,figureTable,type Figure} from '../../../packages/chart/figure-table';
import {columnTrace,newPlot} from '../files';
import type {BenchHost} from '../host';
/** The numbers become a file of the project, so the chart can be styled, combined, exported and saved like any other. */
export async function figureToChart(host:BenchHost,name:string,f:Figure):Promise<boolean>{
 const curves=f.curves.filter(drawn),{text,at}=figureTable(curves),id=await host.addFile(name.replace(/[\\/:*?"<>|]/g,' ')+'.csv',text),file=host.sources().find(q=>q.id===id);if(!file)return false;
 const p=newPlot(host,'xy',name),s=p.settings!;
 curves.forEach((c,k)=>p.traces.push({...columnTrace(host,p,file,0,at[k].x,at[k].y,c.name),color:c.color,...(c.axis==='right'?{axis:'right' as const}:{}),...(c.width===undefined?{}:{width:c.width}),...(c.dash?{dash:c.dash}:{}),...(c.display?{display:c.display}:{}),...(c.pointSize===undefined?{}:{pointSize:c.pointSize})}));
 const title=(right:boolean)=>curves.find(c=>(c.axis==='right')===right&&c.yLabel)?.yLabel;s.axisTitles={...(curves[0].xLabel?{x:curves[0].xLabel}:{}),...(title(false)?{left:title(false)!}:{}),...(title(true)?{right:title(true)!}:{})};
 s.left={...s.left,...(f.range[0]===undefined?{}:{min:f.range[0]}),...(f.range[1]===undefined?{}:{max:f.range[1]})};s.references=f.lines.map(value=>({axis:'left' as const,value}));
 return host.dispatch({type:'add',plot:p},p.id);
}
