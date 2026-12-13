"""Validate literature-linked reference reports AFTER retaining all failures.
Only numerical path equivalence is gated here; independent physical accuracy
continues to require uncertainty and traceability in calibration_qualification.py."""
import json,re
from pathlib import Path
root=Path('release/public-solt')
reports=['nist-2970/rf-studio-shortest-dual-reference.json','nist-2970/rf-studio-all-pair-trace.json',
         *[f'tug-{d}-{m}.json' for d in ['mpi','cascade'] for m in ['joint-research','all-pair-trace','author-plane']]]
summary={};issues=[]
for name in reports:
    try:
        q=json.loads((root/name).read_text());ref=q.get('published_tug') or {}
        entry={k:q.get(k) for k in ['points','estimated','refused','wave_chain_compared','wave_chain_max_error','wave_chain_failure_hz','published_tug_error','tug_max_complex_s_error','tug_vs_nist_max_complex_s_error']}
        summary[name]=entry
        if q.get('published_tug_error') or not ref.get('source_files') or not ref.get('paper_dois'):issues.append(name+': published reference missing or failed')
        elif any(not re.fullmatch('[a-f0-9]{64}',v.get('sha256','')) for v in ref['source_files'].values()):issues.append(name+': invalid reference hash')
        if not q.get('estimated') or q.get('wave_chain_compared')!=q.get('estimated') or q.get('wave_chain_failure_hz')!=[]:issues.append(name+': wave/chain comparison failed or absent')
    except Exception as e:issues.append(f'{name}: {type(e).__name__}: {e}')
root.mkdir(parents=True,exist_ok=True)
(root/'multiline-literature-evidence.json').write_text(json.dumps(dict(reports=summary,issues=issues,scope='numerical comparison only; physical qualification unchanged'),indent=2,allow_nan=False))
print(json.dumps(dict(reports=len(summary),issues=issues)),flush=True)
assert not issues
