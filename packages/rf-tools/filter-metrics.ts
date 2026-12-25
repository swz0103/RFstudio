import {gapBetween,index,usable,type NetworkView} from '../model/network';
import {cross,highest,levels,lowest,type Level} from './curve';
export interface FilterMetrics{
 readonly shape:'band'|'low'|'high'|'stop'|'all';readonly lossDb:number;readonly peakHz:number;
 /** −3 dB edges; empty where the pass band runs off the sweep. */readonly from?:number|undefined;readonly to?:number|undefined;readonly centerHz?:number|undefined;readonly widthHz?:number|undefined;
 /** Over the middle 80 % of the pass band. */readonly rippleDb?:number|undefined;readonly returnLossDb?:number|undefined;readonly delayS?:number|undefined;
 /** Best attenuation reached outside, relative to the peak, and the width at −20 dB over the width at −3 dB. */readonly rejectionDb?:number|undefined;readonly rejectionHz?:number|undefined;readonly shapeFactor?:number|undefined;
}
/** The run of points at or above `level` around index `at`, with interpolated ends. */
function run(c:readonly Level[],at:number,level:number,above=true){
 const ok=(p:Level)=>above?p.db>=level:p.db<=level;let a=at,b=at;while(a>0&&ok(c[a-1]))a--;while(b<c.length-1&&ok(c[b+1]))b++;
 return {a,b,from:a>0?cross(c[a-1],c[a],level):undefined,to:b<c.length-1?cross(c[b],c[b+1],level):undefined};
}
export function filterMetrics(n:NetworkView):FilterMetrics{
 if(n.ports<2)throw Error('需要二埠檔');const c=levels(n,1,0);if(c.length<5)throw Error('頻率點太少');
 let peak=0;c.forEach((p,i)=>{if(p.db>c[peak].db)peak=i});const top=c[peak].db,p=run(c,peak,top-3),worst=c.reduce((m,x,i)=>x.db<c[m].db?i:m,0);
 const base={lossDb:-top,peakHz:c[peak].f};
 // Both ends pass and the middle does not: a notch.
 if(c[0].db>=top-3&&c[c.length-1].db>=top-3&&c[worst].db<top-3){const q=run(c,worst,top-3,false);return {...base,shape:'stop',from:q.from,to:q.to,centerHz:c[worst].f,widthHz:q.to!-q.from!,rejectionDb:top-c[worst].db,rejectionHz:c[worst].f}}
 const shape=p.from!==undefined&&p.to!==undefined?'band':p.to!==undefined?'low':p.from!==undefined?'high':'all',lo=p.from??c[0].f,hi=p.to??c[c.length-1].f,margin=(hi-lo)*.1;
 const mid=c.filter(x=>x.f>=lo+margin&&x.f<=hi-margin),flat=mid.length>1?mid:[],back=levels(n,0,0).filter(x=>x.f>=lo+margin&&x.f<=hi-margin),wide=run(c,peak,top-20),out=c.filter(x=>x.f<lo||x.f>hi),best=out.length?out.reduce((a,b)=>b.db<a.db?b:a):undefined;
 return {...base,shape,from:p.from,to:p.to,centerHz:shape==='band'?(lo+hi)/2:undefined,widthHz:shape==='band'?hi-lo:undefined,
  rippleDb:flat.length?highest(flat)-lowest(flat):undefined,returnLossDb:back.length>1?-highest(back):undefined,delayS:delay(n,lo+margin,hi-margin),
  rejectionDb:best&&top-best.db,rejectionHz:best?.f,shapeFactor:shape==='band'&&wide.from!==undefined&&wide.to!==undefined?(wide.to-wide.from)/(hi-lo):undefined};
}
/** Mean group delay: the phase that S21 turns through between two frequencies. */
function delay(n:NetworkView,lo:number,hi:number):number|undefined{
 // Steps over a hole are left out: how often the phase went round there is not known.
 let sum=0,width=0,last=0,before:number|undefined;for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!;if(f<lo||f>hi)continue;if(!usable(n,k,1,0)){before=undefined;continue}const a=index(n,k,1,0),p=Math.atan2(n.data.at(a+1)!,n.data.at(a)!);if(before!==undefined&&!gapBetween(n,last,f)){let d=p-before;d-=2*Math.PI*Math.round(d/(2*Math.PI));sum+=d;width+=f-last}before=p;last=f}
 return width>0?-sum/(2*Math.PI*width):undefined;
}
