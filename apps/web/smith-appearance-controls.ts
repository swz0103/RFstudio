import {fileButton} from './file-button';
import {smithAppearanceDefaults,validateSmithAppearance,encodeSmithAppearanceTemplate,decodeSmithAppearanceTemplate,type SmithAppearance} from '../../packages/model/smith-appearance';
import type {Appearance} from '../../packages/model/appearance';
/** Smith-only grid editor, independent from data and common circular canvas. */
export function smithAppearancePanel(initial:SmithAppearance|undefined,common:Appearance|undefined,apply:(value:SmithAppearance|undefined)=>void,report:(error:unknown)=>void):HTMLDetailsElement{
 const panel=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Smith 格線與刻度';panel.append(summary);
 const hint=document.createElement('p');hint.className='small';hint.textContent='中央數字依真實交點定位；Z＋Y 使用單一 Z 正規化刻度。獨立格線設定會覆蓋共用外觀的格線與刻度顏色。';panel.append(hint);
 const row=document.createElement('div');row.className='plot-controls';panel.append(row);
 const style=initial??smithAppearanceDefaults(common);
 const density=document.createElement('select');density.setAttribute('aria-label','Smith 格線密度');for(const [v,t] of [['basic','簡潔'],['dense','高密度']]){const o=document.createElement('option');o.value=v;o.textContent=t;density.append(o)}density.value=style.density;
 const labels=document.createElement('input');labels.type='checkbox';labels.checked=style.labels;labels.setAttribute('aria-label','顯示 Smith 刻度');
 const num=(label:string,value:number,min:number,max:number,step:number)=>{const a=document.createElement('input');a.type='number';a.value=String(value);a.min=String(min);a.max=String(max);a.step=String(step);a.setAttribute('aria-label',label);return a};
 const size=num('Smith 刻度字級',style.labelSize,5,18,.5),line=num('Smith 格線粗細',style.lineWidth,.2,3,.05);row.append('密度',density,'刻度',labels,'字級',size,'線寬',line);
 const cols=document.createElement('div');cols.className='plot-controls';panel.append(cols);const fields=['labelColor','gridColor','zColor','yColor'] as const;const names=['Smith 刻度顏色','Smith 單一格線顏色','Smith Z 格線顏色','Smith Y 格線顏色'];
 const colors=fields.map((k,i)=>{const a=document.createElement('input');a.type='color';a.value=style[k];a.setAttribute('aria-label',names[i]);cols.append(names[i],a);return a});
 function read(){const next={density:density.value,labels:labels.checked,labelSize:size.value===''?NaN:Number(size.value),lineWidth:line.value===''?NaN:Number(line.value),labelColor:colors[0].value,gridColor:colors[1].value,zColor:colors[2].value,yColor:colors[3].value};validateSmithAppearance(next);return next;}
 function fill(next:SmithAppearance){density.value=next.density;labels.checked=next.labels;size.value=String(next.labelSize);line.value=String(next.lineWidth);fields.forEach((k,i)=>colors[i].value=next[k]);}
 const save=document.createElement('button');save.textContent='套用 Smith 格線';save.onclick=()=>{try{apply(read())}catch(e){report(e)}};
 const reset=document.createElement('button');reset.textContent='重設 Smith 格線';reset.onclick=()=>{try{apply(undefined)}catch(e){report(e)}};cols.append(save,reset);
 const templates=document.createElement('div');templates.className='plot-controls';const exportButton=document.createElement('button');exportButton.textContent='匯出 Smith 格線模板';exportButton.onclick=()=>{try{const url=URL.createObjectURL(new Blob([encodeSmithAppearanceTemplate(read())],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='RF_Studio_Smith.rfsmith.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){report(e)}};
 const notice=document.createElement('p');notice.className='small';notice.setAttribute('role','status');notice.textContent='模板只包含 Smith 格線與刻度，不包含量測資料、半徑或其他圖表設定。';
 const input=document.createElement('input');input.type='file';input.accept='.json';input.setAttribute('aria-label','匯入 Smith 格線模板');let request=0;input.onchange=async()=>{const file=input.files?.[0],seq=++request;input.value='';if(!file)return;try{if(file.size>16384)throw Error('Smith 格線模板超過容量限制');const next=decodeSmithAppearanceTemplate(await file.text());if(seq!==request||!panel.isConnected)return;fill(next);notice.textContent='模板已載入表單，按「套用 Smith 格線」才會修改圖表。'}catch(e){if(seq===request&&panel.isConnected)report(e)}};
 templates.append(exportButton,fileButton(input));panel.append(templates,notice);return panel;
}
