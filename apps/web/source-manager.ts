import {download} from './browser-export';
import {worksheetSpectrumMany,worksheetWelchMany,worksheetCrossSpectrum,worksheetTransferEstimate,worksheetCrossCorrelation,worksheetPeaksMany,worksheetSmoothMany,worksheetIntegralMany,worksheetBaselineMany,worksheetBandStatsMany,worksheetResampleMany,type ResampleOptions,type BaselineBand,type SpectrumWindow,type WelchAverage} from '../../packages/app/worksheet-spectrum';
import {fitSaturationWorksheet} from '../../packages/app/worksheet-saturation-fit';
import {fitQuadraticWorksheet} from '../../packages/app/worksheet-quadratic-fit';
import {fitLinearWorksheet} from '../../packages/app/worksheet-linear-fit';
import {renderPlot,type Curve} from '../../packages/chart/multi';
import {differenceBands,worksheetCsv,worksheetDifference,combineWorksheetCurves,type CurveFormula,type WorksheetFormula,type WorksheetOp} from '../../packages/app/worksheet-formula';
import type {Source} from '../../packages/model/source';
import {sourceLabel,sourceByteLength} from '../../packages/model/source';
import type {Plot} from '../../packages/model/plot';
import type {ParsedView} from '../../packages/model/dataset';
import {icon} from './icons';
import {searchSources,sourcePreview,sourceReferences} from '../../packages/app/source-management';

