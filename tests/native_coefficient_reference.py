"""Numerical comparison of every exported complex calibration coefficient."""
import numpy as np

def compare_coefficients(report,cal):
    assert set(report["coefficients"])==set(cal.coefs)
    delta={}
    for key,value in cal.coefs.items():
        a=np.asarray(report["coefficients"][key])
        reconstructed=a[...,0]+1j*a[...,1]
        np.testing.assert_array_equal(reconstructed.shape,value.shape)
        np.testing.assert_allclose(reconstructed,value,rtol=1e-8,atol=1e-10)
        delta[key]=float(np.max(abs(reconstructed-value)))
    return delta
