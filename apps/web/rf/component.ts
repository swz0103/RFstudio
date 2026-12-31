import {componentModel,type ComponentModel,type Mount} from '../../../packages/rf-tools/component-model';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {BLUE,ghz,inOhms,ohmNote,ORANGE,plain,show,ToolFrame,type NetFile} from './frame';
const MOUNT={one:'一埠接地',series:'串接在兩埠之間',shunt:'並接到地'} as const;
/** Inductor or capacitor to its equivalent circuit, Q and self-resonance. */
export class ComponentTool extends ToolFrame{
 private mount:Mount='series';private view:'x'|'q'='x';
 private readonly why=(f:NetFile)=>f.net.ports<=2?undefined:'需要一埠或二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放電感或電容的 S 參數進來','S1P 或 S2P 都可以');return}
  const mount:Mount=f.net.ports===1?'one':this.mount==='one'?'series':this.mount;
  const options=f.net.ports===1?el('div','b-opt',el('span','','接法'),el('span','',MOUNT.one)):el('div','b-opt',el('span','','接法'),choice('接法',[['series',MOUNT.series],['shunt',MOUNT.shunt],['one','只用 S11，另一端接地']] as const,this.mount,m=>{this.mount=m;this.render()}));
  const use=f.net.ports===2&&this.mount==='one'?'one':mount;
  let m:ComponentModel;try{m=componentModel(inOhms(f.net),use)}catch(e){refill(this.form,this.fileRow(this.why,f),options);this.title('解不出元件數值',plain(e,'請換一個檔案或接法'));this.draw([]);return}
  const coil=m.kind==='inductor',main=coil?show(m.value*1e9)+' nH':show(m.value*1e12)+' pF',best=m.rows.reduce((a,b)=>b.q>a.q&&b.f<(m.resonanceHz??Infinity)*.9?b:a,{...m.rows[0],q:0}),poor=m.error>.1;
  const res=m.resonanceHz?`自振 ${ghz(m.resonanceHz)}${m.measured?'':'（推算）'}`:'看不到自振';
  const what=coil?'電感':'電容',off=`${show(m.error*100,2)}%`;
  // A value that does not describe the part is no headline.
  this.title(poor?`量測不像一個${what}`:`${what} ${main}`,poor?{bad:`當作${what}是 ${main}，和量測差 ${off}。請確認接法，或這個元件不只是一個${what}`+ohmNote(f.net)}:`${res}，模型和量測差 ${off}`+ohmNote(f.net),act('輸出數值',()=>this.csv(shortName(f.source)+'_元件模型.csv',[['頻率 (GHz)','量測 R','量測 X','模型 R','模型 X','Q'],...m.rows.map(r=>[r.f/1e9,r.z.re,r.z.im,r.model.re,r.model.im,r.q])]),'b-primary'));
  const kinds=el('div','b-seg',...([['x','電抗'],['q','Q 值']] as const).map(([k,t])=>{const b=act(t,()=>{this.view=k;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.view));return b}));
  const w=v('ω'),explain=coil?steps([['共振點以下，畫成直線',frac([w],[v('X')]),' = ',frac(['1'],[v('L')]),' − ',v('ω','','2'),v('C')],['截距得到 L，斜率得到 C',v('f','自振'),' = ',frac(['1'],['2π√',v('LC')])]]):steps([['共振點以下，畫成直線',v('ωX'),' = ',v('ω','','2'),v('L'),' − ',frac(['1'],[v('C')])],['截距得到 C，斜率得到 L',v('f','自振'),' = ',frac(['1'],['2π√',v('LC')])]]);
  refill(this.form,this.fileRow(this.why,f),options,el('p','b-opt-head','等效電路'),this.row(coil?'電感 L':'電容 C',coil?show(m.value*1e9):show(m.value*1e12),coil?'nH':'pF'),this.row(coil?'並聯電容':'串聯電感',coil?show(m.parasitic*1e15,3):show(m.parasitic*1e12,3),coil?'fF':'pH'),this.row('串聯電阻',show(m.ohms,3),'Ω'),this.row('自振頻率',m.resonanceHz?show(m.resonanceHz/1e9):'',m.resonanceHz?'GHz'+(m.measured?'':' 推算'):''),this.row('最高 Q',show(best.q,3),best.q?'在 '+ghz(best.f):''),explain,kinds);
  const axis={axis:'left' as const,xLabel:'頻率 (GHz)'};
  // Near resonance the reactance runs off to infinity; the scale follows the useful part.
  const top=m.rows.reduce((n,r)=>r.f<=m.fitTo?Math.max(n,Math.abs(r.z.im)):n,0)*1.5,clip=(y:number)=>Math.abs(y)>top*4?NaN:y;
  if(this.view==='q')this.draw([{id:'q',name:'Q',color:BLUE,...axis,yLabel:'Q',points:m.rows.filter(r=>r.f<=(m.resonanceHz??Infinity)).map(r=>({x:r.f/1e9,y:r.q}))}],[],[0,undefined]);
  else this.draw([{id:'z',name:'量測',color:ORANGE,width:3.4,...axis,yLabel:'電抗 X (Ω)',points:m.rows.map(r=>({x:r.f/1e9,y:clip(r.z.im)}))},{id:'m',name:'模型',color:BLUE,...axis,points:m.rows.map(r=>({x:r.f/1e9,y:clip(r.model.im)}))}],[],coil?[0,top]:[-top,undefined],[0]);
 }
}
