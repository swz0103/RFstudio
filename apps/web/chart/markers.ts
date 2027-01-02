import {typedNumber} from '../../../packages/model/typed-number';
import {nearest,type Curve,type Plot} from '../../../packages/chart/multi';
import {extremum,targetCrossings} from '../../../packages/chart/settings';
import {validateUnwrappedDelta} from '../../../packages/analysis/plot-phase-policy';
import {nearestRfFrequency,rfMarkerDetails} from '../../../packages/app/rf-marker';
import {csvCell} from '../../../packages/format/csv';
import {markerNumbers} from '../../../packages/model/marker';
import {appearancePreset,MARK_LOOK,type MarkLook} from '../../../packages/model/appearance';
import type {Settings} from '../../../packages/model/plot';
import {wrappedPhaseDelta} from '../../../packages/rf-core/phase';
import {download} from '../browser/export';
import {choice,el,entry,iconAct} from '../dom';
import type {BenchHost} from '../host';
import {plainText} from '../../../packages/format/rich-text';
import {deed,deeds} from '../picture-rows';
import {row,symbolButton} from '../style-buttons';
const num=(v:number,digits=5)=>String(Number(v.toPrecision(digits))).replace('-','−'),signed=(v:number)=>(v>0?'+':'')+num(v);
const unit=(name:string|undefined)=>/\(([^()]+)\)\s*$/.exec(name??'')?.[1]??'';
/** Adding, moving, comparing and writing out the markers of a chart. */
export class MarkerPanel{
 private trace='';private base=0;
 constructor(private readonly host:BenchHost,private readonly refresh:()=>void){}
 private details(p:Plot,m:Plot['markers'][number]){const t=p.traces.find(t=>t.id===m.traceId),net=t&&!t.derivation?this.host.parsed(t.sourceId)?.net:undefined;if(!t||!net)return undefined;const [i,j]=t.param.split(',').map(Number);try{return rfMarkerDetails(net,i,j,m.index)}catch{return undefined}}
 /** Nearest measured sample to a typed X, or to a typed frequency on a round chart. */
 private find(p:Plot,c:Curve,x:number):number{
  if(p.kind==='xy')return nearest(c.points,x);const t=p.traces.find(t=>t.id===c.id),net=t&&this.host.parsed(t.sourceId)?.net;if(!t||!net)return -1;const [i,j]=t.param.split(',').map(Number);return nearestRfFrequency(net,i,j,x*1e9);
 }
 render(p:Plot,settings:(change:(s:Settings)=>void)=>void,refuse:(why:string)=>void):HTMLElement[]{
  const host=this.host,curves=host.curves(p).filter(c=>!c.hidden&&!c.map),xy=p.kind==='xy';if(!curves.length)return [el('p','b-note','先畫一條曲線')];
  if(!curves.some(c=>c.id===this.trace))this.trace=curves[0].id;const c=curves.find(c=>c.id===this.trace)!,trace=p.traces.find(t=>t.id===c.id);
  const add=(at:readonly number[])=>{const all=at.filter(i=>i>=0&&!p.markers.some(m=>m.traceId===c.id&&m.index===i));if(!all.length){host.report('這裡已經有標記，或沒有有效的點');return}const q=structuredClone(p);let n=Math.max(0,...markerNumbers(q.markers));q.markers.forEach((m,i)=>{m.number??=markerNumbers(p.markers)[i]});for(const index of new Set(all))q.markers.push({traceId:c.id,index,number:++n});host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})};
  const value=(label:string,hint:string,run:(v:number)=>void)=>{const i=entry(label,'',t=>{if(!t.trim())return;const v=typedNumber(t);if(!Number.isFinite(v)){host.report('請輸入數字');this.refresh();return}run(v);this.refresh()},true);i.placeholder=hint;return i};
  const out:HTMLElement[]=[el('div','',row('曲線',choice('標記的曲線',curves.map(q=>[q.id,plainText(q.name)] as const),c.id,id=>{this.trace=id;this.refresh()})),
   row(xy?'加在 X':'加在頻率',value('加標記的位置',xy?unit(c.xLabel)||'數值':'GHz',v=>add([this.find(p,c,v)]))),
   ...(xy?[row('加在 Y',value('目標值',unit(c.yLabel)||'數值',v=>{if(trace?.mode==='phase'){host.report('相位會在 ±180° 跳接；請改用展開相位再找');return}const hits=targetCrossings(c.points,v);if(!hits.length){host.report(`曲線沒有經過 ${num(v)}`);return}add(hits.slice(0,12).map(q=>nearest(c.points,q.x)));host.report(`經過 ${num(v)} 的位置：`+hits.slice(0,6).map(q=>num(q.x,6)).join('、')+(hits.length>6?` 等 ${hits.length} 處`:''))}))]:[])),
   ...(xy?[deeds(deed('peak','標最高點',()=>add([extremum(c.points,'max')])),deed('dip','標最低點',()=>add([extremum(c.points,'min')])))]:[])];
  if(!p.markers.length)return out;
  const numbers=markerNumbers(p.markers),point=(i:number)=>{const m=p.markers[i],q=host.curves(p).find(q=>q.id===m.traceId);return {m,q,at:q?.points[m.index],trace:p.traces.find(t=>t.id===m.traceId)}},from=numbers.indexOf(this.base),base=from<0?undefined:point(from);if(from<0)this.base=0;
  const key=xy?'appearance':'rfAppearance',look=p.settings?.[key]?.marks??MARK_LOOK,put=(c:Partial<MarkLook>)=>settings(s=>{const a=s[key]??appearancePreset('standard'),q={...(a.marks??MARK_LOOK),...c};for(const k of ['color','fill'] as const)if(q[k]===undefined)delete q[k];s[key]={...a,marks:q}});
  const list=el('div','b-group b-marks',row('圖上寫',choice('標記旁的文字',[['name','編號'],['y',xy?'編號和 Y':'編號和數值'],...(xy?[['xy','編號、X 和 Y'] as const]:[])] as [MarkLook['show'],string][],look.show,show=>put({show})),symbolButton('標記',{shape:look.shape,size:look.size,fill:look.fill,edge:look.color},'#59636d',12,l=>put({shape:l.shape,size:l.size,fill:l.fill,color:l.edge}),refuse)));
  if(p.markers.length>1)list.append(row('比較對象',choice('比較對象',[['0','不比較'],...numbers.map(n=>[String(n),'M'+n] as const)] as [string,string][],String(this.base),v=>{this.base=Number(v);this.refresh()})));
  for(const [i,m] of p.markers.entries()){
   const {q,at,trace:t}=point(i);if(!q||!at)continue;const d=xy?undefined:this.details(p,m),lines:string[]=[];
   if(xy)lines.push(num(at.y)+' '+unit(q.yLabel));else if(d){lines.push(`${d.db===null?'−∞':num(d.db,4)} dB　${d.phaseDeg===null?'':num(d.phaseDeg,4)+'°'}`);if(d.impedance)lines.push(`Z = ${num(d.impedance.re,4)} ${d.impedance.im<0?'−':'+'} j${num(Math.abs(d.impedance.im),4)} Ω`);else if(d.impedanceStatus==='open')lines.push('Z = 開路')}
   if(base&&base.at&&base.q&&i!==from)lines.push(this.difference(p,base as Known,{m,q,at,trace:t}));
   const x=entry(`M${numbers[i]} 的位置`,xy?num(at.x,7).replace('−','-'):d?num(d.frequencyHz/1e9,7):'',v=>{const w=typedNumber(v),k=Number.isFinite(w)?this.find(p,q,w):-1;if(k<0||!host.dispatch({type:'marker-update',plotId:p.id,slot:i,expected:m,index:k}))this.refresh()},true),dot=el('i','b-mark-dot',String(numbers[i]));dot.style.background=q.color;
   list.append(el('div','b-mark',dot,el('div','',el('div','b-cell',x,el('span','b-dash',xy?unit(q.xLabel):'GHz')),...lines.filter(Boolean).map(s=>el('p','',s))),iconAct('close',`移除 M${numbers[i]}`,()=>{host.dispatch({type:'marker-remove',plotId:p.id,slot:i,expected:m})})));
  }
  out.push(list,deeds(deed('csv','CSV 數據',()=>this.csv(p)),deed('bin','全部移除',()=>{const q=structuredClone(p);q.markers=[];host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})})));return out;
 }
 private difference(p:Plot,a:Known,b:Known):string{
  if(p.kind!=='xy'){const x=this.details(p,a.m),y=this.details(p,b.m);return x&&y?`差 ${signed((y.frequencyHz-x.frequencyHz)/1e9)} GHz${x.db!==null&&y.db!==null?`，${signed(y.db-x.db)} dB`:''}`:''}
  if(a.q.xLabel!==b.q.xLabel||a.q.yLabel!==b.q.yLabel)return '單位不同，不能比較';
  let dy=b.at.y-a.at.y;const mode=[a.trace?.mode,b.trace?.mode];if(mode.every(m=>m==='phase'))dy=wrappedPhaseDelta(a.at.y,b.at.y);
  if(mode.includes('phase-unwrapped'))try{validateUnwrappedDelta(a.q.points,a.m.index,b.q.points,b.m.index,a.q.id===b.q.id)}catch{return '兩點的相位不連續，不能比較'}
  return `差 ${signed(b.at.x-a.at.x)} ${unit(b.q.xLabel)}，${signed(dy)} ${unit(b.q.yLabel)}`;
 }
 private csv(p:Plot){
  const xy=p.kind==='xy',numbers=markerNumbers(p.markers),curves=this.host.curves(p),rows:(string|number)[][]=[xy?['標記','曲線','X','Y','X 欄名','Y 欄名']:['標記','曲線','頻率 (Hz)','實部','虛部','幅度 (dB)','相位 (°)','R (Ω)','X (Ω)']];
  for(const [i,m] of p.markers.entries()){const c=curves.find(c=>c.id===m.traceId),q=c?.points[m.index];if(!c||!q)continue;if(xy)rows.push(['M'+numbers[i],c.name,q.x,q.y,c.xLabel??'X',c.yLabel??'Y']);else{const d=this.details(p,m);if(d)rows.push(['M'+numbers[i],c.name,d.frequencyHz,d.re,d.im,d.db??'',d.phaseDeg??'',d.impedance?.re??'',d.impedance?.im??''])}}
  download(new Blob(['\ufeff',rows.map(r=>r.map(v=>csvCell(v)).join()).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'標記.csv');this.host.report('已輸出 標記.csv');
 }
}
interface Known{m:Plot['markers'][number];q:Curve;at:{x:number;y:number};trace:Plot['traces'][number]|undefined}
