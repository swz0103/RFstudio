import {outcomeNetwork,runCalibration,withDevice,type Job,type Pick,type Outcome} from '../../../packages/calibration/workflow';
import {checkLines} from '../../../packages/calibration/line-check';
import {padsFromBoards,padShunt,removePads,seriesPart,type PadBoards,type PadShunt} from '../../../packages/calibration/series-part';
import type {Network} from '../../../packages/model/network';
import {benchPalette} from '../../../packages/model/origin-style';
import {download} from '../browser/export';
import {act,el,entry,refill} from '../dom';
import {UNPROVEN} from '../unproven';
import type {BenchHost} from '../host';
import {partCells,quantity} from './amounts';
import {dbFloor,FigureView} from './figure-view';
import {padSteps} from './formulas';
import {magnitudeCurve,type Device} from './result';
export interface PadInput{readonly device:Device;/** Boards with pads only: empty, and bridged with solder. */readonly empty?:Pick|undefined;readonly bridged?:Pick|undefined;/** Lines the calibration has not used, for the impedance of the bridge. */readonly lines:readonly Pick[];/** Estimate of the inductance in pH, as typed. */readonly typed:string;readonly fields:()=>HTMLElement[];readonly type:(v:string)=>void;/** The result as a file, with more lines in its head. */readonly text:(n:Network,more:readonly string[])=>string}
export type Kind='量測'|'推算'|'估計'|'量不到';
export interface PadsFound{readonly raw:Network;/** Without the capacitors. */readonly open:Network;/** Without the inductance as well. */readonly both?:Network|undefined;readonly farads:readonly [number,number];readonly cKind:Kind;readonly to:number;readonly henries?:number|undefined;readonly lKind:Kind;readonly boards?:PadBoards|undefined;readonly line?:{readonly ohms:number;readonly from:string}|undefined}
const number=(t:string)=>Number(t.trim().replace('−','-').replace(',','.'));
/** Typed inductance in henries, nothing when the field is empty. */
export function typedHenries(t:string):number|undefined{if(!t.trim())return undefined;const v=number(t);if(!(v>=0&&v<=1e5))throw Error('焊墊電感要在 0 到 100000 pH 之間');return v*1e-12}
/** What the calculation needs of the page. */
export type PadWork=Omit<PadInput,'device'|'fields'|'type'|'text'>&{readonly device:{readonly outcome?:Outcome|undefined;readonly info?:{readonly job:Job}|undefined}};
/** Values of the pads from what there is, and the device without them. */
export async function findPads(q:PadWork):Promise<PadsFound>{
 const raw=outcomeNetwork(q.device.outcome!),job:Job=q.device.info!.job,pause=()=>new Promise<void>(r=>setTimeout(r)),same=async(p:Pick)=>{const o=await runCalibration(withDevice(job,p),pause),n=outcomeNetwork(o);return onto(n,raw)};
 if(!seriesPart(raw))throw Error('這個結果不像串在兩埠之間的電容或電感，焊墊分不出來');const typed=typedHenries(q.typed);
 if(q.bridged&&!q.empty)throw Error('短接焊墊要和空焊墊一起用，還差空焊墊的檔案');
 if(!q.empty){const c:PadShunt=padShunt(raw);return {raw,farads:c.farads,cKind:'推算',to:c.to,open:removePads(raw,c.farads),...(typed===undefined?{lKind:'量不到'}:{henries:typed,lKind:'估計',both:removePads(raw,c.farads,typed)})}}
 const empty=await same(q.empty),only=padsFromBoards(raw,empty,undefined,1),base={raw,farads:only.farads,cKind:'量測' as const,to:only.to,open:only.network};
 if(q.bridged){const line=await bridgeLine(q,job),b=padsFromBoards(raw,empty,await same(q.bridged),line.ohms);return {...base,henries:b.henries,lKind:'量測',both:b.network,boards:b,line}}
 return {...base,...(typed===undefined?{lKind:'量不到'}:{henries:typed,lKind:'估計',both:padsFromBoards(raw,empty,undefined,1,typed).network})};
}
/** Impedance of the line that the bridge continues. */
async function bridgeLine(q:PadWork,job:Job):Promise<{ohms:number;from:string}>{
 const z0=q.device.outcome!.z0;if(!q.lines.length)return 'lines' in job?q.device.outcome!.line?{ohms:q.device.outcome!.line.ohms,from:'由匹配算出的線'}:{ohms:job.lineOhms??z0,from:'校正用的線'}:{ohms:z0,from:'沒有多的線，用檔案的參考阻抗'};
 const rows=[];for(const l of q.lines)rows.push((await runCalibration(withDevice(job,l))).rows.flatMap(r=>'s' in r?[r]:[]));const at=rows.map(r=>new Set(r.map(p=>p.hz))),{low}=checkLines(rows.map(r=>r.filter(p=>at.every(a=>a.has(p.hz)))),z0);return {ohms:low.reduce((s,l)=>s+l.ohms,0)/low.length,from:'由沒用到的線算出'};
}
/** After the calibration: what the pads add to a part between the ports, and the part without them. */
export class PadsView{
 readonly root=el('div','b-cal-design b-cal-pads');private readonly head=el('div','b-result-head');private readonly tabs=el('div','b-params b-compare-tabs');private readonly figure:FigureView;private readonly table=el('div','b-compare-table');private readonly form=el('div','b-form');
 private input?:PadInput;private of?:Device;private found?:PadsFound|undefined;private wrong='';private turn=0;private look:'1,0'|'0,0'='1,0';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,/** Opens the chapter that explains this. */private readonly theory:()=>void){this.figure=new FigureView(host);this.tabs.setAttribute('role','group');this.tabs.setAttribute('aria-label','圖上畫什麼');this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.tabs,this.figure.root,this.table),this.form))}
 clear(){this.turn++;delete this.input;delete this.of;this.found=undefined;this.wrong=''}
 async show(q:PadInput){
  const turn=++this.turn;this.input=q;this.wrong='';if(this.of!==q.device)this.found=undefined;this.of=q.device;this.render();
  try{const f=await findPads(q);if(turn!==this.turn)return;this.found=f}catch(e){if(turn!==this.turn)return;this.found=undefined;this.wrong=(e as Error).message}
  this.render();
 }
 private sources(f:PadsFound):string[]{
  const l=f.henries;return [`焊墊電容 ${f.farads.map(c=>quantity(c,'F')).join('、')}（${f.cKind}${f.cKind==='推算'?'，由待測件板的低頻算出':'，空焊墊板'}）`,l===undefined?'焊墊電感量不到，仍留在結果裡':`焊墊電感 ${quantity(l,'H')}（${f.lKind}${f.lKind==='估計'?'，使用者填的數字，不是量測':'，短接焊墊板'}）`];
 }
 private save(f:PadsFound,n:Network,both:boolean){
  const q=this.input!,[c,l]=this.sources(f),name=`${q.device.name.replace(/[\\/:*?"<>|]/g,' ')}_${both?'扣電容電感':'扣電容'}.s2p`;
  download(new Blob([q.text(n,['已扣掉 '+c,both?'已扣掉 '+l:f.henries===undefined?l!:'沒有扣焊墊電感',UNPROVEN.pads])],{type:'text/plain'}),name);this.host.report('已輸出 '+name);
 }
 private render(){
  const q=this.input!,f=this.found,back=act('回到結果',()=>this.back(),'b-link'),kind=(k:Kind)=>el('span','b-kind '+({量測:'sure',推算:'worked',估計:'guess',量不到:'none'})[k],k);
  refill(this.head,el('div','',el('h1','',f?f.cKind===f.lKind?`焊墊的電容和電感都是${f.cKind}值`:`焊墊電容是${f.cKind}值，電感${f.lKind==='量不到'?'量不到':`是${f.lKind}值`}`:this.wrong?'扣不掉焊墊':'計算中'),el('p','b-note'+(this.wrong?' b-bad':''),this.wrong||`${q.device.name}　${q.device.info!.method}`),el('p','b-note',UNPROVEN.pads)),el('div','b-actions',back,...(f?[act('輸出（只扣電容）',()=>this.save(f,f.open,false),f.both?'b-link':'b-primary'),...(f.both?[act(`輸出（再扣${f.lKind==='估計'?'估計的':''}電感）`,()=>this.save(f,f.both!,true),'b-primary')]:[])]:[])));
  const inductance=entry('估計的焊墊電感',q.typed,v=>{try{typedHenries(v)}catch(e){this.host.report((e as Error).message)}q.type(v)},true);inductance.placeholder='不填';if(q.bridged){inductance.disabled=true;inductance.title='已經有量測值，不用估計'}
  refill(this.form,el('p','b-opt-head','有這兩塊板就能量到'),el('div','b-opt-files',...q.fields()),el('p','b-note','空焊墊：不放元件。短接焊墊：用焊錫接起來，和走線一樣寬。不要用 0 Ω 電阻，它自己的電感會被算進焊墊。'),
   el('label','b-opt',el('span','','焊墊電感（估計）'),el('span','b-unit',inductance,el('span','','pH'))),el('p','b-note',q.bridged?'已經有量測值，不用估計的數字。':'沒有短接板時才用。這是猜的數字，結果會標「估計」，也能和不扣電感的結果比較。'),padSteps(!!q.empty,!!q.bridged),act('完整推導',this.theory,'b-link b-accent'));
  refill(this.tabs,...(f?([['1,0','S21'],['0,0','S11']] as const).map(([k,t])=>{const b=act(t,()=>{this.look=k;this.render()},'b-param');b.setAttribute('aria-pressed',String(k===this.look));if(k===this.look)b.style.setProperty('--c',benchPalette[0]);return b}):[]));
  if(!f){this.figure.show([]);refill(this.table);return}
  const [i,j]=this.look.split(',').map(Number),steps:(readonly [string,Network])[]=[['含焊墊',f.raw],['扣掉電容',f.open],...(f.both?[[`再扣電感（${f.lKind}）`,f.both] as const]:[])],curves=steps.map(([t,n],k)=>magnitudeCurve(n,i,j,'p'+k,t,benchPalette[k]));this.figure.show(curves,[],dbFloor(curves));
  const title=(...t:string[])=>el('thead','',el('tr','',...t.map(n=>{const h=el('th',n==='怎麼得到的'?'b-compare-says':'',n);h.scope='col';return h}))),name=(t:string,color?:string)=>{const h=el('th','');if(color){const d=el('i');d.style.setProperty('--c',color);h.append(d)}h.append(t);h.scope='row';return h},low=quantity(f.to,'Hz',3);
  const pads=el('table','b-methods',title('焊墊','數值','來源','怎麼得到的'),el('tbody','',
   ...f.farads.map((c,p)=>el('tr','',name(`電容　埠 ${p+1}`),el('td','',quantity(c,'F')),el('td','',kind(f.cKind)),el('td','b-compare-says',f.cKind==='量測'?`空焊墊板，${low} 以下`:`待測件板到地的部分，${low} 以下`))),
   el('tr','',name('電感　兩埠合計'),el('td','',f.henries===undefined?'—':quantity(f.henries,'H')),el('td','',kind(f.lKind)),el('td','b-compare-says',f.boards?`短接板扣掉短接自己的 ${quantity(f.boards.bridgeHenries!,'H',3)}（線 ${f.line!.ohms.toFixed(1)} Ω，${f.line!.from}）`:f.lKind==='估計'?'自己填的數字，不是量測':'要有空焊墊和短接焊墊兩塊板'))));
  const parts=el('table','b-methods',title('待測件','電容','電感','電阻','自振頻率'),el('tbody','',...steps.map(([t,n],k)=>{const p=seriesPart(n);return el('tr','',name(t,benchPalette[k]),...[...partCells(p),p?.resonanceHz?quantity(p.resonanceHz,'Hz'):'—'].map(c=>el('td','',c)))})));pads.setAttribute('aria-label','焊墊的數值');parts.setAttribute('aria-label','扣掉焊墊前後的待測件');refill(this.table,pads,parts);
 }
}
/** A board at the frequencies of the device. Points one of them lacks were already named by the calibration. */
function onto(n:Network,like:Network):Network{
 const at=new Map(Array.from(n.freqHz,(f,k)=>[f,k])),count=like.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count);let found=0;
 for(let k=0;k<count;k++){const i=at.get(like.freqHz[k]);if(i===undefined)continue;found++;data.set(n.data.subarray(8*i,8*i+8),8*k);mask.set(n.mask.subarray(4*i,4*i+4),4*k)}
 if(!found)throw Error('焊墊板和待測件沒有相同的頻率點');return {...n,freqHz:like.freqHz,data,mask};
}
