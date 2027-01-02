// 「原理」: the chapters hold together, every formula can be set, and every number beside the text comes out of the files.
const { test } = require('node:test'), assert = require('node:assert/strict'), katex = require('katex');
const at = p => require('../../build/' + p), { CHAPTERS, GROUPS, chapterOf, formulas, literature, textsOf } = at('apps/web/theory/index'), { pieces } = at('apps/web/theory/types'), { PAPERS } = at('apps/web/theory/papers'), { FIGURES, plane } = at('apps/web/theory/figures'), V = at('apps/web/theory/values');
const { runCalibration, outcomeNetwork } = at('packages/calibration/workflow'), { AdapterCheck } = at('packages/calibration/adapter'), { compareMethods } = at('packages/calibration/compare'), { padsFromBridge } = at('packages/calibration/series-part'), { parseSource } = at('packages/parsers/dispatch'), { terminateSwitchTerms } = at('packages/calibration/switch-terms');
const { c, add, sub, mul, div, times, series, shunt, line, rlc, y, boards, grid, all, net } = require('../support/boards.cjs'), { analyzer, adapter, forgot, stateFile } = require('../support/state-file.cjs');
const inside = b => 'why' in b ? [b, ...b.body.flatMap(inside)] : [b], blocks = ch => ch.sections.flatMap(s => s.body.flatMap(inside)), sides = ch => ch.sections.flatMap(s => s.side ?? []).filter(s => s !== 'files');
const deep = t => pieces(t).flatMap(q => 'strong' in q ? q.strong : [q]);

