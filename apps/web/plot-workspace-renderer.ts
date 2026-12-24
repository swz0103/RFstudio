import {traceSelection} from "./selection-tools";
import {renderFigure} from '../../packages/chart/figure';
import {viewport} from '../../packages/chart/viewport';
import { styleLibraryPanel } from './style-library-controls';
import { polarAppearancePanel } from './polar-appearance-controls';
import { smithAppearancePanel } from './smith-appearance-controls';
import { curveSettings } from './curve-settings';
import { markerControls } from './marker-controls';
import type { PlotControlActions } from './plot-control-actions';
import { attachOriginInteraction, openFormatTarget } from './origin-interaction';
import { plotInspector, arrangeInspector } from './plot-inspector';
import { settingsPanel } from './settings-controls';
import { showChartFocus } from './chart-focus';
import { applyTile, tileControls, aspectControls } from './overview-layout';
import { visiblePlots, type PlotView, type OverviewColumns } from '../../packages/model/plot-view';
import { download, svgExport } from './browser-export';
import { appearancePanel } from './appearance-controls';
import { viewportControls } from './viewport-controls';
import { defaults } from '../../packages/chart/settings';
import type { PlotPatch } from '../../packages/app/plot-commands';
import { attachLegend } from './legend-controls';
import { renderPlot, type Plot, type Curve } from '../../packages/chart/multi';
import type { ParsedView } from '../../packages/model/dataset';
import type { Source } from '../../packages/model/source';
import type { DisplaySize } from '../../packages/model/plot-geometry';
import type { StyleLibrary } from '../../packages/model/style-library';
export interface PlotRenderModel {
    plots: readonly Plot[];
    sources: readonly Source[];
    plotView: PlotView;
    overviewColumns: OverviewColumns;
    styleLibrary: StyleLibrary;
    /** Box the chart has to fill on screen; absent keeps the published shape. */
    display?: DisplaySize;
}
export interface PlotRenderActions extends PlotControlActions {
    resolvePlot(plot: Plot): Curve[];
    lookupParsedSource(id: string): ParsedView | undefined;
    openPlot(id: string): void;
    addTrace(plot: Plot): void;
    duplicatePlot(id: string): void;
    available(): boolean;
    refresh(): void;
    exportPng(plot: Plot, curves: Curve[]): void;
    operationPanel(plot: Plot, curves: Curve[]): HTMLElement;
    /** Replaces the default pointer behaviour of a chart. */
    attach?(chart: HTMLElement, plot: Plot, curves: Curve[], display: DisplaySize | undefined): void;
}
/** Render detached snapshots. All engineering edits go through validated commands. */
const selectedCurves=new Map<string,string>();
const subhead=(text:string)=>{const h=document.createElement('p');h.className='insp-sub';h.textContent=text;return h};
export const COMPACT_CHART='(max-width:600px)';
export function renderPlotCards(model: PlotRenderModel, actions: PlotRenderActions): DocumentFragment {
    const { plots, sources, plotView, overviewColumns, styleLibrary } = model;
    const { resolvePlot, lookupParsedSource, option, btn, operationPanel } = actions;
    const plotActions: PlotControlActions = actions;
    const byId = new Map(sources.map(s => [s.id, s]));
    const fragment = document.createDocumentFragment();
    for (const p of visiblePlots(plots, plotView)) {
        const edit = (patch: PlotPatch) => actions.dispatch({ type: 'plot-edit', plotId: p.id, patch });
        const card = document.createElement('article');
        card.className = 'plot-card';
        applyTile(card, p.tile, plotView !== undefined);
        const heading = document.createElement('h3');
        heading.textContent = p.title;
        card.append(heading);
        if (plotView === undefined && overviewColumns > 1) {
            card.classList.add('overview-tile');
            const chart = document.createElement('div');
            chart.className = 'plot-canvas';
            chart.innerHTML = renderPlot(p, resolvePlot(p));
            card.append(chart, btn('專注檢視', () => showChartFocus(p, resolvePlot(p), plots.map(q => q.id))), btn('編輯圖表', () => actions.openPlot(p.id)));
            fragment.append(card);
            continue;
        }
        const toolbar = document.createElement('div');
        toolbar.className = 'plot-controls';
        const kind = document.createElement('select');
        kind.setAttribute('aria-label', '圖表類型');
        for (const [v, l] of [['xy', '直角座標圖'], ['smith', '史密斯圖'], ['polar', '極座標圖']])
            option(kind, v, l);
        kind.value = p.kind;
        kind.onchange = () => { if (!edit({ kind: kind.value as Plot['kind'] }))
            kind.value = p.kind; };
        const grid = document.createElement('select');
        grid.setAttribute('aria-label', '史密斯圖格線');
        for (const [v, l] of [['z', '阻抗 Z'], ['y', '導納 Y'], ['zy', 'Z＋Y']])
            option(grid, v, l);
        grid.value = p.grid;
        grid.hidden = p.kind !== 'smith';
        grid.onchange = () => { if (!edit({ grid: grid.value as Plot['grid'] }))
            grid.value = p.grid; };
        toolbar.append(kind, grid, btn('專注檢視', () => showChartFocus(p, resolvePlot(p), plots.map(q => q.id))), btn('加入曲線', () => actions.addTrace(p)), btn('複製', () => actions.duplicatePlot(p.id)), btn('刪除', () => { actions.dispatch({ type: 'remove', id: p.id }); }));
        card.append(toolbar);
        const layout = plotInspector(card, plotView !== undefined, p.id);
        card.dataset.plotId = p.id;
        const curves = resolvePlot(p);
        const chart = document.createElement('div');
        // Phones get a narrower drawing so its text stays readable. Display only: exports, custom
        // ratios, insets and round RF charts keep the published geometry.
        const shown = curves.filter(c => !c.hidden).length, legendAt = (p.settings ?? defaults()).legend;
        const compact = model.display ?? (matchMedia(COMPACT_CHART).matches && p.kind === 'xy' && p.aspectRatio === undefined && !p.inset && !p.insets?.length
            && shown > 0 && (legendAt === 'bottom' || legendAt === 'none' || shown <= 4));
        chart.innerHTML = renderPlot(p, curves, true, compact);
        layout.chart.append(chart);
        // Data reader and double-click targets; clicks on an axis label or a curve keep the handlers below.
        if (actions.attach) actions.attach(chart, p, curves, model.display);
        else attachOriginInteraction(chart,p,curves,target=>{const live=Array.from(document.querySelectorAll<HTMLElement>('.plot-card')).find(c=>c.dataset.plotId===p.id);if(live)openFormatTarget(live,p.id,target);},compact);
        attachLegend(chart, p, edit, () => actions.available());
        const vp = viewportControls(chart, p, curves, cfg => { edit({ settings: cfg }); }, e => { actions.report(String(e)); }, compact);
        if (vp)
            layout.chart.append(vp);
        const axisPanel=settingsPanel(p, next => { if (edit({ settings: next }))
            actions.report('已套用圖表設定');
        else
            actions.refresh(); }, btn);
        layout.inspector.append(axisPanel);
        layout.inspector.append(styleLibraryPanel(styleLibrary, p, next => edit({ settings: next }), message => { actions.report(message); }));
        layout.inspector.append(appearancePanel(p.kind === 'xy' ? p.settings?.appearance : p.settings?.rfAppearance, a => { const next = { ...structuredClone(p.settings ?? defaults()), [p.kind === 'xy' ? 'appearance' : 'rfAppearance']: a }; edit({ settings: next }); }, e => { actions.report(String(e)); }));
        if (p.kind === 'smith')
            layout.inspector.append(smithAppearancePanel(p.settings?.smithAppearance, p.settings?.rfAppearance, a => { const next = structuredClone(p.settings ?? defaults()); if (a === undefined)
                delete next.smithAppearance;
            else
                next.smithAppearance = a; edit({ settings: next }); }, e => { actions.report(String(e)); }));
        if (p.kind === 'polar')
            layout.inspector.append(polarAppearancePanel(p.settings?.polarAppearance, p.settings?.rfAppearance, a => { const next = structuredClone(p.settings ?? defaults()); if (a === undefined)
                delete next.polarAppearance;
            else
                next.polarAppearance = a; edit({ settings: next }); }, e => { actions.report(String(e)); }));
        const titleInput = document.createElement('input');
        titleInput.value = p.title;
        titleInput.setAttribute('aria-label', '圖表名稱');
        titleInput.onchange = () => { if (!edit({ title: titleInput.value }))
            titleInput.value = p.title; };
        const controls = document.createElement('div');
        controls.className = 'plot-controls';
        controls.append(titleInput, btn('匯出 SVG', () => download(new Blob([svgExport(p, curves)], { type: 'image/svg+xml' }), 'rf-chart.svg')), btn('匯出 PNG', () => actions.exportPng(p, curves)));
        layout.section('名稱與匯出', controls);
        if(plots.length>1||p.figure){
            const figure=document.createElement('div');figure.className='plot-controls';
            const panels=document.createElement('select');panels.multiple=true;panels.size=Math.min(6,plots.length);panels.setAttribute('aria-label','組圖包含的圖表');
            for(const q of plots){option(panels,q.id,q.title);panels.options[panels.options.length-1].selected=p.figure?p.figure.plotIds.includes(q.id):q.id===p.id;}
            const columns=document.createElement('select');columns.setAttribute('aria-label','組圖欄數');for(const n of [1,2,3])option(columns,String(n),n+' 欄');columns.value=String(p.figure?.columns??2);
            const gap=document.createElement('input');gap.type='number';gap.min='0';gap.max='100';gap.value=String(p.figure?.gap??16);gap.setAttribute('aria-label','組圖間距');
            const preview=document.createElement('div');const read=():NonNullable<Plot['figure']>=>{const plotIds=Array.from(panels.selectedOptions).map(o=>o.value),n=Number(columns.value),g=gap.valueAsNumber;if(!plotIds.length||plotIds.length>24||![1,2,3].includes(n)||!Number.isFinite(g)||g<0||g>100)throw Error('無效組圖配置');return {plotIds,columns:n as 1|2|3,gap:g};};const build=()=>{const f=read(),ids=new Set(f.plotIds);return renderFigure(plots.filter(q=>ids.has(q.id)).map(q=>({plot:q,curves:resolvePlot(q)})),f.columns,f.gap);};
            const clear=()=>preview.replaceChildren();panels.onchange=columns.onchange=gap.oninput=clear;
            figure.append('圖表（可複選）',panels,columns,'間距',gap,btn('預覽出版組圖',()=>{try{preview.innerHTML=build();}catch(e){preview.replaceChildren();actions.report(String(e));}}),btn('匯出組圖 SVG',()=>{try{download(new Blob([build()],{type:'image/svg+xml'}),'rf-figure.svg');}catch(e){actions.report(String(e));}}));
            figure.append(btn('儲存組圖配置',()=>{try{if(edit({figure:read()}))actions.report('已儲存組圖配置；可復原並隨專案重開');}catch(e){actions.report(String(e));}}),btn('清除組圖配置',()=>{edit({figure:undefined});}));
            const note=document.createElement('small');note.textContent='配置隨本圖表保存；組圖引用其他圖表的現有資料與樣式，不複製原始檔案。刪除圖表會同步清除引用。';
            layout.section('多圖組版',figure,note,preview);
        }
        const aspect = aspectControls(p.aspectRatio, next => { if (edit({ aspectRatio: next }))
            actions.report('已套用圖表長寬比'); }, e => { actions.report(String(e)); });
        const tiles = tileControls(p.tile, next => { edit({ tile: next }); }, e => { actions.report(String(e)); });
        layout.section('版面配置', subhead('圖表長寬比'), aspect, ...(plots.length > 1 || p.tile ? [subhead('總覽圖表配置'), tiles] : []));
        if(p.kind==='xy'&&curves.some(c=>!c.hidden)){
            const xSignature=(cs:Curve[])=>{const visible=cs.filter(c=>!c.hidden);const names=new Set(visible.map(c=>c.xLabel));return visible.length&&names.size===1&&visible[0].xLabel?visible[0].xLabel:undefined;};
            const unit=xSignature(curves);
            const sync=document.createElement('div');sync.className='plot-controls';
            const targets=document.createElement('select');targets.multiple=true;targets.setAttribute('aria-label','同步 X 軸目標圖表');
            if(unit)for(const other of plots){if(other.id===p.id||other.kind!=='xy')continue;try{if(xSignature(resolvePlot(other))===unit)option(targets,other.id,other.title);}catch{/* unresolved target is not offered */}}
            targets.size=Math.min(5,Math.max(2,targets.options.length));
            if(targets.options.length||p.xLink){for(const o of Array.from(targets.options))o.selected=!!p.xLink&&plots.some(q=>q.id===o.value&&q.xLink===p.xLink);const continuous=document.createElement('input');continuous.type='checkbox';continuous.checked=!!p.xLink;const linkLabel=document.createElement('label');linkLabel.append(continuous,'持續聯動');const apply=btn('同步目前 X 軸範圍',()=>{try{const ids=Array.from(targets.selectedOptions).map(o=>o.value);if(!ids.length)throw Error('請選擇目標圖表');const scale=(p.settings??defaults()).x.scale,[a,b]=viewport(p,curves).x;const min=scale==='log'?10**a:a,max=scale==='log'?10**b:b;if(actions.dispatch({type:'plot-sync-x',plotIds:[p.id,...ids],axis:{scale,min,max},...(continuous.checked?{linkGroup:p.xLink??('x-'+p.id)}:{})}))actions.report(continuous.checked?'已建立 X 軸聯動群組；重設自動範圍時解除聯動':'已同步 X 軸；各圖 Y 軸保持不變，可一次復原');}catch(e){actions.report(String(e));}});sync.append(targets,linkLabel,apply);if(p.xLink)sync.append(btn('解除本圖聯動',()=>actions.dispatch({type:'plot-unlink-x',plotId:p.id})));layout.section('多圖 X 軸同步（'+unit+'）',sync);}
        }

        if(p.kind==='xy'&&curves.some(c=>!c.hidden)){
            const fields=document.createElement('div');fields.className='plot-controls';
            const current=p.insets??(p.inset?[p.inset]:[]);
            const input=(label:string,value:number)=>{const n=document.createElement('input');n.type='number';n.step='any';n.setAttribute('aria-label',label);n.value=String(value);return n;};
            const scale=(p.settings??defaults()).x.scale,[a,b]=viewport(p,curves).x,decode=(v:number)=>scale==='log'?10**v:v;
            const defaultMin=decode(a+(b-a)*.35),defaultMax=decode(a+(b-a)*.65);
            const low=input('局部放大 X 起點',defaultMin),high=input('局部放大 X 終點',defaultMax),yLow=input('局部放大左 Y 起點',0),yHigh=input('局部放大左 Y 終點',1);yLow.placeholder=yHigh.placeholder='自動';const rightLow=input('局部放大右 Y 起點',0),rightHigh=input('局部放大右 Y 終點',1);rightLow.placeholder=rightHigh.placeholder='自動';
            const traces=document.createElement('select');traces.multiple=true;traces.size=Math.min(5,Math.max(2,p.traces.length));traces.setAttribute('aria-label','局部放大圖曲線');for(const t of p.traces)option(traces,t.id,t.name);
            const position=document.createElement('select');position.setAttribute('aria-label','局部放大圖位置');for(const [v,l] of [['top-left','左上'],['top-right','右上'],['bottom-left','左下'],['bottom-right','右下']])option(position,v,l+(current.some(i=>i.position===v)?'（已設定）':''));
            position.value=current[0]?.position??'top-right';
            const remove=btn('移除局部放大圖',()=>{const next=current.filter(i=>i.position!==position.value);edit({inset:undefined,insets:next.length?next:undefined});});
            const sync=()=>{const i=current.find(i=>i.position===position.value);low.value=String(i?.min??defaultMin);high.value=String(i?.max??defaultMax);remove.disabled=!i;yLow.value=i?.left?String(i.left.min):'';yHigh.value=i?.left?String(i.left.max):'';rightLow.value=i?.right?String(i.right.min):'';rightHigh.value=i?.right?String(i.right.max):'';for(const o of Array.from(traces.options))o.selected=i?.traceIds===undefined||i.traceIds.includes(o.value);};
            position.onchange=sync;sync();
            fields.append('X 起點',low,'X 終點',high,'左 Y 起點',yLow,'左 Y 終點',yHigh,'右 Y 起點',rightLow,'右 Y 終點',rightHigh,'曲線（可複選）',traces,position,btn('套用局部放大圖',()=>{try{if(!low.value.trim()||!high.value.trim())throw Error('請輸入範圍');if(!!yLow.value.trim()!==!!yHigh.value.trim())throw Error('左 Y 需同時輸入上下限，或全部留空自動');if(!!rightLow.value.trim()!==!!rightHigh.value.trim())throw Error('右 Y 需同時輸入上下限，或全部留空自動');const ids=Array.from(traces.selectedOptions).map(o=>o.value);if(!ids.length)throw Error('請選擇至少一條曲線');const v:NonNullable<Plot['inset']>={min:low.valueAsNumber,max:high.valueAsNumber,position:position.value as NonNullable<Plot['inset']>['position'],...(ids.length===p.traces.length?{}:{traceIds:ids}),...(yLow.value.trim()?{left:{min:yLow.valueAsNumber,max:yHigh.valueAsNumber}}:{}),...(rightLow.value.trim()?{right:{min:rightLow.valueAsNumber,max:rightHigh.valueAsNumber}}:{})};edit({inset:undefined,insets:[...current.filter(i=>i.position!==v.position),v]});}catch(e){actions.report(String(e));}}),remove);
            const hint=document.createElement('small');hint.textContent='已設定 '+current.length+' / 4 個獨立放大視窗。可為各視窗指定曲線與左右 Y 範圍；移除最後一條指定曲線時同步移除該視窗。';
            layout.section('Inset 局部放大圖',fields,hint);
        }
        const traceList=curveSettings(p, byId, plotActions);
        const selector=document.createElement('select');
        selector.setAttribute('aria-label','選取曲線屬性');
        option(selector,'','全部曲線');
        for(const t of p.traces)option(selector,t.id,t.name);
        const visible=curves.filter(c=>!c.hidden);
        const selectTrace=(id:string)=>{const index=p.traces.findIndex(t=>t.id===id);selector.value=index<0?'':id;
            if(index<0)selectedCurves.delete(p.id);else {selectedCurves.delete(p.id);selectedCurves.set(p.id,id);if(selectedCurves.size>128)selectedCurves.delete(selectedCurves.keys().next().value!);}
            Array.from(traceList.children).forEach((el,i)=>(el as HTMLElement).hidden=index>=0&&i!==index);
            for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-plot-curve]'))){const active=index>=0&&visible[Number(g.dataset.plotCurve)]?.id===id;g.setAttribute('data-selected',String(active));g.style.opacity=index>=0&&!active?'0.45':'1';}
        };
        selector.onchange=()=>selectTrace(selector.value);
        if(p.traces.length)layout.section('曲線設定',selector,traceList);
        const candidates=plots.filter(q=>q.id!==p.id&&q.kind===p.kind);
        if(candidates.length&&p.traces.length){
            const tools=document.createElement('div');tools.className='plot-controls';
            const trace=document.createElement('select');trace.setAttribute('aria-label','移動或複製的曲線');
            for(const t of p.traces)option(trace,t.id,t.name);
            const target=document.createElement('select');target.setAttribute('aria-label','曲線目標圖表');
            for(const q of candidates)option(target,q.id,q.title);
            const transfer=(move:boolean)=>{if(actions.dispatch({type:'trace-transfer',plotId:p.id,traceId:trace.value,targetId:target.value,move}))actions.report(move?'已移動曲線與標記，可一次復原':'已複製曲線與標記，仍共用原始資料');};
            tools.append('曲線',trace,'目標',target,btn('複製到圖表',()=>transfer(false)),btn('移動到圖表',()=>transfer(true)));
            layout.section('跨圖表曲線配置',tools);
        }
        selectTrace(selectedCurves.get(p.id)??'');
        traceSelection(card,chart,p,visible.map(c=>c.id),selectTrace,(traceId,patch)=>
            actions.dispatch({type:'trace-edit',plotId:p.id,traceId,patch}),traceId=>openFormatTarget(card,p.id,{kind:'curve',traceId}));
        chart.addEventListener('dblclick',e=>{
            const editTarget=e.target instanceof Element?e.target.closest<SVGGElement>('[data-plot-edit]'):null;
            if(editTarget){const key=editTarget.dataset.plotEdit;let control:HTMLElement|null=null;
                if(key==='title')control=titleInput;
                else {const labels:Record<string,string>={x:'X 軸刻度',left:'左 Y 軸刻度',right:'右 Y 軸刻度'};if(key&&labels[key]){axisPanel.open=true;control=axisPanel.querySelector<HTMLElement>('[aria-label="'+labels[key]+'"]');}}
                if(control){control.focus({preventScroll:true});control.scrollIntoView({block:'nearest'});}return;
            }
            const target=e.target instanceof Element?e.target.closest<SVGGElement>('[data-plot-curve]'):null;if(!target)return;const id=visible[Number(target.dataset.plotCurve)]?.id;if(!id)return;selectTrace(id);selector.focus({preventScroll:true});selector.scrollIntoView({block:'nearest'});});
        for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-plot-curve]')))g.style.cursor='pointer';

        for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-plot-edit]')))g.style.cursor='pointer';
        if (curves.length) {
            layout.section('標記', ...markerControls(p, curves, lookupParsedSource, plotActions));
            layout.inspector.append(operationPanel(p, curves));
        }
        arrangeInspector(layout.inspector, p.id);
        fragment.append(card);
    }
    return fragment;
}
