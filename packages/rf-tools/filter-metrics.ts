import {gapBetween,index,usable,type NetworkView} from '../model/network';
import {bentAt,cross,highest,levels,lowest,type Level} from './curve';
export interface FilterMetrics{
 readonly shape:'band'|'low'|'high'|'stop'|'all';readonly lossDb:number;readonly peakHz:number;
 /** −3 dB edges; empty where the pass band runs off the sweep. */readonly from?:number|undefined;readonly to?:number|undefined;readonly centerHz?:number|undefined;readonly widthHz?:number|undefined;
 /** Over `flatFrom` to `flatTo`. IEC 60862-2:2002, 3.2.11, asks for the variation of the attenuation within a specified pass
  * band: the band is what the reader gives. Without one it is the middle 80 % of the −3 dB band, which is our own choice. */
 readonly rippleDb?:number|undefined;readonly returnLossDb?:number|undefined;readonly delayS?:number|undefined;readonly flatFrom?:number|undefined;readonly flatTo?:number|undefined;
 /** The same from the samples inside the band alone, without what is read between two samples at its ends: the ripple is no
  * less than this, the return loss no better. Where the two readings differ much, the sweep is too coarse at the ends. */
 readonly rippleSeenDb?:number|undefined;readonly returnLossSeenDb?:number|undefined;
 /** The curve comes back above −3 dB outside the band that was found from the peak: the outermost edges, and how many stretches
  * lie below −3 dB between them. Ripple above 3 dB looks like this, and so does a second pass band. */
 readonly outer?:{readonly from?:number|undefined;readonly to?:number|undefined;readonly holes:number}|undefined;
 /** Best attenuation reached outside, relative to the peak, and the width at −20 dB over the width at −3 dB. */readonly rejectionDb?:number|undefined;readonly rejectionHz?:number|undefined;readonly shapeFactor?:number|undefined;
}
/** The run of points at or above `level` around index `at`, with interpolated ends. */
function run(c:readonly Level[],at:number,level:number,above=true){
 const ok=(p:Level)=>above?p.db>=level:p.db<=level;let a=at,b=at;while(a>0&&ok(c[a-1]))a--;while(b<c.length-1&&ok(c[b+1]))b++;
 return {a,b,from:a>0?cross(c[a-1],c[a],level):undefined,to:b<c.length-1?cross(c[b],c[b+1],level):undefined};
}
/** The same from the outside inward: from the first to the last point at or above `level`, and the stretches below it between
 * them (scanning from both ends and counting what lies between: US 5,119,017, filed 1990). */
function outermost(c:readonly Level[],level:number){
 const a=c.findIndex(p=>p.db>=level);let b=c.length-1;while(b>a&&c[b].db<level)b--;let holes=0;for(let k=a+1;k<=b;k++)if(c[k].db<level&&c[k-1].db>=level)holes++;
 return {a,b,holes,from:a>0?cross(c[a-1],c[a],level):undefined,to:b<c.length-1?cross(c[b],c[b+1],level):undefined};
}
export interface FilterAsk{/** Band for ripple, return loss and delay, in hertz. */readonly flat?:readonly [number,number]|undefined;/** Take the outermost −3 dB edges instead of those next to the peak. */readonly outer?:boolean|undefined}
export function filterMetrics(n:NetworkView,ask:FilterAsk={}):FilterMetrics{
 if(n.ports<2)throw Error('需要二埠檔');const c=levels(n,1,0);if(c.length<5)throw Error('頻率點太少');
 let peak=0;c.forEach((p,i)=>{if(p.db>c[peak].db)peak=i});const top=c[peak].db,near=run(c,peak,top-3),far=outermost(c,top-3),broken=far.a<near.a||far.b>near.b,p=ask.outer&&broken?far:near,worst=c.reduce((m,x,i)=>x.db<c[m].db?i:m,0);
 const base={lossDb:-top,peakHz:c[peak].f};
 // Both ends pass and the middle does not: a notch.
 if(c[0].db>=top-3&&c[c.length-1].db>=top-3&&c[worst].db<top-3){const q=run(c,worst,top-3,false);return {...base,shape:'stop',from:q.from,to:q.to,centerHz:c[worst].f,widthHz:q.to!-q.from!,rejectionDb:top-c[worst].db,rejectionHz:c[worst].f}}
 const shape=p.from!==undefined&&p.to!==undefined?'band':p.to!==undefined?'low':p.from!==undefined?'high':'all',lo=p.from??c[0].f,hi=p.to??c[c.length-1].f,margin=(hi-lo)*.1;
 const [a,b]=ask.flat??[lo+margin,hi-margin];if(!(a<b)||a<c[0].f||b>c[c.length-1].f)throw Error('漣波的頻率範圍要在量測範圍內，而且下限小於上限');
 // The ends of the band fall between two samples. The samples inside alone lose what lies between them and the end: over its
 // −3 dB band a third-order Butterworth sweep of 101 points over four bandwidths reads 0.29 dB too little (root mean square over
 // 20 places of the grid). A straight line to the first sample outside reads too much at the corner of a steep filter: 0.36 dB
 // for a fifth-order Chebyshev of 0.5 dB on the same sweep, the bent curve 0.16 dB, the samples alone 0.004 dB. Neither way
 // is right everywhere (tests/reference/reference_filter_band.py), so both readings are given.
 const part=(v:readonly Level[]):Level[]=>{const ends=[a,b].flatMap(f=>{const db=bentAt(v,f);return db===undefined?[]:[{f,db}]});return ends.length<2?[]:[...v.filter(x=>x.f>a&&x.f<b),...ends]};
 const seen=(v:readonly Level[])=>v.filter(x=>x.f>=a&&x.f<=b),flat=part(c),all=levels(n,0,0),back=part(all),sure=seen(c),wide=ask.outer&&broken?outermost(c,top-20):run(c,peak,top-20),out=c.filter(x=>x.f<lo||x.f>hi),best=out.length?out.reduce((a,b)=>b.db<a.db?b:a):undefined;
 return {...base,shape,from:p.from,to:p.to,centerHz:shape==='band'?(lo+hi)/2:undefined,widthHz:shape==='band'?hi-lo:undefined,flatFrom:a,flatTo:b,outer:broken?{from:far.from,to:far.to,holes:far.holes}:undefined,
  rippleDb:flat.length?highest(flat)-lowest(flat):undefined,returnLossDb:back.length?-highest(back):undefined,delayS:delay(n,a,b),rippleSeenDb:sure.length>1?highest(sure)-lowest(sure):undefined,returnLossSeenDb:seen(all).length>1?-highest(seen(all)):undefined,
  rejectionDb:best&&top-best.db,rejectionHz:best?.f,shapeFactor:shape==='band'&&wide.from!==undefined&&wide.to!==undefined?(wide.to-wide.from)/(hi-lo):undefined};
}
/** Mean group delay: the phase that S21 turns through between two frequencies. */
function delay(n:NetworkView,lo:number,hi:number):number|undefined{
 // Steps over a hole are left out: how often the phase went round there is not known.
 let sum=0,width=0,last=0,before:number|undefined;for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!;if(f<lo||f>hi)continue;if(!usable(n,k,1,0)){before=undefined;continue}const a=index(n,k,1,0),p=Math.atan2(n.data.at(a+1)!,n.data.at(a)!);if(before!==undefined&&!gapBetween(n,last,f)){let d=p-before;d-=2*Math.PI*Math.round(d/(2*Math.PI));sum+=d;width+=f-last}before=p;last=f}
 return width>0?-sum/(2*Math.PI*width):undefined;
}
