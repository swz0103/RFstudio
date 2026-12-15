"""Software-contract tests, NOT physical calibration accuracy evidence.
Run from repo root: python -m unittest discover -s tools -p 'test_compare_kit_calibration.py'
"""
import unittest
from unittest.mock import patch
import numpy as np
from compare_kit_calibration import compare_networks, roles, run, verification_summary, check_source_identity


class Network:
    def __init__(self, values):
        self.s=np.asarray(values,dtype=complex).reshape(-1,1,1)
        self.f=np.arange(1,len(self.s)+1,dtype=float)
        self.z0=np.full((len(self.s),1),50.)
    def __len__(self):
        return len(self.f)


def report(valid):
    return {"valid":valid,"original_indices":list(range(len(valid)))}


class ComparisonTests(unittest.TestCase):
    def test_equal(self):
        a=Network([0,1j])
        result=compare_networks(a,report([True,True]),a,report([True,True]),0.01)
        self.assertTrue(result["full_pass"])
        self.assertEqual(result["max_abs_delta"],0.)

    def test_invalid_is_not_pass(self):
        a=Network([0,1j])
        result=compare_networks(a,report([True,False]),a,report([True,True]),0.01)
        self.assertFalse(result["full_pass"])
        self.assertEqual(result["passed"],1)
        self.assertIsNone(result["rows"][1]["element_abs_delta"])

    def test_complex_error(self):
        a,b=Network([0,0]),Network([0,0.03+0.04j])
        result=compare_networks(a,report([True,True]),b,report([True,True]),0.01)
        self.assertFalse(result["full_pass"])
        self.assertAlmostEqual(result["max_abs_delta"],0.05)
        self.assertAlmostEqual(result["rms_abs_delta"],0.05/np.sqrt(2))

    def test_grid_refused(self):
        a,b=Network([0,0]),Network([0,0])
        b.f+=1
        with self.assertRaises((ValueError,RuntimeError)):
            compare_networks(a,report([True,True]),b,report([True,True]),0.01)

    def test_coverage_only_is_not_full_pass(self):
        result=verification_summary(dict(rows=[{"status":"pass"},{"status":"uncompared"}],max_abs_delta=0.001))
        self.assertTrue(result["overlap_pass"])
        self.assertFalse(result["full_pass"])
        self.assertEqual(result["coverage_fraction"],0.5)

    def test_invalid_is_not_coverage_only(self):
        result=verification_summary(dict(rows=[{"status":"invalid"},{"status":"pass"}],max_abs_delta=0.001))
        self.assertFalse(result["overlap_pass"])
        self.assertEqual(result["invalid"],1)

    def test_substitution_source_identity(self):
        baseline=dict(source_sha256={"dut":"a","known_0":"b","known_1":"c"})
        expected=dict(source_sha256={"dut":"a","known_0":"d","known_1":"c"})
        models={"known_0":{"sha256":"d"}}
        check_source_identity(baseline,expected,{"known_0"},models,False)
        changed=dict(source_sha256={"dut":"a","known_0":"d","known_1":"e"})
        with self.assertRaises(ValueError):
            check_source_identity(baseline,changed,{"known_0"},models,False)

    def test_solt_roles(self):
        cal={"method":"solt","reflect_input":"separate-s1p",
             "known_reflect_pairs":[["a","b"],["c","d"],["e","f"]],
             "known_thrus":["t"]}
        result=roles(cal)
        self.assertEqual(len(result),7)
        self.assertEqual(result[-1],("known_thru_0",("known_thrus",0),"thru"))

    @patch("compare_kit_calibration.fit")
    @patch("compare_kit_calibration.solve")
    def test_rejected_fit_never_runs_second_calibration(self,solve,fit):
        cal={"method":"sol","known":["a","b","c"],"verification":{}}
        fits={f"known_{i}":{"kind":kind} for i,kind in enumerate(("open","short","load"))}
        a=Network([0,0])
        ar=dict(source_sha256={k:k for k in fits},target_ohms=50.,
                verification=dict(rows=[{"status":"pass"},{"status":"uncompared"}],max_abs_delta=0.))
        solve.return_value=(a,ar)
        fit.side_effect=[(None,dict(source_sha256=k,referenceZ0=50.,accepted=False)) for k in fits]
        result=run(dict(calibration=cal,fits=fits,max_calibration_delta=0.01))
        self.assertEqual(result["status"],"fit-refused")
        self.assertEqual(solve.call_count,1)
        self.assertIsNone(result["coefficient_based"])


if __name__=="__main__":
    unittest.main()
