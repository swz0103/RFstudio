"""Run calibration jobs, as plain files, in a separate process/CWD.
All accuracy inputs come from pinned external measured corpora.
Tampered hashes are software-boundary checks, not measurement evidence.
"""
import csv,hashlib,json,subprocess,sys
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]

def source(path):
    """A measured file as a job names it: its name and the hash of its exact bytes."""
    path=Path(path)
    return dict(path=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest())

def verify_engineering_tables(output,report):
    """Check every exported numerical field against the actual native report."""
    count=len(report["frequency_Hz"])
    names=sorted(report["coefficients"])
    with (output/"error-terms.csv").open(newline="",encoding="utf-8") as stream:
        reader=csv.DictReader(stream)
        for i in range(count):
            for name in names:
                row=next(reader)
                assert int(row["original_index"])==report["original_indices"][i]
                assert float(row["frequency_Hz"])==report["frequency_Hz"][i]
                assert (row["valid"]=="True")==report["valid"][i]
                assert row["term"]==name
                value=report["coefficients"][name][i]
                if value is None:
                    assert row["real"]==row["imag"]==""
                else:
                    assert [float(row["real"]),float(row["imag"])]==value
        assert next(reader,None) is None
    line=output/"line-parameters.csv"
    has_line=any(k in report for k in ("gamma_per_m_ri","line_condition","multiline_conditioning"))
    assert line.exists()==has_line
    if not has_line:return
    def equal_value(value,expected):
        if expected is None:assert value==""
        else:assert float(value)==expected
    empty=[None]*count
    with line.open(newline="",encoding="utf-8") as stream:
        reader=csv.DictReader(stream)
        for i in range(count):
            row=next(reader)
            assert int(row["original_index"])==report["original_indices"][i]
            assert float(row["frequency_Hz"])==report["frequency_Hz"][i]
            assert (row["valid"]=="True")==report["valid"][i]
            assert json.loads(row["invalid_reasons"])==report["invalid_reasons"][i]
            assert float(row["target_reference_ohm"])==report["target_ohms"]
            assert row["reference_mode"]==report["reference_mode"]
            for key,real,imag in (
                ("gamma_per_m_ri","gamma_real_per_m","gamma_imag_per_m"),
                ("effective_permittivity_ri","er_eff_real","er_eff_imag"),
                ("characteristic_impedance_ri","zc_real_ohm","zc_imag_ohm")):
                v=report.get(key,empty)[i]
                equal_value(row[real],v[0] if v is not None else None)
                equal_value(row[imag],v[1] if v is not None else None)
            v=report.get("distributed_line_model",{}).get("rows",empty)[i]
            for key in ("R_ohm_per_m","L_H_per_m","G_S_per_m","C_F_per_m",
                        "alpha_Np_per_m","beta_rad_per_m"):
                equal_value(row[key],v[key] if v is not None else None)
            mult=report.get("multiline_conditioning",{})
            pair=mult.get("best_pair_indices",empty)[i]
            equal_value(row["best_pair_first_index"],pair[0] if pair is not None else None)
            equal_value(row["best_pair_second_index"],pair[1] if pair is not None else None)
            equal_value(row["best_pair_phase_margin_deg"],mult.get("best_pair_phase_margin_deg",empty)[i])
            equal_value(row["pairs_at_least_20deg"],mult.get("pairs_at_least_20deg",empty)[i])
            equal_value(row["conditioning_metric"],mult.get("metric",empty)[i])
            assert row["conditioning_metric_name"]==mult.get("metric_name","")
            equal_value(row["line_phase_margin_deg"],report.get("line_condition",{}).get("solved_phase_distance_from_180_deg",empty)[i])
        assert next(reader,None) is None


def run_local_job(directory,name,job_bytes,kind="calibration",refuse_hash=False,refuse_verification=False):
    directory=Path(directory)
    path=directory/(name+".json")
    path.write_bytes(job_bytes)
    output=directory/(name+"-output")
    script="calibration_engine.py" if kind=="calibration" else "characterize_cal_kit.py"
    call=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine"/script),str(path),str(output)],cwd=ROOT,text=True,capture_output=True)
    if refuse_hash:
        assert call.returncode!=0 and "Source SHA-256 mismatch" in call.stderr and not output.exists(),call.stderr
        return None,None
    if refuse_verification:
        assert call.returncode!=0 and "Requested DUT verification did not pass" in call.stderr,call.stderr
        assert not list(output.glob("corrected.s?p")) and (output/"verification.csv").is_file()
        report=json.loads((output/"calibration.json").read_text(encoding="utf-8"))
        assert not report["verification"]["full_pass"]
        verify_engineering_tables(output,report)
        return None,report
    assert call.returncode==0,(call.stdout,call.stderr)
    report=json.loads((output/("calibration.json" if kind=="calibration" else "kit-fit.json")).read_text(encoding="utf-8"))
    if kind=="calibration":verify_engineering_tables(output,report)
    else:
        with (output/"candidate-instrument-entry.csv").open(newline="",encoding="utf-8") as stream:
            rows=list(csv.DictReader(stream))
        expected=report["instrument_entry"]["rows"]
        assert len(rows)==len(expected)
        for actual,record in zip(rows,expected,strict=True):
            for key in ("parameter","si_unit","entry_unit","mapping"):
                assert actual[key]==record[key]
            for key in ("si_value","entry_value","display_multiplier_to_si"):
                assert float(actual[key])==record[key]
        assert report["instrument_entry"]["roundtrip"]["passed"]
    files=list(output.glob("corrected.s?p" if kind=="calibration" else "fitted-model.s?p"))
    assert len(files)==1,files
    n=rf.Network(str(files[0]))
    values=np.asarray(report["corrected_ri" if kind=="calibration" else "modeled_ri"])
    np.testing.assert_array_equal(n.s,values[...,0]+1j*values[...,1])
    np.testing.assert_array_equal(n.f,report["frequency_Hz"])
    assert np.all(n.z0==(report["target_ohms"] if kind=="calibration" else report["referenceZ0"]))
    return n,report
