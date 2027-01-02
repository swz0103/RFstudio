const { test } = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { emptyCalibration, parseCalibration, storedCalibration } = at('model/calibration-setup'), { slotsOf } = at('calibration/file-match'), { checkDistance, resultCheck } = at('calibration/workflow');
const { packBinary, unpackProject } = at('project/binary'), { packWorkspace, unpackWorkspace } = at('project/workspace'), { sha256 } = at('model/source'), { WorkspaceController } = at('app/workspace-controller');
const file = async (name, text) => { const bytes = new TextEncoder().encode(text).buffer; return { id: await sha256(bytes), name, bytes }; };
const full = id => ({ ...emptyCalibration, family: 'mtrl', lines: 2, chosen: { 2: { dut: id, isolation: '' }, 4: {} }, lengths: { 'line1:12': '2.5' }, lineOhms: '49', solved: { [id]: { common: true, check: { points: 3, solved: 2, values: [.5, -.25] } } } });

test('every place on the calibration page can be stored', () => {
  const ids = new Set(['a']);
  for (const method of ['solt', 'lrm', 'lrrm', 'trl', 'mtrl', 'sol', 'deembed', 'split']) for (const width of [2, 4]) for (const unknown of [false, true]) {
    const chosen = Object.fromEntries(slotsOf(method, width, 8, unknown).map(s => [s.key, 'a'])), s = { ...emptyCalibration, chosen: { 2: { ...chosen, 'known-short': 'a' }, 4: chosen }, lengths: Object.fromEntries(Object.keys(chosen).map(k => [k, '1'])) };
    assert.deepEqual(parseCalibration(JSON.parse(JSON.stringify(s)), ids), s);
  }
});
test('both project formats bring the settings back, and an untouched page leaves the format alone', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), cal = full(s.id);
  assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal);
  const json = await packWorkspace([s], [], undefined, undefined, null, undefined, cal); assert.equal(json.version, 7); assert.deepEqual((await unpackWorkspace(JSON.parse(JSON.stringify(json)))).calibration, cal);
  await assert.rejects(unpackWorkspace({ ...JSON.parse(JSON.stringify(json)), version: 6 }), /V7/);
  const plain = await packWorkspace([s], [], undefined, undefined, null, undefined, emptyCalibration); assert.equal(plain.version, 2); assert.ok(!('calibration' in plain));
});
test('LRM, LRRM and the pads ask for format 10; everything else keeps the format it had', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'); for (const more of [{ family: 'lrm' }, { family: 'lrrm' }, { padInductance: '80' }, { chosen: { 2: { 'pad-open': s.id }, 4: {} } }, { chosen: { 2: { 'pad-short': s.id }, 4: {} } }]) {
    const cal = { ...full(s.id), ...more }, json = JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal))); assert.equal(json.version, 10, JSON.stringify(more)); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal);
    await assert.rejects(unpackWorkspace({ ...json, version: 9 }), /V10/); await assert.rejects(unpackWorkspace({ ...json, version: 14 }), /不支援/);
  }
  assert.throws(() => parseCalibration({ ...full('a'), padInductance: 80 }, new Set(['a'])), /校正設定/); assert.ok(!('padInductance' in parseCalibration(full('a'), new Set(['a']))));
});
test('a state file of the analyzer asks for format 11, also when it was turned off by hand', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'); for (const instrument of [s.id, '']) {
    const cal = { ...full(s.id), family: 'lrm', chosen: { 2: { instrument }, 4: {} } }, json = JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal))); assert.equal(json.version, 11); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 10 }), /V11/);
  }
});
test('switch terms for the state file of the analyzer ask for format 13; only one of the two changes nothing yet', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), t = await file('b.csv', 'x,y\n1,3\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s, t], [], undefined, undefined, null, undefined, cal)));
  for (const [ends, version] of [[[s.id, t.id], 13], [[t.id, t.id], 13], [[t.id, ''], 11], [['', ''], 11]]) {
    const cal = { ...full(s.id), family: 'lrm', chosen: { 2: { instrument: s.id, 'instrument-switch0': ends[0], 'instrument-switch1': ends[1] }, 4: {} } }, json = await pack(cal); assert.equal(json.version, version, JSON.stringify(ends)); assert.deepEqual((await unpackWorkspace(json)).calibration, cal);
    if (version === 13) await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /切換項需要專案格式 V13/);
  }
});
test('a load of its own for each port asks for format 13; places that were left empty, and other methods, do not', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal)));
  for (const family of ['lrm', 'lrrm']) for (const [places, version] of [[{ 'match-line': s.id }, 13], [{ 'match-value0': s.id, 'match-value1': '' }, 13], [{ 'match-value1': s.id }, 13], [{ 'match-line': '', 'match-value0': '', 'match-value1': '' }, 10]]) {
    const cal = { ...full(s.id), family, chosen: { 2: places, 4: {} } }, json = await pack(cal); assert.equal(json.version, version, JSON.stringify(places)); assert.deepEqual((await unpackWorkspace(json)).calibration, cal);
    if (version === 13) { assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /兩埠各自的匹配值需要專案格式 V13/); }
  }
  assert.ok((await pack({ ...full(s.id), family: 'solt', chosen: { 2: { 'match-line': s.id }, 4: {} } })).version < 13);
});
test('lines whose impedance comes from a load ask for format 12; a typed value, another method or no load do not', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), loads = { dut: s.id, 'line-load0': s.id, 'line-load1': s.id }, base = { ...full(s.id), lineOhms: '', chosen: { 2: loads, 4: {} } }, pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal)));
  for (const family of ['trl', 'mtrl']) { const cal = { ...base, family }, json = await pack(cal); assert.equal(json.version, 12); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 11 }), /V12/); }
  for (const more of [{ lineOhms: '46' }, { family: 'solt' }, { ports: 4 }, { chosen: { 2: { ...loads, 'line-load1': '' }, 4: {} } }]) { const cal = { ...base, ...more }, json = await pack(cal); assert.equal(json.version, 7, JSON.stringify(more)); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); }
});
test('lengths that come from the files ask for format 12; typed ones and projects from before do not, and stay as they are', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), { lengths, ...rest } = full(s.id), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal)));
  for (const more of [{ lengths: {} }, { lengths, autoLengths: true }]) { const cal = { ...rest, ...more }, json = await pack(cal); assert.equal(json.version, 12); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); }
  for (const more of [{ lengths }, { lengths, autoLengths: false }, { lengths: {}, autoLengths: false }, { lengths: {}, plane: 'thru-ends' }, { lengths: {}, family: 'solt' }, { lengths, autoLengths: true, family: 'solt' }, { lengths, autoLengths: true, plane: 'thru-ends' }]) { const cal = { ...rest, ...more }, json = await pack(cal); assert.equal(json.version, 7, JSON.stringify(more)); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); }
  await assert.rejects(unpackWorkspace({ ...await pack({ ...rest, lengths, autoLengths: true }), version: 11 }), /線長需要專案格式 V12/); assert.throws(() => parseCalibration({ ...rest, lengths, autoLengths: 'yes' }, new Set([s.id])), /格式錯誤/);
});
test('standards of waveguide ask for format 13, and an older number on the file is refused; coaxial ones change nothing', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal)));
  { const cal = { ...full(s.id), tangent: '0.02' }, json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /損耗正切需要專案格式 V13/); assert.throws(() => parseCalibration({ ...full('a'), tangent: .02 }, new Set(['a'])), /格式錯誤/); }
  for (const more of [{ cutoff: '39.8745' }, { cutoff: '39.8745', aspect: '0.45' }]) { const cal = { ...full(s.id), family: 'solt', ...more }, json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /波導的標準件需要專案格式 V13/); }
  assert.ok((await pack({ ...full(s.id), family: 'solt' })).version < 13); assert.throws(() => parseCalibration({ ...full('a'), cutoff: 39.8745 }, new Set(['a'])), /格式錯誤/); assert.ok(!('cutoff' in parseCalibration(full('a'), new Set(['a']))));
});
test('a resistance of the match that was typed in asks for format 13; without one the format is as before', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal)));
  for (const more of [{ family: 'lrm' }, { family: 'lrrm' }, { lineOhms: '', chosen: { 2: { dut: s.id, 'line-load0': s.id, 'line-load1': s.id }, 4: {} } }]) {
    const cal = { ...full(s.id), ...more, loadOhms: '49.3' }, json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /直流電阻需要專案格式 V13/);
  }
  assert.throws(() => parseCalibration({ ...full('a'), loadOhms: 49.3 }, new Set(['a'])), /校正設定/); assert.ok(!('loadOhms' in parseCalibration(full('a'), new Set(['a']))));
});
test('the inductance of the solder bridge asks for format 13; without it the pads keep format 10', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), cal = { ...full(s.id), padInductance: '80', padBridge: '95' }, pack = async q => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, q))), json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal);
  assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /短接焊墊自己的電感需要專案格式 V13/); const { padBridge: _b, ...before } = cal; assert.equal((await pack(before)).version, 10); assert.throws(() => parseCalibration({ ...cal, padBridge: 95 }, new Set([s.id])), /校正設定/);
});
test('pads of a part on one port ask for format 13, at either port; those of a part between two keep format 10', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async q => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, q)));
  for (const key of ['pad-open0', 'pad-short0', 'pad-open1', 'pad-short1']) for (const id of [s.id, '']) {
    const cal = { ...full(s.id), family: 'sol', chosen: { 2: { dut: s.id, [key]: id }, 4: {} } }, json = await pack(cal); assert.equal(json.version, 13, key); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); assert.deepEqual((await unpackProject(await packBinary([s], [], null, undefined, undefined, undefined, cal))).calibration, cal);
    await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /一埠待測件的焊墊需要專案格式 V13/);
  }
});
test('a result is not kept once one of its files is gone; the other settings are', () => {
  const kept = storedCalibration(full('gone'), new Set()); assert.equal(kept.solved, undefined); assert.deepEqual(kept.chosen[2], { isolation: '' }); assert.equal(kept.lineOhms, '49');
});
test('further devices are kept, and a project from before them still opens', () => {
  const ids = new Set(['a', 'b']), s = { ...full('a'), more: { 2: ['b'], 4: [] } }; assert.deepEqual(parseCalibration(s, ids).more, s.more); const { more, ...old } = s; assert.deepEqual(parseCalibration(old, ids).more, { 2: [], 4: [] });
  const left = storedCalibration(s, new Set(['a'])); assert.deepEqual(left.more[2], []); assert.equal(left.solved, undefined); for (const bad of [['b', 'b'], ['c'], [''], 'b']) assert.throws(() => parseCalibration({ ...s, more: { 2: bad, 4: [] } }, ids), /校正設定/);
});
test('a damaged setup is refused', () => {
  const ids = new Set(['a']), good = full('a'); parseCalibration(good, ids);
  for (const bad of [null, [], { ...good, family: 'x' }, { ...good, ports: 3 }, { ...good, lines: 9 }, { ...good, lineOhms: 'x'.repeat(81) }, { ...good, chosen: { 2: { dut: 'b' }, 4: {} } }, { ...good, lengths: { '__proto__x': '1' } }, { ...good, standards: { ...good.standards, open: { kind: 'unknown', values: {} } } }, { ...good, solved: {} }, { ...good, solved: { b: good.solved.a } }, { ...good, solved: { a: { common: true, check: { points: 1, solved: 2, values: [] } } } }, { ...good, solved: { a: { common: true, check: { points: 3, solved: 2, values: [NaN] } } } }]) assert.throws(() => parseCalibration(bad, ids), /校正設定/);
});
test('a stored result is compared by value and by number of points', () => {
  const row = (hz, v) => ({ hz, s: [[{ re: v, im: 0 }]] }), o = v => ({ ports: 1, z0: 50, rows: [row(1, v), { hz: 2, reason: 'x' }, row(3, .25)] }), a = resultCheck(o(.5));
  assert.deepEqual(a, { points: 3, solved: 2, values: [.5, 0, .25, 0] }); assert.equal(checkDistance(a, resultCheck(o(.5))), 0); assert.ok(Math.abs(checkDistance(a, resultCheck(o(.6))) - .1) < 1e-12); assert.equal(checkDistance(a, { ...a, solved: 1 }), Infinity);
});
test('looking around is not a change to save, a setting is', () => {
  const w = new WorkspaceController(), r = w.revision; w.setCalibration({ ...emptyCalibration, family: 'trl' }, true); assert.equal(w.revision, r); assert.equal(w.snapshot().calibration.family, 'trl'); w.setCalibration(full('a')); assert.equal(w.revision, r + 1); w.reset([], []); assert.equal(w.calibration, undefined);
});
test('other thrus between four ports ask for format 13, the star does not', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal))), of = (four, more = {}) => { const q = full(s.id); return { ...q, family: 'solt', ports: 4, chosen: { 2: {}, 4: four }, ...more } };
  for (const cal of [of({ thru12: s.id }, { joins: '12,34,13' }), of({ thru12: s.id }, { joins: '12,34,13?' }), of({ thru34: s.id })]) { const json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), /四埠直通的其他接法需要專案格式 V13/) }
  assert.ok((await pack(of({ thru12: s.id, thru13: s.id, thru14: s.id }))).version < 13); for (const joins of ['12,34', '', null, '12,13,14?']) assert.throws(() => parseCalibration(of({}, { joins }), new Set([s.id])), /校正設定/);
});
test('switch terms from a state file, and a thru that reflects nothing, ask for format 13', async () => {
  const s = await file('a.csv', 'x,y\n1,2\n'), pack = async cal => JSON.parse(JSON.stringify(await packWorkspace([s], [], undefined, undefined, null, undefined, cal))), thru = (kind, values) => { const q = full(s.id); return { ...q, family: 'solt', chosen: { 2: {}, 4: {} }, standards: { ...q.standards, thru: { kind, values } } }; };
  const state = { ...full(s.id), family: 'solt', chosen: { 2: { switch0: s.id, switch1: s.id, 'switch-state': s.id }, 4: {} } }, { 'switch-state': _, ...plain } = state.chosen[2];
  for (const [cal, why] of [[state, /由儀器校正檔算出的切換項需要專案格式 V13/], [thru('unknown', { matched: '1' }), /當作沒有反射的直通需要專案格式 V13/]]) { const json = await pack(cal); assert.equal(json.version, 13); assert.deepEqual((await unpackWorkspace(json)).calibration, cal); await assert.rejects(unpackWorkspace({ ...json, version: 12 }), why); }
  for (const cal of [{ ...state, chosen: { 2: plain, 4: {} } }, thru('unknown', {}), thru('ideal', { matched: '1' })]) assert.ok((await pack(cal)).version < 13);
});
