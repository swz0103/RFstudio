"""Extraction view of the product against an independent ABCD model and the file it was fitted to."""
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import skrf as rf
from kit_abcd_reference import model
from product import Extraction

ROOT = Path(__file__).resolve().parents[2]


def extracted(path, kind, low, high, limit=.01):
    """The same extraction without the page, at full precision; the range is in GHz."""
    job = dict(path=str(path), kind=kind, min=low * 1e9, max=high * 1e9, limit=limit)
    return json.loads(subprocess.check_output(['node', str(ROOT / 'tests/reference/kit_extract_cli.cjs')], cwd=ROOT, input=json.dumps(job).encode()))


def entered(kind, values):
    """The definition the page calculates with after 用在校正: the values its fields show, in SI units."""
    scale = {f'{letter}{i}': 10.0 ** power for letter, powers in (('C', (-15, -27, -36, -45)), ('L', (-12, -24, -33, -42))) for i, power in enumerate(powers)}
    scale['電感'] = 1e-12
    names = {'電阻': 'loadRealOhm', '電抗': 'loadImagOhm', '電感': 'loadHenries'}
    return dict(kind=kind, referenceZ0=50, offset=dict(delayPs=values['延遲'], lossGohmPerS=values['損耗'], offsetZ0=values['線阻抗']),
                parametersSI={names.get(k, k): v * scale.get(k, 1) for k, v in values.items() if k in scale or k in names})


def use(page, path, kind, low, high):
    """Extract a standard in the page and take it into the calibration; returns the definition in use."""
    view = Extraction(page)
    title = view.solve(kind, Path(path).name, low, high)
    assert '的參數' in title, title
    used, fit = entered(kind, view.use()), extracted(path, kind, low, high)
    for part in ('offset', 'parametersSI'):
        for key, value in used[part].items():
            # Six digits in the fields, and what delay, impedance and coefficients may shift among each other.
            np.testing.assert_allclose(value, fit[part].get(key, 0), rtol=1e-4, atol=0)
    return used


def check(page, path, kind, low, high, limit=None):
    """Fit in the page, take the model file, and compare it with the reconstruction and with the measurement.

    The file must be in the project. Returns the fit, with the model file and the largest error found here."""
    path = Path(path)
    view = Extraction(page)
    title = view.solve(kind, path.name, low, high)
    fit = extracted(path, kind, low, high)
    measured = rf.Network(str(path))
    used = (measured.f >= low * 1e9) & (measured.f <= high * 1e9)
    assert ('的參數' if fit['accepted'] else '不合') in title, title
    data = view.export()
    # A model that does not hold is written as well, and the file says so itself.
    assert ('只供參考' in data.decode()) == (not fit['accepted'])
    assert view.export() == data
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / f'model.s{measured.nports}p'
        file.write_bytes(data)
        written = rf.Network(str(file))
    np.testing.assert_array_equal(written.f, measured.f[used])
    # Independent model from the coefficients. Browser and Node round differently, which moves the closest numbers a little:
    # by less than a thousandth of the accepted difference.
    np.testing.assert_allclose(written.s, model(fit, written.f), rtol=0, atol=1e-5)
    error = float(np.max(np.abs(written.s - measured.s[used])))
    assert abs(error - fit['maxError']) < 1e-5
    if limit is not None:
        assert error <= limit, (path.name, error)
    return dict(fit, title=title, file=data, independentMaxError=error, view=view)
