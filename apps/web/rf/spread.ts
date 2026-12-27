import {isOwn} from './own-data';
import {networkTrace} from '../../../packages/analysis/network-projection';
import type {Curve} from '../../../packages/chart/multi';
import {usable} from '../../../packages/model/network';
import {isReflection,rfModeLabels,rfModeScale} from '../../../packages/model/projection-version';
import {spread,type Spread} from '../../../packages/rf-tools/spread';
import {dbFloor} from '../cal/figure-view';
import {openPicker} from '../cal/picker';
import {act,choice,el,refill} from '../dom';
import {frequencyRange,shortName} from '../files';
import {BLUE,ORANGE,plain,show,ToolFrame,type NetFile} from './frame';
const MODES=[['db','dB'],['mag','|S|'],['phase-unwrapped','展開相位'],['group-delay','群延遲'],['vswr','駐波比'],['re','實部'],['im','虛部']] as const;
type Mode=typeof MODES[number][0];const UNITS:Partial<Record<Mode,string>>={db:'dB','phase-unwrapped':'°','group-delay':'ns'},neighbours=(m:Mode)=>m==='group-delay'||m==='phase-unwrapped';
/** An unwrapped phase starts anywhere in one turn, so whole turns between files say nothing and are taken out. */
function sameTurn(data:{hz:number[];y:number[]}[],r:Spread){
 return data.map((q,n)=>{const d=r.at.map(at=>q.y[at[n]]-data[0].y[at[0]]).filter(Number.isFinite).sort((a,b)=>a-b),turn=d.length?Math.round(d[d.length>>1]/360)*360:0;return turn?{hz:q.hz,y:q.y.map(v=>v-turn)}:q});
}
/** Several measurements of the same part in one picture: the range they fill, and which file makes each edge. */
export class SpreadTool extends ToolFrame{
 private ids:readonly string[]=[];private param='';private mode:Mode='db';private lit='';
 /** Values of one file; a point that must not be trusted, or a delay that rests on one, is left out. */
 private values(f:NetFile,i:number,j:number){
  const n=f.net,ok=Array.from({length:n.freqHz.length},(_,k)=>usable(n,k,i,j)),scale=rfModeScale(this.mode),whole=(k:number)=>ok[k]&&(!neighbours(this.mode)||(ok[k-1]??true)&&(ok[k+1]??true));
  return {hz:Array.from(n.freqHz),y:networkTrace(n,i,j,this.mode,1e9,'engineering-v2').map((p,k)=>whole(k)?p.y*scale:NaN)};
 }
 protected render(){
  const every=this.files().filter(f=>f.net.freqHz.length>1),measured=every.filter(f=>!isOwn(f.source.id)),all=every,last=measured.length>1?measured.at(-1):all.at(-1),chosen=this.ids.flatMap(id=>all.find(f=>f.source.id===id)??[]),files=chosen.length>1?chosen:(measured.length>1?measured:all).filter(f=>f.net.ports===last?.net.ports);
  if(!last||all.length<2){refill(this.form);this.empty('放兩個以上的 S 參數檔進來','會畫出最大、最小與中位數，並標出每一點是哪個檔案');return}
  const p=files[0].net.ports;if(!this.param||this.param.split(',').some(v=>Number(v)>=p))this.param=p>1?'1,0':'0,0';
  const [i,j]=this.param.split(',').map(Number),label=(a:number,b:number)=>`S${a+1}${p>9?',':''}${b+1}`,name=label(i,j),unit=UNITS[this.mode]??'',y=rfModeLabels[this.mode],names=files.map(f=>shortName(f.source));
  const pick=act(`${files.length} 個檔案`,()=>openPicker(pick,'一起統計的檔案',()=>all.map(({source,net})=>({id:source.id,name:shortName(source),net,best:false,reason:net.ports===p?undefined:`${net.ports} 埠檔，這裡要 ${p} 埠`,info:[`${net.ports} 埠`,frequencyRange(net.freqHz.at(0)??0,net.freqHz.at(net.freqHz.length-1)??0),`${net.freqHz.length} 點`]})),'',()=>{},{on:files.map(f=>f.source.id),set:ids=>{this.ids=ids;if(ids.length>1)this.render();else this.host.report('至少要選兩個檔案')}},this.ways(id=>{this.ids=[...files.map(f=>f.source.id),id];this.render()})),'b-link b-blue');pick.setAttribute('aria-haspopup','listbox');
  const form=[el('div','b-opt',el('span','','檔案'),pick),el('div','b-opt',el('span','','參數'),el('div','b-cell',choice('參數',Array.from({length:p*p},(_,k)=>[`${Math.floor(k/p)},${k%p}`,label(Math.floor(k/p),k%p)] as const),this.param,v=>{this.param=v;if(this.mode==='vswr'&&!isReflection(v))this.mode='db';this.render()}),choice('格式',MODES.filter(([m])=>m!=='vswr'||isReflection(this.param)),this.mode,v=>{this.mode=v;this.render()})))];
  let r:ReturnType<typeof spread>,data:{hz:number[];y:number[]}[];try{data=files.map(f=>this.values(f,i,j));r=spread(data);if(this.mode==='phase-unwrapped'){data=sameTurn(data,r);r=spread(data)}}catch(e){refill(this.form,...form);this.title('還不能統計',plain(e,'請換檔案'));this.draw([]);return}
  const good=r.rows.filter(q=>Number.isFinite(q.max)&&Number.isFinite(q.min));if(!good.length){refill(this.form,...form);this.title(r.rows.length?'沒有可以統計的數值':'這些檔案沒有相同的頻率',r.rows.length?`${name} 在這些檔案裡都沒有可信的數值`:'請選頻率點一樣的檔案');this.draw([]);return}
  const wide=good.reduce((a,b)=>b.max-b.min>a.max-a.min?b:a),short=r.rows.filter(q=>q.count<files.length).length;
  this.title(`${name} 最多差 ${show(wide.max-wide.min,3)}${unit&&' '+unit}`,[`在 ${show(wide.hz/1e9,5)} GHz，最高 ${names[wide.top]}，最低 ${names[wide.bottom]}`,r.left?`只用大家都有的 ${r.rows.length} 個頻率`:'',short?`${short} 個頻率少了檔案，畫成虛線`:''].filter(Boolean).join('　'),
   act('輸出表格',()=>this.csv(`${name} 多檔統計.csv`,[['頻率 (GHz)',`最大${unit&&` (${unit})`}`,'最大的檔案',`中位數${unit&&` (${unit})`}`,`最小${unit&&` (${unit})`}`,'最小的檔案','檔案數'],...r.rows.map(q=>[q.hz/1e9,...(q.count?[q.max,names[q.top],q.median,q.min,names[q.bottom]]:['','','','','']),q.count])]),'b-primary'));
  // Where a file is missing the edges jump although nothing was measured differently, so those points are drawn as doubtful.
  const pale=Uint8Array.from(r.rows,q=>q.count<files.length?1:0),doubt=short?{doubt:{pale,breaks:[]}}:{};
  const line=(id:string,title:string,color:string,value:(k:number)=>number,more:Partial<Curve>={}):Curve=>({id,name:title,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:y,points:r.rows.map((q,k)=>({x:q.hz/1e9,y:value(k)})),...(id==='own'?{}:doubt),...more});
  const at=files.findIndex(f=>f.source.id===this.lit),curves=[line('max','最大',BLUE,k=>r.rows[k].max,{fill:{to:'min'},width:1.4}),line('median','中位數','#171c21',k=>r.rows[k].median,{width:2}),line('min','最小',BLUE,k=>r.rows[k].min,{width:1.4}),...(at<0?[]:[line('own',names[at],ORANGE,k=>data[at].y[r.at[k][at]],{width:2})])];
  this.figure.reads={name:(id,k)=>{const q=r.rows[k];return !q?.count?'':id==='max'?names[q.top]:id==='min'?names[q.bottom]:''},pick:(id,k)=>{const q=r.rows[k],n=id==='max'?q?.top:id==='min'?q?.bottom:undefined;if(n!==undefined&&n>=0){this.lit=files[n].source.id;this.render()}}};
  this.draw(curves,[],this.mode==='db'?dbFloor(curves):[undefined,undefined]);
  const edge=(n:number,k:'top'|'bottom')=>r.rows.filter(q=>q[k]===n).length;
  refill(this.form,...form,el('p','b-opt-head','在邊界上的點數'),el('div','b-judged',...files.map((f,n)=>{const b=act('',()=>{this.lit=n===at?'':f.source.id;this.render()},'b-tab'),t=edge(n,'top'),l=edge(n,'bottom');b.append(el('span','',names[n]),el('b','',t||l?[t?`最高 ${t}`:'',l?`最低 ${l}`:''].filter(Boolean).join('　'):'都在中間'));b.title=names[n];b.setAttribute('aria-pressed',String(n===at));return b})),el('p','b-note','點檔名或圖上的邊界，會把那個檔案畫出來'));
 }
}
