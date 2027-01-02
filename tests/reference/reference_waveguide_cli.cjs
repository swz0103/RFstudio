// Runs calibrations described in a JSON file: { jobs: { name: { method, dut, measured, thru?, definitions, cutoffHz? } }, models: [...] }.
// Files are paths; a definition is {kind:'ideal'|'unknown'}, {kind:'model', offset}, or {kind:'file', path}.
const fs = require('node:fs'), { createHash } = require('node:crypto'), B = '../../build/packages/';
const { parseTouchstone } = require(B + 'parsers/touchstone'), { runCalibration } = require(B + 'calibration/workflow'), { standardResponse } = require(B + 'calibration/kit-fit');
const files = new Map(), net = p => { if (!files.has(p)) { const t = fs.readFileSync(p, 'utf8'); files.set(p, { ...parseTouchstone(p, t), sourceId: createHash('sha256').update(p + t).digest('hex') }); } return files.get(p); };
const pick = ([p, ...ports]) => ({ network: net(p), ports }), flat = c => [c.re, c.im];
const define = d => d.kind === 'model' ? { kind: 'model', offset: { offsetZ0: 50, lossGohmPerS: 0, ...d.offset }, parameters: {} } : d.kind === 'file' ? { kind: 'file', picks: [pick(d.pick)] } : d;
(async () => {
  const q = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = { jobs: {}, models: [] };
  for (const m of q.models ?? []) out.models.push(m.hz.map(f => standardResponse(m.kind, { offsetZ0: 50, lossGohmPerS: 0, ...m.offset }, {}, f, 50).map(flat)));
  for (const [name, j] of Object.entries(q.jobs ?? {})) {
    const both = v => j.method === 'sol' ? pick(v) : v.map(pick);
    const job = { method: j.method, dut: pick(j.dut), measured: Object.fromEntries(Object.entries(j.measured).map(([k, v]) => [k, both(v)])), definitions: Object.fromEntries(Object.entries(j.definitions).map(([k, d]) => [k, define(d)])), ...(j.thru ? { thru: j.thru.map(pick) } : {}), ...(j.cutoffHz ? { cutoffHz: j.cutoffHz } : {}) };
    const o = await runCalibration(job);
    out.jobs[name] = { hz: o.rows.map(r => r.hz), s: o.rows.map(r => r.s ? r.s.flat().map(flat) : null), seconds: o.thruSigns?.map(t => t.seconds) };
  }
  process.stdout.write(JSON.stringify(out));
})();
