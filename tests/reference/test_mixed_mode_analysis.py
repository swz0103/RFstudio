"""Synthetic boundary regression only; not physical accuracy evidence."""
import sys
import tempfile
from pathlib import Path
import unittest
import numpy as np
import skrf as rf
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tests/reference/engine"))
from mixed_mode_analysis import solve

class MixedModeTest(unittest.TestCase):
    def test_all_orders_and_polarity(self):
        # Distinct asymmetric elements make swapped ports and signs observable.
        rng=np.random.default_rng(370)
        s=(rng.normal(size=(5,4,4))+1j*rng.normal(size=(5,4,4)))*0.05
        t=np.array([[1,-1,0,0],[0,0,1,-1],[1,1,0,0],[0,0,1,1]])/np.sqrt(2)
        expected=t@s@t.T
        f=rf.Frequency.from_f(np.arange(1,6)*1e9,unit="Hz")
        with tempfile.TemporaryDirectory() as td:
            for order,permutation in {"first":[0,2,1,3],"second":[0,1,2,3],"third":[0,1,3,2]}.items():
                with self.subTest(order=order):
                    n=rf.Network(frequency=f,s=s[:,permutation,:][:,:,permutation],z0=50)
                    n.write_touchstone(str(Path(td)/order))
                    report=solve(str(Path(td)/(order+".s4p")),order)
                    for key,rows,cols in (("SDD",slice(0,2),slice(0,2)),("SDC",slice(0,2),slice(2,4)),("SCD",slice(2,4),slice(0,2)),("SCC",slice(2,4),slice(2,4))):
                        a=np.asarray(report[key+"_ri"])
                        np.testing.assert_allclose(a[...,0]+1j*a[...,1],expected[:,rows,cols],rtol=0,atol=1e-12)
                    np.testing.assert_allclose(np.asarray(report["reference_impedance_ri"])[...,0],np.tile([100,100,25,25],(5,1)),rtol=0,atol=1e-12)
                    self.assertFalse(report["physical_qualification"])

if __name__=="__main__":
    unittest.main()
