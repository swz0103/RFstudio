import {validateUnwrappedDelta} from '../../packages/analysis/plot-phase-policy';
import {wrappedPhaseDelta} from '../../packages/rf-core/phase';
import { markerNumbers } from '../../packages/model/marker';
import { rfMarkerDetails, nearestRfFrequency } from '../../packages/app/rf-marker';
import type { ParsedView } from '../../packages/model/dataset';
import { validateSelection } from '../../packages/app/resolve-plot';
import { nearest, type Plot, type Curve } from '../../packages/chart/multi';
import { extremum, targetCrossings } from '../../packages/chart/settings';
import { delta, csvCell } from '../../packages/chart/operations';
import { download } from './browser-export';
import type { PlotControlActions } from './plot-control-actions';
type Lookup = (id: string) => ParsedView | undefined;
// Resolve engineering metadata from the exact source and sample, never the projected SVG.
function rfSelection(p: Plot, traceId: string, lookup: Lookup) {
    const t = p.traces.find(t => t.id === traceId);
    if (!t || t.derivation)
        throw Error('RF 標記來源無效');
    const data = lookup(t.sourceId);
    if (!data)
        throw Error('RF 標記來源不存在');
    const sel = validateSelection(t, data, p.kind);
    if (sel.kind !== 'network')
        throw Error('RF 標記需要 SnP');
    return sel;
}
function rfDetails(p: Plot, m: Plot['markers'][number], lookup: Lookup) {
    const { net, i, j } = rfSelection(p, m.traceId, lookup);
    return rfMarkerDetails(net, i, j, m.index);
}
const rfFmt = (x: number | null) => x === null ? '—' : Number(x.toPrecision(7)).toString();
function rfMarkerCaption(p: Plot, m: Plot['markers'][number], lookup: Lookup) {
    const d = rfDetails(p, m, lookup);
    const z = d.impedance;
    const status = z ? `反射等效 Z = ${rfFmt(z.re)} ${z.im < 0 ? '−' : '+'} j${rfFmt(Math.abs(z.im))} Ω；Z₀ = ${d.z0} Ω` : d.impedanceStatus === 'open' ? 'Z = 開路（Γ = 1）' : d.impedanceStatus === 'not-reflection' ? '傳輸參數，不換算阻抗' : '阻抗無法表示';
    const outside = p.settings?.rfRadius !== undefined && Math.hypot(d.re, d.im) > p.settings.rfRadius;
    return `${rfFmt(d.frequencyHz / 1e9)} GHz；RI = ${rfFmt(d.re)}, ${rfFmt(d.im)}；|S| = ${rfFmt(d.magnitude)}；${d.db === null ? '−∞' : rfFmt(d.db)} dB；相位 ${rfFmt(d.phaseDeg)}°；${status}${outside ? '（超出顯示半徑）' : ''}`;
}
export function markerControls(p: Plot, curves: Curve[], lookup: Lookup, actions: PlotControlActions): [
    HTMLElement,
    HTMLElement
] {
    const { option, btn, dispatch, report } = actions;
    const marker = document.createElement('div');
    marker.className = 'plot-controls';
    const tr = document.createElement('select');
    for (const c of curves)
        option(tr, c.id, c.name);
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.placeholder = p.kind === 'xy' ? 'X 值' : '資料索引 (從 0 開始)';
    marker.append(tr, input, btn('新增標記', () => {
        if (input.value.trim() === '')
            throw Error('請輸入座標');
        const c = curves.find(c => c.id === tr.value)!;
        const v = Number(input.value), i = p.kind === 'xy' ? nearest(c.points, v) : v;
        if (!Number.isSafeInteger(i) || i < 0 || i >= c.points.length || !Number.isFinite(c.points[i].x) || !Number.isFinite(c.points[i].y))
            throw Error('無有效資料點');
        dispatch({type:'marker-add',plotId:p.id,traceId:c.id,index:i});
    }));
    if (p.kind !== 'xy') {
        const f = document.createElement('input');
        f.type = 'number';
        f.step = 'any';
        f.min = '0';
        f.placeholder = '指定頻率 (GHz)';
        f.setAttribute('aria-label', '指定頻率 (GHz)');
        marker.append(f, btn('新增最近頻率標記', () => {
            if (!f.value.trim())
                throw Error('請輸入頻率');
            const { net, i, j } = rfSelection(p, tr.value, lookup), k = nearestRfFrequency(net, i, j, Number(f.value) * 1e9);
            if (k < 0)
                throw Error('無有效資料點');
            dispatch({type:'marker-add',plotId:p.id,traceId:tr.value,index:k});
        }));
    }
    if (p.kind === 'xy') {
        for (const k of ['min', 'max'] as const)
            marker.append(btn(k === 'min' ? '最小值' : '最大值', () => {
                const c = curves.find(c => c.id === tr.value)!;
                const i = extremum(c.points, k);
                if (i < 0)
                    throw Error('無有效資料');
                dispatch({type:'marker-add',plotId:p.id,traceId:c.id,index:i});
            }));
        marker.append(btn('目標值搜尋', () => {
            if (!input.value.trim())
                throw Error('請輸入目標 Y 值');
            const c = curves.find(c => c.id === tr.value)!;
            const t=p.traces.find(t=>t.id===c.id);
            if(t?.mode==='phase')throw Error('主值相位跨 ±180° 可能產生假交點；請使用展開相位進行目標搜尋');
            const out = targetCrossings(c.points, Number(input.value));
            report(out.length ? `交點 X：${out.slice(0,30).map(q => q.x.toPrecision(7)).join('、')}${out.length>30?'（共 '+out.length+' 點，僅顯示前 30 點）':''}` : '無交點');
        }));
    }
    const list = document.createElement('div');
    list.className = 'marker-list';
    const numbers = markerNumbers(p.markers);
    for (const [i, m] of p.markers.entries()) {
        const q = curves.find(c => c.id === m.traceId)?.points[m.index];
        if (!q)
            continue;
        const row = document.createElement('p');
        row.textContent = p.kind === 'xy' ? `M${numbers[i]} · ${q.x.toPrecision(6)}, ${q.y.toPrecision(6)}` : `M${numbers[i]} · ${rfMarkerCaption(p, m, lookup)}`;
        row.append(btn('移除', () => {
            dispatch({type:'marker-remove',plotId:p.id,slot:i,expected:m});
        }));
        list.append(row);
    }
    return [marker, list];
}
export function markerOperations(p: Plot, curves: Curve[], lookup: Lookup, actions: PlotControlActions): HTMLElement {
    const { option, btn, dispatch, report } = actions;
    const m = document.createElement('div');
    m.className = 'plot-controls';
    const aa = document.createElement('select'), bb = document.createElement('select');
    aa.setAttribute('aria-label', '標記 A');
    bb.setAttribute('aria-label', '標記 B');
    const numbers = markerNumbers(p.markers);
    p.markers.forEach((_, i) => { option(aa, String(i), 'M' + numbers[i]); option(bb, String(i), 'M' + numbers[i]); });
    bb.selectedIndex = Math.min(1, p.markers.length - 1);
    function marker(i: number) {
        const m = p.markers[i], c = curves.find(c => c.id === m.traceId), q = c?.points[m.index];
        if (!c || !q)
            throw Error('標記不存在');
        return { c, q, index:m.index, trace:p.traces.find(t=>t.id===m.traceId) };
    }
    m.append(aa, bb, btn('標記差值 B − A', () => {
        const x = marker(+aa.value), y = marker(+bb.value);
        if (x.c.xLabel !== y.c.xLabel || x.c.yLabel !== y.c.yLabel)
            throw Error('標記單位不一致');
        if(p.kind==='xy'&&(x.trace?.mode==='phase-unwrapped'||y.trace?.mode==='phase-unwrapped'))validateUnwrappedDelta(x.c.points,x.index,y.c.points,y.index,x.c.id===y.c.id);
        if(p.kind==='xy'&&(x.trace?.projectionVersion!==y.trace?.projectionVersion||Boolean(x.trace&&lookup(x.trace.sourceId)?.net)!==Boolean(y.trace&&lookup(y.trace.sourceId)?.net)))throw Error('標記來源類型或數值規約不一致');
        const v = delta(x.q, y.q);
        report(`Δ${p.kind === 'xy' ? 'X' : '實部'} = ${v.x.toPrecision(7)}；Δ${p.kind === 'xy' ? 'Y' : '虛部'} = ${v.y.toPrecision(7)}`);
    }));
    if(p.kind==='xy'&&p.traces.some(t=>t.mode==='phase')){
        m.append(btn('相位最短差 B − A',()=>{
            const a=marker(+aa.value),b=marker(+bb.value);
            if(a.trace?.mode!=='phase'||b.trace?.mode!=='phase'||a.trace.projectionVersion!==b.trace.projectionVersion)throw Error('請選擇相同數值規約的 RF 相位標記');
            const value=wrappedPhaseDelta(a.q.y,b.q.y);
            if(!Number.isFinite(value))throw Error('相位標記無效');
            report(`最短相位差 = ${value.toPrecision(7)}°`);
        }));
    }
    const pos = document.createElement('input');
    pos.type = 'number';
    pos.step = 'any';
    pos.placeholder = p.kind === 'xy' ? '新 X 座標' : '新資料索引';
    m.append(pos, btn('更新標記 A', () => {
        if (!pos.value.trim())
            throw Error('請輸入位置');
        const idx = +aa.value, { c } = marker(idx), v = +pos.value, k = p.kind === 'xy' ? nearest(c.points, v) : v;
        if (!Number.isSafeInteger(k) || k < 0 || k >= c.points.length || ![c.points[k].x, c.points[k].y].every(Number.isFinite))
            throw Error('無有效資料點');
        dispatch({type:'marker-update',plotId:p.id,slot:idx,expected:p.markers[idx],index:k});
    }));
    m.append(btn('匯出標記 CSV', () => {
        const rf = p.kind !== 'xy';
        const rows = [(rf ? ['標記', '曲線', '頻率 (Hz)', '實部', '虛部', '幅度', '幅度 (dB)', '相位 (°)', 'Z0 (Ω)', 'R (Ω)', 'X (Ω)', '阻抗狀態'] : ['標記', '曲線', 'X', 'Y', 'X 單位／欄名', 'Y 單位／欄名']).map(csvCell).join(',')];
        for (let i = 0; i < p.markers.length; i++) {
            const { c, q } = marker(i);
            if (rf) {
                const d = rfDetails(p, p.markers[i], lookup);
                rows.push([`M${numbers[i]}`, c.name, d.frequencyHz, d.re, d.im, d.magnitude ?? '', d.db ?? '', d.phaseDeg ?? '', d.z0 ?? '', d.impedance?.re ?? '', d.impedance?.im ?? '', d.impedanceStatus].map(csvCell).join(','));
            }
            else
                rows.push([`M${numbers[i]}`, c.name, q.x, q.y, c.xLabel ?? 'X', c.yLabel ?? 'Y'].map(csvCell).join(','));
        }
        download(new Blob(['\ufeff', rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'rf-markers.csv');
    }));
    return m;
}
