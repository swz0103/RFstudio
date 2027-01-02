import {typedNumber} from '../../../packages/model/typed-number';
import {outcomeNetwork,runCalibration,withDevice,type Job,type Pick,type Outcome} from '../../../packages/calibration/workflow';
import {padsFromBridge,padShunt,removePads,seriesPart,spread,type BridgedPads} from '../../../packages/calibration/series-part';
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
export interface PadInput{readonly device:Device;/** Boards with pads only: empty, and bridged with solder. */readonly empty?:Pick|undefined;readonly bridged?:Pick|undefined;
 /** Estimates in pH, as typed: the inductance of the pads without a bridged board, and that of the bridge itself with one. */readonly typed:string;readonly bridge:string;
 readonly type:(v:string)=>void;readonly typeBridge:(v:string)=>void;readonly fields:()=>HTMLElement[];readonly text:(n:Network,more:readonly string[])=>string}
export type Kind='量測'|'推算'|'估計'|'量不到';
export interface PadsFound{readonly raw:Network;/** Without the capacitors only. */readonly open?:Network|undefined;/** Without the inductance as well. */readonly both?:Network|undefined;readonly farads:readonly [number,number];readonly cKind:Kind;readonly to:number;readonly henries?:number|undefined;readonly lKind:Kind;/** With a bridged board. */readonly bridged?:BridgedPads|undefined;/** Of the bridge, put back as typed. */readonly bridgeHenries?:number|undefined}
/** Typed inductance in henries, nothing when the field is empty. */
export function typedHenries(t:string,of='焊墊電感'):number|undefined{if(!t.trim())return undefined;const v=typedNumber(t);if(!(v>=0&&v<=1e5))throw Error(of+'要在 0 到 100000 pH 之間');return v*1e-12}
/** What the calculation needs of the page. */
export type PadWork=Omit<PadInput,'device'|'fields'|'type'|'typeBridge'|'text'>&{readonly device:{readonly outcome?:Outcome|undefined;readonly info?:{readonly job:Job}|undefined}};
/** Values of the pads from what there is, and the device without them. A bridged board tells more than an empty one and needs
 * no second one: on the wafer of NIST's mds2-3404 taking the empty board off as well made the result worse. */
