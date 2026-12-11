import {Appearance,AppearancePreset,appearancePreset,validateAppearance,encodeAppearanceTemplate,decodeAppearanceTemplate,decodeLegacyAppearanceTemplate} from '../../packages/model/appearance';
/** Appearance editor has no access to the workspace or to raw measurement data. */
export function appearancePanel(initial:Appearance|undefined,apply:(value:Appearance)=>void,report:(error:unknown)=>void):HTMLDetailsElement{
 const panel=document.createElement('details'),summary=document.createElement('summary');summary.textContent='圖表外觀與模板';panel.append(summary);
 const row=document.createElement('div');row.className='plot-controls';panel.append(row);
 const preset=document.createElement('select');preset.setAttribute('aria-label','外觀模板');
 for(const [value,label] of [['standard','標準'],['paper','論文'],['presentation','簡報']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;preset.append(opt)}
 const presetButton=document.createElement('button');presetButton.textContent='載入模板設定';row.append(preset,presetButton);
 const fields=document.createElement('div');fields.className='plot-controls';panel.append(fields);
 const colors=['background','textColor','gridColor','axisColor'] as const;
 const labels=['圖表背景','圖表文字','格線顏色','座標軸顏色'];
 const colorInputs=colors.map((_,i)=>{const a=document.createElement('input');a.type='color';a.setAttribute('aria-label',labels[i]);fields.append(labels[i],a);return a});
 const font=document.createElement('select');font.setAttribute('aria-label','圖表字型');for(const [v,l] of [['sans','無襯線'],['serif','襯線'],['mono','等寬']]){const o=document.createElement('option');o.value=v;o.textContent=l;font.append(o)}
 const size=document.createElement('input');size.type='number';size.min='10';size.max='16';size.step='1';size.setAttribute('aria-label','圖表字級');
 const grid=document.createElement('input');grid.type='checkbox';grid.setAttribute('aria-label','顯示格線');const title=document.createElement('input');title.type='checkbox';title.setAttribute('aria-label','顯示標題');
 const save=document.createElement('button');save.textContent='套用外觀';fields.append('字型',font,'字級',size,'格線',grid,'標題',title,save);
 function fill(a:Appearance){colors.forEach((k,i)=>colorInputs[i].value=a[k]);font.value=a.font;size.value=String(a.fontSize);grid.checked=a.grid;title.checked=a.title}
 fill(initial??appearancePreset('standard'));
 presetButton.onclick=()=>fill(appearancePreset(preset.value as AppearancePreset));
 function read(){const a={background:colorInputs[0].value,textColor:colorInputs[1].value,gridColor:colorInputs[2].value,axisColor:colorInputs[3].value,font:font.value,fontSize:Number(size.value),grid:grid.checked,title:title.checked};validateAppearance(a);return a;}
 save.onclick=()=>{try{apply(read())}catch(e){report(e)}};
 const exportButton=document.createElement('button');exportButton.textContent='匯出自訂模板';exportButton.onclick=()=>{try{const url=URL.createObjectURL(new Blob([encodeAppearanceTemplate(read())],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='RF_Studio_Appearance.rfstyle.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){report(e)}};
 const input=document.createElement('input');input.type='file';input.accept='.json';input.setAttribute('aria-label','匯入自訂模板');let request=0;input.onchange=async()=>{const file=input.files?.[0],seq=++request;input.value='';if(!file)return;try{if(file.size>16384)throw Error('外觀模板超過容量限制');const text=await file.text();if(seq!==request||!panel.isConnected)return;if(JSON.parse(text)?.format==='RF Studio Style'){fill(decodeLegacyAppearanceTemplate(text));notice.textContent='舊版樣式部分轉換：僅背景、文字、格線/座標軸色、字型類別、字級及格線/標題開關。其他設定未套用。'}else{fill(decodeAppearanceTemplate(text));notice.textContent=''}}catch(e){if(seq===request&&panel.isConnected)report(e)}};const notice=document.createElement('p');notice.className='small';notice.setAttribute('role','status');row.append(exportButton,'匯入自訂模板',input);panel.append(notice);
 return panel;
}
