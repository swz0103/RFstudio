import type {DatasetView} from '../model/dataset';
export type WorksheetOp='add'|'sub'|'mul'|'div';
export interface WorksheetFormula {a:number;b:number;op:WorksheetOp;scale:number;offset:number;name:string}
const symbols={add:'+',sub:'−',mul:'×',div:'÷'} as const;
/** Structured formulas only; no eval, no source mutation. Missing/undefined samples remain blank. */
export function deriveWorksheet(t:DatasetView,q:WorksheetFormula){
 const {a,b,op,scale,offset}=q;
 if(![a,b].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||!Object.prototype.hasOwnProperty.call(symbols,op)||![scale,offset].every(Number.isFinite))throw Error('無效欄位公式');
 const name=q.name.trim();if(!name||name.length>80||/[\r\n]/.test(name))throw Error('請輸入有效衍生欄名');
 const label=name+' ['+scale+' × (Col '+(a+1)+' '+symbols[op]+' Col '+(b+1)+') + '+offset+']';
 if(t.columns.includes(label))throw Error('欄名已存在');
 if((t.rows.length+1)*(t.columns.length+1)>2_000_000)throw Error('衍生資料超出表格大小限制');
 let missing=0;const rows=t.rows.map(row=>{
  const x=row[a],y=row[b];let z:number|null=null;
  if(x!=null&&y!=null&&Number.isFinite(x)&&Number.isFinite(y)&&!(op==='div'&&y===0)){
   const v=scale*(op==='add'?x+y:op==='sub'?x-y:op==='mul'?x*y:x/y)+offset;if(Number.isFinite(v))z=v;
  }
  if(z===null)missing++;return [...row,z];
 });
 return {columns:[...t.columns,label],rows,missing};
}
export function worksheetCsv(t:ReturnType<typeof deriveWorksheet>){
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 return [t.columns.map(quote).join(','),...t.rows.map(row=>row.map(v=>v==null||!Number.isFinite(v)?'':String(v)).join(','))].join('\r\n')+'\r\n';
}

export interface CurveFormula {ax:number;ay:number;bx:number;by:number;op:WorksheetOp;grid:'exact'|'linear'}
/** Evaluate B on the original A frequency/sample grid. Never extrapolate or
 * bridge missing B values. Linear alignment requires an explicit selection. */
export function combineWorksheetCurves(t:DatasetView,q:CurveFormula){
 if(![q.ax,q.ay,q.bx,q.by].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||q.ax===q.ay||q.bx===q.by||!Object.prototype.hasOwnProperty.call(symbols,q.op)||!['exact','linear'].includes(q.grid))throw Error('無效曲線運算設定');
 if(!t.rows.length||t.rows.length>200000)throw Error('曲線運算資料量超限');
 const curve=(x:number,y:number)=>{const a:{x:number;y:number|null}[]=[];for(const row of t.rows){const u=row[x],v=row[y];if(u==null){if(v!=null)throw Error('缺少 X 但存在 Y');continue;}if(!Number.isFinite(u)||a.length&&u<=a[a.length-1].x)throw Error('X 必須嚴格遞增');a.push({x:u,y:v!=null&&Number.isFinite(v)?v:null});}if(!a.length)throw Error('無有效 X');return a;};
 const a=curve(q.ax,q.ay),b=curve(q.bx,q.by);let j=0,missing=0,exact=0,interpolated=0;const rows=a.map(p=>{while(j+1<b.length&&b[j+1].x<=p.x)j++;const lo=b[j],hi=b[j+1];let value:number|null=null;if(lo.x===p.x){value=lo.y;if(value!==null)exact++;}else if(q.grid==='linear'&&hi&&lo.x<p.x&&p.x<hi.x&&lo.y!==null&&hi.y!==null){const f=(p.x-lo.x)/(hi.x-lo.x);const v=(1-f)*lo.y+f*hi.y;if(Number.isFinite(v)){value=v;interpolated++;}}let z:number|null=null;if(p.y!==null&&value!==null&&!(q.op==='div'&&value===0)){const v=q.op==='add'?p.y+value:q.op==='sub'?p.y-value:q.op==='mul'?p.y*value:p.y/value;if(Number.isFinite(v))z=v;}if(z===null)missing++;return [p.x,p.y,value,z];});
 return {columns:[t.columns[q.ax],t.columns[q.ay]+' (A)',t.columns[q.by]+' (B aligned)', 'A '+symbols[q.op]+' B'],rows,missing,exact,interpolated};
}

