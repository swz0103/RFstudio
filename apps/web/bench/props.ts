import type {Plot} from '../../../packages/model/plot';
import {defaults,type Settings} from '../../../packages/model/plot';
import {appearancePreset,presetNames,type Appearance,type ChartFont} from '../../../packages/model/appearance';
import {rfModeLabels,isTwoPortMetricMode,isAdvancedPhaseMode,type RfMode} from '../../../packages/model/projection-version';
import {fontOptions} from '../../../packages/model/fonts';
import type {TracePatch} from '../../../packages/app/plot-commands';
import {act,choice,el,entry,iconAct} from './dom';
import type {BenchHost} from './host';

const DASH=[['','實線'],['5 3','虛線'],['1 3','點線'],['8 3 1 3','點虛線']] as const;
const LEGEND=[['top-right','右上'],['top-left','左上'],['bottom-right','右下'],['bottom-left','左下'],['bottom','下方'],['none','不顯示']] as const;
const PRESET={bench:'簡潔',origin:'論文（有外框）',standard:'標準',paper:'襯線',presentation:'簡報'} as const;
const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
/** The settings people change most, for the curve that is selected. Everything else stays one click away. */
export class PropsPanel {
 readonly root=el('div','b-props');private trace='';private values:ReadonlyMap<string,string>=new Map();
 constructor(private readonly host:BenchHost,private readonly current:()=>Plot|undefined,private readonly close:()=>void,private readonly all:()=>void){}
 select(traceId:string){this.trace=traceId;this.render()}
 focus(label:string){this.root.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus()}
 /** Live cursor values; updates text only so an open field keeps its focus. */
 showValues(values:ReadonlyMap<string,string>){this.values=values;for(const n of Array.from(this.root.querySelectorAll<HTMLElement>('[data-value]')))n.textContent=values.get(n.dataset.value!)??''}
 render(){
  const p=this.current(),host=this.host;if(!p){this.root.replaceChildren();return}
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.scrollTop;
  if(!p.traces.some(t=>t.id===this.trace))this.trace=p.traces[0]?.id??'';
  const cfg=p.settings??defaults(),t=p.traces.find(t=>t.id===this.trace);
  const settings=(change:(s:Settings)=>void)=>{const next=structuredClone(cfg);change(next);if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:next}}))this.render()};
  const trace=(patch:TracePatch)=>{if(t&&!host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch}))this.render()};
  const number=(text:string)=>{const v=Number(text.replace('−','-').trim());if(!text.trim()||!Number.isFinite(v)){host.report('請輸入數字');this.render();return undefined}return v};
  const out:HTMLElement[]=[];
  const list=el('div','b-curves');
  for(const q of p.traces){
   const b=act('',()=>{this.trace=q.id;this.render()},'b-curve'+(q.id===this.trace?' on':'')+(q.hidden?' off':''));b.setAttribute('aria-pressed',String(q.id===this.trace));
   const mark=el('i','b-swatch');mark.style.background=q.color;const v=el('span','b-curve-value',this.values.get(q.id)??'');v.dataset.value=q.id;b.append(mark,el('span','b-curve-name',q.name),v);b.title=q.name;list.append(b);
  }
  out.push(el('div','b-panel-head',el('h2','','曲線'),iconAct('close','收合樣式',this.close)),p.traces.length?list:el('p','b-note','從左邊的資料點一個參數，就會畫出來'));
  if(t){
   const group=el('div','b-group'),net=t.derivation?undefined:host.parsed(t.sourceId)?.net;
   group.append(row('名稱',entry('曲線名稱',t.name,v=>trace({name:v}))));
   if(net&&!isTwoPortMetricMode(t.mode)){
    const options:[string,string][]=[];for(let i=0;i<net.ports;i++)for(let j=0;j<net.ports;j++)options.push([`${i},${j}`,`S${i+1}${j+1}`]);
    const view=(param:string,mode:string)=>{const was=`S${t.param.split(',').map(n=>Number(n)+1).join('')}`,now=`S${param.split(',').map(n=>Number(n)+1).join('')}`;
     if(!host.dispatch({type:'trace-view',plotId:p.id,traceId:t.id,param,mode})){this.render();return}
     // A name that still starts with the old parameter would now be wrong.
     if(was!==now&&t.name.startsWith(was))host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch:{name:now+t.name.slice(was.length)}})};
    group.append(row('資料',choice('資料',options,t.param,v=>view(v,t.mode))));
    if(p.kind==='xy')group.append(row('格式',choice('格式',(Object.entries(rfModeLabels) as [RfMode,string][]).filter(([m])=>!isTwoPortMetricMode(m)&&(!isAdvancedPhaseMode(m)||t.projectionVersion===2)),t.mode,v=>view(t.param,v))));
   }
   const color=el('input','b-color');color.type='color';color.value=t.color;color.setAttribute('aria-label','顏色');color.onchange=()=>trace({color:color.value});
   group.append(row('顏色',color),row('線寬',entry('線寬',String(t.width??1.8),v=>{const n=number(v);if(n!==undefined)trace({width:n})},true)),row('線型',choice('線型',DASH,t.dash??'',v=>trace({dash:v}))),
    row('資料點',choice('資料點',[['line','只畫線'],['both','線與點'],['points','只畫點']],t.display??'line',v=>trace({display:v}))));
   if(p.kind==='xy')group.append(row('Y 軸',choice('Y 軸',[['left','左'],['right','右']],t.axis??'left',v=>trace({axis:v}))));
   group.append(el('div','b-actions',act(t.hidden?'顯示':'隱藏',()=>trace({hidden:!t.hidden})),act('移除這條',()=>host.dispatch({type:'trace-remove',plotId:p.id,traceId:t.id}))));
   out.push(group);
  }
  const look=el('div','b-group');
  if(p.kind==='xy')for(const [key,name] of [['x','X 軸'],['left','Y 軸'],['right','右 Y 軸']] as const){
   if(key==='right'&&!p.traces.some(q=>q.axis==='right'))continue;const a=cfg[key];
   const limit=(side:'min'|'max')=>entry(name+(side==='min'?'下限':'上限'),a[side]===undefined?'':String(Number(a[side]!.toPrecision(7))),v=>{if(!v.trim()){settings(s=>{delete s[key][side]});return}const n=number(v);if(n!==undefined)settings(s=>{s[key][side]=n})},true);
   const lo=limit('min'),hi=limit('max');lo.placeholder=hi.placeholder='自動';look.append(row(name,lo,el('span','b-dash','–'),hi));
  }
  if(p.kind==='smith')look.append(row('格線',choice('格線',[['z','阻抗 Z'],['y','導納 Y'],['zy','Z 與 Y']],p.grid,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{grid:v}})})));
  const key=p.kind==='xy'?'appearance':'rfAppearance',a:Appearance=cfg[key]??appearancePreset('standard'),style=(change:Partial<Appearance>)=>settings(s=>{s[key]={...a,...change}});
  look.append(row('字體',choice('字體',[['sans','黑體'],['serif','襯線'],['mono','等寬'],...fontOptions] as [ChartFont,string][],a.font,v=>style({font:v}))),
   row('字級',choice('字級',[10,11,12,13,14,15,16].map(n=>[String(n),String(n)] as const),String(a.fontSize),v=>style({fontSize:Number(v)}))),
   row('圖例',choice('圖例',LEGEND,cfg.legend,v=>settings(s=>{s.legend=v;delete s.legendPosition}))));
  if(p.kind==='xy'){const now=presetNames.find(n=>{const q=appearancePreset(n);return q.open===a.open&&q.frame===a.frame&&q.font===a.font&&q.gridColor===a.gridColor})??'';
   look.append(row('外觀',choice('外觀',[...(now?[]:[['','自訂'] as [string,string]]),...presetNames.map(n=>[n,PRESET[n]] as [string,string])],now,v=>{if(v)settings(s=>{s.appearance=appearancePreset(v as typeof presetNames[number]);s.legendStyle={background:'#ffffff',opacity:.94,border:v!=='bench',columns:0}})})))}
  look.append(row('圖名',entry('圖名',p.title,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{title:v}})}),),row('',choice('顯示圖名',[['0','圖上不顯示圖名'],['1','圖上顯示圖名']],a.title?'1':'0',v=>style({title:v==='1'}))));
  out.push(look,el('div','b-actions',act('全部設定與運算',this.all)));
  this.root.replaceChildren(...out);this.root.scrollTop=scroll;if(active)this.focus(active);
 }
}
