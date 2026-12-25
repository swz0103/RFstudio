"""Numerical acceptance regressions; synthetic inputs are not physical qualification."""
import sys
import unittest
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import OnePort
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tests/reference/engine'))
from calibration_engine import reflection_identifiability,standard_reconstruction

class AcceptanceTests(unittest.TestCase):
    def networks(self,values):
        return [rf.Network(f=[1e9,2e9],s=np.asarray(v,complex).reshape(2,1,1),z0=50) for v in values]

    def test_rank_loss_is_rejected_per_frequency(self):
        known=self.networks([[-1,.2],[0,.2],[1,.2]])
        measured=self.networks([[.01+.8*g/(1-.1*g) for g in n.s[:,0,0]] for n in known])
        valid,report=reflection_identifiability(measured,known,1)
        self.assertEqual(valid.tolist(),[True,False])
        self.assertEqual(report['ports'][0]['rank'],[3,1])

    def test_forward_reconstruction_and_independent_holdout(self):
        known=self.networks([[-1,-1],[0,0],[1,1],[.4j,.4j]])
        measured=self.networks([[.01+.8*g/(1-.1*g) for g in n.s[:,0,0]] for n in known])
        cal=OnePort(measured=measured,ideals=known);cal.run()
        valid,report=standard_reconstruction(cal,measured,known,1,maximum=1e-12)
        self.assertTrue(valid.all())
        hold=self.networks([[.23+.17j,.12-.31j]])[0]
        raw=hold.copy();raw.s=.01+.8*hold.s/(1-.1*hold.s)
        np.testing.assert_allclose(cal.apply_cal(raw).s,hold.s,atol=1e-12,rtol=1e-12)
        measured[-1].s+=.01
        valid,report=standard_reconstruction(cal,measured,known,1,maximum=1e-4)
        self.assertFalse(valid.any())

    def test_threshold_cannot_weaken_numerical_rank_floor(self):
        known=self.networks([[-1,-1],[0,0],[1,1]])
        for value in [0,-1,True,float('nan'),1,1e-20]:
            with self.assertRaises(ValueError):
                reflection_identifiability(known,known,1,minimum=value)

if __name__=='__main__':unittest.main()
