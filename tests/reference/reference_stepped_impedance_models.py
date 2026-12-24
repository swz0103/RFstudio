"""Original 30/50-ohm line families, 25 paired measured sweeps each.
Hatab et al. IEEE OJIM 2023 doi:10.1109/OJIM.2023.3315349.
Compare the published normalized 4x4 transformation against the factorized
2x2 implementation, not independently characterized absolute impedance.
"""
import csv,hashlib,io,json,subprocess,sys,tempfile,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TUGMultilineTRL
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tools"))
from convert_wave_matrices import convert_pairs
from characterize_stepped_impedance import transition_ratio,solve,MODELS,phase_diversity,compare_step_reference
from calibration_engine import write_verified_touchstone
from stage_native_package import stage
from run_rf_job import validate_sources
from reference_public_wave_matrices import REV,BASE

PINS={
"line_30__0_0mm":"77c3793aec0a81369e101fccf15ab6a629896022",
"line_30__0_5mm":"aaf2f3d7e3aa54b300597a51027d946516b39254",
"line_30__1_0mm":"f850898fb409d9ed8dd357baed85f2cb292b3dcc",
"line_30__3_0mm":"0b02641151ca64171433a7bbf8a78474eb299749",
"line_30__5_0mm":"ec9613c85e6d6b85adf8574993201c0227a3ab2a",
"line_30__6_5mm":"522cd504607de99af1b3073ebf5aa924ad3f4d4f",
"line_50__0_0mm":"a16a5c4d6cec91a85b5906b7905442eb223e5ef4",
"line_50__0_5mm":"a5c8c59c24a3f1531b04c3c7e7a159059ab00cf8",
"line_50__1_0mm":"c6ced632f778fe2259544927f444057bf1be77d4",
"line_50__3_0mm":"1139e998a2c50cce41333c4f8d6f0b4f732897b1",
"line_50__5_0mm":"c3daa6d45342216fc6e8c24bdf3c087930e93687",
"line_50__6_5mm":"b7ee54fcfd8a22ac9511e1eeeb1c7ae906d3a35f",
"open":"e4858eb83d9b394d4b3d80782674206289727af2"}
LENGTHS=[0,.0005,.001,.003,.005,.0065]
LABELS=["0_0","0_5","1_0","3_0","5_0","6_5"]

def load(name,folder):
    with urlopen(BASE+name+".zip",timeout=60) as response:
        raw=response.read(4*1024*1024+1)
    assert len(raw)<=4*1024*1024 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==PINS[name]
    expected={f"{name}_{wave}_{i:02}.s2p" for wave in ("A","B") for i in range(1,26)}
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        assert len(archive.infolist())==50 and set(archive.namelist())==expected
        assert all(0<m.file_size<=1024*1024 for m in archive.infolist())
        nets=rf.read_zipped_touchstones(archive)
    pairs=[]
    for i in range(1,26):
        pair=[]
        for wave in ("A","B"):
            filename=f"{name}_{wave}_{i:02}"
            key=next(k for k in nets if Path(k).stem==filename or k==filename)
            pair.append(nets[key])
        pairs.append(tuple(pair))
    result,diagnostic=convert_pairs(pairs,1e-10)
    expected_s=np.mean([b.s@np.linalg.inv(a.s) for a,b in pairs],axis=0)
    np.testing.assert_allclose(result.s,expected_s,atol=1e-12,rtol=1e-11)
    path=write_verified_touchstone(result,folder,name)
    return result,dict(path=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest()),hashlib.sha256(raw).hexdigest()

def full_x(coefs,i):
    # Independent explicit 4x4 formulation, based on the published X factors.
    d,s,t,D,S,T=[coefs[k][i] for k in ("forward directivity","forward source match",
      "forward reflection tracking","reverse directivity","reverse source match","reverse reflection tracking")]
    return np.kron([[T-D*S,-D],[S,1]],[[t-d*s,d],[-s,1]])

def oracle(a,b,method):
    left=[];right=[]
    for i,(g,h) in enumerate(zip(a.gamma,b.gamma,strict=True)):
        x=np.linalg.inv(full_x(a.coefs_8term,i))@full_x(b.coefs_8term,i)
        x=x/x[3,3]
        for output,diagonal,lower,upper in ((left,x[2,2],x[3,2],x[2,3]),
                                            (right,x[1,1],-x[3,1],-x[1,3])):
            d=diagonal*np.exp(2*(g+h)*.0005)
            l=lower*np.exp(2*h*.0005);u=upper*np.exp(2*g*.0005)
            if method=="tug-symmetric-transition":value=(l+u)/(d+1)
            elif method=="tug-y-z-transition":
                value=((d+l+u+1)**2-4*(d-l*u))/((d+l+u+1)**2+4*(d-l*u))
            else:
                value=-((d-l-u+1)**2-4*(d-l*u))/((d-l-u+1)**2+4*(d-l*u))
            output.append(value)
    return np.array(left),np.array(right)

