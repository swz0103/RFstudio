// Runs jobs of the product for reference_standard_errors.py: reads them as JSON, gives results, 95 % radii and shares.
const B = require('node:path').resolve(process.env.RF_BUILD ?? 'build') + '/packages/calibration/', { runCalibration } = require(B + 'workflow'), { errorRange } = require(B + 'error-range');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); let made = 0;
const pick = (f, v) => { const ports = v.length === 2 * f.length ? 1 : 2; return { ports: ports === 2 ? [0, 1] : [0], network: { sourceId: 'n' + ++made, ports, waveDef: 'power', z0: Array(ports).fill({ re: 50, im: 0 }), freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * f.length).fill(1) } }; };
(async () => {
  const out = [];
  for (const q of x.jobs) {
    const p = v => v.s ? { ...pick(q.f, v.s), ports: [v.port] } : pick(q.f, v), pair = v => v.map(p), lines = q.lines?.map(l => ({ lengthM: l.length, picks: [p(l.s)] }));
    const made = lines ? { method: lines.length > 2 ? 'mtrl' : 'trl', lines, reflect: [pair(q.reflect)], reflectKind: q.kind, plane: q.plane ?? 'thru-midpoint', permittivity: q.er, ...(q.load ? { load: pair(q.load), loadOhms: q.loadOhms } : {}), ...(q.lineOhms ? { lineOhms: q.lineOhms } : {}) }
      : { method: q.method, thru: q.method === 'solt' ? [p(q.thru)] : p(q.thru), measured: Object.fromEntries(Object.entries(q.measured).map(([k, v]) => [k, pair(v)])), ...(q.method === 'solt' ? { definitions: Object.fromEntries(['short', 'open', 'load', 'thru'].map(k => [k, q.known?.[k] ? { kind: 'file', picks: [p(q.known[k])] } : { kind: 'ideal' }])) } : { loadOhms: q.loadOhms }) };
    for (const d of q.duts) {
      const job = { ...made, dut: p(d) }, o = await runCalibration(job), rep = q.repeat, e = rep && await errorRange(job, o, rep, q.tolerance ?? {});
      out.push({ s: o.rows.map(r => r.s ? r.s.flat().flatMap(z => [z.re, z.im]) : null), lengths: o.lengths, gamma: o.rows.map(r => r.gamma ? [r.gamma.re, r.gamma.im] : null), ...(e ? { radius: e.radius(rep).map(m => m ? m.flat() : null), shares: e.shares?.(rep), told: e.told, runs: e.runs } : {}) });
    }
  }
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