/** Use the A knots in the closed intersection. Missing ordinates split the
 * interpolation support. The caller explicitly selects comparable units. */
export function worksheetDifference(a:DatasetView,b:DatasetView,ax:number,ay:number,bx:number,by:number,grid:'exact'|'linear'){
 function validate(t:DatasetView,x:number,y:number){
  if(t.rows.length<2||t.rows.length>200000||x===y||![x,y].every(i=>Number.isInteger(i)&&i>=0&&i<t.columns.length))throw Error('請各選兩個不同欄位，資料筆數須為 2–200000');
  if(/相位|phase|°/i.test(t.columns[y]))throw Error('相位須先轉為連續工程量');
  let last=-Infinity;
  for(const row of t.rows){
   const v=row[x];if(v==null||!Number.isFinite(v)||v<=last)throw Error('兩份工作表的 X 皆須有限且嚴格遞增');last=v;
  }
 }
 validate(a,ax,ay);validate(b,bx,by);
 if(grid!=='exact'&&grid!=='linear')throw Error('請選擇對齊方式');
 const first=b.rows[0][bx]!,last=b.rows[b.rows.length-1][bx]!;
 let j=0,exact=0,interpolated=0,missing=0,maxAbs=-1,peakX=0;
 const rows:(number|null)[][]=[];
 for(const row of a.rows){
  const x=row[ax]!,v=row[ay];if(x<first||x>last)continue;
  while(b.rows[j][bx]!<x)j++;
  const hi=b.rows[j];let y:number|null=null,flag=0;
  if(hi[bx]===x){y=hi[by];flag=1;}
  else if(grid==='linear'){
   const lo=b.rows[j-1],u=lo[by],w=hi[by],span=hi[bx]!-lo[bx]!;
   if(u!=null&&w!=null&&Number.isFinite(span)){
    const f=(x-lo[bx]!)/span;y=(1-f)*u+f*w;flag=2;
   }
  }
  if(!Number.isFinite(y))y=null;
  let delta:number|null=null;
  if(v!=null&&y!=null&&Number.isFinite(v-y)){
   delta=v-y;if(flag===1)exact++;else interpolated++;
   if(Math.abs(delta)>maxAbs){maxAbs=Math.abs(delta);peakX=x;}
  }else{missing++;flag=0;}
  rows.push([x,Number.isFinite(v)?v:null,y,delta,flag]);
 }
 if(!rows.length||maxAbs<0)throw Error('共同範圍內沒有可比對的有效點');
 return {columns:[a.columns[ax],'A '+a.columns[ay],'B '+b.columns[by],'差值 A−B','比對狀態 [0缺值 1原值 2內插]'],rows,missing,exact,interpolated,maxAbs,peakX};
}

/** Pair Y columns in worksheet order. Retain every shared-range A sample,
 * including gaps. Only consecutive comparable points can form a run. */
