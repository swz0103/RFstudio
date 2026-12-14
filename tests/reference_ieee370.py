"""Public upstream fixture regression, not independent physical qualification."""
import hashlib
import json
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import IEEEP370_SE_NZC_2xThru, IEEEP370_SE_ZC_2xThru
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from ieee370_deembedding import solve
from calibration_engine import write_verified_touchstone

BASE="https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/skrf/calibration/tests/deembed/"
FILES={"s2xthru.s2p":"0bade20fa080acc070a60c780e05e6ccc519978e",
       "fdf.s2p":"76773081fed28e0388da2b3a05c1b471f924f615"}

def main():
    with tempfile.TemporaryDirectory() as td:
        root=Path(td)
        for name,expected in FILES.items():
            with urlopen(BASE+name,timeout=60) as response:
                raw=response.read(32*1024*1024+1)
            assert len(raw)<=32*1024*1024
            assert hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==expected
            (root/name).write_bytes(raw)
        thru=rf.Network(str(root/"s2xthru.s2p"))
        fdf=rf.Network(str(root/"fdf.s2p"))
        for method in ("nzc","zc"):
            config=dict(method=method,two_x_thru="s2xthru.s2p",fixture_dut_fixture="fdf.s2p")
            actual,report=solve(config,root)
            engine=(IEEEP370_SE_NZC_2xThru(thru.copy(),z0=50)
                    if method=="nzc" else IEEEP370_SE_ZC_2xThru(thru.copy(),fdf.copy(),z0=50))
            expected=engine.deembed(fdf.copy())
            np.testing.assert_array_equal(actual.f,expected.f)
            np.testing.assert_allclose(actual.s,expected.s,rtol=0,atol=1e-12)
            write_verified_touchstone(actual,root,method)
            assert report["physical_qualification"] is False
            print(json.dumps(dict(method=method,points=len(actual.f),
                maximum_wrapper_delta=float(np.max(np.abs(actual.s-expected.s))),
                maximum_self_deembed_delta=report["maximum_self_deembed_delta"],
                scope="Upstream fixture regression; physical provenance unverified")))
        try:
            solve(dict(method="mm-nzc",two_x_thru="s2xthru.s2p",fixture_dut_fixture="fdf.s2p"),root)
        except ValueError as exc:
            assert "port_order" in str(exc)
        else:
            raise AssertionError("Missing mixed-mode port order accepted")

if __name__=="__main__":
    main()
