import type {Complex} from '../rf-core/complex';
import {renderPlot,type Curve,type Plot} from './multi';
export type FitPlotRow={frequencyHz:number;observed:readonly Complex[];modeled:readonly Complex[]};
export type FitPlotMode='db'|'smith'|'residual'|'phase';
/** Chart-only projection of fit rows. No dependency on calibration solver. */
export function kitFitPlot(rows:readonly FitPlotRow[],element:number,label:string,mode:FitPlotMode,initial?:readonly FitPlotRow[],candidates:readonly {name:string;rows:readonly FitPlotRow[]}[]=[]):string{
 if(!rows.length||!Number.isInteger(element)||element<0||rows.some(q=>!q.observed[element]||!q.modeled[element]))throw Error('Invalid fit plot element');
 for(const candidate of candidates)if(candidate.rows.length!==rows.length||candidate.rows.some((q,i)=>q.frequencyHz!==rows[i].frequencyHz||!q.modeled[element]))throw Error('Candidate model grid mismatch');
 if(initial&&(initial.length!==rows.length||initial.some((q,i)=>q.frequencyHz!==rows[i].frequencyHz||!q.modeled[element])))throw Error('Initial model grid mismatch');
 const p:Plot={id:'kit-fit-'+mode,title:label+(mode==='residual'?' |ΔS|':mode==='smith'?' Smith Chart':mode==='phase'?' Phase':' Magnitude'),kind:mode==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};
 const curve=(name:string,color:string,key:'observed'|'modeled',samples=rows,id:string=key):Curve=>({id,name,color,xLabel:'Frequency (GHz)',yLabel:mode==='phase'?'Phase (°)':'Magnitude (dB)',points:samples.map(q=>{const s=q[key][element];return mode==='smith'?{x:s.re,y:s.im}:{x:q.frequencyHz/1e9,y:mode==='phase'?Math.atan2(s.im,s.re)*180/Math.PI:20*Math.log10(Math.hypot(s.re,s.im))};})});
 const curves:Curve[]=mode==='residual'?[{id:'residual',name:'|ΔS|',color:'#b45309',xLabel:'Frequency (GHz)',yLabel:'Complex absolute error',points:rows.map(q=>({x:q.frequencyHz/1e9,y:Math.hypot(q.observed[element].re-q.modeled[element].re,q.observed[element].im-q.modeled[element].im)}))}]:[curve('Known Standard','#315d89','observed'),...(initial?[curve('Initial Model','#8291a3','modeled',initial,'initial')]:[]),curve(initial?'Tuned Model':'Fitted Model','#b45309','modeled')];
 const colors=['#16835d','#8256a5','#c85a78','#087f9d'];
 for(const [i,candidate] of candidates.entries()){
  const color=colors[i%colors.length],id='candidate-'+i;
  curves.push(mode==='residual'?{id,name:candidate.name,color,xLabel:'Frequency (GHz)',yLabel:'Complex absolute error',points:candidate.rows.map(q=>({x:q.frequencyHz/1e9,y:Math.hypot(q.observed[element].re-q.modeled[element].re,q.observed[element].im-q.modeled[element].im)}))}:curve(candidate.name,color,'modeled',candidate.rows,id));
 }
 return renderPlot(p,curves);
}
