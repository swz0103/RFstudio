import {sharedPoints} from '../model/frequency-grid';
/** One value of every file at one frequency: who is highest, who is lowest, and the one in the middle. */
export interface SpreadRow{readonly hz:number;/** Files with a trusted value here. */readonly count:number;readonly max:number;readonly min:number;readonly median:number;/** Position of the file that makes the edge; the first one when several do. */readonly top:number;readonly bottom:number}
export interface Series{readonly hz:ArrayLike<number>;/** NaN where the file has no trusted value. */readonly y:ArrayLike<number>}
export interface Spread{readonly rows:readonly SpreadRow[];/** Position of each row in each file. */readonly at:readonly (readonly number[])[];
 /** Frequencies that some files have and others do not; they take no part. */readonly left:number}
/** Largest, smallest and middle value over several files, only at the frequencies that all of them have.
 * Nothing is interpolated, so every edge point is a point of one of the files. */
export function spread(files:readonly Series[]):Spread{
 if(files.length<2)throw Error('至少要選兩個檔案');
 const order=files.map(f=>Array.from(f.hz,(_,k)=>k).sort((a,b)=>f.hz[a]-f.hz[b])),places=sharedPoints(files.map((f,n)=>order[n].map(k=>f.hz[k]))),rows:SpreadRow[]=[],at:number[][]=[];
 for(let q=0;q<places[0].length;q++){const own=places.map((p,n)=>order[n][p[q]]),hz=files[0].hz[own[0]];
  const v=own.map((k,n)=>({n,y:files[n].y[k]})).filter(q=>!Number.isNaN(q.y)),sorted=v.map(q=>q.y).sort((a,b)=>a-b),m=sorted.length,high=v.reduce<typeof v[number]|undefined>((a,b)=>!a||b.y>a.y?b:a,undefined),low=v.reduce<typeof v[number]|undefined>((a,b)=>!a||b.y<a.y?b:a,undefined);
  rows.push({hz,count:m,max:high?.y??NaN,min:low?.y??NaN,top:high?.n??-1,bottom:low?.n??-1,median:!m?NaN:m%2?sorted[m>>1]:sorted[m/2-1]===sorted[m/2]?sorted[m/2]:(sorted[m/2-1]+sorted[m/2])/2});at.push(own);
 }
 return {rows,at,left:Math.max(...files.map(f=>f.hz.length))-rows.length};
}
/** How far one file is from the others over the whole sweep. */
export interface Apart{/** Mean distance from the middle value; 1 is what a normal distribution's standard deviation would be at that frequency. */readonly mean:number;/** Above 2.576 the file stands out. */readonly score:number;readonly standsOut:boolean}
const middle=(v:readonly number[])=>{const a=[...v].sort((x,y)=>x-y),n=a.length;return n%2?a[n>>1]:(a[n/2-1]+a[n/2])/2},spreadOf=(v:readonly number[],m:number)=>1.4826*middle(v.map(x=>Math.abs(x-m)));
/** Which files do not belong to the others: the functional outlier map of P. J. Rousseeuw, J. Raymaekers and M. Hubert, J. Comput. Graph.
 * Stat. 27(2), 2018, pp. 345-359, 10.1080/10618600.2017.1366912, eqs. (6), (8), (10) and (11), with the distance from the median in
 * units of the median absolute deviation in place of their distance for skewed data. The values are |S| and not decibels, in which a
 * deep notch of a good part is the furthest of all (docs/DERIVATIONS.md). With three files or fewer it does not tell them apart. */
export function apart(files:readonly Series[],r:Spread):readonly Apart[]|undefined{
 if(files.length<4)return undefined;const far=files.map(():number[]=>[]);
 for(const at of r.at){const v=at.map((k,n)=>files[n].y[k]);if(!v.every(Number.isFinite))continue;const m=middle(v),s=spreadOf(v,m);if(s>0)v.forEach((x,n)=>far[n].push(Math.abs(x-m)/s))}
 const count=far[0].length;if(!count)return undefined;
 const mean=far.map(v=>v.reduce((a,b)=>a+b,0)/count),uneven=far.map((v,n)=>Math.sqrt(v.reduce((a,b)=>a+(b-mean[n])**2,0)/count)/(1+mean[n])),f=middle(mean),u=middle(uneven)||1,length=mean.map((a,n)=>Math.log(.1+Math.hypot(a/f,uneven[n]/u))),c=middle(length),s=spreadOf(length,c);
 return mean.map((a,n)=>{const score=s>0?(length[n]-c)/s:0;return {mean:a,score,standsOut:score>2.576}});
}
/** How often one more part of the same kind lies between the highest and the lowest of n at one frequency, whatever the distribution:
 * H. A. David and H. N. Nagaraja, Order Statistics, 3rd ed., 2003, 10.1002/0471722162.ch7. */
export const withinEdges=(n:number)=>(n-1)/(n+1);
