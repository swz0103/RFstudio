type Sample={hz:number;errors:number[]|null;reason?:string};
type Run={startHz:number;endHz:number;points:number;peak:number;peakHz:number;parameter:string};
export function parseResidualBands(input:string,first:number,last:number){
 if(!input.trim())return [[first,last]];
 const bands=input.trim().split(/\r?\n/).map(line=>{
  const parts=line.split(',').map(s=>s.trim()),v=parts.map(Number);
  if(v.length!==2||parts.includes('')||!v.every(Number.isFinite)||v[0]<first||v[1]>last||v[0]>v[1])throw Error('每行請填 DUT 範圍內的起點,終點（Hz）');
  return v;
 });
 if(bands.length>16||bands.some((b,i)=>i>0&&b[0]<=bands[i-1][1]))throw Error('最多 16 個遞增且不重疊的閉區間');
 return bands;
}
/** Count original DUT knots only. Consecutive violations are adjacent
 * sampled points, with no inference about unsampled frequencies. */
export function residualBands(rows:readonly Sample[],bands:number[][],tolerance:number){
 let i=0;
 return bands.map(([startHz,endHz])=>{
  const runs:Run[]=[],gaps:{hz:number;reason:string}[]=[];
  let active:Run|undefined,valid=0,failed=0;
  while(i<rows.length&&rows[i].hz<startHz)i++;
  for(;i<rows.length&&rows[i].hz<=endHz;i++){
   const {hz,errors,reason}=rows[i];
   if(!errors){gaps.push({hz,reason:reason??'invalid'});active=undefined;continue;}
   valid++;
   const peak=Math.max(...errors);
   if(peak<=tolerance){active=undefined;continue;}
   failed++;
   const parameter=['S11','S12','S21','S22'][errors.indexOf(peak)];
   if(!active){active={startHz:hz,endHz:hz,points:0,peak,peakHz:hz,parameter};runs.push(active);}
   active.points++;active.endHz=hz;
   if(peak>active.peak)Object.assign(active,{peak,peakHz:hz,parameter});
  }
  const total=valid+gaps.length;
  return {startHz,endHz,total,valid,coverage:total?valid/total:null,failed,gaps,runs,
   verdict:failed?'FAIL':!valid?'NO_DATA':gaps.length?'PARTIAL':'PASS'};
 });
}

/** Filter only after solving. A gap interrupts both failure runs and
 * coverage; the original full-grid decision is retained separately. */
export function trlBandReview(rows:readonly Sample[],input:string,tolerance:number){
 if(!rows.length||!Number.isFinite(tolerance)||tolerance<=0)throw Error('請確認頻點及容差');
 const limits=parseResidualBands(input,rows[0].hz,rows[rows.length-1].hz);
 let index=0;
 return residualBands(rows,limits,tolerance).map(b=>{
  const invalid:{fromHz:number;toHz:number;reason:string;count:number}[]=[];
  let lastGap=false,peak:{hz:number;error:number;parameter:string}|null=null;
  while(index<rows.length&&rows[index].hz<b.startHz)index++;
  for(;index<rows.length&&rows[index].hz<=b.endHz;index++){
   const {hz,errors,reason='invalid'}=rows[index];
   if(!errors){
    const prev=invalid[invalid.length-1];
    if(lastGap&&prev.reason===reason){prev.toHz=hz;prev.count++;}
    else invalid.push({fromHz:hz,toHz:hz,reason,count:1});
    lastGap=true;continue;
   }
   lastGap=false;
   errors.forEach((error,j)=>{if(!peak||error>peak.error)peak={hz,error,parameter:['S11','S12','S21','S22'][j]};});
  }
  return {...b,invalid,peak:peak as {hz:number;error:number;parameter:string}|null};
 });
}
