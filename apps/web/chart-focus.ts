import {cameraControls} from './camera-controls';
import {renderPlot,type Plot,type Curve} from '../../packages/chart/multi';
/** Read-only modal; the active plot and history remain unchanged. */
export function showChartFocus(plot:Plot,curves:Curve[],occupied:readonly string[]){
  let id=`focus-${plot.id}`;
  while(occupied.includes(id))id=`focus-${id}`;
  const dialog=document.createElement('dialog');dialog.className='chart-focus';dialog.setAttribute('aria-label','圖表專注檢視');
  const header=document.createElement('header'),title=document.createElement('h2'),close=document.createElement('button');
  title.textContent=plot.title||'未命名圖表';close.type='button';close.textContent='關閉專注檢視';close.onclick=()=>dialog.close();header.append(title,close);
  const chart=document.createElement('div');chart.className='focus-chart';chart.innerHTML=renderPlot({...plot,id},curves);
  const svg=chart.querySelector('svg')!;dialog.append(header,cameraControls(svg),chart);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);
  try{dialog.showModal();close.focus()}catch(e){dialog.remove();throw e}
}
