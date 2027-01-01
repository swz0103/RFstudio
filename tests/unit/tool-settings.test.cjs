const { test } = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { parseTools, storedTools, TOOL_LIMITS } = at('model/tool-settings'), { CURVE_OPS, curveDefaults } = at('app/curve-tool'), { packBinary, unpackProject } = at('project/binary'), { packWorkspace, unpackWorkspace } = at('project/workspace');
const { sha256 } = at('model/source'), { WorkspaceController } = at('app/workspace-controller');
const file = async (name, text) => { const bytes = new TextEncoder().encode(text).buffer; return { id: await sha256(bytes), name, bytes }; };
const full = (files = [], shown = '') => ({
  limits: { rows: [{ param: '1,0', side: 'min', db: '-0.2', from: '1.95', to: '' }], files, shown, report: { title: 'A01', operator: '', note: '' } },
  budget: { stages: [{ name: '放大器', gain: '20', nf: '1.2', oip3: '' }], bandwidth: '20', temperature: '290' },
  line: { kind: 'cpwg', ohms: '50', width: '', er: '3.66', height: '0.254', thickness: '0.035', gap: '0.2', freq: '10', from: 'ohms' },
  match: { from: 'typed', r: '25', x: '0', f: '2.4', z0: '50', sections: '2', lo: '', hi: '', limit: '-10', mid: '', ql: '', qc: '', tol: '5' },
  curve: { op: 'smooth', ...curveDefaults }, fit: { model: 'line', formula: 'a + b*x' },
});

test('settings of every tool come back from both project formats, and an older format refuses them', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), tools = full([s.id], s.id);
  assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, undefined, tools))).tools, tools);
  const json = await packWorkspace([s], [], undefined, undefined, null, undefined, undefined, tools); assert.equal(json.version, 9);
  assert.deepEqual((await unpackWorkspace(JSON.parse(JSON.stringify(json)))).tools, tools); await assert.rejects(unpackWorkspace({ ...JSON.parse(JSON.stringify(json)), version: 8 }), /V9/);
  for (const none of [undefined, {}]) { const plain = await packWorkspace([s], [], undefined, undefined, null, undefined, undefined, none); assert.equal(plain.version, 2); assert.ok(!('tools' in plain)); }
  // A file that was removed is not named any more; one that never was there makes the project invalid.
  assert.deepEqual(storedTools(full(['gone', s.id], 'gone'), new Set([s.id])).limits, { ...tools.limits, files: [s.id], shown: '' }); assert.throws(() => parseTools(full(['gone']), new Set([s.id])), /設定格式錯誤/);
});
test('a stripline off the middle needs the newer format, and only that one does', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = tools => packWorkspace([s], [], undefined, undefined, null, undefined, undefined, tools).then(j => JSON.parse(JSON.stringify(j))), line = near => ({ line: { ...full().line, kind: 'stripline', near } });
  const json = await pack(line('0.1')); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).tools, line('0.1')); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /V13/);
  for (const near of ['', ' ']) { const plain = await pack(line(near)); assert.equal(plain.version, 9); assert.deepEqual((await unpackWorkspace(plain)).tools, line(near)); } assert.throws(() => parseTools(line(3)), /設定格式錯誤/);
});
test('an uncertainty of the specification needs the newer format, and its files have to be there', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), r = await file('b.csv', 'x,y\n1,3\n'), pack = tools => packWorkspace([s, r], [], undefined, undefined, null, undefined, undefined, tools).then(j => JSON.parse(JSON.stringify(j))), limits = more => ({ limits: { ...full([s.id], s.id).limits, ...more } });
  for (const more of [{ uncertainty: '0.1' }, { repeats: [s.id, r.id] }]) { const json = await pack(limits(more)); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).tools, limits(more)); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /V13/); }
  for (const more of [{ uncertainty: ' ' }, { repeats: [] }]) assert.equal((await pack(limits(more))).version, 9);
  assert.deepEqual(storedTools(limits({ repeats: [s.id, 'gone'] }), new Set([s.id])).limits.repeats, [s.id]); assert.throws(() => parseTools(limits({ repeats: ['gone'] }), new Set([s.id])), /設定格式錯誤/); assert.throws(() => parseTools(limits({ uncertainty: .1 })), /設定格式錯誤/);
});
test('anything unexpected is an error, never a default', () => {
  assert.deepEqual(parseTools(full()), full()); for (const [op] of CURVE_OPS) assert.equal(parseTools({ curve: { ...full().curve, op } }).curve.op, op);
  const broken = (change) => { const t = structuredClone(full()); change(t); return () => parseTools(t); };
  for (const [name, change] of Object.entries({
    tool: t => { t.other = {}; }, inherited: t => { t.constructor = {}; }, side: t => { t.limits.rows[0].side = 'above'; }, number: t => { t.limits.rows[0].db = -9; }, param: t => { t.limits.rows[0].param = '1'; }, missing: t => { delete t.limits.rows[0].to; }, rows: t => { t.limits.rows = {}; },
    many: t => { t.limits.rows = Array(TOOL_LIMITS.rows + 1).fill(t.limits.rows[0]); }, long: t => { t.line.er = '1'.repeat(TOOL_LIMITS.text + 1); }, kind: t => { t.line.kind = 'coax'; }, even: t => { t.curve.window = 10; }, count: t => { t.curve.count = 1e9; }, infinite: t => { t.curve.level = Infinity; }, model: t => { t.fit.model = '<b>'; }, list: t => { t.budget = []; },
  })) assert.throws(broken(change), /設定格式錯誤|文字太長/, name);
});
test('a change of the tools is a step of the same history, with its name', async () => {
  const w = new WorkspaceController(), s = await file('a.csv', 'x,y\n1,2\n'), a = { limits: full().limits }, b = { limits: { ...a.limits, rows: [] } };
  w.step = '匯入「a」'; w.importSelected([s]); const saved = w.revision;
  w.setTools(a, '規格檢查的設定'); assert.deepEqual(w.tools, a); assert.equal(w.revision, saved + 1); assert.equal(w.historyDepth.past, 2);
  w.setTools(structuredClone(a), '規格檢查的設定'); assert.equal(w.historyDepth.past, 2, 'the same settings are no step');
  // Looking at another file is kept, but it is neither a step nor a change to save.
  const before = w.revision; w.setTools({ limits: { ...a.limits, shown: s.id } }, undefined, true); assert.equal(w.historyDepth.past, 2); assert.equal(w.revision, before); assert.equal(w.snapshot().tools.limits.shown, s.id);
  w.setTools(b, '規格檢查的設定'); assert.equal(w.undo(), '規格檢查的設定'); assert.equal(w.tools.limits.shown, s.id); assert.equal(w.tools.limits.rows.length, 1); assert.equal(w.sources.length, 1);
  assert.equal(w.undo(), '規格檢查的設定'); assert.equal(w.tools, undefined); assert.equal(w.undo(), '匯入「a」'); assert.equal(w.sources.length, 0); assert.equal(w.undo(), '');
  assert.equal(w.redo(), '匯入「a」'); assert.equal(w.redo(), '規格檢查的設定'); assert.deepEqual(w.tools.limits.rows, a.limits.rows); w.redo(); assert.deepEqual(w.tools, b); assert.equal(w.redo(), '');
  assert.throws(() => w.setTools({ limits: {} }, 'x'), /設定格式錯誤/); assert.deepEqual(w.tools, b);
  assert.equal(w.opened, false); w.reset([s], [], undefined, undefined, undefined, a); assert.equal(w.opened, true); assert.deepEqual(w.tools, a); assert.equal(w.canUndo, false);
});