def run(folder):
    nets={};sources={};hashes={}
    for name in PINS:nets[name],sources[name],hashes[name]=load(name,folder)
    configs={};cals={}
    for role,ohms in (("reference",50),("step",30)):
        names=[f"line_{ohms}__{label}mm" for label in LABELS]
        configs[role]=dict(lines=[sources[n] for n in names],lengths_m=LENGTHS,
            reflect=sources["open"],reflect_sign=1,er_est=2.5,reflect_offset_m=-.0053/2,
            transition_offset_m=.0005,reference_plane_evidence="Published geometry and transition offset")
        cal=TUGMultilineTRL(line_meas=[nets[n] for n in names],line_lengths=LENGTHS,
            reflect_meas=nets["open"],reflect_est=1,reflect_offset=-.0053/2,er_est=2.5,ref_plane=0.)
        cal.run();cals[role]=cal
    a,b=cals["reference"],cals["step"]
    # Fixed diagnostic side-disagreement limit, not a physical acceptance criterion.
    limit=.01
    base=dict(**configs,switch_state="resolved-before-import",
        acquisition_evidence="Published original paired A/B waves; means derived from 25 sweeps per standard",
        transition_model_evidence="Published models 1, 2 and 3 evaluated separately; no DUT selection",
        maximum_side_disagreement=limit,minimum_rcond=1e-10,minimum_denominator=1e-12)
    # Independent pairwise distance from the nearest n*180 degree phase.
    phase={}
    for role,cal in cals.items():
        expected=np.array([max(abs(p-180*round(p/180)) for i in range(len(LENGTHS))
            for j in range(i+1,len(LENGTHS))
            for p in [float(g.imag*(LENGTHS[j]-LENGTHS[i])*180/np.pi)]) for g in cal.gamma])
        np.testing.assert_allclose(phase_diversity(cal.gamma,LENGTHS),expected,rtol=1e-10,atol=1e-10)
        phase[role]=expected
    studies={};gated_reports={}
    for method in sorted(MODELS):
        l,r=oracle(a,b,method)
        values=transition_ratio(a.coefs_8term,b.coefs_8term,a.gamma,b.gamma,.0005,.0005,limit,1e-10,1e-12,method)
        mask=values["finite"]
        assert mask.any()
        np.testing.assert_allclose(values["left"][mask],l[mask],rtol=1e-9,atol=1e-11)
        np.testing.assert_allclose(values["right"][mask],r[mask],rtol=1e-9,atol=1e-11)
        ratio=(1+(l+r)/2)/(1-(l+r)/2)
        np.testing.assert_allclose(values["ratio"][mask],ratio[mask],rtol=1e-9,atol=1e-11)
        report=solve(dict(base,stepped_impedance_method=method),folder)
        assert not report["physical_qualification"] and not report["absolute_anchor_provided"]
        assert report["valid_points"]==int(values["valid"].sum())
        assert report["full_original_grid_evaluated"] and report["full_original_grid_accepted"]==report["accepted"]
        assert all(bool(row["invalid_reasons"])!=row["valid"] for row in report["rows"])
        assert all(row["anchored_step_impedance_ohm_ri"] is None for row in report["rows"])
        for i,row in enumerate(report["rows"]):
            if row["valid"]:np.testing.assert_allclose(complex(*row["accepted_impedance_ratio_ri"]),ratio[i],rtol=1e-9,atol=1e-11)
            else:assert row["accepted_impedance_ratio_ri"] is None
        assert not report["phase_gate"]["enabled"]
        np.testing.assert_allclose([row["reference_best_line_phase_margin_deg"] for row in report["rows"]],phase["reference"],atol=1e-10)
        np.testing.assert_allclose([row["step_best_line_phase_margin_deg"] for row in report["rows"]],phase["step"],atol=1e-10)
        gated=solve(dict(base,stepped_impedance_method=method,minimum_line_phase_margin_deg=20.),folder)
        gated_reports[method]=gated
        phase_mask=(phase["reference"]>=20)&(phase["step"]>=20)
        np.testing.assert_array_equal([row["phase_gate_passed"] for row in gated["rows"]],phase_mask)
        np.testing.assert_array_equal([row["valid"] for row in gated["rows"]],values["valid"]&phase_mask)
        assert gated["phase_gate"]["passed_points"]==int(phase_mask.sum())
        studies[method]=dict(phase_gate_passed=gated["valid_points"],points=len(mask),finite_points=int(mask.sum()),side_gate_passed=report["valid_points"],
            maximum_left_delta=float(np.max(abs(values["left"][mask]-l[mask]))),
            maximum_right_delta=float(np.max(abs(values["right"][mask]-r[mask]))),
            maximum_ratio_delta=float(np.max(abs(values["ratio"][mask]-ratio[mask]))),
            side_disagreement_max=float(np.max(abs(l[mask]-r[mask]))))
    # Exercise the shipped package and its hash checks, not just imported functions.
    manifest=dict(base,stepped_impedance_method="tug-symmetric-transition",minimum_line_phase_margin_deg=20.)
    assert validate_sources(manifest,folder)=="characterize_stepped_impedance.py"
    # Predeclared index window, independent of the model residuals. Same
    # measured full-grid calibration; no search for a passing subband.
    grid=nets["open"].f
    window=[float(grid[10]),float(grid[30])]
    full=solve(manifest,folder)
    partial=solve(dict(manifest,evaluation_band_hz=window),folder)
    assert partial["original_points"]==len(grid) and partial["original_indices"]==list(range(10,31))
    assert partial["rows"]==full["rows"][10:31]
    assert not partial["full_original_grid_evaluated"] and not partial["full_original_grid_accepted"]
    assert partial["accepted"]==all(row["valid"] for row in partial["rows"])
    assert partial["phase_gate"]["passed_points"]==sum(row["phase_gate_passed"] for row in partial["rows"])

    bad=dict(manifest,step=dict(manifest["step"],reflect=dict(manifest["step"]["reflect"],sha256="0"*64)))
    try:validate_sources(bad,folder)
    except ValueError as exc:assert "Conflicting source" in str(exc) or "SHA-256 mismatch" in str(exc)
    else:raise AssertionError("Tampered reflect accepted")
    path=folder/"stepped-job.json";path.write_text(json.dumps(manifest),encoding="utf-8")
    dest=folder/"stepped-output";package=stage(folder/"package")
    run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(path),str(dest)],cwd=folder,capture_output=True,text=True)
    native=json.loads((dest/"stepped-impedance.json").read_text(encoding="utf-8"))
    assert (run.returncode==0)==native["accepted"],run.stderr
    assert (dest/"stepped-impedance.csv").exists()==native["accepted"]
    with (dest/"stepped-impedance-diagnostics.csv").open(newline="",encoding="utf-8") as stream:
        rows=list(csv.DictReader(stream))
    assert len(rows)==len(native["rows"])
    for row,expected in zip(rows,native["rows"],strict=True):
        assert int(row["original_index"])==expected["original_index"]
        assert float(row["frequency_Hz"])==expected["frequency_Hz"]
        assert row["valid"]==str(expected["valid"])
        assert json.loads(row["invalid_reasons"])==expected["invalid_reasons"]
        assert row["phase_gate_passed"]==str(expected["phase_gate_passed"])
        for prefix,key in (("left","gamma_left_ri"),("right","gamma_right_ri"),("candidate_ratio","candidate_impedance_ratio_ri")):
            pair=expected[key]
            if pair is None:assert row[prefix+"_real"]==row[prefix+"_imag"]==""
            else:assert [float(row[prefix+"_real"]),float(row[prefix+"_imag"])]==pair
    # Additional pinned public simulation reference (not independent measured
    # truth): the author's HFSS complex impedance tables, no interpolation.
    sim={}
    sim_pins={"re_Z0.csv":"0eec27d0816c6fa15732d53b4c3260e2342b1117",
              "im_Z0.csv":"44a9d90f5b48e35bec10bf93d2bb94c9ee43ceef"}
    for name,pin in sim_pins.items():
        url=f"https://raw.githubusercontent.com/ZiadHatab/verification-multiline-trl-calibration/{REV}/csv/{name}"
        with urlopen(url,timeout=60) as response:raw=response.read(65537)
        assert len(raw)<=65536 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==pin
        sim[name]=np.loadtxt(io.BytesIO(raw),delimiter=",",skiprows=1)
    re,im=sim["re_Z0.csv"],sim["im_Z0.csv"]
    assert re.shape==im.shape==(150,3)
    np.testing.assert_array_equal(re[:,0],im[:,0])
    frequency=re[:,0]*1e9
    ref_z=re[:,1]+1j*im[:,1];step_z=re[:,2]+1j*im[:,2]
    anchor=dict(frequency_Hz=frequency.tolist(),impedance_ohm_ri=np.column_stack((ref_z.real,ref_z.imag)).tolist(),
        evidence="Published HFSS impedance CSVs at pinned revision; simulation-only reference",source_class="simulation-reference")
    anchored=solve(dict(manifest,independent_reference_anchor=anchor),folder)
    assert anchored["anchor_mode"]=="exact-frequency-table" and anchored["anchor_source_class"]=="simulation-reference"
    assert not anchored["physical_qualification"]
    common=np.intersect1d(grid,frequency)
    assert len(common)>=2 and anchored["anchor_covered_points"]==len(common)
    errors=[]
    for i,row in enumerate(anchored["rows"]):
        f=row["frequency_Hz"];idx=np.searchsorted(frequency,f)
        matched=idx<len(frequency) and frequency[idx]==f
        assert row["relative_valid"]==full["rows"][i]["valid"]
        if not matched:
            assert not row["valid"] and row["reference_anchor_ohm_ri"] is None
            assert "missing-exact-anchor-frequency" in row["invalid_reasons"]
        else:
            np.testing.assert_array_equal(row["reference_anchor_ohm_ri"],[ref_z[idx].real,ref_z[idx].imag])
            if row["valid"]:
                z=complex(*row["anchored_step_impedance_ohm_ri"])
                np.testing.assert_allclose(z,ref_z[idx]*complex(*full["rows"][i]["accepted_impedance_ratio_ri"]),rtol=1e-12,atol=1e-12)
                errors.append(float(abs(z-step_z[idx])))
    simulation_comparison=dict(source_class="simulation-reference",source_git_blobs=sim_pins,
        simulation_points=len(frequency),exact_overlap=len(common),accepted_anchored_points=len(errors),
        maximum_step_impedance_difference_ohm=max(errors) if errors else None,physical_qualification=False)
    # Same published anchor/reference tables and exact measured grid for
    # every predeclared method. Report coverage separately from error.
    # A 2-ohm diagnostic limit is an explicit simulation-study setting,
    # not a metrology qualification or an inferred instrument tolerance.
    step_reference=dict(frequency_Hz=frequency.tolist(),impedance_ohm_ri=np.column_stack((step_z.real,step_z.imag)).tolist(),
        evidence="Published HFSS step impedance table at pinned revision",source_class="simulation-reference",maximum_difference_ohm=2.)
    comparisons={}
    for method in sorted(MODELS):
        result=solve(dict(manifest,stepped_impedance_method=method,independent_reference_anchor=anchor,step_reference_comparison=step_reference),folder)
        comp=result["step_reference_comparison"]
        assert comp["exact_overlap"]==len(common)
        assert not comp["physical_qualification"] and not result["physical_qualification"]
        assert result["accepted"]==(result["relative_and_anchor_accepted"] and comp["full_pass"])
        diffs=[]
        for row,previous,verified in zip(result["rows"],gated_reports[method]["rows"],comp["rows"],strict=True):
            assert row["relative_valid"]==previous["valid"]
            assert row["original_index"]==verified["original_index"]
            i=np.searchsorted(frequency,row["frequency_Hz"])
            if row["valid"]:
                expected=abs(ref_z[i]*complex(*previous["accepted_impedance_ratio_ri"])-step_z[i])
                np.testing.assert_allclose(verified["difference_ohm"],expected,rtol=1e-12,atol=1e-12)
                assert verified["status"]==("pass" if expected<=2. else "difference-exceeds-limit")
                diffs.append(expected)
            else:assert verified["difference_ohm"] is None
        assert comp["compared_points"]==len(diffs)
        if diffs:
            np.testing.assert_allclose(comp["maximum_observed_difference_ohm"],max(diffs),rtol=1e-12,atol=1e-12)
        comparisons[method]={k:v for k,v in comp.items() if k!="rows"}
    assert comparisons["tug-symmetric-transition"]["compared_points"]==len(errors)
    simulation_comparison["all_transition_models"]=comparisons
    return dict(revision=REV,source_archive_sha256=hashes,paired_sweeps=25*len(PINS),models=studies,simulation_reference=simulation_comparison,
        physical_qualification=False,scope="Measured data conversion and published algebra equivalence only; no absolute Zc or uncertainty qualification")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:report=run(Path(tmp))
    out=ROOT/"release"/"public-solt";out.mkdir(parents=True,exist_ok=True)
    (out/"stepped-impedance-models.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    print(json.dumps(report,indent=2),flush=True)
