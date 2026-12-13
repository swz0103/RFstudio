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

def compare_wave_coefficients(report,wave_rows,ports):
    """Independent NumPy wave / Mobius solver reference, not wrapper parity.
    Physical coefficient names are mapped explicitly; derived switch terms
    and k are not part of the conventional twelve-term coefficient count.
    """
    names={"directivity":"directivity","sourceMatch":"source match",
           "reflectionTracking":"reflection tracking","loadMatch":"load match",
           "transmissionTracking":"transmission tracking","isolation":"isolation"}
    deltas={}
    for direction in (("forward","reverse") if ports==2 else (None,)):
        for key,label in names.items():
            if ports==1 and key not in ("directivity","sourceMatch","reflectionTracking"):continue
            name=f"{direction} {label}" if direction else label
            expected=np.asarray([r[direction][key] if direction else r[key] for r in wave_rows])
            ri=np.asarray(report["coefficients"][name])
            actual=ri[...,0]+1j*ri[...,1]
            np.testing.assert_array_equal(actual.shape,expected.shape)
            np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
            deltas[name]=float(np.max(abs(actual-expected)))
    assert len(deltas)==(12 if ports==2 else 3)
    return deltas
