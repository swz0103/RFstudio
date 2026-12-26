"""Check that the multiline comparisons ran on every data set and kept their limits, after all of them have been written.
Physical accuracy needs uncertainty and traceability, which calibration_qualification.py records."""
import json,re
from pathlib import Path
from reference_multiline_joint import NIST_LIMIT,TUG_LIMIT
root=Path('release/public-solt')
reports=['nist-2970/rf-studio-multiline.json',*[f'tug-{d}-multiline{m}.json' for d in ['mpi','cascade'] for m in ['','-author-plane']]]
summary={};issues=[]
for name in reports:
    try:
        q=json.loads((root/name).read_text());ref=q.get('published_tug') or {}
        summary[name]={k:q.get(k) for k in ['points','estimated','refused','tug_max_complex_s_error','max_complex_s_error','tug_vs_nist_max_complex_s_error','reflect_leak_effect']}
        if not ref.get('source_files') or not ref.get('paper_dois'):issues.append(name+': published reference missing')
        elif any(not re.fullmatch('[a-f0-9]{64}',v.get('sha256','')) for v in ref['source_files'].values()):issues.append(name+': invalid reference hash')
        if not q.get('points') or q.get('estimated')!=q.get('points'):issues.append(name+': points refused')
        if not q['tug_max_complex_s_error']<TUG_LIMIT or not q['max_complex_s_error']<NIST_LIMIT:issues.append(name+': over the limit')
    except Exception as e:issues.append(f'{name}: {type(e).__name__}: {e}')
root.mkdir(parents=True,exist_ok=True)
(root/'multiline-literature-evidence.json').write_text(json.dumps(dict(reports=summary,issues=issues,scope='numerical comparison only; physical qualification unchanged'),indent=2,allow_nan=False))
print(json.dumps(dict(reports=len(summary),issues=issues)),flush=True)
assert not issues