test('chapters: numbers of the formulas and papers run in the order of the text, and every reference leads somewhere', () => {
  assert.equal(new Set(CHAPTERS.map(x => x.id)).size, CHAPTERS.length); assert.equal(GROUPS.flatMap(g => g.chapters).length, CHAPTERS.length);
  for (const ch of CHAPTERS) {
    const list = blocks(ch), said = ch.id + ': ', texts = textsOf(ch); assert.equal(chapterOf(ch.id), ch); assert.ok(ch.lead && ch.words && ch.icon, said);
    assert.deepEqual(list.filter(b => 'tex' in b).map(b => b.n), list.filter(b => 'tex' in b).map((_, i) => i + 1), said + 'formulas are numbered 1, 2, 3 …');
    const steps = ch.sections.flatMap(s => s.step ?? []); assert.deepEqual(steps, steps.map((_, i) => i + 1), said + 'steps');
    // What the text calls (4) is there.
    const last = list.filter(b => 'tex' in b).length; for (const t of texts) for (const m of t.replace(/\$[^$]*\$/g, '').matchAll(/(?<![\p{L}\d])\((\d+)\)/gu)) assert.ok(Number(m[1]) >= 1 && Number(m[1]) <= last, `${said}(${m[1]}) in ${t}`);
    const cited = [...new Set(ch.sections.flatMap(s => s.body).flatMap(inside).flatMap(b => 'p' in b ? deep(b.p) : 'head' in b ? [...b.head, ...b.rows.flat(), b.note ?? ''].flatMap(deep) : []).filter(q => 'paper' in q).map(q => q.paper))]; if (ch.id !== 'papers') assert.deepEqual(cited, [...ch.papers], said + 'papers in the order of the text');
    for (const t of texts) { assert.ok(!/\$|\*\*|\[\[|\]\]/.test(deep(t).filter(q => 'text' in q).map(q => q.text).join('')), said + 'a mark is left over in ' + t); for (const q of deep(t)) { if ('chapter' in q) assert.ok(chapterOf(q.chapter), said + t); if ('paper' in q) assert.ok(PAPERS[q.paper], said + t); } }
    for (const b of list) { if ('figure' in b && b.figure !== 'plane') assert.ok(FIGURES[b.figure], said + b.figure); if ('next' in b) assert.ok(chapterOf(b.next)); if ('head' in b) for (const r of b.rows) assert.equal(r.length, b.head.length, said + r); }
  }
  const named = new Set(CHAPTERS.flatMap(x => x.papers)); assert.deepEqual(Object.keys(PAPERS).filter(k => !named.has(k)), [], 'a paper nobody names'); assert.equal(literature().flatMap(g => g.papers).length, Object.keys(PAPERS).length);
  for (const [k, q] of Object.entries(PAPERS)) { assert.ok(q.who && q.title && /\b(19|20)\d\d\b|370/.test(q.where), k); if (q.doi) assert.match(q.doi, /^10\.\d{4,}\/\S+$/, k); } const doi = Object.values(PAPERS).flatMap(q => q.doi ?? []); assert.equal(new Set(doi).size, doi.length);
});
test('every formula can be set, and holds no words that the fonts do not have', () => {
  const { text, display } = formulas(); assert.ok(text.length > 100 && display.length > 50);
  for (const [list, displayMode] of [[text, false], [display, true]]) for (const tex of list) { assert.ok(!/[^\x20-\x7e]/.test(tex), tex); assert.match(katex.renderToString(tex, { displayMode, throwOnError: true, strict: 'error', output: 'htmlAndMathml' }), /katex-html/); }
});
test('figures: drawn with lines and words only, with a description, and the plane keeps what is far out of it', () => {
  for (const [name, [svg, words]] of Object.entries(FIGURES)) { assert.match(svg, /^<svg[^>]+viewBox="[\d .-]+"/, name); assert.ok(words.length > 3, name); assert.ok(!/<(script|image|foreignObject)|href|url\(|\bon\w+=/.test(svg), name); assert.ok(!/NaN|undefined/.test(svg), name); }
  const near = plane({ pairs: [c(.9, .1), c(.2, -.3)], short: c(-1), open: c(1) }), far = plane({ pairs: [c(.9, .1), c(-12, 60)], short: c(-1), open: c(1) }); assert.ok(!/NaN/.test(near + far)); assert.ok(far.includes('在圖外') && !near.includes('在圖外'));
});

const hz = grid(1e8, 7e9, 70), jw = (w, v) => c(0, w * v), half = line(47, 110, .02), b = boards(hz, half, half);
const part = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13))), short = y(rlc(0, 6e-11)), open = w => c(0, w * 4e-14), load = y(rlc(51.3, 3e-11)), cut = mm => w => line(50, mm / .155, mm * .0004)(w);
const ideal = { short: { kind: 'ideal' }, open: { kind: 'ideal' }, load: { kind: 'ideal' }, thru: { kind: 'ideal' } }, measured = { short: b.behind(short), open: b.behind(open), load: b.behind(load) }, lines = l => l.map(mm => ({ lengthM: mm * 1e-3, picks: [b.through(cut(mm))] }));
const ended = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: c(.03, .02), reverse: c(-.04, .01) })));
const thru = b.through(), dut = b.through(part), one = m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v[0]]));
const same = line(46, 90, .01), e = boards(hz, same, same), fine = grid(1e7, 4e10, 2000), wide = boards(fine, line(49, 150, .01), line(51, 150, .01));
// Loads that are not alike, and one more line to tell them apart.
const apart = [measured.load[0], b.behind(w => c(1 / 51.3, w * 6e-14))[1]], more = { line: b.through(cut(15)) };
const jobs = {
  sol: [{ method: 'sol', dut: b.behind(load)[0], measured: one(measured), definitions: ideal }],
  solt: [{ method: 'solt', dut, measured, thru: [thru], definitions: ideal }, { method: 'solt', dut: ended(dut), measured, thru: [ended(b.through(line(50, 80)))], definitions: { ...ideal, thru: { kind: 'unknown' } }, switches: [all(net(hz, 1, () => [[c(-.04, .01)]])), all(net(hz, 1, () => [[c(.03, .02)]]))] }],
  lrm: [{}, more].map(q => ({ method: 'lrm', dut, thru, measured: { short: measured.short, load: q.line ? apart : measured.load }, loadOhms: 51.3, ...q })), lrrm: [{}, more].map(q => ({ method: 'lrrm', dut, thru, measured: { ...measured, load: q.line ? apart : measured.load }, loadOhms: 51.3, ...q })),
  trl: [{ method: 'trl', dut, lines: lines([0, 15]), reflect: [b.behind(open)], reflectKind: 'open', plane: 'thru-midpoint', load: measured.load, loadOhms: 51.3 }], mtrl: [{ method: 'mtrl', dut, lines: lines([0, 15, 37]), reflect: [b.behind(short)], reflectKind: 'short', plane: 'thru-midpoint', load: measured.load }],
  deembed: [{ method: 'split', dut: e.through(part), thru: e.through(), symmetryTolerance: .05 }, { method: 'split', dut: wide.through(part), thru: wide.through(), symmetryTolerance: .05, inTime: true }]
};
/** Names of all values that a chapter shows, apart from those that only some files give. */
const keys = id => sides(chapterOf(id)).filter(s => !s.plain).flatMap(s => s.rows.map(([label, key]) => [label, key]));
const sound = s => { for (const [k, t] of [...Object.entries(s.text), ...Object.entries(s.rows).flatMap(([k, r]) => r.map(q => [k + ' ' + q[0], q[1]]))]) assert.ok(t && !/NaN|undefined|Infinity|-\d/.test(t), `${k}: ${t}`); };
const fills = (id, list) => { for (const s of list) sound(s); for (const [label, key] of keys(id)) if (key !== 'by') assert.ok(list.some(s => label === '' ? s.rows[key]?.length : s.text[key] !== undefined), `${id}: nothing gives 「${label}」 (${key})`); };