interface Actions {lookup(id:string):ParsedView|undefined;resample(id:string,sheet:number,x:number,ys:number[],count:number,options:ResampleOptions):void;bandStats(id:string,sheet:number,x:number,ys:number[],bands:BaselineBand[]):void;baseline(id:string,sheet:number,x:number,ys:number[],bands:BaselineBand[],degree:0|1):void;integrate(id:string,sheet:number,x:number,ys:number[],lo:number,hi:number):void;correlation(id:string,sheet:number,x:number,a:number,b:number,demean:boolean,maxLag:number):void;transferSpectrum(id:string,sheet:number,x:number,a:number,b:number,window:SpectrumWindow,demean:boolean,length:number,overlap:number):void;crossSpectrum(id:string,sheet:number,x:number,a:number,b:number,window:SpectrumWindow,demean:boolean,length:number,overlap:number):void;combineCurves(id:string,sheet:number,formula:CurveFormula):void;smooth(id:string,sheet:number,x:number,ys:number[],window:number):void;peaks(id:string,sheet:number,x:number,ys:number[],prominence:number):void;welch(id:string,sheet:number,x:number,ys:readonly number[],window:SpectrumWindow,demean:boolean,length:number,overlap:number,average:WelchAverage):void;spectrum(id:string,sheet:number,x:number,ys:number[],window:SpectrumWindow,demean:boolean):void;fitSaturation(id:string,sheet:number,x:number,y:number,min:number,max:number):void;fitWorksheet(id:string,sheet:number,x:number,y:number,degree:1|2):void;deriveWorksheet(id:string,sheet:number,formula:WorksheetFormula):void;plotWorksheet(id:string,sheet:number,x:number,ys:readonly number[]):void;select(id:string):void;rename(id:string,value:string):void;remove(id:string):void;removeBatch(ids:readonly string[]):void;clearHistory():void;undo():void;redo():void;download(id:string):void;replace(from:string,to:string):void}
interface State {sources:readonly Source[];plots:readonly Plot[];active:string;usage:ReadonlyMap<string,number>;reason?:string;data?:ParsedView;sheet:number;canClearHistory:boolean;canUndo:boolean;canRedo:boolean;retainedCount:number;retainedBytes:number}
function sizeLabel(bytes:number){return bytes<1024?`${bytes} B`:bytes<1048576?`${(bytes/1024).toFixed(1)} KiB`:`${(bytes/1048576).toFixed(2)} MiB`;}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
export class SourceManager {
 private state?:State;
 private selected=new Set<string>();
 private readonly batch:HTMLElement;
 private previewSource="";
 private worksheetPage=0;
 private worksheetKey='';
 private previewPorts:[number,number]=[0,0];
 private readonly query:HTMLInputElement;
 private readonly list:HTMLElement;
 private readonly detail:HTMLElement;
 constructor(private readonly root:HTMLElement,private readonly actions:Actions){
  this.query=root.querySelector<HTMLInputElement>('#sourceSearch')!;this.list=root.querySelector<HTMLElement>('#sourceList')!;this.detail=root.querySelector<HTMLElement>('#sourceDetail')!;
  this.batch=el('div');this.batch.className='tool-row source-batch';this.list.before(this.batch);
  this.query.oninput=()=>this.renderList();
 }
 private readonly openFolds=new Set<string>();
 /** Collapsed by default; stays as the user left it while the detail re-renders. */
 private fold(key:string,title:string){const d=el('details');d.className='source-fold '+key;d.open=this.openFolds.has(key);const sum=el('summary',title);d.append(sum);const remember=(open:boolean)=>{if(open)this.openFolds.add(key);else this.openFolds.delete(key)};sum.onclick=()=>remember(!d.open);d.ontoggle=()=>remember(d.open);return d}
 resetSelection(){this.selected.clear();this.query.value='';}
 update(state:State){this.state=state;const live=new Set(state.sources.map(v=>v.id));for(const id of this.selected)if(!live.has(id))this.selected.delete(id);this.renderList();this.renderDetail();}
 private renderList(){const s=this.state;if(!s)return;const items=searchSources(s.sources,this.query.value);const countEl=this.root.querySelector<HTMLElement>('#sourceCount')!,total=sizeLabel(s.sources.reduce((n,x)=>n+sourceByteLength(x),0));countEl.textContent=`${this.query.value.trim()?`${items.length} / `:''}${s.sources.length} 個${s.retainedCount?` · 歷史另保留 ${s.retainedCount} 個來源`:''}`;countEl.title=`${s.sources.length} 個來源 · ${total} 原檔${s.retainedCount?` · 歷史另保留 ${s.retainedCount} 個來源 (${sizeLabel(s.retainedBytes)})`:''}`;
  const fragment=document.createDocumentFragment();for(const f of items){const row=el('div');row.className='source-batch-item';const check=el('input');check.type='checkbox';check.checked=this.selected.has(f.id);check.setAttribute('aria-label',`批次選取 ${sourceLabel(f)}`);check.onchange=()=>{if(check.checked)this.selected.add(f.id);else this.selected.delete(f.id);this.renderBatch(items)};const b=el('button');b.type='button';b.className='source-item';b.setAttribute('aria-pressed',String(f.id===s.active));b.dataset.sourceId=f.id;const text=el('span');text.className='source-item-text';const used=s.usage.get(f.id)??0;text.append(el('strong',sourceLabel(f)));const count=el('small',used?`${used} 條曲線`:'未使用');count.className='source-item-count';b.title=`${f.name} · ${sizeLabel(sourceByteLength(f))} · ${used} 條曲線`;b.append(icon(/\.(s\d+p|ts)$/i.test(f.name)?'wave':'table'),text,count);b.onclick=()=>{this.actions.select(f.id);this.list.querySelector<HTMLButtonElement>(`[data-source-id="${f.id}"]`)?.focus({preventScroll:true})};row.append(check,b);fragment.append(row)}if(!items.length)fragment.append(el('p',s.sources.length?'沒有符合的來源':'尚未匯入資料'));this.list.replaceChildren(fragment);this.renderBatch(items);
 }
 private renderBatch(items:readonly Source[]){const s=this.state;if(!s)return;const button=(text:string,fn:()=>void,disabled=false)=>{const b=el('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;return b};const picking=this.selected.size>0||this.query.value.trim()!=='';this.batch.classList.toggle('picking',picking);
  const parts:HTMLElement[]=[];
  if(picking)parts.push(el('span',`已選 ${this.selected.size} 個`),button('選取搜尋結果',()=>{for(const f of items)this.selected.add(f.id);this.renderList()},!items.length),button('取消選取',()=>{this.selected.clear();this.renderList()},!this.selected.size),button('批次移除',()=>this.actions.removeBatch([...this.selected]),!this.selected.size));
  if(s.canClearHistory&&!s.sources.some(v=>v.id===s.active)){const clear=button('清除工作區歷史',()=>this.actions.clearHistory());clear.className='batch-history';parts.push(clear)}
  this.batch.replaceChildren(...parts);this.batch.hidden=!parts.length;
 }
 private renderDetail(){const s=this.state;if(!s)return;const f=s.sources.find(v=>v.id===s.active);this.detail.replaceChildren();if(!f||!s.data){this.detail.append(el('p','請選擇來源以查看原始數據'));return;}
  const heading=el('h3',sourceLabel(f));this.detail.append(heading);
  // Property grid: one fact per row; the long hash is truncated on screen, full text kept for copy and tooltips.
    const form=el('form');form.className='tool-row';const input=el('input');input.type='text';input.maxLength=160;input.value=f.alias??'';input.placeholder='重新命名';input.title='輸入顯示名稱；留空恢復原始檔名';input.setAttribute('aria-label','資料顯示名稱');const rename=el('button','套用名稱');rename.type='submit';form.append(input,rename);form.onsubmit=e=>{e.preventDefault();this.actions.rename(f.id,input.value)};rename.hidden=true;input.oninput=()=>{rename.hidden=input.value===(f.alias??'')};form.classList.add('source-rename');this.detail.append(form);const more=this.fold('source-facts','檔案資訊');const facts=el('dl');facts.className='prop-grid';const fact=(k:string,v:string|Node)=>{const dd=el('dd');dd.append(v);facts.append(el('dt',k),dd)};fact('原始檔',f.name);fact('大小',sizeLabel(sourceByteLength(f)));const hash=el('code',f.id);hash.className='hash-value';hash.title=f.id;fact('SHA-256',hash);more.append(facts);this.detail.append(more);
  const row=el('div');row.className='tool-row source-actions';const button=(text:string,action:()=>void,glyph?:string)=>{const b=el('button');b.type='button';if(glyph){b.className='with-icon';b.append(icon(glyph))}b.append(text);b.onclick=action;return b};const remove=button('移除工作區來源',()=>this.actions.remove(f.id),'trash');remove.disabled=!!s.reason;row.append(button('下載原始檔',()=>this.actions.download(f.id),'export'),remove);if(s.canClearHistory)row.append(button('清除工作區歷史',()=>this.actions.clearHistory(),'migrate'));this.detail.append(row);
  const note=el('p',s.reason??'移除只影響目前工作區，可復原；歷史保留原檔與解析快取，清除歷史後才釋放。名稱變更不改寫既有曲線名稱。');note.className='notice source-note';this.detail.append(note);
  if((s.usage.get(f.id)??0)>0&&s.sources.length>1){
   const panel=el('details');panel.className='source-dependencies';panel.append(el('summary','替換圖表資料來源'));
   const form=el('form');form.className='tool-row';const target=el('select');target.setAttribute('aria-label','替換目標來源');
   const placeholder=el('option','請選擇已匯入來源');placeholder.value='';target.append(placeholder);
   for(const other of s.sources){if(other.id===f.id)continue;const o=el('option',`${sourceLabel(other)} · ${other.id.slice(0,12)}`);o.value=other.id;target.append(o)}
   const apply=el('button','驗證並替換');apply.type='submit';apply.disabled=true;target.onchange=()=>{apply.disabled=!target.value};form.append(target,apply);form.onsubmit=e=>{e.preventDefault();if(target.value)this.actions.replace(f.id,target.value)};
   panel.append(el('p','僅重新綁定目前全部相關圖表（含隱藏及衍生曲線）。要求相同座標網格及相容欄位／參考阻抗，不插值。保留兩份原始檔與曲線名稱；可復原。'),form);this.detail.append(panel);
  }
  const references=sourceReferences(s.plots,f.id);if(references.total){const deps=el('details');deps.className='source-dependencies';deps.append(el('summary',`目前圖表相依性（${references.total} 條曲線）`));const ul=el('ul');for(const r of references.rows)ul.append(el('li',`${r.plotTitle||'未命名圖表'} / ${r.traceName||'未命名曲線'}${r.hidden?' · 隱藏':''}${r.derived?' · 衍生':''}`));deps.append(ul);if(references.total>references.rows.length)deps.append(el('p',`僅顯示前 ${references.rows.length} 條；移除保護仍檢查全部曲線。`));this.detail.append(deps);}
  if(this.previewSource!==f.id){this.previewSource=f.id;this.previewPorts=[0,0];}
  const previewBox=this.fold('source-preview','數據預覽');
  if(s.data.net){this.detail.append(previewBox);const row=el('div');row.className='tool-row';const portSelect=(label:string,k:0|1)=>{const select=el('select');select.setAttribute('aria-label',label);for(let n=0;n<s.data!.net!.ports;n++){const option=el('option',String(n+1));option.value=String(n);select.append(option)}select.value=String(this.previewPorts[k]);select.onchange=()=>{this.previewPorts[k]=Number(select.value);this.renderDetail();this.detail.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)?.focus({preventScroll:true})};return select};row.append('輸出埠 i',portSelect('預覽輸出埠',0),'輸入埠 j',portSelect('預覽輸入埠',1));previewBox.append(row);}
  if(!s.data.net){
   const t=s.data.sheets?.[s.sheet]??s.data.table,key=f.id+':'+s.sheet;
   if(this.worksheetKey!==key){this.worksheetKey=key;this.worksheetPage=0;}
   const section=el('section');section.className='source-worksheet';section.append(el('h4','Worksheet 工作表'));
   const fields=el('div');fields.className='tool-row';
   const x=el('select');x.setAttribute('aria-label','工作表 X 欄');
   const y=el('select');y.multiple=true;y.size=Math.min(6,t.columns.length);y.setAttribute('aria-label','工作表 Y 欄（可複選）');
   t.columns.forEach((name,i)=>{for(const select of [x,y]){const opt=el('option',name);opt.value=String(i);select.append(opt);}});
   x.value='0';if(t.columns.length>1)y.options[1].selected=true;
   const plot=button('建立 XY 圖表',()=>{const ys=Array.from(y.selectedOptions).map(o=>Number(o.value)).filter(v=>v!==Number(x.value));if(ys.length)this.actions.plotWorksheet(f.id,s.sheet,Number(x.value),ys);});
   const validate=()=>{plot.disabled=!Array.from(y.selectedOptions).some(o=>o.value!==x.value);};x.onchange=y.onchange=validate;validate();fields.append('X',x,'Y（可複選）',y,plot);section.append(fields);
   const formula=el('details');formula.append(el('summary','建立衍生欄位'));
   const controls=el('div');controls.className='tool-row';
   const col=(label:string)=>{const s=el('select');s.setAttribute('aria-label',label);t.columns.forEach((v,i)=>{const o=el('option',v);o.value=String(i);s.append(o)});return s;};
   const a=col('公式 A 欄'),b=col('公式 B 欄');b.selectedIndex=Math.min(1,t.columns.length-1);
   const op=el('select');op.setAttribute('aria-label','欄位運算');for(const [v,label] of [['add','＋'],['sub','−'],['mul','×'],['div','÷']]){const o=el('option',label);o.value=v;op.append(o);}
   const numeric=(label:string,value:string)=>{const n=el('input');n.type='number';n.step='any';n.value=value;n.setAttribute('aria-label',label);return n;};
   const scale=numeric('公式倍率','1'),offset=numeric('公式偏移','0'),name=el('input');name.value='衍生欄';name.maxLength=80;name.setAttribute('aria-label','衍生欄名稱');
   controls.append('倍率',scale,'× (',a,op,b,') +',offset,'名稱',name,button('計算並建立新工作表',()=>this.actions.deriveWorksheet(f.id,s.sheet,{a:Number(a.value),b:Number(b.value),op:op.value as WorksheetOp,scale:scale.valueAsNumber,offset:offset.valueAsNumber,name:name.value})));
   formula.append(controls,el('p','結果建立獨立資料來源；缺值、除零與非有限值留空，不改原始資料。'));section.append(formula);
   {
    const panel=el('details'),source=el('select'),sheet=el('select'),ax=col('差值 A X'),ay=col('差值 A Y'),bx=el('select'),by=el('select'),mode=el('select'),result=el('div');
    ay.selectedIndex=1;source.append(new Option('選擇 B 來源',''));
    for(const item of s.sources)source.append(new Option(sourceLabel(item),item.id));
    mode.append(new Option('只比對相同 X','exact'),new Option('將 B 線性內插到 A','linear'));
    const named=(label:string,input:HTMLSelectElement)=>{const l=el('label',label);input.setAttribute('aria-label',label);l.append(input);return l;};
    const sheets=()=>{
     const data=this.actions.lookup(source.value);
     if(!data||data.net)throw Error('B 來源須為數值工作表');
     return data.sheets??[data.table];
    };
    const updateColumns=()=>{
     bx.replaceChildren();by.replaceChildren();
     try{
      const t2=sheets()[sheet.selectedIndex];if(!t2)throw Error('請選擇 B 工作表');
      t2.columns.forEach((v,i)=>{bx.append(new Option(v,String(i)));by.append(new Option(v,String(i)));});by.selectedIndex=1;
     }catch(e){result.replaceChildren(el('p',String(e)));}
    };
    source.onchange=()=>{
     sheet.replaceChildren();bx.replaceChildren();by.replaceChildren();
     try{sheets().forEach((v,i)=>sheet.append(new Option(v.name||'工作表 '+(i+1),String(i))));updateColumns();}
     catch(e){result.replaceChildren(el('p',String(e)));}
    };
    sheet.onchange=updateColumns;panel.oninput=()=>result.replaceChildren();
    const tol=el('input');tol.type='number';tol.min='0';tol.step='any';tol.setAttribute('aria-label','配對絕對容差');
    ay.multiple=by.multiple=true;ay.size=by.size=4;ay.selectedIndex=1;
    const values=(el:HTMLSelectElement)=>Array.from(el.selectedOptions,v=>Number(v.value));
    const spec=el('textarea');spec.rows=3;spec.placeholder='1,75,78,-0.02,0.03';spec.setAttribute('aria-label','分頻段容差規則');
    const run=(exportCsv:boolean,intervals=false)=>{result.replaceChildren();try{
     const b=sheets()[sheet.selectedIndex];
     if(!b||source.value===f.id&&sheet.selectedIndex===s.sheet)throw Error('請選另一檔案或工作表');
     if(intervals||spec.value.trim()||tol.value||tol.validity.badInput||values(ay).length!==1||values(by).length!==1){
      const limit=tol.valueAsNumber;
      const batch=differenceBands(t,b,Number(ax.value),values(ay),Number(bx.value),values(by),mode.value==='linear'?'linear':'exact',limit,spec.value);
      if(intervals){download(new Blob(['\ufeff',worksheetCsv(batch.intervals)],{type:'text/csv;charset=utf-8'}),'difference-intervals.csv');return;}
      if(exportCsv){download(new Blob(['\ufeff',worksheetCsv(batch)],{type:'text/csv;charset=utf-8'}),'paired-differences.csv');return;}
      batch.pairs.forEach((pair,i)=>{
       const name=(i+1)+' '+pair.name,id='paired-difference-'+i;
       result.append(el('p',name+' '+pair.verdict+'，超限 '+pair.failed+' 點，'+pair.runs.length+' 段，缺值 '+pair.missing+' 點'));
       const plot={id,title:name,kind:'xy' as const,grid:'z' as const,traces:[],markers:[]};
       const curves:Curve[]=[0,1,-1].map(sign=>({id:id+'-'+sign,name:sign===0?'差值':sign>0?'容差上限':'容差下限',color:sign===0?'#315d89':'#b4493c',xLabel:pair.columns[0],yLabel:'差值',points:pair.rows.map((r,k)=>({x:r[0]!,y:sign===0?r[3]??NaN:sign>0?pair.bounds[k].high:pair.bounds[k].low}))}));
       const graph=el('div');graph.innerHTML=renderPlot(plot,curves);result.append(graph);
       if(pair.runs.length){
        const table=el('table'),head=table.createTHead().insertRow(),body=table.createTBody();
        for(const label of ['起點','終點','點數','最大超限 X','差值','下限','上限','超出量'])head.append(el('th',label));
        for(const v of pair.runs.slice(0,50)){
         const row=body.insertRow();for(const cell of [v.start,v.end,v.count,v.peakX,v.peak,v.low,v.high,v.excess])row.insertCell().textContent=String(cell);
        }
        result.append(table);
        if(pair.runs.length>50)result.append(el('p','顯示前 50 段，CSV 含完整逐點超限標記。'));
       }
      });return;
     }
     const q=worksheetDifference(t,b,Number(ax.value),Number(ay.value),Number(bx.value),Number(by.value),mode.value==='linear'?'linear':'exact');
     result.append(el('p','原值 '+q.exact+'、內插 '+q.interpolated+'、缺值 '+q.missing+'，最大絕對差 '+q.maxAbs.toPrecision(8)+' @ '+q.peakX));
     if(exportCsv){
      download(new Blob(['\ufeff',worksheetCsv(q)],{type:'text/csv;charset=utf-8'}),'difference-'+f.id.slice(0,8)+'-'+(s.sheet+1)+'-'+source.value.slice(0,8)+'-'+(sheet.selectedIndex+1)+'.csv');return;
     }
     const curve=(j:number):Curve=>({id:'compare-'+j,name:q.columns[j],color:['','#315d89','#b4493c','#27866a'][j],xLabel:q.columns[0],yLabel:q.columns[j],points:q.rows.map(r=>({x:r[0]!,y:r[j]??NaN}))});
     for(const j of [1,3]){
      const graph=el('div'),plot={id:'comparison-'+j,title:j===1?'共同範圍':'差值 A−B',kind:'xy' as const,grid:'z' as const,traces:[],markers:[]};
      graph.innerHTML=renderPlot(plot,j===1?[curve(1),curve(2)]:[curve(3)]);result.append(graph);
     }
    }catch(e){result.append(el('p',String(e)));}};
    panel.append(el('summary','跨工作表差值比對'),el('p','以目前工作表為 A，只保留共同範圍內的 A 頻點。請確認 X、Y 單位分別一致，缺值不跨接。'),
     named('差值 A X',ax),named('差值 A Y',ay),named('差值 B 來源',source),named('差值 B 工作表',sheet),named('差值 B X',bx),named('差值 B Y',by),named('差值對齊方式',mode),
     el('p','多選 Y 欄時依欄位順序配對，最多 8 組。請輸入共用絕對容差；單組留白可看原始疊圖。'),tol,el('p','分頻段容差選填。每行填入配對編號、起點、終點、下限、上限，以英文逗號分隔。含兩端，範圍外沿用共用容差。'),spec,button('下載超限區段 CSV',()=>run(true,true)),button('預覽跨表差值',()=>run(false)),button('下載跨表差值 CSV',()=>run(true)),result);
    section.append(panel);
   }
   const arithmetic=el('details');arithmetic.append(el('summary','不同 X 網格的曲線運算'));
   const ax=col('曲線 A X'),ay=col('曲線 A Y'),bx=col('曲線 B X'),by=col('曲線 B Y');ay.selectedIndex=Math.min(1,t.columns.length-1);bx.selectedIndex=Math.min(2,t.columns.length-1);by.selectedIndex=Math.min(3,t.columns.length-1);
   const arOp=el('select'),arGrid=el('select');for(const [v,label] of [['add','A + B'],['sub','A − B'],['mul','A × B'],['div','A ÷ B']]){const o=el('option',label);o.value=v;arOp.append(o);}for(const [v,label] of [['exact','精確 X 比對'],['linear','區間內線性插值']]){const o=el('option',label);o.value=v;arGrid.append(o);}const arStatus=el('p'),arPlot=el('div'),arArgs=():CurveFormula=>({ax:Number(ax.value),ay:Number(ay.value),bx:Number(bx.value),by:Number(by.value),op:arOp.value as WorksheetOp,grid:arGrid.value as CurveFormula['grid']});const clearAr=()=>{arStatus.textContent='';arPlot.replaceChildren();};for(const c of [ax,ay,bx,by,arOp,arGrid])c.onchange=clearAr;
   const arPreview=button('預覽運算',()=>{clearAr();try{const q=combineWorksheetCurves(t,arArgs()),p={id:'curve-arithmetic',title:q.columns[3],kind:'xy' as const,grid:'z' as const,traces:[],markers:[]},c:Curve={id:'result',name:q.columns[3],color:'#315d89',xLabel:q.columns[0],yLabel:q.columns[3],points:q.rows.map(r=>({x:r[0]!,y:r[3]??NaN}))};arPlot.innerHTML=renderPlot(p,[c]);arStatus.textContent='精確比對 '+q.exact+' 點；插值 '+q.interpolated+' 點；無效結果 '+q.missing+' / '+q.rows.length+' 點。';}catch(e){arStatus.textContent=String(e);}});arithmetic.append(el('p','在 A 原始 X 網格計算，預設精確比對；可明示選擇線性插值。不可外推、跨越缺值或除以零。請先確認兩曲線 X 單位一致。'),el('label','A X'),ax,el('label','A Y'),ay,el('label','B X'),bx,el('label','B Y'),by,arOp,arGrid,arPreview,button('建立曲線運算工作表',()=>this.actions.combineCurves(f.id,s.sheet,arArgs())),arStatus,arPlot);section.append(arithmetic);
   const fit=el('details');fit.append(el('summary','多項式擬合（最小平方法）'));
   const fx=col('擬合 X 欄'),fy=col('擬合 Y 欄');fy.selectedIndex=Math.min(1,t.columns.length-1);
   const degree=el('select');degree.setAttribute('aria-label','多項式階數');for(const [v,label] of [['1','一次（線性）'],['2','二次']]){const opt=el('option',label);opt.value=v;degree.append(opt);}const fitButton=button('擬合並建立結果工作表',()=>this.actions.fitWorksheet(f.id,s.sheet,Number(fx.value),Number(fy.value),degree.value==='2'?2:1));
   const fitStatus=el('p'),fitChart=el('div'),residualChart=el('div'),fitStatistics=el('div');
   const previewFit=button('預覽擬合及殘差',()=>{try{const x=Number(fx.value),y=Number(fy.value),quadratic=degree.value==='2'?fitQuadraticWorksheet(t,x,y):undefined,q=quadratic??fitLinearWorksheet(t,x,y),n=t.columns.length;
    const valid=q.rows.filter(r=>r[n]!=null&&r[n+1]!=null),base={xLabel:t.columns[x],yLabel:t.columns[y]};
    const observed:Curve={...base,id:'observed',name:'原始數據',color:'#315d89',display:'points',symbol:'circle',points:valid.map(r=>({x:r[x]!,y:r[y]!}))};
    const predicted:Curve={...base,id:'fit',name:degree.value==='2'?'二次擬合':'線性擬合',color:'#b45309',points:valid.map(r=>({x:r[x]!,y:r[n]!})).sort((a,b)=>a.x-b.x)};
    const residual:Curve={xLabel:t.columns[x],yLabel:'Residual',id:'residual',name:'殘差',color:'#16835d',display:'points',symbol:'circle',points:valid.map(r=>({x:r[x]!,y:r[n+1]!}))};
    const plot=(id:string,title:string):Plot=>({id,title,kind:'xy',grid:'z',traces:[],markers:[]});
    fitChart.innerHTML=renderPlot(plot('worksheet-fit','原始數據與多項式擬合'),[observed,predicted]);residualChart.innerHTML=renderPlot(plot('worksheet-residual','擬合殘差'),[residual]);
    const stats=el('table'),head=stats.createTHead().insertRow();for(const title of ['參數','估計值','標準誤'])head.append(el('th',title));const body=stats.createTBody(),fmt=(v:number|null)=>v===null?'—':v.toPrecision(9);
    for(const [name,value,se] of ([['截距 a',q.intercept,q.interceptSE],['一次係數 b',q.slope,q.slopeSE],...(quadratic?[['二次係數 c',quadratic.curvature,quadratic.curvatureSE]]:[])] as [string,number,number|null][])){const row=body.insertRow();for(const v of [name,fmt(value),fmt(se)])row.insertCell().textContent=v;}
    const an=el('table'),ah=an.createTHead().insertRow();for(const label of ['變異來源','自由度','平方和','均方','F'])ah.append(el('th',label));const ab=an.createTBody(),v=q.anova;
    for(const [label,df,ss,ms,F] of [['迴歸',v.dfRegression,v.ssRegression,v.ssRegression/v.dfRegression,v.fStatistic],['殘差',v.dfResidual,v.ssResidual,v.mse,null],['總和',v.dfTotal,v.ssTotal,null,null]] as const){const row=ab.insertRow();for(const cell of [label,String(df),fmt(ss),fmt(ms),fmt(F)])row.insertCell().textContent=cell;}
    fitStatistics.replaceChildren(stats,an,el('small','標準誤與 F 統計量採一般最小平方法假設；請自行檢查殘差獨立性與等變異性。'));
    fitStatus.textContent='a = '+q.intercept.toPrecision(8)+'；b = '+q.slope.toPrecision(8)+(quadratic?'；c = '+quadratic.curvature.toPrecision(8):'')+'；R² = '+(q.rSquared?.toPrecision(8)??'未定義')+'；殘差 SD = '+(q.residualSD?.toPrecision(8)??'未定義')+'；有效 '+q.count+' 筆。';
   }catch(e){fitChart.replaceChildren();residualChart.replaceChildren();fitStatistics.replaceChildren();fitStatus.textContent=String(e);}});
   const fitReady=()=>{fitButton.disabled=previewFit.disabled=fx.value===fy.value;fitChart.replaceChildren();residualChart.replaceChildren();fitStatistics.replaceChildren();fitStatus.textContent='';};fx.onchange=fy.onchange=degree.onchange=fitReady;fitReady();
   const fitFields=el('div');fitFields.className='tool-row';fitFields.append('X',fx,'Y',fy,'階數',degree,previewFit,fitButton);fit.append(fitFields,el('p','模型 y = a + bx 或 y = a + bx + cx²；只使用有效的 X/Y 成對數據。輸出原始資料、擬合值與殘差，不外推。'),fitStatus,fitStatistics,fitChart,residualChart);section.append(fit);
   const nonlinear=el('details');nonlinear.append(el('summary','非線性飽和指數擬合'));
   const nx=col('非線性擬合 X 欄'),ny=col('非線性擬合 Y 欄');ny.selectedIndex=Math.min(1,t.columns.length-1);
   const low=el('input'),high=el('input');for(const [q,label] of [[low,'速率下限'],[high,'速率上限']] as const){q.type='number';q.step='any';q.setAttribute('aria-label',label);}
   const observedX=t.rows.reduce((m,r)=>{const a=r[Number(nx.value)];return a!=null&&Number.isFinite(a)?Math.max(m,a):m;},0);
   low.value=String(observedX>0?1e-4/observedX:1e-6);high.value=String(observedX>0?20/observedX:1);
   const ns=el('p'),nc=el('div'),nr=el('div'),nStats=el('div'),clear=()=>{ns.textContent='';nc.replaceChildren();nr.replaceChildren();nStats.replaceChildren();};
   const preview=button('預覽非線性擬合',()=>{clear();try{const x=Number(nx.value),y=Number(ny.value),q=fitSaturationWorksheet(t,x,y,low.valueAsNumber,high.valueAsNumber),n=t.columns.length,valid=q.rows.filter(r=>r[n]!=null&&r[n+1]!=null),base={xLabel:t.columns[x],yLabel:t.columns[y]};
   const obs:Curve={...base,id:'observed',name:'原始數據',color:'#315d89',display:'points',symbol:'circle',points:valid.map(r=>({x:r[x]!,y:r[y]!}))};
   const pred:Curve={...base,id:'model',name:'飽和指數模型',color:'#b45309',points:valid.map(r=>({x:r[x]!,y:r[n]!})).sort((a,b)=>a.x-b.x)};
   const res:Curve={xLabel:t.columns[x],yLabel:'Residual',id:'residual',name:'殘差',color:'#16835d',display:'points',symbol:'circle',points:valid.map(r=>({x:r[x]!,y:r[n+1]!}))};
   const plot=(id:string,title:string):Plot=>({id,title,kind:'xy',grid:'z',traces:[],markers:[]});
   nc.innerHTML=renderPlot(plot('saturation-fit','飽和指數擬合'),[obs,pred]);nr.innerHTML=renderPlot(plot('saturation-residual','非線性殘差'),[res]);
   const stats=el('table'),header=stats.createTHead().insertRow();for(const title of ['參數','估計值','標準誤'])header.append(el('th',title));const body=stats.createTBody();for(const [label,value,se] of [['A',q.amplitude,q.amplitudeSE],['k',q.rate,q.rateSE]] as const){const row=body.insertRow();for(const cell of [label,value.toPrecision(10),se===null?'未定義':se.toPrecision(9)])row.insertCell().textContent=cell;}
   nStats.replaceChildren(stats,el('small','局部線性化 Jacobian 標準誤；參數相關係數 '+(q.parameterCorrelation?.toPrecision(8)??'未定義')+'。假設殘差獨立、等變異；邊界或病態解不報標準誤。'));
   ns.textContent='A = '+q.amplitude.toPrecision(10)+'；k = '+q.rate.toPrecision(10)+'；SSE = '+q.sse.toPrecision(9)+'；殘差 SD = '+(q.residualSD?.toPrecision(9)??'—')+'；有效 '+q.count+' 筆。'+(q.boundary?'速率落在搜尋邊界附近，請檢查界限與模型。':'有限範圍內的候選解，非全域最佳化證明。');
   }catch(e){ns.textContent=String(e);}});
   const create=button('建立非線性結果工作表',()=>this.actions.fitSaturation(f.id,s.sheet,Number(nx.value),Number(ny.value),low.valueAsNumber,high.valueAsNumber));
   nx.onchange=ny.onchange=low.oninput=high.oninput=clear;
   nonlinear.append(el('p','模型 y = A(1 − exp(−kx))；X ≥ 0、k > 0。最小化原始 Y 空間殘差平方和，不以對數轉換改變權重。請依 X 的單位設定速率搜尋界限。'),nx,ny,el('label','k 下限'),low,el('label','k 上限'),high,preview,create,ns,nStats,nc,nr);section.append(nonlinear);
   const fft=el('details');fft.append(el('summary','FFT 頻譜分析'));
   const sx=col('FFT X 欄'),sy=col('FFT Y 欄');sy.multiple=true;sy.size=Math.min(5,t.columns.length);sy.selectedIndex=Math.min(1,t.columns.length-1);
   const window=el('select');window.setAttribute('aria-label','FFT 視窗函數');for(const [v,label] of [['rectangular','矩形窗'],['hann','Hann 窗']]){const opt=el('option',label);opt.value=v;window.append(opt);}
   const demean=el('input');demean.type='checkbox';const dLabel=el('label');dLabel.append(demean,'扣除平均值');
   const metric=el('select');metric.setAttribute('aria-label','FFT 頻譜顯示');for(const [v,label] of [['3','單邊峰值振幅'],['5','功率頻譜密度 PSD'],['1','DFT 實部'],['2','DFT 虛部'],['4','相位']]){const opt=el('option',label);opt.value=v;metric.append(opt);}
   const fftStatus=el('p'),fftChart=el('div'),fftClear=()=>{fftStatus.textContent='';fftChart.replaceChildren();};
   const args=()=>({x:Number(sx.value),ys:Array.from(sy.selectedOptions,o=>Number(o.value)),window:window.value as SpectrumWindow,demean:demean.checked});
   const fftPreview=button('預覽 FFT 頻譜',()=>{fftClear();try{const a=args(),q=worksheetSpectrumMany(t,a.x,a.ys,a.window,a.demean);
    const k=Number(metric.value),label=metric.selectedOptions[0].textContent??'FFT',p:Plot={id:'worksheet-fft',title:label,kind:'xy',grid:'z',traces:[],markers:[]};
    const colors=['#315d89','#b4493c','#27866a','#8055a6','#ad7b24','#36889d','#914d6d','#52606d'];
    const curves:Curve[]=q.channelColumns.map((_,i)=>({id:'fft-'+i,name:q.columns[5*i+k],color:colors[i],xLabel:q.columns[0],yLabel:q.channelColumns.length===1?q.columns[k]:label+'（各欄原始單位）',points:q.rows.map(r=>({x:r[0]!,y:r[5*i+k]!}))}));
    fftChart.innerHTML=renderPlot(p,curves);fftStatus.textContent=q.channelColumns.length+' 欄；'+q.count+' 點；取樣間距 '+q.spacing.toPrecision(8)+'；頻率間距 '+q.resolution.toPrecision(8)+'（每 X 單位）；相干增益 '+q.coherentGain.toPrecision(6)+'；等效雜訊頻寬 '+q.enbw.toPrecision(6)+'（每 X 單位）。';
   }catch(e){fftStatus.textContent=String(e);}});
   const fftCreate=button('建立 FFT 頻譜工作表',()=>{const a=args();this.actions.spectrum(f.id,s.sheet,a.x,a.ys,a.window,a.demean);});
   sx.onchange=sy.onchange=window.onchange=demean.onchange=metric.onchange=fftClear;
   fft.append(el('p','選取 1–8 個 Y 欄共用 X；X 必須等間距、嚴格遞增；所有 X/Y 必須有效。不插值、不補零、不移除資料列。頻率單位為 X 單位的倒數（X 為秒時才是 Hz）。輸出未正規化複數 DFT、單邊峰值振幅、相位與 periodogram PSD；相位以首筆樣本為基準。PSD 使用視窗平方和正規化，非振幅平方。'),sx,sy,window,metric,dLabel,fftPreview,fftCreate,fftStatus,fftChart);section.append(fft);
   const welch=el('details');welch.append(el('summary','Welch 平均功率頻譜'));
   const wx=col('Welch X 欄'),wy=col('Welch Y 欄');wy.multiple=true;wy.size=Math.min(5,t.columns.length);wy.selectedIndex=Math.min(1,t.columns.length-1);
   const ww=el('select');ww.setAttribute('aria-label','Welch 視窗');for(const [v,label] of [['hann','Hann 窗'],['rectangular','矩形窗']]){const opt=el('option',label);opt.value=v;ww.append(opt);}
   const wm=el('select');wm.setAttribute('aria-label','Welch 平均方式');for(const [v,label] of [['mean','算術平均'],['median','中位數（偏差修正）']]){const opt=el('option',label);opt.value=v;wm.append(opt);}
   const wl=el('input'),wo=el('input');for(const [q,label] of [[wl,'Welch 區段樣本數'],[wo,'Welch 重疊樣本數']] as const){q.type='number';q.step='1';q.setAttribute('aria-label',label);}wl.value=String(Math.min(256,t.rows.length));wo.value=String(Math.floor(Number(wl.value)/2));
   const wd=el('input');wd.type='checkbox';wd.checked=true;const wdl=el('label');wdl.append(wd,'每區段扣除平均值');
   const ws=el('p'),wc=el('div'),clearW=()=>{ws.textContent='';wc.replaceChildren();};
   const wa=()=>({x:Number(wx.value),ys:Array.from(wy.selectedOptions,o=>Number(o.value)),window:ww.value as SpectrumWindow,demean:wd.checked,length:wl.valueAsNumber,overlap:wo.valueAsNumber,average:wm.value as WelchAverage});
   const wp=button('預覽 Welch PSD',()=>{clearW();try{const a=wa(),q=worksheetWelchMany(t,a.x,a.ys,a.window,a.demean,a.length,a.overlap,a.average),p:Plot={id:'worksheet-welch',title:'Welch 平均功率頻譜密度',kind:'xy',grid:'z',traces:[],markers:[]};const colors=['#315d89','#b4493c','#27866a','#8055a6','#ad7b24','#36889d','#914d6d','#52606d'];const curves:Curve[]=q.channelColumns.map((_,i)=>({id:'welch-'+i,name:q.columns[i+1],color:colors[i],xLabel:q.columns[0],yLabel:q.channelColumns.length===1?q.columns[1]:'PSD（各欄原始單位）',points:q.rows.map(r=>({x:r[0],y:r[i+1]}))}));wc.innerHTML=renderPlot(p,curves);ws.textContent=q.channelColumns.length+' 欄；'+(q.average==='median'?'中位數；偏差修正係數 '+q.medianBias.toPrecision(8)+'；':'算術平均；')+q.segments+' 個完整區段；尾端未使用 '+q.unusedTail+' 筆；頻率間距 '+q.resolution.toPrecision(8)+'；ENBW '+q.enbw.toPrecision(8)+'。';}catch(e){ws.textContent=String(e);}});
   const wcreate=button('建立 Welch PSD 工作表',()=>{const a=wa();this.actions.welch(f.id,s.sheet,a.x,a.ys,a.window,a.demean,a.length,a.overlap,a.average);});
   wx.onchange=wy.onchange=ww.onchange=wm.onchange=wd.onchange=wl.oninput=wo.oninput=clearW;welch.append(el('p','完整等間距資料；固定長度區段、指定重疊、單邊 PSD 算術平均或偏差修正中位數。可選 1–8 欄共同預覽與輸出；不同量綱的 PSD 不可直接比較。未滿區段的尾端明確列出，不補零。'),wx,wy,ww,wm,el('label','區段樣本數'),wl,el('label','重疊樣本數'),wo,wdl,wp,wcreate,ws,wc);section.append(welch);
   const cross=el('details');cross.append(el('summary','互功率頻譜／相干性'));
   const cx=col('互頻譜 X 欄'),ca=col('互頻譜訊號 A'),cb=col('互頻譜訊號 B');ca.selectedIndex=Math.min(1,t.columns.length-1);cb.selectedIndex=Math.min(2,t.columns.length-1);
   const cw=el('select');cw.setAttribute('aria-label','互頻譜視窗');for(const [v,label] of [['hann','Hann 窗'],['rectangular','矩形窗']]){const opt=el('option',label);opt.value=v;cw.append(opt);}
   const cl=el('input'),co=el('input');for(const [q,label] of [[cl,'互頻譜區段樣本數'],[co,'互頻譜重疊樣本數']] as const){q.type='number';q.step='1';q.setAttribute('aria-label',label);}
   cl.value=String(Math.max(2,Math.min(256,Math.floor(t.rows.length/2))));co.value=String(Math.floor(Number(cl.value)/2));
   const cd=el('input');cd.type='checkbox';cd.checked=true;const cdl=el('label');cdl.append(cd,'每區段扣除平均值');
   const cm=el('select');cm.setAttribute('aria-label','互頻譜預覽指標');for(const [v,label] of [['5','幅值平方相干性'],['6','互頻譜相位'],['3','互頻譜實部'],['4','互頻譜虛部'],['1','兩訊號 PSD']]){const opt=el('option',label);opt.value=v;cm.append(opt);}
   const cs=el('p'),cc=el('div'),clearC=()=>{cs.textContent='';cc.replaceChildren();},crossArgs=()=>({x:Number(cx.value),a:Number(ca.value),b:Number(cb.value),window:cw.value as SpectrumWindow,demean:cd.checked,length:cl.valueAsNumber,overlap:co.valueAsNumber});
   const previewCross=button('預覽互頻譜',()=>{clearC();try{const a=crossArgs(),q=worksheetCrossSpectrum(t,a.x,a.a,a.b,a.window,a.demean,a.length,a.overlap),metric=Number(cm.value),p:Plot={id:'worksheet-cross-spectrum',title:'互功率頻譜與相干性',kind:'xy',grid:'z',traces:[],markers:[]};
    const keys=metric===1?[1,2]:[metric],curves:Curve[]=keys.map((k,i)=>({id:'cross-'+k,name:q.columns[k],color:i?'#b4493c':'#315d89',xLabel:q.columns[0],yLabel:metric===1?'PSD（各欄原始單位）':q.columns[k],points:q.rows.map(r=>({x:r[0]!,y:r[k]??NaN}))}));cc.innerHTML=renderPlot(p,curves);cs.textContent=q.segments+' 完整區段；未使用尾端 '+q.unusedTail+' 筆；無定義相干性 '+q.missing+'/'+q.rows.length+'；頻率間距 '+q.resolution.toPrecision(8)+'。';}catch(e){cs.textContent=String(e);}});
   const createCross=button('建立互頻譜工作表',()=>{const a=crossArgs();this.actions.crossSpectrum(f.id,s.sheet,a.x,a.a,a.b,a.window,a.demean,a.length,a.overlap);});
   const tm=el('select');tm.setAttribute('aria-label','傳遞函數預覽指標');for(const [v,label] of [['4','H1/H2 幅度（dB）'],['5','H1/H2 相位（度）']]){const opt=el('option',label);opt.value=v;tm.append(opt);}
   const previewTransfer=button('預覽 H1/H2',()=>{clearC();try{const a=crossArgs(),q=worksheetTransferEstimate(t,a.x,a.a,a.b,a.window,a.demean,a.length,a.overlap),metric=Number(tm.value),p:Plot={id:'worksheet-transfer-spectrum',title:'H1/H2 傳遞函數估計',kind:'xy',grid:'z',traces:[],markers:[]};
    const curves:Curve[]=[metric,metric+4].map((k,i)=>({id:'transfer-'+k,name:q.columns[k],color:i?'#b4493c':'#315d89',xLabel:q.columns[0],yLabel:metric===4?'幅度（dB，相對 1 B/A）':'相位（度）',points:q.rows.map(r=>({x:r[0]!,y:r[k]??NaN}))}));cc.innerHTML=renderPlot(p,curves);cs.textContent=q.segments+' 完整區段；H1/H2 至少一項無定義 '+q.missing+'/'+q.rows.length+'；請同步檢查相干性。';}catch(e){cs.textContent=String(e);}});
   const createTransfer=button('建立 H1/H2 工作表',()=>{const a=crossArgs();this.actions.transferSpectrum(f.id,s.sheet,a.x,a.a,a.b,a.window,a.demean,a.length,a.overlap);});
   cx.onchange=ca.onchange=cb.onchange=cw.onchange=cm.onchange=tm.onchange=cd.onchange=cl.oninput=co.oninput=clearC;
   cross.append(el('p','同一等間距 X 的兩欄訊號，以 Welch 算術平均計算 conj(A) × B、兩欄 PSD 和幅值平方相干性。至少兩個完整區段；零功率相干性留白。只有 X 為秒才是 Hz；相干性不是因果或物理校正資格。'),cx,ca,cb,cw,el('label','區段樣本數'),cl,el('label','重疊樣本數'),co,cdl,cm,previewCross,createCross,el('p','H1/H2 須以 A 為輸入、B 為輸出；比值單位 B/A。低相干性或非時間序列不能視為實際物理傳遞函數；零幅度的 dB／相位及零分母留白。'),tm,previewTransfer,createTransfer,cs,cc);section.append(cross);
   const corr=el('details');corr.append(el('summary','互相關／延遲分析'));
   const rx=col('互相關 X 欄'),ra=col('互相關訊號 A'),rb=col('互相關訊號 B');ra.selectedIndex=Math.min(1,t.columns.length-1);rb.selectedIndex=Math.min(2,t.columns.length-1);
   const rl=el('input');rl.type='number';rl.min='0';rl.max=String(t.rows.length-1);rl.step='1';rl.value=String(Math.min(64,t.rows.length-1));rl.setAttribute('aria-label','最大延遲樣本數');
   const rd=el('input');rd.type='checkbox';rd.checked=true;const rdl=el('label');rdl.append(rd,'扣除全序列平均值');
   const rm=el('select');rm.setAttribute('aria-label','互相關預覽指標');for(const [v,label] of [['4','能量正規化互相關'],['3','互相關總和']]){const o=el('option',label);o.value=v;rm.append(o);}
   const rs=el('p'),rc=el('div'),clearR=()=>{rs.textContent='';rc.replaceChildren();},argsR=()=>({x:Number(rx.value),a:Number(ra.value),b:Number(rb.value),demean:rd.checked,maxLag:rl.valueAsNumber});
   const previewR=button('預覽互相關',()=>{clearR();try{const a=argsR(),q=worksheetCrossCorrelation(t,a.x,a.a,a.b,a.demean,a.maxLag),metric=Number(rm.value),p:Plot={id:'worksheet-correlation',title:'互相關／延遲分析',kind:'xy',grid:'z',traces:[],markers:[]};
    const curve:Curve={id:'correlation',name:q.columns[metric],color:'#315d89',xLabel:q.columns[1],yLabel:q.columns[metric],points:q.rows.map(r=>({x:r[1]!,y:r[metric]??NaN}))};rc.innerHTML=renderPlot(p,[curve]);const valid=q.rows.filter(r=>r[4]!==null),peak=valid.reduce<(number|null)[]|null>((best,r)=>best===null||Math.abs(r[4]!)>Math.abs(best[4]!)?r:best,null);rs.textContent=q.rows.length+' 個延遲點；'+(peak?'最大絕對正規化相關位於 '+peak[0]+' 樣本，相關值 '+peak[4]!.toPrecision(7)+'；重疊 '+peak[2]+' 筆。':'正規化無定義。');}catch(e){rs.textContent=String(e);}});
   const createR=button('建立互相關工作表',()=>{const a=argsR();this.actions.correlation(f.id,s.sheet,a.x,a.a,a.b,a.demean,a.maxLag);});
   rx.onchange=ra.onchange=rb.onchange=rd.onchange=rm.onchange=rl.oninput=clearR;
   corr.append(el('p','等間距 X；線性互相關 A[i] × B[i+k]，正延遲表示 B 較晚（僅時間序列）。以全序列能量正規化，不是每個延遲的 Pearson 相關；零能量留白。'),rx,ra,rb,el('label','最大延遲樣本數'),rl,rdl,rm,previewR,createR,rs,rc);section.append(corr);
   const peaks=el('details');peaks.append(el('summary','峰值分析'));
   const px=col('峰值 X 欄'),py=col('峰值 Y 欄');py.multiple=true;py.size=Math.min(5,t.columns.length);py.selectedIndex=Math.min(1,t.columns.length-1);
   const prominence=el('input');prominence.type='number';prominence.min='0';prominence.step='any';prominence.value='0';prominence.setAttribute('aria-label','最小突出度');
   const peakResult=el('div'),clearPeaks=()=>peakResult.replaceChildren();
   const peakYs=()=>Array.from(py.selectedOptions,o=>Number(o.value));
   const runPeaks=button('分析峰值',()=>{clearPeaks();try{const q=worksheetPeaksMany(t,Number(px.value),peakYs(),prominence.valueAsNumber);
    peakResult.append(el('p',q.channels.length+' 欄；合計 '+q.totalPeaks+' 個峰值。各欄獨立排序，峰寬為原始 X 單位的半突出度寬度，不一定等於半高全寬。'));
    for(const c of q.channels){const table=el('table'),head=table.createTHead().insertRow();for(const name of c.result.columns)head.append(el('th',name));const body=table.createTBody();for(const r of c.result.rows.slice(0,200)){const row=body.insertRow();for(const v of r)row.insertCell().textContent=v.toPrecision(9);}peakResult.append(el('p',c.name+'（欄 '+(c.column+1)+'）：'+c.result.rows.length+' 個峰值，最多預覽 200 筆。'),table);}
   }catch(e){peakResult.append(el('p',String(e)));}});
   px.onchange=py.onchange=prominence.oninput=clearPeaks;peaks.append(el('p','選取 1–8 個 Y 欄，共用遞增 X。輸出各欄峰值依 X 排序；不同欄的同一列只表示相同峰值順位，並非相同頻率。'),px,py,el('label','最小突出度'),prominence,runPeaks,button('建立峰值結果工作表',()=>this.actions.peaks(f.id,s.sheet,Number(px.value),peakYs(),prominence.valueAsNumber)),peakResult);section.append(peaks);
   const smoothing=el('details');smoothing.append(el('summary','局部二次平滑與微分'));
   const smoothX=col('平滑 X 欄'),smoothY=col('平滑 Y 欄');smoothY.multiple=true;smoothY.size=Math.min(5,t.columns.length);smoothY.selectedIndex=Math.min(1,t.columns.length-1);
   const sw=el('input');sw.type='number';sw.min='5';sw.max='101';sw.step='2';sw.value='5';sw.setAttribute('aria-label','平滑視窗點數');
   const ss=el('div'),smoothYs=()=>Array.from(smoothY.selectedOptions,o=>Number(o.value));const previewSmooth=button('預覽平滑',()=>{ss.replaceChildren();try{
    const q=worksheetSmoothMany(t,Number(smoothX.value),smoothYs(),sw.valueAsNumber),table=el('table');const h=table.createTHead().insertRow();for(const name of q.columns)h.append(el('th',name));const body=table.createTBody();for(const r of q.rows.slice(0,20)){const row=body.insertRow();for(const v of r)row.insertCell().textContent=v.toPrecision(8);}
    const colors=['#315d89','#b4493c','#27866a','#8055a6','#ad7b24','#36889d','#914d6d','#52606d'];
    const plot=(id:string,title:string)=>({id,title,kind:'xy' as const,grid:'z' as const,traces:[],markers:[]});
    const curves=(metric:number,label:string)=>q.channelColumns.map((_,i):Curve=>{const k=5*i+metric;return {id:'smooth-'+k,name:q.columns[k],color:colors[i],xLabel:q.columns[0],yLabel:q.channelColumns.length===1?q.columns[k]:label+'（各欄原始單位）',points:q.rows.map(r=>({x:r[0],y:r[k]}))};});
    const plots=el('div');plots.innerHTML=renderPlot(plot('smooth-raw','原始量測'),curves(1,'原始 Y'))+renderPlot(plot('smooth-fit','局部二次平滑'),curves(2,'平滑 Y'))+renderPlot(plot('smooth-residual','平滑殘差'),curves(3,'殘差'))+renderPlot(plot('smooth-first','一階微分'),curves(4,'ΔY/ΔX'))+renderPlot(plot('smooth-second','二階微分'),curves(5,'Δ²Y/ΔX²'));
    ss.append(el('p',q.channelColumns.length+' 欄，完整 '+q.rows.length+' 筆；圖表使用所有資料，表格預覽前 20 筆。'),plots,table);
   }catch(e){ss.append(el('p',String(e)));}});smoothX.onchange=smoothY.onchange=sw.oninput=()=>ss.replaceChildren();smoothing.append(el('p','選取 1–8 欄 Y，同一 X 視窗共享二次最小平方分解。輸出原始值、平滑、殘差、一階及二階微分（依 X 原始單位）。邊界移動視窗，不補值；可使用不等距 X。'),smoothX,smoothY,sw,previewSmooth,button('建立平滑及微分工作表',()=>this.actions.smooth(f.id,s.sheet,Number(smoothX.value),smoothYs(),sw.valueAsNumber)),ss);section.append(smoothing);


   const integration=el('details');integration.append(el('summary','多欄累積積分'));
   const ix=col('積分 X 欄'),iy=col('積分 Y 欄');iy.multiple=true;iy.size=Math.min(5,t.columns.length);iy.selectedIndex=Math.min(1,t.columns.length-1);
   const ilo=el('input'),ihi=el('input');for(const q of [ilo,ihi]){q.type='number';q.step='any';}ilo.setAttribute('aria-label','積分起點');ihi.setAttribute('aria-label','積分終點');
   const result=el('div'),channels=()=>Array.from(iy.selectedOptions,o=>Number(o.value));
   const range=()=>{ilo.value=String(t.rows[0]?.[Number(ix.value)]??'');ihi.value=String(t.rows[t.rows.length-1]?.[Number(ix.value)]??'');result.replaceChildren();};range();
   ix.onchange=range;iy.onchange=ilo.oninput=ihi.oninput=()=>result.replaceChildren();
   integration.append(el('p','保留原始 X 單位與頻點，僅積分選定範圍內相鄰有效值。缺值分段、每段歸零，不跨越空白，不推測時間或功率。'),ix,iy,ilo,ihi,button('預覽累積積分',()=>{result.replaceChildren();try{
    const q=worksheetIntegralMany(t,Number(ix.value),channels(),ilo.valueAsNumber,ihi.valueAsNumber);
    result.append(el('p',q.channelColumns.length+' 欄；'+q.rows.length+' 筆原始頻點；實際範圍 '+q.actualRange.join('–')));
    for(let j=0;j<q.channelColumns.length;j++){const k=1+3*j;result.append(el('p',q.columns[k]+'：'+q.segments[j]+' 段，有效覆蓋 '+(q.coverage[j]*100).toFixed(2)+'%'));
     const plot={id:'integral-'+j,title:q.columns[k+1],kind:'xy' as const,grid:'z' as const,traces:[],markers:[]};
     const curves:Curve[]=[{id:'integral-'+j,name:q.columns[k+1],color:'#315d89',xLabel:q.columns[0],yLabel:q.columns[k+1],points:q.rows.map(r=>({x:r[0]!,y:r[k+1]??NaN}))}];
     const g=el('div');g.innerHTML=renderPlot(plot,curves);result.append(g);
    }
   }catch(e){result.append(el('p',String(e)));}}),button('建立多欄累積積分工作表',()=>this.actions.integrate(f.id,s.sheet,Number(ix.value),channels(),ilo.valueAsNumber,ihi.valueAsNumber)),result);section.append(integration);

   {
   const baseline=el('details');baseline.append(el('summary','多欄基線校正／去趨勢'));
   const bx=col('基線 X 欄'),by=col('基線 Y 欄');by.multiple=true;by.size=Math.min(5,t.columns.length);by.selectedIndex=Math.min(1,t.columns.length-1);
   const degree=el('select');degree.setAttribute('aria-label','基線模型');degree.append(new Option('常數','0'),new Option('線性','1'));
   const bands=el('textarea');bands.setAttribute('aria-label','參考頻段（每行起點,終點）');bands.rows=3;
   const br=el('div'),bchannels=()=>Array.from(by.selectedOptions,o=>Number(o.value)),bdegree=()=>Number(degree.value) as 0|1;
   const parseBands=():BaselineBand[]=>bands.value.trim().split(/\n/).map(line=>{const p=line.split(',');if(p.length!==2||p.some(v=>!v.trim()||!Number.isFinite(Number(v))))throw Error('每行輸入起點,終點');return [Number(p[0]),Number(p[1])] as const;});
   const defaults=()=>{bands.value=String(t.rows[0]?.[Number(bx.value)]??'')+','+String(t.rows[t.rows.length-1]?.[Number(bx.value)]??'');br.replaceChildren();};defaults();
   bx.onchange=defaults;by.onchange=degree.onchange=bands.oninput=()=>br.replaceChildren();
   const runBaseline=button('預覽基線校正',()=>{br.replaceChildren();try{
    const q=worksheetBaselineMany(t,Number(bx.value),bchannels(),parseBands(),bdegree());
    br.append(el('p',q.channelColumns.length+' 欄；'+q.rows.length+' 筆原始頻點。區域 1=擬合參考、0=參考間內插、2=參考外推；模型非量測值。'));
    q.metrics.forEach((m,j)=>{const k=1+4*j; br.append(el('p',q.columns[k]+'：'+m.fitPoints+' 個參考點；RMS '+m.rms.toPrecision(6)+'；斜率 '+m.slope.toPrecision(6)+' / '+q.columns[0]));
     const plot={id:'baseline-'+j,title:q.columns[k],kind:'xy' as const,grid:'z' as const,traces:[],markers:[]};
     const curves:Curve[]=[0,1,2].map((offset):Curve=>({id:'baseline-'+j+'-'+offset,name:q.columns[k+offset],color:['#315d89','#b4493c','#27866a'][offset],xLabel:q.columns[0],yLabel:q.columns[k],points:q.rows.map(r=>({x:r[0]!,y:r[k+offset]??NaN}))}));
     const g=el('div');g.innerHTML=renderPlot(plot,curves);br.append(g);
    });
   }catch(e){br.append(el('p',String(e)));}});
   baseline.append(el('p','選取 1–8 欄 Y 與最多 8 段互不重疊參考 X，每行起點,終點。僅參考區內原始有效值參與最小平方擬合，缺值保留，外推標記。'),bx,by,degree,bands,runBaseline,button('建立多欄基線校正工作表',()=>{try{this.actions.baseline(f.id,s.sheet,Number(bx.value),bchannels(),parseBands(),bdegree());}catch(e){br.replaceChildren(el('p',String(e)));}}),br);section.append(baseline);
   }

   {
   const stats=el('details');stats.append(el('summary','多欄頻段加權統計'));
   const sx=col('頻段統計 X 欄'),sy=col('頻段統計 Y 欄');sy.multiple=true;sy.size=Math.min(5,t.columns.length);sy.selectedIndex=Math.min(1,t.columns.length-1);
   const bandInput=el('textarea');bandInput.setAttribute('aria-label','統計頻段（每行起點,終點）');bandInput.rows=3;
   const result=el('div'),channels=()=>Array.from(sy.selectedOptions,o=>Number(o.value));
   const parse=():BaselineBand[]=>bandInput.value.trim().split(/\n/).map(line=>{const a=line.split(',');if(a.length!==2||a.some(v=>!v.trim()||!Number.isFinite(Number(v))))throw Error('每行輸入起點,終點');return [Number(a[0]),Number(a[1])] as const;});
   const defaults=()=>{bandInput.value=String(t.rows[0]?.[Number(sx.value)]??'')+','+String(t.rows[t.rows.length-1]?.[Number(sx.value)]??'');result.replaceChildren();};defaults();sx.onchange=defaults;sy.onchange=bandInput.oninput=()=>result.replaceChildren();
   const preview=button('預覽頻段統計',()=>{result.replaceChildren();try{
    const q=worksheetBandStatsMany(t,Number(sx.value),channels(),parse()),table=el('table'),head=table.createTHead().insertRow();
    for(const name of ['起點','終點','Y 欄','最小值','最大值','加權平均','RMS','標準差','有效寬度','覆蓋率','有效線段'])head.append(el('th',name));
    const body=table.createTBody();q.rows.forEach(r=>q.channelColumns.forEach((y,j)=>{const row=body.insertRow(),k=2+8*j;for(const value of [r[0],r[1],t.columns[y],...r.slice(k,k+8)])row.insertCell().textContent=value==null?'—':typeof value==='number'?value.toPrecision(8):value;}));
    const wrap=el('div');wrap.className='source-table';wrap.append(table);result.append(el('p',q.channelColumns.length+' 欄；'+q.rows.length+' 頻段；覆蓋率不足只代表有效區段，非完整頻帶統計。'),wrap);
   }catch(e){result.append(el('p',String(e)));}});
   stats.append(el('p','最多 8 個 Y 欄、16 個原始 X 頻段。用相鄰原始有效點間的分段線性曲線加權；邊界在有效線段內插、缺值切斷、無外推。dB 欄為顯示量的統計，不代表線性功率；相位需先處理。'),sx,sy,bandInput,preview,button('建立多欄頻段統計工作表',()=>{try{this.actions.bandStats(f.id,s.sheet,Number(sx.value),channels(),parse());}catch(e){result.replaceChildren(el('p',String(e)));}}),result);section.append(stats);
   }

   {
    const panel=el('details'),sx=col('重採樣 X 欄'),sy=col('重採樣 Y 欄'),points=el('input');
    sy.multiple=true;sy.size=Math.min(5,t.columns.length);sy.selectedIndex=1;
    points.type='number';points.min='2';points.max='65536';points.value='201';points.setAttribute('aria-label','重採樣點數');
    const start=el('input'),end=el('input'),step=el('input'),flags=el('input'),preview=el('div');
    for(const v of [start,end,step]){v.type='number';v.step='any';}
    flags.type='checkbox';
    const label=(name:string,v:HTMLElement)=>{const l=el('label',name);l.append(v);return l;};
    const reset=()=>{start.value=String(t.rows[0]?.[Number(sx.value)]??'');end.value=String(t.rows[t.rows.length-1]?.[Number(sx.value)]??'');step.value='';points.disabled=false;preview.replaceChildren();};
    sx.onchange=reset;reset();
    panel.oninput=()=>{points.disabled=!!step.value;preview.replaceChildren();};
    const run=(create:boolean)=>{preview.replaceChildren();try{
     const x=Number(sx.value),ys=Array.from(sy.selectedOptions,o=>Number(o.value)),count=points.valueAsNumber;
     if(step.validity.badInput)throw Error('步進無效');
     const options:ResampleOptions={start:start.valueAsNumber,end:end.valueAsNumber,flags:flags.checked};
     if(step.value)options.step=step.valueAsNumber;
     if(create){this.actions.resample(f.id,s.sheet,x,ys,count,options);return;}
     const q=worksheetResampleMany(t,x,ys,count,options);
     preview.append(el('p',q.rows.length+' 點，實際步進 '+q.step.toPrecision(8)));
     q.stats.forEach((m,j)=>{
      const title=q.columns[j+1],id='resampled-'+j;
      preview.append(el('p',title+' 原值 '+m.original+'、內插 '+m.interpolated+'、缺值 '+m.missing));
      if(m.missing===q.rows.length)return;
      const plot={id,title,kind:'xy' as const,grid:'z' as const,traces:[],markers:[]};
      const curve:Curve={id,name:title,color:'#315d89',xLabel:q.columns[0],yLabel:title,points:q.rows.map(r=>({x:r[0]!,y:r[j+1]??NaN}))};
      const graph=el('div');graph.innerHTML=renderPlot(plot,[curve]);preview.append(graph);
     });
    }catch(e){preview.replaceChildren(el('p',String(e)));}};
    panel.append(el('summary','多欄等距重採樣'),el('p','依 X 線性內插，包含兩端。步進留白時依點數取樣，指定步進須整除範圍。缺值留空，無抗混疊濾波。'),
     label('X 欄',sx),label('Y 欄',sy),label('重採樣起點',start),label('重採樣終點',end),label('重採樣點數',points),label('重採樣步進',step),
     label('附加狀態欄（0 缺值、1 原值、2 內插）',flags),button('預覽重採樣',()=>run(false)),button('建立等距重採樣工作表',()=>run(true)),preview);
    section.append(panel);
   }
   const count=50,total=Math.max(1,Math.ceil(t.rows.length/count));this.worksheetPage=Math.min(this.worksheetPage,total-1);
   const pager=el('div');pager.className='tool-row';const info=el('span');const wrap=el('div');wrap.className='source-table';wrap.tabIndex=0;
   const table=el('table'),head=el('thead'),hr=el('tr');hr.append(el('th','列'));for(const name of t.columns)hr.append(el('th',name));head.append(hr);const body=el('tbody');table.append(head,body);wrap.append(table);
   const prior=button('上一頁',()=>{this.worksheetPage--;renderRows();}),next=button('下一頁',()=>{this.worksheetPage++;renderRows();});
   const renderRows=()=>{const start=this.worksheetPage*count;body.replaceChildren();for(const [i,row] of t.rows.slice(start,start+count).entries()){const tr=el('tr');tr.append(el('th',String(start+i+1)));for(let j=0;j<t.columns.length;j++){const v=row[j];tr.append(el('td',v==null||!Number.isFinite(v)?'—':String(v)));}body.append(tr);}info.textContent=(this.worksheetPage+1)+' / '+total+' 頁 · '+t.rows.length+' 列';prior.disabled=this.worksheetPage===0;next.disabled=this.worksheetPage>=total-1;};
   pager.append(prior,info,next);section.append(pager,wrap);renderRows();this.detail.append(section);return;
  }
  const preview=sourcePreview(s.data,s.sheet,...this.previewPorts);previewBox.append(el('p',`${preview.description} · 顯示前 ${preview.rows.length}/${preview.rowCount} 列、${preview.columns.length}/${preview.columnCount} 欄`));const wrap=el('div');wrap.className='source-table';wrap.tabIndex=0;wrap.setAttribute('aria-label','數據預覽，可水平捲動');const table=el('table'),head=el('thead'),hr=el('tr');for(const c of preview.columns){const th=el('th',c);th.scope='col';hr.append(th)}head.append(hr);const body=el('tbody');for(const r of preview.rows){const tr=el('tr');for(const v of r)tr.append(el('td',v===null||!Number.isFinite(v)?'—':String(v)));body.append(tr)}table.append(head,body);wrap.append(table);previewBox.append(wrap);
 }
}





