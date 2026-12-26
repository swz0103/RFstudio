/** One value of every file at one frequency: who is highest, who is lowest, and the one in the middle. */
export interface SpreadRow{readonly hz:number;/** Files with a trusted value here. */readonly count:number;readonly max:number;readonly min:number;readonly median:number;/** Position of the file that makes the edge; the first one when several do. */readonly top:number;readonly bottom:number}
export interface Series{readonly hz:ArrayLike<number>;/** NaN where the file has no trusted value. */readonly y:ArrayLike<number>}
export interface Spread{readonly rows:readonly SpreadRow[];/** Position of each row in each file. */readonly at:readonly (readonly number[])[];
 /** Frequencies that some files have and others do not; they take no part. */readonly left:number}
/** Largest, smallest and middle value over several files, only at the frequencies that all of them have.
 * Nothing is interpolated, so every edge point is a point of one of the files. */
export function spread(files:readonly Series[]):Spread{
 if(files.length<2)throw Error('至少要選兩個檔案');
 const order=files.map(f=>Array.from(f.hz,(_,k)=>k).sort((a,b)=>f.hz[a]-f.hz[b])),place=files.map(()=>0),rows:SpreadRow[]=[],at:number[][]=[];let used=0;
 for(const first of order[0]){
  // The same frequency written in Hz and in GHz may differ in the last digit.
  const hz=files[0].hz[first],near=1e-9*Math.max(1,Math.abs(hz)),own=[first];
  for(let n=1;n<files.length;n++){while(place[n]<order[n].length&&files[n].hz[order[n][place[n]]]<hz-near)place[n]++;const k=order[n][place[n]];if(k===undefined||files[n].hz[k]>hz+near)break;own.push(k)}
  if(own.length<files.length)continue;used++;
  const v=own.map((k,n)=>({n,y:files[n].y[k]})).filter(q=>!Number.isNaN(q.y)),sorted=v.map(q=>q.y).sort((a,b)=>a-b),m=sorted.length,high=v.reduce<typeof v[number]|undefined>((a,b)=>!a||b.y>a.y?b:a,undefined),low=v.reduce<typeof v[number]|undefined>((a,b)=>!a||b.y<a.y?b:a,undefined);
  rows.push({hz,count:m,max:high?.y??NaN,min:low?.y??NaN,top:high?.n??-1,bottom:low?.n??-1,median:!m?NaN:m%2?sorted[m>>1]:sorted[m/2-1]===sorted[m/2]?sorted[m/2]:(sorted[m/2-1]+sorted[m/2])/2});at.push(own);
 }
 return {rows,at,left:Math.max(...files.map(f=>f.hz.length))-used};
}
