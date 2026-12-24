"""Reference fits from SciPy, for tests/unit/table-and-figure.test.cjs. Run: python3 generate.py"""
import json, pathlib
import numpy as np
from scipy.optimize import curve_fit
from scipy.stats import iqr

rng = np.random.default_rng(20261224)
CASES = {
    "line": (lambda x, a, b: a + b * x, np.linspace(0, 10, 25), (1.5, -0.3), 0.05, (1, 1)),
    "cubic": (lambda x, a, b, c, d: a + b * x + c * x**2 + d * x**3, np.linspace(-3, 3, 41), (1, -2, 0.5, 0.3), 0.2, (1, 1, 1, 1)),
    "exp": (lambda x, y0, A, t: y0 + A * np.exp(-x / t), np.linspace(0, 8, 60), (0.4, 3.0, 1.7), 0.04, (0.5, 2, 2)),
    "gauss": (lambda x, y0, A, xc, w: y0 + A * np.exp(-(((x - xc) / w) ** 2) / 2), np.linspace(1, 5, 81), (0.1, 2.0, 2.9, 0.35), 0.03, (0, 1, 3, 0.5)),
    "lorentz": (lambda x, y0, A, xc, w: y0 + A / (1 + ((x - xc) / w) ** 2), np.linspace(1, 5, 81), (-30, 25.0, 3.1, 0.2), 0.3, (-29, 20, 3, 0.3)),
    "loss": (lambda x, a, b: a * np.sqrt(x) + b * x, np.linspace(0.1, 40, 120), (-0.12, -0.021), 0.01, (1, 1)),
    "power": (lambda x, a, b: a * x**b, np.linspace(0.5, 20, 40), (2.2, 0.63), 0.05, (1, 1)),
}
out = {}
for name, (f, x, truth, noise, start) in CASES.items():
    y = f(x, *truth) + rng.normal(0, noise, x.size)
    p, cov = curve_fit(f, x, y, p0=start, xtol=1e-14, ftol=1e-14, gtol=1e-14, maxfev=100000)
    r = y - f(x, *p)
    out[name] = dict(x=x.tolist(), y=y.tolist(), start=list(start), value=p.tolist(), error=np.sqrt(np.diag(cov)).tolist(),
                     r2=float(1 - (r @ r) / ((y - y.mean()) @ (y - y.mean()))), rmse=float(np.sqrt(np.mean(r * r))))
v = rng.normal(5, 2, 300)
edges = np.histogram_bin_edges(v, 12)
out["histogram"] = dict(values=v.tolist(), counts=np.histogram(v, 12)[0].tolist(), centres=((edges[1:] + edges[:-1]) / 2).tolist(),
                        bins=int(np.ceil((v.max() - v.min()) / (2 * iqr(v) / 300 ** (1 / 3)))))
pathlib.Path(__file__).with_name("reference.json").write_text(json.dumps(out))