export async function findPads(q:PadWork):Promise<PadsFound>{
 const raw=outcomeNetwork(q.device.outcome!),job:Job=q.device.info!.job,pause=()=>new Promise<void>(r=>setTimeout(r)),same=async(p:Pick)=>{const o=await runCalibration(withDevice(job,p),pause),n=outcomeNetwork(o);return onto(n,raw)};
 if(q.bridged){const bridgeHenries=typedHenries(q.bridge,'短接自己的電感'),b=padsFromBridge(raw,await same(q.bridged),bridgeHenries);return {raw,both:b.network,farads:[b.farads,b.farads],cKind:'量測',to:b.to,henries:b.henries,lKind:'量測',bridged:b,bridgeHenries}}
 const typed=typedHenries(q.typed);if(!q.empty&&!seriesPart(raw))throw Error('這個結果不像串在兩埠之間的電容或電感。沒有焊墊板時，焊墊分不出來');
 const c=padShunt(q.empty?await same(q.empty):raw);return {raw,farads:c.farads,cKind:q.empty?'量測':'推算',to:c.to,open:removePads(raw,c.farads),...(typed===undefined?{lKind:'量不到'}:{henries:typed,lKind:'估計',both:removePads(raw,c.farads,typed)})};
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
  const l=f.henries;if(f.bridged)return [`焊墊，由短接焊墊板取一半：每邊到地 ${quantity(f.farads[0],'F')}、兩邊合計電感 ${quantity(l!,'H')}（量測，含短接）`,f.bridgeHenries===undefined?'參考面在短接的正中間，短接自己的電感也已扣掉':`短接自己的電感 ${quantity(f.bridgeHenries,'H')} 已加回去（估計，使用者填的數字，不是量測）`];
  return [`焊墊電容 ${f.farads.map(c=>quantity(c,'F')).join('、')}（${f.cKind}${f.cKind==='推算'?'，由待測件板算出':'，空焊墊板'}）`,l===undefined?'焊墊電感量不到，仍留在結果裡':`焊墊電感 ${quantity(l,'H')}（估計，使用者填的數字，不是量測）`];
 }
 private save(f:PadsFound,n:Network,both:boolean){
  const q=this.input!,[c,l]=this.sources(f),name=`${q.device.name.replace(/[\\/:*?"<>|]/g,' ')}_${f.bridged?'扣焊墊':both?'扣電容電感':'扣電容'}.s2p`;
  download(new Blob([q.text(n,['已扣掉 '+c,f.bridged?l:both?'已扣掉 '+l:f.henries===undefined?l:'沒有扣焊墊電感',UNPROVEN.pads])],{type:'text/plain'}),name);this.host.report('已輸出 '+name);
 }
 private render(){
  const q=this.input!,f=this.found,back=act('回到結果',()=>this.back(),'b-link'),kind=(k:Kind)=>el('span','b-kind '+({量測:'sure',推算:'worked',估計:'guess',量不到:'none'})[k],k);
  refill(this.head,el('div','',el('h1','',f?f.cKind===f.lKind?`焊墊的電容和電感都是${f.cKind}值`:`焊墊電容是${f.cKind}值，電感${f.lKind==='量不到'?'量不到':`是${f.lKind}值`}`:this.wrong?'扣不掉焊墊':'計算中'),el('p','b-note'+(this.wrong?' b-bad':''),this.wrong||`${q.device.name}　${q.device.info!.method}`),el('p','b-note',UNPROVEN.pads)),el('div','b-actions',back,...(!f?[]:f.bridged?[act('輸出（扣掉焊墊）',()=>this.save(f,f.both!,true),'b-primary')]:[act('輸出（只扣電容）',()=>this.save(f,f.open!,false),f.both?'b-link':'b-primary'),...(f.both?[act('輸出（再扣估計的電感）',()=>this.save(f,f.both!,true),'b-primary')]:[])])));
  const typed=(name:string,value:string,what:string,put:(v:string)=>void)=>{const e=entry(name,value,v=>{try{typedHenries(v,what)}catch(e){this.host.report((e as Error).message)}put(v)},true);e.placeholder='不填';return el('label','b-opt',el('span','',what+'（估計）'),el('span','b-unit',e,el('span','','pH')))};
  refill(this.form,el('p','b-opt-head','有焊墊板就能量到'),el('div','b-opt-files',...q.fields()),el('p','b-note','最好用短接焊墊：焊墊之間用焊錫接起來，和走線一樣寬，這一塊就夠。不要用 0 Ω 電阻，它自己的電感會被算進焊墊。空焊墊不放元件，只量得到電容。'),
   ...(q.bridged?[typed('短接自己的電感',q.bridge,'短接自己的電感',q.typeBridge),el('p','b-note','不填時，結果是元件和短接比，短接那一段的電感也扣掉了。要和廠商的數值比，把它加回來：50 Ω、有效介電常數 3 的走線，每 mm 大約 290 pH。')]:[typed('估計的焊墊電感',q.typed,'焊墊電感',q.type),el('p','b-note','沒有短接板時才用。這是猜的數字，結果會標「估計」，也能和不扣電感的結果比較。')]),padSteps(!!q.empty,!!q.bridged),act('完整推導',this.theory,'b-link b-accent'));
  refill(this.tabs,...(f?([['1,0','S21'],['0,0','S11']] as const).map(([k,t])=>{const b=act(t,()=>{this.look=k;this.render()},'b-param');b.setAttribute('aria-pressed',String(k===this.look));if(k===this.look)b.style.setProperty('--c',benchPalette[0]);return b}):[]));
  if(!f){this.figure.show([]);refill(this.table);return}
  const [i,j]=this.look.split(',').map(Number),steps:(readonly [string,Network])[]=[['含焊墊',f.raw],...(f.open?[['扣掉電容',f.open] as const]:[]),...(f.both?[[f.bridged?'扣掉焊墊':`再扣電感（${f.lKind}）`,f.both] as const]:[])],curves=steps.map(([t,n],k)=>magnitudeCurve(n,i,j,'p'+k,t,benchPalette[k]));this.figure.show(curves,[],dbFloor(curves));
  const title=(...t:string[])=>el('thead','',el('tr','',...t.map(n=>{const h=el('th',n==='怎麼得到的'?'b-compare-says':'',n);h.scope='col';return h}))),name=(t:string,color?:string)=>{const h=el('th','');if(color){const d=el('i');d.style.setProperty('--c',color);h.append(d)}h.append(t);h.scope='row';return h},low=quantity(f.to,'Hz',3);
  const row=(what:string,value:string,from:Kind|undefined,says:string)=>el('tr','',name(what),el('td','',value),el('td','',from?kind(from):'—'),el('td','b-compare-says',says)),b=f.bridged;
  const pads=el('table','b-methods',title('焊墊','數值','來源','怎麼得到的'),el('tbody','',...(b?[row('電容　每邊',quantity(b.farads,'F'),f.cKind,`短接板的一半，${low} 以下`),row('電感　兩邊合計',quantity(b.henries,'H'),f.lKind,`短接板，含短接自己的${f.bridgeHenries===undefined?'':`；${quantity(f.bridgeHenries,'H')} 已加回元件（估計）`}`),
    row('短接板兩端差多少',b.uneven.toFixed(3),undefined,'|S11 − S22| 最大的地方。兩邊當成一樣，所以要小'),row('取一半的不確定',spread(b).map(([hz,d])=>`${quantity(hz,'Hz',3)} 以下 ${d.toFixed(3)}`).join('、'),undefined,'一半可以排成電容在外或電感在外，兩種都合乎短接板。這是兩個結果最多差多少')]
   :[...f.farads.map((c,p)=>row(`電容　埠 ${p+1}`,quantity(c,'F'),f.cKind,f.cKind==='量測'?`空焊墊板，${low} 以下`:`待測件板到地的部分，${low} 以下`)),row('電感　兩埠合計',f.henries===undefined?'—':quantity(f.henries,'H'),f.lKind,f.lKind==='估計'?'自己填的數字，不是量測':'要有短接焊墊板')])));
  const parts=el('table','b-methods',title('待測件','電容','電感','電阻','自振頻率'),el('tbody','',...steps.map(([t,n],k)=>{const p=seriesPart(n);return el('tr','',name(t,benchPalette[k]),...[...partCells(p),p?.resonanceHz?quantity(p.resonanceHz,'Hz'):'—'].map(c=>el('td','',c)))})));pads.setAttribute('aria-label','焊墊的數值');parts.setAttribute('aria-label','扣掉焊墊前後的待測件');refill(this.table,pads,parts);
 }
}
/** A board at the frequencies of the device. Points one of them lacks were already named by the calibration. */
function onto(n:Network,like:Network):Network{
 const at=new Map(Array.from(n.freqHz,(f,k)=>[f,k])),count=like.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count);let found=0;
 for(let k=0;k<count;k++){const i=at.get(like.freqHz[k]);if(i===undefined)continue;found++;data.set(n.data.subarray(8*i,8*i+8),8*k);mask.set(n.mask.subarray(4*i,4*i+4),4*k)}
 if(!found)throw Error('焊墊板和待測件沒有相同的頻率點');return {...n,freqHz:like.freqHz,data,mask};
}
