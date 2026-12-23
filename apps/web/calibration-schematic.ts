import {schematic,type Method,type SlotKey} from './calibration-diagram';

/** PCB schematic beside the calibration forms. It only mirrors the native controls: a tick means a file is
 * assigned, and the drawn reference planes follow the chosen output plane. No calibration data lives here. */
type PickSource=(select:HTMLSelectElement,title:string)=>void;
interface View {tool:number;method:Method;anchor:string;slots:()=>Map<SlotKey,[title:string,ids:string[]]>}
const control=(id:string)=>document.getElementById(id) as HTMLSelectElement;
const value=(id:string)=>control(id).value;
const ports=(id:string)=>value('soltReflectMode')==='separate'?[id+'P1',id+'P2']:[id];
const views:View[]=[
 {tool:1,method:'solt',anchor:'soltDut',slots:()=>new Map([
  ['short',['實測 Short',ports('soltMeasuredShort')]],['open',['實測 Open',ports('soltMeasuredOpen')]],['load',['實測 Load',ports('soltMeasuredLoad')]],
  ['thru',['實測 Thru',['soltMeasuredThru']]],['dut',['獨立 DUT',['soltDut']]],['isolation',['隔離度',['soltIsolation']]]])},
 {tool:2,method:'trl',anchor:'trlDut',slots:()=>new Map([
  ['line0',['直通',['trlThru']]],['line1',['傳輸線',['trlLine']]],
  ['r1',['反射',value('trlReflectInput')==='paired-s2p'?['trlR1']:['trlR1','trlR2']]],['dut',['待測件',['trlDut']]]])},
 {tool:3,method:'trl',anchor:'mtrlDut',slots:()=>new Map<SlotKey,[string,string[]]>([
  ...Array.from({length:lineCount()+1},(_,i):[SlotKey,[string,string[]]]=>['line'+i,[i?'傳輸線 '+i:'直通',['mtrlSource'+i]]]),
  ['r1',['反射',['mtrlR1','mtrlR2']]],['dut',['待測件',['mtrlDut']]]])},
 {tool:4,method:'sol',anchor:'solDut',slots:()=>new Map([
  ['short',['實測 Short',['solMeasuredShort']]],['open',['實測 Open',['solMeasuredOpen']]],['load',['實測 Load',['solMeasuredLoad']]],['dut',['DUT',['solDut']]]])}
];
function lineCount(){const n=(document.getElementById('mtrlCount') as HTMLInputElement).valueAsNumber;return Math.min(15,Math.max(2,(Number.isInteger(n)?n:3)-1))}

export function initCalibrationSchematic(pick:PickSource){
 const host=document.createElement('figure');host.className='cal-diagram';host.setAttribute('aria-label','校正接線示意圖');
 let view:View|undefined,drawn='',queued=false;
 function draw(){
  queued=false;if(!view)return;
  const slots=view.slots(),done=new Set([...slots].filter(([,[,ids]])=>ids.every(id=>value(id))).map(([key])=>key));
  const multi=view.tool===3,plane=view.method==='trl'?value(multi?'mtrlPlane':'trlPlane')||'thru-ends':'';
  const custom=view.method==='solt'?value('soltStandardMode')==='known':view.method==='sol';
  const html=schematic(view.method,{done,custom,trl:view.method==='trl'?{lines:multi?lineCount():1,reflect:value(multi?'mtrlReflect':'trlReflect')||'short',plane}:undefined});
  if(html!==drawn)host.innerHTML=drawn=html;
 }
 const later=()=>{if(!queued){queued=true;requestAnimationFrame(draw);}};
 for(const v of views){
  const section=control(v.anchor).closest('section')!;
  for(const type of ['change','input','click'])section.addEventListener(type,later);
 }
 host.addEventListener('click',e=>{
  const key=(e.target as Element).closest<SVGGElement>('[data-slot]')?.dataset.slot,slot=key&&view?.slots().get(key);if(!slot)return;
  const [title,ids]=slot,id=ids.find(i=>!value(i))??ids[0];
  if(!control(id).disabled)pick(control(id),title+(ids.length>1?' · 埠 '+(ids.indexOf(id)+1):''));
 });
 return (tool:number)=>{
  view=views.find(v=>v.tool===tool);drawn='';host.replaceChildren();
  for(const v of views)control(v.anchor).closest('section')!.classList.toggle('with-diagram',v===view);
  if(view){control(view.anchor).closest('section')!.append(host);draw();}else host.remove();
 };
}
