import type { Source } from '../../packages/model/source';
import { renderPlot, type Plot, type Curve } from '../../packages/chart/multi';
import { traceStyleControls } from './trace-style-controls';
import type { PlotControlActions } from './plot-control-actions';
function sourceCaption(t: Plot['traces'][number], byId: ReadonlyMap<string, Source>): HTMLElement {
    const label = (id: string) => { const s = byId.get(id); return s ? `${s.name} [${id.slice(0, 12)}]` : `未知來源 [${id.slice(0, 12)}]`; };
    const caption = document.createElement('small');
    caption.className = 'trace-origin';
    caption.textContent = t.derivation ? `實際運算來源：A ${label(t.derivation.a.sourceId)}；B ${label(t.derivation.b.sourceId)}` : `實際來源：${label(t.sourceId)}`;
    return caption;
}
export function curveSettings(p: Plot, byId: ReadonlyMap<string, Source>, resolvePlot: (plot: Plot) => Curve[], actions: PlotControlActions): HTMLElement {
    const { option, btn, renderPlots, report } = actions;
    const ul = document.createElement('ul');
    for (const t of p.traces) {
        const li = document.createElement('li');
        const c = document.createElement('input');
        c.type = 'color';
        c.value = t.color;
        c.setAttribute('aria-label', '曲線顏色');
        c.onchange = () => {
            t.color = c.value;
            renderPlots();
        };
        const n = document.createElement('input');
        n.value = t.name;
        n.setAttribute('aria-label', '曲線名稱');
        n.onchange = () => {
            t.name = n.value;
            renderPlots();
        };
        const ax = document.createElement('select');
        ax.setAttribute('aria-label', 'Y 軸位置');
        option(ax, 'left', '左 Y');
        option(ax, 'right', '右 Y');
        ax.value = t.axis ?? 'left';
        ax.hidden = p.kind !== 'xy';
        ax.onchange = () => {
            t.axis = ax.value as 'left' | 'right';
            renderPlots();
        };
        const hide = document.createElement('input');
        hide.type = 'checkbox';
        hide.checked = !t.hidden;
        hide.title = '顯示曲線';
        hide.setAttribute('aria-label', '顯示曲線');
        hide.onchange = () => {
            const before = t.hidden;
            try {
                const candidate = { ...p, traces: p.traces.map(q => q.id === t.id ? { ...q, hidden: !hide.checked } : q) };
                renderPlot(candidate, resolvePlot(candidate));
                t.hidden = !hide.checked;
                renderPlots();
            }
            catch (e) {
                if (before === undefined)
                    delete t.hidden;
                else
                    t.hidden = before;
                hide.checked = !before;
                report(String(e));
            }
        };
        const dash = document.createElement('select');
        dash.setAttribute('aria-label', '曲線線型');
        for (const [v, l] of [['', '實線'], ['5 3', '虛線'], ['1 3', '點線'], ['8 3 1 3', '點畫線']])
            option(dash, v, l);
        dash.value = t.dash ?? '';
        dash.onchange = () => {
            t.dash = dash.value;
            renderPlots();
        };
        li.append(hide, c, n, ax, dash, btn('移除', () => {
            p.traces = p.traces.filter(q => q.id !== t.id);
            p.markers = p.markers.filter(m => m.traceId !== t.id);
            renderPlots();
        }));
        li.append(sourceCaption(t, byId));
        li.append(traceStyleControls(t, next => {
            const preview = { ...p, traces: p.traces.map(q => q.id === t.id ? { ...q, ...next } : q) };
            renderPlot(preview, resolvePlot(preview));
            const before = p.traces;
            p.traces = preview.traces;
            try {
                renderPlots();
            }
            catch (e) {
                p.traces = before;
                throw e;
            }
        }, e => { report(String(e)); }));
        ul.append(li);
    }
    return ul;
}