export function differenceBands(a:DatasetView,b:DatasetView,ax:number,ys:number[],bx:number,zs:number[],grid:'linear'|'exact',limit:number,spec=''){
 if(ys.length!==zs.length||!ys.length||ys.length>8||new Set(ys).size!==ys.length||new Set(zs).size!==zs.length)throw Error('兩表請各選相同數量的 Y 欄（1 至 8 欄）');
 if(!Number.isFinite(limit)||limit<0)throw Error('請輸入非負的絕對容差');
 type Rule={pair:number;start:number;end:number;low:number;high:number};
 const rules:Rule[]=spec.trim()?spec.trim().split(/\r?\n/).map(line=>{
  const parts=line.split(',').map(t=>t.trim()),[pair,start,end,low,high]=parts.map(Number);
  if(parts.length!==5||parts.includes('')||!parts.every(s=>Number.isFinite(Number(s)))||!Number.isInteger(pair)||pair<1||pair>ys.length||start>end||low>high)throw Error('請依序輸入配對編號、起點、終點、下限、上限');
  return {pair,start,end,low,high};
 }):[];
 if(rules.length>128)throw Error('最多 128 條頻段規則');
 if(a.rows.length*(1+ys.length*(rules.length?7:5))>2000000)throw Error('請減少配對欄數或取樣點');
 const pairs=ys.map((y,i)=>{
  const q=worksheetDifference(a,b,ax,y,bx,zs[i],grid);
  const list=rules.filter(r=>r.pair===i+1).sort((l,r)=>l.start-r.start);
  if(list.some((v,j)=>j>0&&v.start<=list[j-1].end))throw Error('同一配對的頻段不可重疊（含端點）');
  const fallback={pair:i+1,start:-Infinity,end:Infinity,low:-limit,high:limit};
  const used=new Set<Rule>();
  let cursor=0;
  const bounds=q.rows.map(row=>{
   const x=row[0]!;
   while(cursor<list.length&&x>list[cursor].end)cursor++;
   const rule=cursor<list.length&&x>=list[cursor].start?list[cursor]:fallback;
   used.add(rule);return rule;
  });
  if(list.some(r=>!used.has(r)))throw Error('有頻段未涵蓋任何可用 X 頻點');
  const runs:{start:number;end:number;peakX:number;peak:number;count:number;low:number;high:number;side:number;excess:number}[]=[];
  let active:typeof runs[number]|undefined,failed=0;
  for(let k=0;k<q.rows.length;k++){
   const {low,high}=bounds[k],x=q.rows[k][0]!,delta=q.rows[k][3];
   if(delta===null||delta>=low&&delta<=high){active=undefined;continue;}
   const side=delta>high?1:-1,excess=side===1?delta-high:low-delta;
   if(!active||bounds[k]!==bounds[k-1]||active.side!==side){
    active={start:x,end:x,peakX:x,peak:delta,count:0,low,high,side,excess};runs.push(active);
   }
   active.end=x;active.count++;failed++;
   if(excess>active.excess){active.peakX=x;active.peak=delta;active.excess=excess;}
  }
  return {...q,runs,bounds,failed,name:a.columns[y]+' / '+b.columns[zs[i]],verdict:failed?'FAIL':q.missing?'PARTIAL':'PASS'};
 });
 const columns=[a.columns[ax],...pairs.flatMap((q,j)=>[...q.columns.slice(1),...rules.length?['超限','下限','上限']:['超限 (容差 '+limit+')']].map(c=>'配對 '+(j+1)+' '+c))];
 const rows=pairs[0].rows.map((r,k)=>[r[0],...pairs.flatMap(q=>{
  const row=q.rows[k],v=row[3],{low,high}=q.bounds[k];
  return [...row.slice(1),v===null?null:Number(v<low||v>high),...rules.length?[low,high]:[]];
 })]);
 const intervals={columns:['配對編號','A 欄號','B 欄號','起點','終點','超限點數','下限','上限','方向 (-1低 1高)','最大超限 X','差值','超出量'],missing:0,
  rows:pairs.flatMap((p,i)=>p.runs.map(v=>[i+1,ys[i]+1,zs[i]+1,v.start,v.end,v.count,v.low,v.high,v.side,v.peakX,v.peak,v.excess]))};
 return {columns,rows,pairs,intervals,missing:rows.reduce((n,r)=>n+r.filter(x=>x===null).length,0)};
}
