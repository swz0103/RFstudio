"""Original 25-sweep A/B measurements from Hatab et al. (2023).
Reference B @ inv(A) follows the published main.py. This proves conversion
and repeat diagnostics, not calibration accuracy or traceable impedance.
DOI: 10.1109/OJIM.2023.3315349
"""
import csv,hashlib,io,json,subprocess,sys,tempfile,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tools"))
from convert_wave_matrices import solve
from stage_native_package import stage

REV="021e7359b77c33507a407f6b35205dbe9152e467"
BASE="https://raw.githubusercontent.com/ZiadHatab/verification-multiline-trl-calibration/"+REV+"/Measurements/"
FILES={"line_50__0_0mm":"a16a5c4d6cec91a85b5906b7905442eb223e5ef4",
       "line_30__3_0mm":"0b02641151ca64171433a7bbf8a78474eb299749"}

def refused(config,folder):
    try:
        solve(config,folder)
    except ValueError:
        return
    raise AssertionError("Invalid acquisition accepted")

def run(name,pin,folder):
    with urlopen(BASE+name+".zip",timeout=60) as response:
        raw=response.read(4*1024*1024+1)
    assert len(raw)<=4*1024*1024
    assert hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==pin
    expected_names={f"{name}_{wave}_{i:02}.s2p" for wave in ("A","B") for i in range(1,26)}
    descriptors={};nets={}
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        assert len(archive.infolist())==50 and set(archive.namelist())==expected_names
        for member in archive.infolist():
            assert 0<member.file_size<=1024*1024
            data=archive.read(member)
            path=folder/member.filename
            path.write_bytes(data)
            descriptors[member.filename]=dict(path=member.filename,sha256=hashlib.sha256(data).hexdigest())
            nets[member.filename]=rf.Network(str(path))
    pairs=[(f"{name}_A_{i:02}.s2p",f"{name}_B_{i:02}.s2p") for i in range(1,26)]
    config=dict(wave_matrix_method="paired-ba-inverse",minimum_rcond=1e-10,
        acquisition_evidence="Hatab et al., DOI 10.1109/OJIM.2023.3315349; original paired sweeps, pinned archive",
        pairs=[dict(incident=descriptors[a],reflected=descriptors[b]) for a,b in pairs])
    result,report=solve(config,folder)
    # Published inverse formulation is independent of the product's transposed solve.
    samples=np.stack([nets[b].s@np.linalg.inv(nets[a].s) for a,b in pairs])
    reference=samples.mean(axis=0)
    rms=np.sqrt(np.mean(np.abs(samples-reference)**2,axis=0))
    np.testing.assert_array_equal(result.f,nets[pairs[0][0]].f)
    np.testing.assert_allclose(result.s,reference,rtol=1e-11,atol=1e-12)
    np.testing.assert_allclose(report["repeat_rms_by_frequency"],rms,rtol=1e-9,atol=1e-12)
    singular=np.stack([np.linalg.svd(nets[a].s,compute_uv=False) for a,b in pairs])
    expected_rcond=(singular[...,1]/singular[...,0]).min(axis=0)
    np.testing.assert_allclose(report["minimum_rcond_by_frequency"],expected_rcond,rtol=1e-12)
    refused(dict(config,minimum_rcond=1e-30),folder)
    assert report["repeats"]==25 and not report["physical_qualification"] and not report["absolute_calibration_verified"]
    assert report["source_sha256"]==[dict(incident=descriptors[a]["sha256"],reflected=descriptors[b]["sha256"]) for a,b in pairs]
    # Exercise fail-closed paths on actual original files, not synthesized networks.
    refused(dict(config,pairs=[config["pairs"][0]]*2),folder)
    bad=dict(config["pairs"][0],incident=dict(config["pairs"][0]["incident"],sha256="0"*64))
    refused(dict(config,pairs=[bad]),folder)
    threshold=(1+report["minimum_observed_rcond"])/2
    assert threshold<1
    refused(dict(config,minimum_rcond=threshold),folder)
    manifest=folder/"job.json";manifest.write_text(json.dumps(config),encoding="utf-8")
    dest=folder/"output"
    package=stage(folder/"native-package")
    subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(manifest),str(dest)],cwd=folder,check=True)
    with (dest/"wave-matrix.csv").open(newline="",encoding="utf-8") as stream:
        rows=list(csv.DictReader(stream))
    assert len(rows)==len(result)
    for i,row in enumerate(rows):
        assert float(row["frequency_Hz"])==result.f[i]
        assert float(row["minimum_rcond"])==report["minimum_rcond_by_frequency"][i]
        for label,j,k in (("S11",0,0),("S21",1,0),("S12",0,1),("S22",1,1)):
            assert float(row[label+"_repeat_rms"])==report["repeat_rms_by_frequency"][i][j][k]
    saved=rf.Network(str(dest/"wave-ratio-mean.s2p"))
    np.testing.assert_array_equal(saved.s,result.s)
    np.testing.assert_array_equal(saved.f,result.f)
    np.testing.assert_array_equal(saved.z0,result.z0)
    assert json.loads((dest/"wave-matrix.json").read_text(encoding="utf-8"))==report
    return dict(archive=name,archive_sha256=hashlib.sha256(raw).hexdigest(),points=len(result),repeats=25,
        maximum_complex_delta=float(np.max(abs(result.s-reference))),
        maximum_scatter_delta=float(np.max(abs(np.asarray(report["repeat_rms_by_frequency"])-rms))),
        minimum_observed_rcond=report["minimum_observed_rcond"],physical_qualification=False)

if __name__=="__main__":
    results=[]
    for name,pin in FILES.items():
        with tempfile.TemporaryDirectory() as tmp:
            results.append(run(name,pin,Path(tmp)))
    print(json.dumps(dict(dataset="Published original paired wave matrices",revision=REV,results=results,
        scope="Numerical conversion and repeat scatter only; no absolute calibration"),indent=2),flush=True)
