import {componentModel,mounting,partPassivity,valueAt,type ComponentModel,type Mount,type Mounting} from '../../../packages/rf-core/component-model';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {passivityShare} from '../cal/split-words';
import {DARK,ghz,inOhms,ohmNote,ORANGE,plain,show,ToolFrame,type NetFile} from './frame';
const MOUNT={one:'一端接地',series:'兩埠之間',shunt:'並接到地'} as const;
/** Inductor or capacitor to its equivalent circuit, Q and self-resonance. */
export class ComponentTool extends ToolFrame{
 /** How the part was said to be mounted, for the file it was said of. */private said:{readonly id:string;readonly mount:Mount}|undefined;private view:'v'|'x'|'q'='v';
 private readonly why=(f:NetFile)=>f.net.ports<=2?undefined:'需要一埠或二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放電感或電容的 S 參數進來','S1P 或 S2P 都可以');return}
  const said=this.said?.id===f.source.id?this.said.mount:undefined,net=inOhms(f.net);let found:Mounting;try{found=mounting(net,said)}catch(e){refill(this.form,this.fileRow(this.why,f));this.title('讀不到元件',plain(e,'請換一個檔案'));this.draw([]);return}
  const {mount:use,lead}=found,passive=partPassivity(net);
  const options=f.net.ports===1?el('div','b-opt',el('span','','接法'),el('span','',MOUNT.one)):el('div','b-opt',el('span','','接法'),choice('接法',[['series',MOUNT.series],['shunt',MOUNT.shunt],['one','只用 S11，另一端接地']] as const,use,m=>{this.said={id:f.source.id,mount:m};this.render()}),said?'':el('span','b-note','從 S11 與 S21 判斷，不對就改'));
  let m:ComponentModel;try{m=componentModel(net,use,lead)}catch(e){refill(this.form,this.fileRow(this.why,f),options);this.title('解不出元件數值',plain(e,'請換一個檔案或接法'));this.draw([]);return}
  const coil=m.kind==='inductor',main=coil?show(m.value*1e9)+' nH':show(m.value*1e12)+' pF',best=m.rows.reduce((a,b)=>b.q>a.q&&b.f<(m.resonanceHz??Infinity)?b:a,{...m.rows[0],q:0}),poor=m.error>.1;
  const res=m.resonanceHz?`自振 ${ghz(m.resonanceHz)}${m.measured?'':'（推算）'}`:'看不到自振';
  const what=coil?'電感':'電容',off=m.error<1e-4?'不到 0.01%':` ${show(m.error*100,2)}%`;
  const unit=coil?1e9:1e12,at=(f:number,x:number)=>valueAt(m.kind,f,x)*unit;
  // A value that does not describe the part is no headline.
  this.title(poor?`量測不像一個${what}`:`${what} ${main}`,poor?{bad:`當作${what}是 ${main}，和量測差${off}。請確認接法，或這個元件不只是一個${what}`+ohmNote(f.net)}:`${res}，模型和量測差${off}`+ohmNote(f.net),act('輸出數值',()=>this.csv(shortName(f.source)+'_電容與電感.csv',[['頻率 (GHz)','量測 R','量測 X','模型 R','模型 X','Q',coil?'量測 L (nH)':'量測 C (pF)'],...m.rows.map(r=>{const c=at(r.f,r.z.im);return [r.f/1e9,r.z.re,r.z.im,r.model.re,r.model.im,r.q,Number.isFinite(c)?c:'']})]),'b-primary'));
  const kinds=el('div','b-seg',...([['v',what+'值'],['x','電抗'],['q','Q 值']] as const).map(([k,t])=>{const b=act(t,()=>{this.view=k;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.view));return b}));
  const w=v('ω'),explain=coil?steps([['每一個頻率的電感',v('L'),' = ',frac([v('X')],[v('ω')])],['共振點以下，畫成直線',frac([w],[v('X')]),' = ',frac(['1'],[v('L')]),' − ',v('ω','','2'),v('C')],['截距得到 L，斜率得到 C',v('f','自振'),' = ',frac(['1'],['2π√',v('LC')])]]):steps([['每一個頻率的電容',v('C'),' = −',frac(['1'],[v('ωX')])],['共振點以下，畫成直線',v('ωX'),' = ',v('ω','','2'),v('L'),' − ',frac(['1'],[v('C')])],['截距得到 C，斜率得到 L',v('f','自振'),' = ',frac(['1'],['2π√',v('LC')])]]);
  refill(this.form,this.fileRow(this.why,f),options,el('p','b-opt-head','等效電路'),this.row(coil?'電感 L':'電容 C',coil?show(m.value*1e9):show(m.value*1e12),coil?'nH':'pF'),this.row(coil?'並聯電容':'串聯電感',coil?show(m.parasitic*1e15,3):show(m.parasitic*1e12,3),coil?'fF':'pH'),this.row(coil?'直流電阻':'串聯電阻',show(m.ohms,3),'Ω'),// Said when it shows in the digits above.
  ...(m.skin*Math.sqrt(m.fitTo)>m.ohms*5e-4?[this.row('再隨頻率增加',show(m.skin*Math.sqrt(1e9),3),'Ω/√GHz')]:[]),this.row('自振頻率',m.resonanceHz?show(m.resonanceHz/1e9):'',m.resonanceHz?'GHz'+(m.measured?'':' 推算'):''),this.row('最高 Q',show(best.q,3),best.q?'在 '+ghz(best.f):''),...(lead>0?[this.row('檔案裡的線',show(lead*1e12,3),use==='shunt'?'ps，已扣掉':'ps，沒有扣')]:[]),...(passive!==undefined&&passive<=99.9?[this.row('被動性',passivityShare(passive),'')]:[]),explain,kinds);
  const axis={axis:'left' as const,xLabel:'頻率 (GHz)'};
  // Near resonance the reactance runs off to infinity; the scale follows the useful part.
  const top=m.rows.reduce((n,r)=>r.f<=m.fitTo?Math.max(n,Math.abs(r.z.im)):n,0)*1.5,clip=(y:number)=>Math.abs(y)>top*4?NaN:y;
  if(this.view==='v'){
   // Towards the resonance the value runs away; the scale stays with the part of it that is the component.
   const most=m.value*unit*2,line=(x:(r:typeof m.rows[number])=>number)=>m.rows.map(r=>{const y=at(r.f,x(r));return {x:r.f/1e9,y:y<=most*2?y:NaN}});
   this.draw([{id:'z',name:'量測',color:ORANGE,width:3.4,...axis,yLabel:coil?'電感 (nH)':'電容 (pF)',points:line(r=>r.z.im)},{id:'m',name:'模型',color:DARK,...axis,points:line(r=>r.model.im)}],[],[0,most]);
  }else if(this.view==='q')this.draw([{id:'q',name:'Q',color:DARK,...axis,yLabel:'Q',points:m.rows.filter(r=>r.f<=(m.resonanceHz??Infinity)).map(r=>({x:r.f/1e9,y:r.q}))}],[],[0,undefined]);
  else this.draw([{id:'z',name:'量測',color:ORANGE,width:3.4,...axis,yLabel:'電抗 X (Ω)',points:m.rows.map(r=>({x:r.f/1e9,y:clip(r.z.im)}))},{id:'m',name:'模型',color:DARK,...axis,points:m.rows.map(r=>({x:r.f/1e9,y:clip(r.model.im)}))}],[],coil?[0,top]:[-top,undefined],[0]);
 }
}
