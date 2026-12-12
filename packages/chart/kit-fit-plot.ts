import type {Complex} from '../rf-core/complex';
import {renderPlot,type Curve,type Plot} from './multi';
export type FitPlotRow={frequencyHz:number;observed:readonly Complex[];modeled:readonly Complex[]};
export type FitPlotMode='db'|'smith'|'residual';
/** Chart-only projection of fit rows. No dependency on calibration solver. */
export function kitFitPlot(rows:readonly FitPlotRow[],element:number,label:string,mode:FitPlotMode):string{
 if(!rows.length||!Number.isInteger(element)||element<0||rows.some(q=>!q.observed[element]||!q.modeled[element]))throw Error('Invalid fit plot element');
 const p:Plot={id:'kit-fit-'+mode,title:label+(mode==='residual'?' |ΔS|':mode==='smith'?' Smith Chart':' Magnitude'),kind:mode==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};
 const curve=(name:string,color:string,key:'observed'|'modeled'):Curve=>({id:key,name,color,xLabel:'Frequency (GHz)',yLabel:'Magnitude (dB)',points:rows.map(q=>{const s=q[key][element];return mode==='smith'?{x:s.re,y:s.im}:{x:q.frequencyHz/1e9,y:20*Math.log10(Math.hypot(s.re,s.im))};})});
 const curves:Curve[]=mode==='residual'?[{id:'residual',name:'|ΔS|',color:'#b45309',xLabel:'Frequency (GHz)',yLabel:'Complex absolute error',points:rows.map(q=>({x:q.frequencyHz/1e9,y:Math.hypot(q.observed[element].re-q.modeled[element].re,q.observed[element].im-q.modeled[element].im)}))}]:[curve('Known Standard','#315d89','observed'),curve('Fitted Model','#b45309','modeled')];
 return renderPlot(p,curves);
}
