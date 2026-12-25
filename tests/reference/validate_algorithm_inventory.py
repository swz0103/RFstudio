"""Inventory gate: every scoped TypeScript module needs explicit evidence status.
No automatic physical pass; missing external evidence is visible, not fabricated."""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[2]
registry=json.loads((root/'tests/fixtures/algorithm-evidence-inventory.json').read_text())
actual={str(p.relative_to(root)) for folder in ('rf-core','analysis','calibration','chart','rf-tools') for p in (root/'packages'/folder).rglob('*.ts')}
actual.update(str(p.relative_to(root)) for p in (root/'packages'/'app').glob('worksheet-spectrum.ts'))
groups=registry['groups'];listed=[p for g in groups for p in g['paths']]
assert len(listed)==len(set(listed)), 'duplicate module assignment'
assert set(listed)==actual,dict(unclassified=sorted(actual-set(listed)),stale=sorted(set(listed)-actual))
assert len({g['family'] for g in groups})==len(groups)
for g in groups:
    assert all(g[k] for k in ('family','paths','basis','status','gap'))
    assert isinstance(g['evidence'],list)
print(json.dumps(dict(modules=len(actual),families=len(groups),scope=registry['scope'],unqualified_or_partial=len(groups)),ensure_ascii=False))
