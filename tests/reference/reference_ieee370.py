"""Public upstream fixture regression, not independent physical qualification."""
import hashlib
import csv
import json
import subprocess
import sys
import tempfile
from pathlib import Path
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import IEEEP370_SE_NZC_2xThru, IEEEP370_SE_ZC_2xThru
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tools"))
from ieee370_deembedding import solve
from calibration_engine import write_verified_touchstone
from stage_native_package import stage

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
        package=stage(root/"package")
        def source(name):
            return dict(path=name,sha256=hashlib.sha256((root/name).read_bytes()).hexdigest())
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
            # Existing measured fixture file; threshold boundary is a software
            # gate test, not a claimed IEEE 370 physical acceptance limit.
            peak=report["maximum_self_deembed_delta"]
            assert peak>0
            for label,limit,passed in (("allow",peak*2,True),("refuse",peak/2,False)):
                job=dict(method=method,two_x_thru=source("s2xthru.s2p"),
                         fixture_dut_fixture=source("fdf.s2p"),maximum_self_deembed_delta=limit)
                manifest=root/f"{method}-{label}.json";manifest.write_text(json.dumps(job))
                out=root/f"{method}-{label}-output"
                run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(manifest),str(out)],
                                   cwd=root,capture_output=True,text=True)
                assert (run.returncode==0)==passed,run.stderr
                native=json.loads((out/"deembedding.json").read_text())
                assert native["self_deembed_gate"]["full_pass"]==passed
                assert not native["physical_qualification"]
                assert (out/"exploratory-corrected.s2p").exists()==passed
                with (out/"deembedding-diagnostics.csv").open(newline="") as stream:
                    rows=list(csv.DictReader(stream))
                assert len(rows)==len(actual.f)
                for i,row in enumerate(rows):
                    assert float(row["frequency_Hz"])==actual.f[i]
                    assert float(row["self_deembed_max_abs_delta"])==native["self_deembed_max_abs_delta"][i]
                    assert row["self_deembed_pass"]==str(native["self_deembed_gate"]["valid"][i])
                    assert row["independent_pass"]==""
            print(json.dumps(dict(method=method,points=len(actual.f),
                maximum_wrapper_delta=float(np.max(np.abs(actual.s-expected.s))),
                maximum_self_deembed_delta=report["maximum_self_deembed_delta"],
                scope="Upstream fixture regression; physical provenance unverified")))
        # The program people use, on the same board: both halves and the device.
        js="""const B=process.cwd()+'/build/packages/',fs=require('fs'),{parseTouchstone}=require(B+'parsers/touchstone'),{splitFixture}=require(B+'calibration/fixture-split'),{sampleScattering}=require(B+'rf-core/network-matrix'),{runCalibration}=require(B+'calibration/workflow');
const read=f=>parseTouchstone(f,fs.readFileSync(f,'utf8'),f),thru=read(process.argv[1]),dut=read(process.argv[2]),all=n=>({network:n,ports:[0,1]}),out=m=>m.map(q=>q.map(r=>r.map(v=>[v.re,v.im])));
(async()=>{const o=await runCalibration({method:'split',inTime:true,symmetryTolerance:.05,thru:all(thru),dut:all(dut)}),r=splitFixture(thru.freqHz,Array.from(thru.freqHz,(_,k)=>sampleScattering(thru,k).value),50);process.stdout.write(JSON.stringify({left:out(r.left),right:out(r.right),dut:out(o.rows.map(q=>q.s))}))})()"""
        web=json.loads(subprocess.check_output(["node","-e",js,str(root/"s2xthru.s2p"),str(root/"fdf.s2p")],cwd=Path(__file__).resolve().parents[2]))
        engine=IEEEP370_SE_NZC_2xThru(thru.copy(),z0=50);delta={}
        for name,want in (("left",engine.s_side1.s),("right",engine.s_side2.flipped().s),("dut",engine.deembed(fdf.copy()).s)):
            got=np.asarray(web[name]);delta[name]=float(np.max(np.abs(got[...,0]+1j*got[...,1]-want)));assert delta[name]<1e-10,(name,delta)
        print(json.dumps(dict(method="nzc in the program",points=len(thru.f),maximum_delta=delta)))
        try:
            solve(dict(method="mm-nzc",two_x_thru="s2xthru.s2p",fixture_dut_fixture="fdf.s2p"),root)
        except ValueError as exc:
            assert "port_order" in str(exc)
        else:
            raise AssertionError("Missing mixed-mode port order accepted")

if __name__=="__main__":
    main()
