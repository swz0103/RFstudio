import type { Source } from '../../packages/model/source';
import type { Plot } from '../../packages/model/plot';
import {isAdvancedPhaseMode,rfModeLabels,type RfMode} from '../../packages/model/projection-version';
import type { TracePatch } from '../../packages/app/plot-commands';
import { traceStyleControls } from './trace-style-controls';
import { disclosure } from './plot-inspector';
import type { PlotControlActions } from './plot-control-actions';
function sourceCaption(t: Plot['traces'][number], byId: ReadonlyMap<string, Source>): HTMLElement {
    const label = (id: string) => { const s = byId.get(id); return s ? `${s.name} [${id.slice(0, 12)}]` : `未知來源 [${id.slice(0, 12)}]`; };
    const caption = document.createElement('small');
    caption.className = 'trace-origin';
    caption.textContent = t.derivation ? `實際運算來源：A ${label(t.derivation.a.sourceId)}；B ${label(t.derivation.b.sourceId)}` : `實際來源：${label(t.sourceId)}`;
    return caption;
}
export function curveSettings(p: Plot, byId: ReadonlyMap<string, Source>, actions: PlotControlActions): HTMLElement {
    const { option, btn, dispatch, report } = actions;
    const ul = document.createElement('ul');
    for (const t of p.traces) {
        const edit=(patch:TracePatch)=>dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch});
        const li = document.createElement('li');
        const c = document.createElement('input');
        c.type = 'color';
        c.value = t.color;
        c.setAttribute('aria-label', '曲線顏色');
        c.onchange = () => {
            if(!edit({color:c.value}))c.value=t.color;
        };
        const n = document.createElement('input');
        n.value = t.name;
        n.setAttribute('aria-label', '曲線名稱');
        n.onchange = () => {
            if(!edit({name:n.value}))n.value=t.name;
        };
        const ax = document.createElement('select');
        ax.setAttribute('aria-label', 'Y 軸位置');
        option(ax, 'left', '左 Y');
        option(ax, 'right', '右 Y');
        ax.value = t.axis ?? 'left';
        ax.hidden = p.kind !== 'xy';
        ax.onchange = () => {
            if(!edit({axis:ax.value as 'left'|'right'}))ax.value=t.axis??'left';
        };
        const hide = document.createElement('input');
        hide.type = 'checkbox';
        hide.checked = !t.hidden;
        hide.title = '顯示曲線';
        hide.setAttribute('aria-label', '顯示曲線');
        hide.onchange = () => {
            if(!edit({hidden:!hide.checked}))hide.checked=!t.hidden;
        };
        const dash = document.createElement('select');
        dash.setAttribute('aria-label', '曲線線型');
        for (const [v, l] of [['', '實線'], ['5 3', '虛線'], ['1 3', '點線'], ['8 3 1 3', '點畫線']])
            option(dash, v, l);
        dash.value = t.dash ?? '';
        dash.onchange = () => {
            if(!edit({dash:dash.value}))dash.value=t.dash??'';
        };
        // One line per curve; everything else is behind 「樣式」, which stays open across redraws.
        const remove=btn('移除',()=>{dispatch({type:'trace-remove',plotId:p.id,traceId:t.id});});remove.classList.add('trace-remove');
        const more=disclosure('trace:'+p.id+':'+t.id,'樣式','曲線樣式'),head=document.createElement('div');head.className='trace-head';
        head.append(hide,c,n,more.button,remove);
        const row=document.createElement('label');row.className='trace-dash';if(p.kind==='xy')row.append('Y 軸',ax);row.append('線型',dash);
        const caption=sourceCaption(t,byId);li.title=caption.textContent??'';li.append(head,more.body);const extra=more.body;extra.append(row);
        if(isAdvancedPhaseMode(t.mode)){
            const badge=document.createElement('small');badge.className='trace-origin';badge.textContent=rfModeLabels[t.mode as RfMode]+' · 工程 V2；不跨缺值，展相要求相鄰真實變化小於 180°';extra.append(badge);
        }
        if(['db','mag','phase','re','im'].includes(t.mode)){
            const badge=document.createElement('small');badge.className='trace-origin';badge.textContent='RF 數值規約：'+(t.projectionVersion===2?'工程 V2':'相容 V1');extra.append(badge);
            if(p.kind==='xy'&&!t.derivation)extra.append(btn(t.projectionVersion===2?'切換為相容 V1':'切換為工程 V2',()=>{
                if(!confirm('切換此原始曲線的數值規約？標記必須仍有效；已建立的衍生曲線保留原本運算規約。可復原。'))return;
                if(dispatch({type:'trace-projection',plotId:p.id,traceId:t.id,version:t.projectionVersion===2?undefined:2}))report('已切換 RF 數值規約，可復原');
            }));
        }
        extra.append(traceStyleControls(t, next => {
            edit(next);
        }, e => { report(String(e)); }));
        extra.append(caption);ul.append(li);
    }
    return ul;
}
