"""SOLR on measured PCB microstrip boards (Hatab et al., DOI 10.1109/TIM.2026.3664542) against scikit-rf.

The standards are defined as ideal and the switch terms as zero in both programs, so this compares the
arithmetic, and the automatic choice of the sign, on real readings. It says nothing about the accuracy
of the boards."""
import hashlib
import json
import subprocess
import tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration import UnknownThru

ROOT = Path(__file__).resolve().parents[2]
BASE = 'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/0141813e80e4376f3129e9cd9efb169f536cc944/Microstrip_measurements/'
FILES = {'short': ('srm_short.s2p', 'c1d8126db143e0b45360332e522abd8420b3f0e2'), 'open': ('srm_open.s2p', '9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171'),
         'load': ('srm_match.s2p', 'cb588a5950a0f87ed3173c437e82558591769841'), 'thru': ('trl_line_0_0mm.s2p', 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee'),
         'line': ('srm_line.s2p', '5d3d0eb1fcaca5d35b0dbb7b2bb0563ea6a6abde'), 'dut': ('dut_stepline.s2p', '3e885099f206e20496ef6efc3d735a60126210a9')}
JS = """const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{runCalibration}=require('./build/packages/calibration/workflow');
const dir=process.argv[1],f=JSON.parse(process.argv[2]),read=k=>parseTouchstone(f[k],fs.readFileSync(dir+'/'+f[k],'utf8')),n=Object.fromEntries(Object.keys(f).map(k=>[k,read(k)])),both=q=>[0,1].map(p=>({network:q,ports:[p]})),all=q=>({network:q,ports:[0,1]}),ideal={kind:'ideal'};
(async()=>{const out={};for(const t of ['thru','line'])out[t]=(await runCalibration({method:'solt',dut:all(n.dut),measured:{short:both(n.short),open:both(n.open),load:both(n.load)},thru:[all(n[t])],definitions:{short:ideal,open:ideal,load:ideal,thru:{kind:'unknown'}}})).rows.map(r=>r.s?r.s.flat().flatMap(c=>[c.re,c.im]):r.reason);process.stdout.write(JSON.stringify(out))})();"""

with tempfile.TemporaryDirectory() as tmp:
    nets = {}
    for role, (name, blob) in FILES.items():
        with urlopen(BASE + name, timeout=60) as response:
            data = response.read(8 * 1024 * 1024 + 1)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        (Path(tmp) / name).write_bytes(data)
        nets[role] = rf.Network(str(Path(tmp) / name))
    answer = json.loads(subprocess.check_output(['node', '-e', JS, tmp, json.dumps({k: v[0] for k, v in FILES.items()})], cwd=ROOT, text=True))
f = nets['dut'].f
assert all(np.array_equal(n.f, f) for n in nets.values())


def known(s11, s21):
    s = np.zeros((len(f), 2, 2), complex)
    s[:, 0, 0] = s[:, 1, 1] = s11
    s[:, 0, 1] = s[:, 1, 0] = s21
    return rf.Network(f=f, s=s, z0=50, f_unit='hz')


report = dict(revision=BASE.split('/')[5], points=len(f), cases=[])
for role in ('thru', 'line'):
    failed = [r for r in answer[role] if isinstance(r, str)]
    assert not failed, (role, len(failed), failed[0])
    actual = np.array(answer[role]).reshape(len(f), 4, 2)
    actual = (actual[..., 0] + 1j * actual[..., 1]).reshape(-1, 2, 2)
    # scikit-rf needs an estimate of the thru for the sign: here from the raw phase of the board, taken back to zero at 0 Hz.
    raw = np.unwrap(np.angle(nets[role].s[:, 1, 0] / nets['thru'].s[:, 1, 0]))
    guess = known(0, np.exp(1j * raw))
    oracle = UnknownThru(measured=[nets['short'], nets['open'], nets['load'], nets[role]], ideals=[known(-1, 0), known(1, 0), known(0, 0), guess], switch_terms=None)
    oracle.run()
    expected = oracle.apply_cal(nets['dut']).s
    error = float(np.max(abs(actual - expected)))
    report['cases'].append(dict(thru=FILES[role][0], max_error=error))
    assert error < 1e-8, (role, error)
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'unknown-thru.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report))