test('beside every method: each value that a chapter names is there, for the closest measured frequency', () => {
  for (const [id, list] of Object.entries(jobs)) fills(id, list.map(j => { const s = V.methodValues(id, j, 1.13e9); assert.ok(Math.abs(s.hz - 1.13e9) < 6e7); assert.ok(s.band[0] < s.band[1]); return s; }));
  const seen = Object.values(jobs).flat().filter(j => j.method !== 'split').map(j => V.methodValues('model', j, 1.13e9)); fills('model', seen); assert.throws(() => V.methodValues('model', jobs.deembed[0], 1e9), /沒有這三個誤差/);
  const r = V.methodValues('lrrm', jobs.lrrm[0], 1e9); assert.equal(r.text.shortIs, '60 pH'); assert.equal(r.text.openIs, '40 fF'); assert.equal(r.text.ohms, '51.3 Ω'); assert.equal(r.text.henries, '30 pH'); assert.equal(r.text.band, '100 MHz–7 GHz'); const bare0 = V.methodValues('lrm', { ...jobs.lrm[0], loadOhms: undefined }, 1e9).text; assert.equal(bare0.ohms, '50.0 Ω（沒有填）'); assert.ok(r.plane.load && !V.methodValues('lrm', jobs.lrm[0], 1e9).plane.load);
  for (const m of ['lrm', 'lrrm']) {
    const own = V.methodValues(m, jobs[m][1], 1e9).text, known = [0, 1].map(p => all(net(hz, 1, w => { const v = p ? c(50 / 51.3, w * 3e-12) : mul(load(w), c(50)); return [[div(sub(c(1), v), add(c(1), v))]]; }))), told = V.methodValues(m, { ...jobs[m][0], value: known }, 1e9); sound(told);
    assert.match(own.load1, /^51\.3 Ω 串聯 /); assert.notEqual(own.load1, own.load2); assert.ok(!('henries' in own) && !('zlc' in r.text)); assert.notEqual(own.zlc, m === 'lrm' ? own.zo : own.zl);
    for (const k of ['ohms', 'henries', 'load', 'lineBand']) assert.ok(!(k in told.text), k); assert.equal(told.text.done21, V.methodValues(m, { ...jobs[m][0], value: known }, 1e9).text.done21); assert.match(told.text.load1, /∠/);
  }
  const t = V.methodValues('trl', jobs.trl[0], 1e9).text; assert.equal(t.product, '1.000 ∠ 0.00°'); assert.equal(t.longer, '15 mm'); assert.equal(Number(t.eps), 3.74); assert.ok(Math.abs(parseFloat(t.zc) - 50) < .11, 'the line of the synthetic set is 50 ohm: ' + t.zc); assert.equal(t.zl, '51.3 Ω'); const { load: _, ...bare } = jobs.trl[0]; assert.ok(!('zc' in V.methodValues('trl', bare, 1e9).text), 'nothing is said about an impedance that is not known'); const { delaysOf, timedLines } = at('packages/calibration/workflow'); for (const m of ['trl', 'mtrl']) { const j = jobs[m][0], found = timedLines(delaysOf(j.lines.map(l => l.picks[0]))), own = V.methodValues(m, { ...j, lines: j.lines.map((l, k) => ({ ...l, lengthM: found.lengths[k] })), permittivity: 1, timed: true }, 1e9), typed = V.methodValues(m, j, 1e9); assert.match(own.text.longer, /^\d+\.\d ps$/); assert.match(own.text.alpha, /^整段 .* dB$/); assert.match(own.text.beta, /^整段 .*°$/); assert.ok(!('eps' in own.text), 'no metre, no permittivity'); assert.equal(own.text.done21, typed.text.done21); } assert.match(V.methodValues('trl', { ...jobs.trl[0], lines: lines([0, 15]).map(l => ({ ...l, lengthM: l.lengthM * 2 })) }, 1e9).text.eps, /檢查線長/);
});
test('beside the device, its pads, the adapter and the comparison', async () => {
  const outcome = await runCalibration(jobs.lrrm[0]), raw = outcomeNetwork(outcome), plain = V.partValues(outcome, 1e9); assert.equal(plain.text.c, '5.4 pF'); assert.equal(plain.text.l, '450 pH'); assert.equal(plain.text.srf, plain.text.srfLC);
  fills('part', [plain]); const some = { raw, farads: [1.4e-13, 1.2e-13], to: 1e9 }, guessed = V.partValues(outcome, 1e9, { ...some, cKind: '推算', open: raw, both: raw, henries: 3e-10, lKind: '估計' }), halved = V.partValues(outcome, 1e9, { ...some, cKind: '量測', both: raw, henries: 3e-10, lKind: '量測', bridged: { ...padsFromBridge(raw, raw), uneven: .012 }, bridgeHenries: 1e-10 }); fills('pads', [guessed, halved]);
  assert.ok(!('half' in guessed.text) && !('apart' in guessed.text) && !('bridge' in guessed.text)); assert.ok(!('c1' in halved.text) && !('l' in halved.text) && !('opened' in halved.text)); assert.equal(halved.text.both, '300 pH'); assert.equal(halved.text.bare, guessed.text.bare);
  const none = V.partValues(outcome, 1e9, { ...some, cKind: '量測', open: raw, lKind: '量不到' }).text; assert.equal(none.l, '量不到'); assert.ok(!('bare' in none) && !('lKind' in none));
  const bytes = stateFile(hz, hz.map(analyzer).map((t, k) => forgot(t, adapter(53.7, .002)(hz[k])))), state = parseSource('x.csa', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)).instrument, check = new AdapterCheck(state);
  const a = V.adapterValues(state, { check, files: [{ name: 'a', judged: { fate: 'taken' } }, { name: 'b', judged: { fate: 'free' } }] }, 1e9); fills('adapter', [a]); assert.equal(a.text.delay, '53.7 ps'); assert.equal(a.text.taken, '1 個'); assert.equal(a.text.kept, '1 個');
  // The lines as the benchmark, one method with its name from the list and one that cannot be solved.
  const list = [{ key: 'lrm', name: 'LRM' }, { key: 'x', name: '單線 TRL　8 mm' }, { key: 'y', name: 'SOLT' }], broken = { ...jobs.lrm[0], measured: { ...jobs.lrm[0].measured, load: jobs.lrm[0].measured.short } }, q = await compareMethods([{ key: 'lrm', job: jobs.lrm[0], given: false }, { key: 'x', job: jobs.trl[0], given: true, benchmark: true }, { key: 'y', job: broken, given: true }]), v = V.comparisonValues(list, q);
  fills('compare', [v]); assert.equal(v.text.benchmark, '單線 TRL 8 mm'); assert.equal(v.text.near, 'LRM'); assert.deepEqual(v.rows.most, [['LRM', v.text.error]]); assert.match(v.text.error, / %$/); assert.match(v.rows.planes[0][1], / ps$/); assert.match(v.rows.shown[0][1], /^[\d.]+( [+−] j[\d.]+)? Ω，剩 .* %$/); assert.equal(v.text.lines, '線不夠多'); assert.equal(V.comparisonValues(list, q, 1e8).text.error, '沒有', 'the line is too short there');
  const without = V.comparisonValues(list, await compareMethods([{ key: 'lrm', job: jobs.lrm[0], given: false }])); sound(without); assert.equal(without.text.benchmark, '沒有'); assert.equal(without.text.near, '沒有'); assert.deepEqual(without.rows, { most: [], shown: [], moves: [], planes: [] });
});
test('values in words: minus signs, small numbers, frequencies and their steps', () => {
  assert.equal(V.polar(c(-1, 0)), '1.000 ∠ 180.00°'); assert.equal(V.polar(c(0, 0)), '0 ∠ 0.00°'); assert.equal(V.polar(c(1, -1e-9)), '1.000 ∠ 0.00°'); assert.equal(V.polar(c(0, -2e-3)), '0.002000 ∠ −90.00°'); assert.match(V.polar(c(3.2e-12, 0)), /^3\.200 × 10⁻¹² ∠/); assert.equal(V.rect(c(-1, -2), 'Ω'), '−1.00 − j2.00 Ω');
  assert.deepEqual([9.97e8, 1e9, 4.33e9, 1e5].map(V.hertz), ['997 MHz', '1 GHz', '4.33 GHz', '100 kHz']); assert.deepEqual(V.steps([1e8, 1e9]), [1e8, 2e8, 5e8, 1e9]); assert.deepEqual(V.steps([3e8, 4e8]), [3e8]);
});

test('a method without a real measurement behind it says so in the help and in its chapter', () => {
  const { UNPROVEN } = at('apps/web/unproven'), { HELP } = at('apps/web/frame/help-text'), topic = name => HELP.flatMap(g => g[1]).find(x => x.name === name);
  for (const [id, name, chapter, word] of [['pads', '扣焊墊', 'pads', /^驗證中：/], ['adapter', '儀器校正檔', 'adapter', /^自行推導：/]]) {
    assert.match(UNPROVEN[id], word); assert.ok(topic(name).notes.includes(UNPROVEN[id]), name); assert.ok(blocks(CHAPTERS.find(x => x.id === chapter)).some(b => b.p === UNPROVEN[id]), chapter);
  }
});
