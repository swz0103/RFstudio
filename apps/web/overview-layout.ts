import {validateOverviewColumns,validateTileLayout,validateAspectRatio,type OverviewColumns,type TileLayout} from '../../packages/model/plot-view';
/** The model remains authoritative; this module only creates native controls and applies CSS. */
export function applyOverview(root:HTMLElement,columns:OverviewColumns,single:boolean){
  root.dataset.columns=String(single?1:columns);
}
export function applyTile(card:HTMLElement,tile:TileLayout|undefined,single:boolean){
  validateTileLayout(tile);
  card.dataset.span=String(single?1:tile?.span??1);
  card.style.minHeight=single?'':`${tile?.minHeight??0}px`;
}
export function overviewControl(value:OverviewColumns,change:(value:OverviewColumns)=>void){
  const label=document.createElement('label');label.className='overview-control';label.textContent='總覽配置';
  const select=document.createElement('select');select.setAttribute('aria-label','總覽欄數');
  for(const n of [1,2,3]){const o=document.createElement('option');o.value=String(n);o.textContent=`${n} 欄`;select.append(o)}
  select.value=String(value);select.onchange=()=>change(validateOverviewColumns(Number(select.value)));label.append(select);return label;
}
export function tileControls(tile:TileLayout|undefined,commit:(tile:TileLayout)=>void,error:(e:unknown)=>void){
  const row=document.createElement('div');row.className='plot-controls';
  const span=document.createElement('select');span.setAttribute('aria-label','圖表欄位跨度');
  for(const n of [1,2,3]){const o=document.createElement('option');o.value=String(n);o.textContent=`跨度 ${n}`;span.append(o)}span.value=String(tile?.span??1);
  const height=document.createElement('input');height.type='number';height.min='0';height.max='2000';height.step='1';height.value=String(tile?.minHeight??0);height.setAttribute('aria-label','圖表最小高度 (px)');height.title='最小高度，0 為自動';
  const button=document.createElement('button');button.type='button';button.textContent='套用配置';button.onclick=()=>{try{if(!height.value.trim())throw Error('請輸入最小高度（0 為自動）');const next={span:validateOverviewColumns(Number(span.value)),minHeight:Number(height.value)};validateTileLayout(next);commit(next)}catch(e){error(e)}};
  const label=document.createElement('label');label.textContent='最小高度 (px)';label.append(height);row.append(span,label,button);return row;
}
/** Ratio applies to intrinsic chart geometry, not CSS tile stretching. */
export function aspectControls(ratio:number|undefined,commit:(value:number|undefined)=>void,error:(e:unknown)=>void){
  const row=document.createElement('div');row.className='plot-controls';
  const label=document.createElement('label');label.textContent='長寬比（寬 ÷ 高；0 為自動）';
  const input=document.createElement('input');input.type='number';input.step='any';input.min='0';input.max='2.5';input.value=String(ratio??0);input.setAttribute('aria-label','圖表長寬比');label.append(input);
  const button=document.createElement('button');button.type='button';button.textContent='套用長寬比';button.onclick=()=>{try{if(!input.value.trim())throw Error('請輸入圖表長寬比');const n=Number(input.value),value=n===0?undefined:n;validateAspectRatio(value);commit(value)}catch(e){error(e)}};
  row.append(label,button);return row;
}
